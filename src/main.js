import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './styles.css';
import { AU, LY, MPC, RSUN, DEG, C_LIGHT, TEX_SRC, EL, PDATA, CLASSES, EXTRA, CONSTELLATIONS, RATES, JUMPS, REGIMES } from './core/constants.js';
import { V3, rnd, gauss, clamp, smooth, rv, eq, GC_DIR, NGP, GALQ, orbitPos, kepler, sup, fmt, fmtLy, fmtLightTime } from './core/math.js';
import { NOISE, PVS, PFS, RINGFN, ORBVS } from './core/shaders.js';
import { createTourController } from './ui/tours.js';
import { createCompareModal } from './ui/compare.js';


/* ================= CONSTANTS ================= */

/* ================= RENDERER ================= */
const renderer=new THREE.WebGLRenderer({antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});
let maxDPR=Math.min(devicePixelRatio,1.75);
let dpr=Math.min(devicePixelRatio,1.25);
let enableBloom=true, qualityMode='auto', qualityTier='high', lowFpsStrikes=0;
const scalablePoints=[];
renderer.setPixelRatio(dpr);renderer.setSize(innerWidth,innerHeight);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
document.body.prepend(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,0.0005,1e7);
camera.position.set(0.55,0.32,0.77).normalize();
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableZoom=false;controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=0.08;controls.rotateSpeed=0.6;
const sunLight=new THREE.PointLight(0xfff4e6,3.2,0,0);scene.add(sunLight);
scene.add(new THREE.AmbientLight(0x8899bb,0.07));
const uH={value:1}, uTime={value:0}, uDays={value:0}, uDpr={value:dpr}, uSteps={value:64}, uBhSteps={value:300};

/* ================= 3D NOISE TEXTURE ================= */
const N=64, nd=new Uint8Array(N*N*N);for(let i=0;i<nd.length;i++)nd[i]=rnd()*256;
const noiseTex=new THREE.Data3DTexture(nd,N,N,N);
noiseTex.format=THREE.RedFormat;noiseTex.minFilter=noiseTex.magFilter=THREE.LinearFilter;
noiseTex.wrapS=noiseTex.wrapT=noiseTex.wrapR=THREE.RepeatWrapping;noiseTex.unpackAlignment=1;noiseTex.needsUpdate=true;
function shader(vs,fs,uniforms={},opts={}){
  return new THREE.ShaderMaterial({
    uniforms:{uOpacity:{value:1},uNoise:{value:noiseTex},uTime,uH,uDays,uDpr,uSteps,uBhSteps,...uniforms},
    vertexShader:'#include <common>\n#include <logdepthbuf_pars_vertex>\n'+vs.replace(/}\s*$/,'\n#include <logdepthbuf_vertex>\n}'),
    fragmentShader:'#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uOpacity,uTime;\n'+fs.replace('void main(){','void main(){\n#include <logdepthbuf_fragment>\n'),
    transparent:true,depthWrite:false,...opts});
}
const ADD={blending:THREE.AdditiveBlending};

/* ================= PROCEDURAL SPRITES ================= */
function glowTex(stops){
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
  const r=g.createRadialGradient(128,128,0,128,128,128);stops.forEach(s=>r.addColorStop(s[0],s[1]));
  g.fillStyle=r;g.fillRect(0,0,256,256);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
const GLOW=glowTex([[0,'rgba(255,255,255,1)'],[.08,'rgba(255,255,255,.75)'],[.25,'rgba(255,255,255,.2)'],[.6,'rgba(255,255,255,.04)'],[1,'rgba(255,255,255,0)']]);
function sprite(color,size,opacity=1){
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color,opacity,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
  s.scale.setScalar(size);return s;
}

/* ================= POINT CLOUDS ================= */
function cloud(pos,col,size,{max=24,fixed=0,dark=false,alpha=1,scalable=true}={}){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(pos),3));
  g.setAttribute('aColor',new THREE.BufferAttribute(new Float32Array(col),3));
  g.setAttribute('aSize',new THREE.BufferAttribute(new Float32Array(size),1));
  const m=shader(PVS,PFS,{uMax:{value:max},uFixed:{value:fixed}},dark?{}:ADD);
  m.userData.base=alpha;
  const p=new THREE.Points(g,m);p.frustumCulled=false;
  const cnt=Math.floor(pos.length/3);
  if(scalable&&cnt>=6000)scalablePoints.push([g,cnt]);
  return p;
}

/* ================= ENTITY SYSTEM ================= */
const entities=[], byName={}, clouds=[];
function add(o){
  const e=Object.assign({pos:new V3(),radius:1e6,unit:1,facts:[],desc:'',cat:'Other',label:[6,27],pri:1,fade:null,group:null},o);
  e.view??=Math.log10(e.radius*4.2);
  e.minD??=e.radius*1.25;
  if(e.group){scene.add(e.group);e.group.visible=false;}
  entities.push(e);byName[e.name]=e;
  return e;
}
function collect(e){
  e.mats=[];
  e.group&&e.group.traverse(o=>{const m=o.material;if(m&&m.transparent){const base=m.userData.base??(m.uniforms?1:m.opacity);e.mats.push([m,base]);}});
}

/* ================= PLANET TEXTURE GENERATOR (GPU) ================= */
const genCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1), genScene=new THREE.Scene();
const genMat=new THREE.ShaderMaterial({
uniforms:{uNoise:{value:noiseTex},uType:{value:0},uMode:{value:0},uC1:{value:new V3()},uC2:{value:new V3()},uC3:{value:new V3()},uSeed:{value:0}},
vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
fragmentShader:`
precision highp float;varying vec2 vUv;uniform int uType,uMode;uniform vec3 uC1,uC2,uC3;uniform float uSeed;
${NOISE.replace('i<5','i<8').replace('return s;','return s*.973;')}
vec3 swirl(vec3 d,vec3 c,float k){c=normalize(c);float a=k*exp(-dot(d-c,d-c)*16.);return d*cos(a)+cross(c,d)*sin(a)+c*dot(c,d)*(1.-cos(a));}
float ridge(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){float n=1.-abs(noise(p)*2.-1.);s+=a*n*n;p=p*2.07+3.1;a*=.5;}return s;}
vec3 h3(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return fract(sin(p)*43758.5453);}
float craters(vec3 p,float s,float dens){
  p*=s;vec3 i=floor(p),f=fract(p);float h=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
    vec3 g=vec3(x,y,z),r=h3(i+g+uSeed);if(r.x>dens)continue;
    vec3 c=g+h3(i+g+7.3)-f;float rad=.15+.5*r.y*r.y;float d=length(c)/rad+ (noise(p*4.)-.5)*.25;
    if(d<1.6){h+=d<1.?(d*d-.7)*.8:(1.6-d)*(1.6-d)*.8;}
  }
  return h;
}
void main(){
  float lon=vUv.x*6.2831853,lat=(vUv.y-.5)*3.14159265;
  vec3 d=vec3(-cos(lon)*cos(lat),sin(lat),sin(lon)*cos(lat));
  vec3 p=d*3.+uSeed;vec3 col=vec3(.5);float ht=.5,rough=.95,night=0.,alpha=1.;
  if(uType==0||uType==9){ // cratered rock / Pluto
    float m=fbm(p*1.2+fbm(p*2.)*1.5);
    float c=craters(d,5.,.55)*.6+craters(d,14.,.6)*.35+craters(d,40.,.7)*.2;
    col=mix(uC1,uC2,smoothstep(.38,.6,m));col*=.8+.4*fbm(p*7.)+c*.22;
    float fine=craters(d,90.,.6);float rays=smoothstep(.62,.8,fbm(p*6.+13.))*ridge(p*14.);
    col*=1.+fine*.1+rays*.22;ht=.5+c*.3+fine*.08+(ridge(p*4.)-.6)*.25;
    if(uType==9){float heart=smoothstep(.55,.3,length((d-normalize(vec3(.3,.1,1.)))*vec3(1.,1.3,1.))+(fbm(p*3.)-.5)*.5);col=mix(col,uC3,heart);col=mix(col,vec3(.25,.1,.06),smoothstep(.62,.45,m)*smoothstep(.4,.0,abs(d.y+.1))*(1.-heart));}
  } else if(uType==1){ // Earth
    vec3 w=p+vec3(fbm(p*1.7),fbm(p*1.7+5.),fbm(p*1.7+9.))*1.6;
    float e=fbm(w*.8)+(fbm(p*5.)-.48)*.22+(fbm(p*16.)-.48)*.07;
    float land=smoothstep(.4992,.5008,e);
    float mtn=smoothstep(.45,.62,fbm(p*1.4+40.));float h=clamp((e-.5)*3.+mtn*pow(ridge(w*3.),2.)*.9,0.,1.);float al=abs(d.y);
    float moist=fbm(p*2.3+20.);
    vec3 g=mix(vec3(.08,.22,.06),vec3(.2,.34,.1),fbm(p*9.));
    vec3 desert=vec3(.72,.58,.36)*(.85+.3*fbm(p*12.));
    g=mix(g,desert,smoothstep(.52,.4,moist)*smoothstep(.62,.35,al)+smoothstep(.2,.0,abs(al-.38))*.5*smoothstep(.55,.45,moist));
    g=mix(g,vec3(.3,.26,.18),smoothstep(.55,.75,al));
    g=mix(g,vec3(.36,.29,.22),smoothstep(.25,.6,h));g=mix(g,vec3(.9),smoothstep(.65,.9,h));
    vec3 sea=mix(vec3(.008,.035,.12),vec3(.015,.09,.23),smoothstep(.38,.48,e+(fbm(p*9.)-.5)*.04));
    sea=mix(sea,vec3(.04,.27,.38),smoothstep(.484,.4995,e));
    g*=.86+.28*fbm(p*28.);col=mix(sea,g,land);
    float ice=smoothstep(.8,.84,al+(fbm(p*6.)-.5)*.2);col=mix(col,vec3(.9,.93,.96),ice);
    ht=.5+land*h*.6;rough=mix(.42,.95,max(land,ice));
    float cl=smoothstep(.55,.72,fbm(p*4.5+31.));
    night=land*(1.-ice)*max(cl*.5,smoothstep(.535,.502,e))*smoothstep(.56,.8,noise(d*90.))*smoothstep(.35,.7,noise(d*240.))*2.2;
  } else if(uType==2){ // Mars
    float m=fbm(p*1.3+fbm(p*2.)*2.);float c=craters(d,7.,.4)*.45+craters(d,22.,.5)*.25;
    col=mix(vec3(.72,.34,.16),vec3(.38,.18,.11),smoothstep(.45,.58,m));
    float rg=ridge(p*5.+fbm(p*3.));col*=.74+.3*fbm(p*8.)+rg*.22+c*.18+craters(d,60.,.5)*.07;col=mix(col,vec3(.83,.55,.34),smoothstep(.52,.68,fbm(p*vec3(2.,7.,2.)+31.))*.45);
    float canyon=smoothstep(.035,.0,abs(d.y+.12+(fbm(p*5.)-.48)*.18))*smoothstep(.2,.7,d.x);
    col*=1.-canyon*.45;
    float cap=smoothstep(.88,.91,abs(d.y)+(fbm(p*7.)-.5)*.12);col=mix(col,vec3(.93,.9,.88),cap);
    ht=.5+(m-.5)+c*.25+(rg-.6)*.3-canyon*.4;
  } else if(uType==3){ // Venus
    vec3 q=p+vec3(fbm(p*1.5),fbm(p*1.5+3.)*.3,fbm(p*1.5+8.))*2.5;
    float m=fbm(q*vec3(1.,3.,1.));col=mix(uC1,uC2,smoothstep(.35,.62,m));ht=.5;rough=.8;
  } else if(uType==4||uType==5){ // gas & ice giants
    float turb=(fbm(p*vec3(2.,6.,2.))-.48)*(uType==4?.16:.04);
    vec3 wp=p+vec3(fbm(p*4.),fbm(p*4.+5.),fbm(p*4.+9.))*1.5;
    float y=d.y+(fbm(wp*vec3(2.,9.,2.))-.5)*(uType==4?.055:.006)+turb+(fbm(p*9.)-.48)*(uType==4?.03:.005);
    float b=noise(vec3(y*11.,uSeed,1.3))*.65+noise(vec3(y*31.,2.7,uSeed))*.35;
    if(uType==4){
      col=mix(uC1,uC2,smoothstep(.3,.7,b));col=mix(col,uC3,smoothstep(.5,.75,noise(vec3(y*19.,7.,uSeed))));
      col*=.82+.36*fbm(vec3(d.x*7.,y*55.,d.z*7.)+wp*.7);col*=.94+.12*noise(vec3(y*90.,uSeed,4.));
      col=mix(col,uC1*.55,smoothstep(.65,.95,abs(d.y)));
      if(uSeed<1.5){ // Great Red Spot
        vec3 s=normalize(vec3(.25,-.36,1.));vec3 q=d-s;float r=length(q*vec3(1.,2.1,1.));
        float sw=fbm(vec3(r*30.,atan(q.y,q.x)*2.+r*25.,0.));
        col=mix(col,mix(vec3(.66,.25,.13),vec3(.85,.52,.33),sw),smoothstep(.22,.13,r));
        col=mix(col,vec3(.93,.87,.76),smoothstep(.05,.0,abs(r-.235))*.6);
      }
    } else {
      col=mix(uC1,uC2,smoothstep(.3,.75,b)*.4+smoothstep(0.,1.,d.y*d.y)*.4);col*=.96+.08*noise(vec3(y*48.,uSeed,2.));
      vec3 q=d-normalize(vec3(.4,-.35,.85));col=mix(col,uC3,smoothstep(.2,.1,length(q*vec3(1.,1.8,1.)))*step(.5,uSeed-7.));
      col+=smoothstep(.72,.85,fbm(p*vec3(3.,12.,3.)))*.25*step(7.5,uSeed);
    }
    rough=.9;
  } else if(uType==6){ // Earth clouds
    vec3 s=swirl(swirl(swirl(d,vec3(.6,.6,.5),5.),vec3(-.7,-.65,.2),-5.),vec3(-.3,.3,-.9),4.);vec3 sp=s*3.+uSeed;
    vec3 q=sp*vec3(1.1,2.2,1.1)+vec3(fbm(sp*2.),fbm(sp*2.+4.),fbm(sp*2.+8.))*2.;
    float c=fbm(q*1.3)*.72+fbm(q*5.)*.18+fbm(sp*14.)*.1;
    alpha=.95*smoothstep(.47,.72,c+(noise(vec3(d.y*7.,2.,2.))-.5)*.14);col=vec3(alpha);
  } else if(uType==7){ // cracked ice
    vec3 q=p+fbm(p*3.)*1.2;
    float cr=smoothstep(.028,.0,abs(fbm(q*1.6)-.48))+smoothstep(.02,.0,abs(fbm(q*3.3+9.)-.48))*.7;
    col=mix(uC1,uC2,smoothstep(.4,.6,fbm(p*1.5)));col=mix(col,uC3,clamp(cr,0.,1.));col*=.9+.2*fbm(p*12.);ht=.5-cr*.15;rough=.6;
  } else if(uType==8){ // Io
    float m=fbm(p*2.+fbm(p*3.)*2.);col=mix(uC1,uC2,smoothstep(.4,.55,m));col=mix(col,vec3(.9,.88,.7),smoothstep(.55,.66,fbm(p*3.+11.)));
    float v=craters(d,6.,.3);col=mix(col,vec3(.12,.06,.03),smoothstep(-.2,-.5,v));col=mix(col,vec3(.8,.3,.08),smoothstep(.1,.4,v));ht=.5+v*.1;
  }
  vec3 o=col;
  if(uMode==0)o=pow(clamp(col,0.,1.),vec3(2.2));
  if(uMode==1)o=vec3(ht);
  if(uMode==2)o=vec3(rough);
  if(uMode==3)o=pow(clamp(vec3(1.,.72,.36)*night,0.,1.),vec3(2.2));
  if(uMode==4)o=vec3(alpha);
  gl_FragColor=vec4(o,1.);
}`});
genScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),genMat));
function gen(type,mode,w,c=[],seed=0){
  const srgb=mode===0||mode===3;
  const rt=new THREE.WebGLRenderTarget(w,w/2,{depthBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,colorSpace:srgb?THREE.SRGBColorSpace:THREE.NoColorSpace});
  rt.texture.wrapS=THREE.RepeatWrapping;rt.texture.anisotropy=8;
  const u=genMat.uniforms;u.uType.value=type;u.uMode.value=mode;u.uSeed.value=seed;
  [u.uC1,u.uC2,u.uC3].forEach((x,i)=>x.value.fromArray(c[i]||[.5,.5,.5]));
  renderer.setRenderTarget(rt);renderer.render(genScene,genCam);renderer.setRenderTarget(null);
  return rt.texture;
}

/* ================= SUN & STARS ================= */
const sphereHi=new THREE.SphereGeometry(1,128,96), sphereLo=new THREE.SphereGeometry(1,32,24);
function starMat(color,spots=1){
  return shader(`varying vec3 vP,vN,vV;void main(){vP=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  `${NOISE} uniform vec3 uColor;uniform float uSpots;varying vec3 vP,vN,vV;
  void main(){
    float t=uTime*.12;
    vec3 w=vec3(fbm(vP*6.+t),fbm(vP*6.-t+4.),fbm(vP*6.+9.));
    float big=fbm(vP*3.+w*2.);vec3 gp=vP*70.+w*5.+t*4.;float cell=1.-abs(noise(gp)*2.-1.);
    float gran=mix(cell*.65+noise(vP*190.-t*7.)*.35,.5,smoothstep(.4,1.4,length(fwidth(gp))));
    float fil=smoothstep(.045,0.,abs(fbm(vP*5.+w*3.)-.5))*uSpots;
    float mu=clamp(dot(normalize(vN),normalize(vV)),0.,1.);
    float spot=smoothstep(.27,.22,fbm(vP*7.+17.+t*.1))*uSpots;
    float I=.3+big*.55+gran*.75;
    vec3 c=uColor*I*(1.05+.35*big);c+=vec3(.35,.25,.1)*smoothstep(.55,.75,big);
    c*=.25+.75*pow(vec3(mu),vec3(.35,.5,.75));c*=(1.-spot*.7)*(1.-fil*.3);
    c+=uColor*pow(1.-mu,4.)*.35;c=c/(1.+c*.18)*1.08;
    gl_FragColor=vec4(c,uOpacity);
  }`,{uColor:{value:new THREE.Color(color).convertLinearToSRGB()},uSpots:{value:spots}},{transparent:false,depthWrite:true});
}
function coronaMat(color){
  return shader(`varying vec2 vU;void main(){vU=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `${NOISE} uniform vec3 uColor;uniform float uExt;varying vec2 vU;
  void main(){
    vec2 q=vU*uExt;float r=length(q);if(r>uExt)discard;
    vec2 n=q/max(r,1e-4);float t=uTime*.15;
    float str=fbm(vec3(n*4.,r*.8-t));float fine=fbm(vec3(n*14.,r*2.5-t*2.));
    float x=max(r-1.,0.);
    float cor=exp(-x*2.6/(0.35+str*1.4))*(.45+fine*1.1);
    float flare=pow(smoothstep(.45,.75,fbm(vec3(n*2.5,t*.6+r*1.5))),2.)*exp(-x*2.)*1.8;
    float halo=.12/(1.+x*x*1.5);
    float a=(cor*.6+flare*.8+halo*.8)*smoothstep(uExt,uExt*.5,r);
    if(r<1.)a*=smoothstep(.93,1.,r);
    vec3 c=mix(uColor,vec3(1.),clamp(exp(-x*9.)*.7,0.,1.));
    gl_FragColor=vec4(c,a*uOpacity);
  }`,{uColor:{value:new THREE.Color(color).convertLinearToSRGB()},uExt:{value:6}},{...ADD});
}
const coronas=[];
function starBody(radius,color,{spots=.5,glow=0.016}={}){
  const g=new THREE.Group();
  const s=new THREE.Mesh(sphereHi,starMat(color,spots));s.scale.setScalar(radius);g.add(s);
  const c=new THREE.Mesh(new THREE.PlaneGeometry(2,2),coronaMat(color));c.scale.setScalar(radius*6);g.add(c);
  const f=sprite(color,1,.9);g.add(f);
  coronas.push({g,c,f,s,radius,glow});
  return g;
}

/* ================= SOLAR SYSTEM ================= */
// a(AU), e, I, L, long.peri, node, L-rate(deg/century)
const orbitGroup=new THREE.Group();
function orbitLine(el,color,op=.35){
  const p=[],v=new V3();
  for(let k=0;k<1440;k++){orbitPos(el,k/1440*Math.PI*2,v);p.push(v.x/AU,v.y/AU,v.z/AU);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  const l=new THREE.LineLoop(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));
  l.frustumCulled=false;orbitGroup.add(l);return l;
}

function atmosphere(color,thick,strength){
  const m=shader(`varying vec3 vL;void main(){vL=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.);}`,
  `uniform vec3 uColor,uCam,uSun;uniform float uT,uS;varying vec3 vL;
  void main(){
    vec3 d=normalize(vL-uCam);float t=-dot(uCam,d);vec3 c=uCam+d*t;float b=length(c);
    float g;vec3 n;
    if(b>1.){g=exp(-(b-1.)/(uT*.3))*smoothstep(1.+uT,1.+uT*.4,b);n=c/b;}
    else{g=pow(b,7.)*.85+.06;n=normalize(uCam+d*(t-sqrt(max(1.-b*b,0.))));}
    float s=dot(n,uSun);float day=smoothstep(-.25,.45,s);
    vec3 col=mix(uColor*vec3(.75,.55,.7),uColor,smoothstep(-.1,.35,s));col=mix(col,vec3(.75,.86,1.),pow(max(dot(d,uSun),0.),24.)*.5);
    float fwd=pow(max(dot(d,uSun),0.),12.)*step(1.,b)*2.;
    gl_FragColor=vec4(col,g*(day+fwd*.5)*uS);
  }`,{uColor:{value:new V3(...color)},uCam:{value:new V3()},uSun:{value:new V3(1,0,0)},uT:{value:thick},uS:{value:strength}},{...ADD});
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1+thick,96,64),m);mesh.renderOrder=3;return mesh;
}

const HAVE=new Set(Object.keys(TEX_SRC));
const waiting={},texRequested=new Set();
function realMap(k,srgb=true){const c=document.createElement('canvas');c.width=c.height=1;const g=c.getContext('2d');
  const fill={EarthB:null,EarthN:'#000',EarthH:'#777',EarthR:'#fff'}[k];if(fill!==null){g.fillStyle=fill||'#555';g.fillRect(0,0,1,1);}
  const t=new THREE.Texture(c);t.needsUpdate=true;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=THREE.RepeatWrapping;t.anisotropy=16;waiting[k]=t;return t;}
function loadTex(k){
  if(texRequested.has(k)||!waiting[k]||!TEX_SRC[k])return;
  texRequested.add(k);
  const i=new Image();i.decoding='async';
  i.onload=()=>{const t=waiting[k];delete waiting[k];if(!t)return;t.dispose();t.image=i;t.needsUpdate=true;};
  i.onerror=()=>{delete waiting[k];};
  i.src='textures/'+TEX_SRC[k];
}
function ensureTex(name){
  if(!HAVE.has(name))return;
  loadTex(name);
  if(name==='Earth')['EarthB','EarthN','EarthR','EarthH'].forEach(loadTex);
}
const uBorders={value:1};
const planets=[];
function planet(o){
  const root=new THREE.Group(), tilt=new THREE.Group();root.add(tilt);
  tilt.rotation.z=(o.tilt||0)*DEG;
  const mat=new THREE.MeshStandardMaterial({map:HAVE.has(o.name)?realMap(o.name):gen(o.type,0,o.res||2048,o.c,o.seed),roughness:1,metalness:0});
  if(o.bump&&!HAVE.has(o.name)){mat.bumpMap=gen(o.type,1,1024,o.c,o.seed);mat.bumpScale=o.bump;}
  if(o.earth){
    mat.roughnessMap=realMap('EarthR',false);mat.bumpMap=realMap('EarthH',false);mat.bumpScale=3;
    mat.emissiveMap=realMap('EarthN');mat.emissive=new THREE.Color(1,1,1);mat.emissiveIntensity=1.3;
    o.cloudMap=gen(6,4,2048,[],3);o.off={value:0};const bm=realMap('EarthB');
    mat.onBeforeCompile=s=>{s.uniforms.uCl={value:o.cloudMap};s.uniforms.uB=uBorders;s.uniforms.uBm={value:bm};s.uniforms.uOff=o.off;
      s.fragmentShader='uniform sampler2D uCl,uBm;uniform float uOff,uB;\n'+s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=1.-.42*texture2D(uCl,vMapUv+vec2(.0025-uOff,-.001)).g*(1.-.7*uB);\nvec4 bd=texture2D(uBm,vMapUv);diffuseColor.rgb=mix(diffuseColor.rgb,bd.rgb,bd.a*uB);').replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance*=smoothstep(.12,-.2,dot(normalize(vNormal),normalize(pointLights[0].position+vViewPosition)));
      totalEmissiveRadiance+=bd.rgb*bd.a*uB*.22;`);};
  }
  mat.color.setScalar(o.name==='Venus'?.55:o.type===4||o.type===2||o.name==='Uranus'?.68:.85);
  const mesh=new THREE.Mesh(sphereHi,mat);
  if(o.stretch)mesh.scale.set(o.radius*o.stretch[0],o.radius*o.stretch[1],o.radius*o.stretch[2]);else mesh.scale.setScalar(o.radius);
  tilt.add(mesh);
  const P={root,tilt,mesh,spinH:o.spin,atm:null,off:o.off};
  if(o.earth){
    P.clouds=new THREE.Mesh(sphereHi,new THREE.MeshStandardMaterial({color:0xffffff,alphaMap:o.cloudMap,opacity:.7,transparent:true,depthWrite:false,roughness:1}));
    P.clouds.scale.setScalar(o.radius*1.008);tilt.add(P.clouds);
  }
  if(o.atm){P.atm=atmosphere(o.atm[0],o.atm[1],o.atm[2]);P.atm.scale.setScalar(o.radius);tilt.add(P.atm);}
  if(o.rings){
    const geo=new THREE.RingGeometry(1.23,2.34,256,4);geo.rotateX(-Math.PI/2);
    const rm=shader(`varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `${NOISE}${RINGFN} uniform vec3 uSun,uCam;varying vec3 vP;
    void main(){
      float r=length(vP.xz);float d=ringD(r);if(d<.01)discard;
      vec3 col=mix(vec3(.47,.39,.31),vec3(.9,.82,.67),smoothstep(1.45,1.8,r));
      col=mix(col,vec3(.76,.72,.66),smoothstep(2.,2.05,r));
      col*=.75+.5*noise(vec3(r*110.,5.,5.));
      float b=dot(vP,uSun);float h=dot(vP,vP)-b*b;
      float sh=(b<0.&&h<1.)?smoothstep(.96,1.,h)*.9+.08:1.;
      float same=sign(uSun.y)*sign(uCam.y);
      float lit=same>0.?1.05:.55*(1.-d*.6)+.15;
      gl_FragColor=vec4(col*lit*sh,d*.93*uOpacity);
    }`,{uSun:{value:new V3(1,0,0)},uCam:{value:new V3()}},{side:THREE.DoubleSide});
    P.rings=new THREE.Mesh(geo,rm);P.rings.scale.setScalar(o.radius);P.rings.renderOrder=2;tilt.add(P.rings);
    P.sunLocal={value:new V3(1,0,0)};
    mat.onBeforeCompile=s=>{
      s.uniforms.uSunL=P.sunLocal;s.uniforms.uNoise={value:noiseTex};
      s.vertexShader='varying vec3 vObj;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvObj=position;');
      s.fragmentShader='varying vec3 vObj;uniform vec3 uSunL;\n'+NOISE+RINGFN+s.fragmentShader.replace('#include <map_fragment>',
        `#include <map_fragment>
        { float k=-vObj.y/uSunL.y; if(k>0.){ diffuseColor.rgb*=1.-.8*ringD(length(vObj.xz+uSunL.xz*k)); } }`);
    };
  } else if(o.iceRings){
    const nep=o.iceRings==='neptune',rIn=nep?1.58:1.48,rOut=nep?2.62:2.08;
    const geo=new THREE.RingGeometry(rIn,rOut,256,2);geo.rotateX(-Math.PI/2);
    const tint=nep?new V3(.5,.66,.92):new V3(.66,.78,.86);
    const rm=shader(`varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `${NOISE} uniform vec3 uSun,uTint;uniform float uNep;varying vec3 vP;
    void main(){
      float r=length(vP.xz);float ang=atan(vP.z,vP.x);float d=0.;
      if(uNep>.5){
        d+=exp(-pow((r-1.69)/.045,2.))*.16;                       // Galle
        d+=exp(-pow((r-2.15)/.011,2.))*.42;                       // Le Verrier
        d+=exp(-pow((r-2.3)/.09,2.))*.11;                         // Lassell
        d+=exp(-pow((r-2.55)/.011,2.))*(.32+.35*pow(.5+.5*sin(ang*3.+1.1),4.)); // Adams arcs
      } else {
        d+=exp(-pow((r-1.62)/.014,2.))*.26;                       // 6/5/4
        d+=exp(-pow((r-1.72)/.01,2.))*.36;                        // alpha
        d+=exp(-pow((r-1.79)/.012,2.))*.32;                       // beta
        d+=exp(-pow((r-1.88)/.009,2.))*.28;                       // eta/gamma
        d+=exp(-pow((r-1.97)/.02,2.))*.62;                        // epsilon
        d+=.08*smoothstep(1.5,1.62,r)*smoothstep(2.05,1.95,r);
      }
      d*=.8+.35*noise(vec3(r*140.,uNep*4.,1.));
      if(d<.01)discard;
      float b=dot(vP,uSun);float h=dot(vP,vP)-b*b;
      float sh=(b<0.&&h<1.)?smoothstep(.95,1.,h)*.85+.15:1.;
      gl_FragColor=vec4(uTint*(.55+.5*d)*sh,clamp(d*(uNep>.5?.68:.82),0.,.88)*uOpacity);
    }`,{uSun:{value:new V3(1,0,0)},uCam:{value:new V3()},uTint:{value:tint},uNep:{value:nep?1:0}},{side:THREE.DoubleSide});
    P.rings=new THREE.Mesh(geo,rm);P.rings.scale.setScalar(o.radius);P.rings.renderOrder=2;tilt.add(P.rings);
    P.sunLocal={value:new V3(1,0,0)};
  }
  return P;
}

// Sun
const sunE=add({name:'Sun',cat:'Solar System',type:'G2V main-sequence star',radius:RSUN,view:9.55,minD:RSUN*1.5,group:starBody(RSUN,'#ffb347',{spots:1,glow:.022}),label:[9.8,17.4],pri:9,
 facts:[['Radius','696,000 km'],['Mass','1.989×10³⁰ kg'],['Surface temp','5,772 K'],['Core temp','15.7 million K'],['Luminosity','3.83×10²⁶ W'],['Age','4.6 billion yr']],
 desc:'Holds 99.86% of the Solar System’s mass. Fuses about 600 million tonnes of hydrogen into helium each second.'});
// prominences
for(let i=0;i<9;i++){
  const r=.08+rnd()*.16;
  const m=shader(`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `${NOISE} uniform float uS;varying vec2 vU;void main(){float n=fbm(vec3(vU.x*18.-uTime*.8,vU.y*4.,uS));float a=smoothstep(.35,.65,n)*sin(vU.x*3.14159);gl_FragColor=vec4(1.,.38+.4*n,.08,a*.9*uOpacity);}`,{uS:{value:i*7.1}},{...ADD});
  const t=new THREE.Mesh(new THREE.TorusGeometry(r,r*.07,8,64,Math.PI),m);
  const n=rv(),h=new THREE.Group();h.quaternion.setFromUnitVectors(new V3(0,1,0),n);t.position.y=.99;t.rotation.y=rnd()*6;h.add(t);h.scale.setScalar(RSUN);sunE.group.add(h);
}

for(const d of PDATA){
  const P=planet(d);
  const e=add({name:d.name,cat:'Solar System',type:d.dwarf?'Dwarf planet':'Planet',radius:d.radius,group:P.root,facts:d.facts,desc:d.desc,P,el:EL[d.name],body:true,
    label:[Math.log10(d.radius)+1.3,d.dwarf?(EL[d.name][0]<5?13.2:14.4):(EL[d.name][0]<2?13:14)],pri:d.name==='Earth'?8:d.dwarf?3.8:EL[d.name][0]>4?7:6,view:Math.log10(d.radius*(d.rings?7:d.iceRings?5.6:4.2))});
  e.orbit=orbitLine(EL[d.name],d.col,d.dwarf?.24:.38);
  planets.push(e);
}

// Moons: name, parent, orbit radius(m), period(d), radius(m), texture type, colours, fact
const moons=[];
[['Moon','Earth',3.844e8,27.32,1.737e6,0,[[.28,.28,.29],[.62,.6,.57]],'Formed ~4.5 Gyr ago, likely after a giant impact. Humans first walked here in 1969.'],
 ['Phobos','Mars',9.376e6,.3189,1.13e4,0,[[.22,.19,.17],[.4,.35,.3]],'Spiralling inward; will break apart in roughly 50 million years.'],
 ['Deimos','Mars',2.346e7,1.263,6.2e3,0,[[.3,.26,.22],[.48,.42,.35]],'The smaller, smoother Martian moon.'],
 ['Io','Jupiter',4.217e8,1.769,1.8216e6,8,[[.9,.75,.25],[.8,.55,.2]],'The most volcanically active body known, with 400+ volcanoes.'],
 ['Europa','Jupiter',6.709e8,3.551,1.5608e6,7,[[.86,.83,.76],[.72,.66,.56],[.5,.25,.13]],'A global saltwater ocean lies beneath its cracked ice shell.'],
 ['Ganymede','Jupiter',1.0704e9,7.155,2.634e6,0,[[.32,.28,.25],[.7,.67,.62]],'Largest moon in the Solar System, bigger than Mercury.'],
 ['Callisto','Jupiter',1.8827e9,16.69,2.41e6,0,[[.2,.17,.14],[.45,.4,.35]],'One of the most heavily cratered surfaces known.'],
 ['Enceladus','Saturn',2.38e8,1.37,2.52e5,7,[[.95,.97,.98],[.86,.9,.94],[.5,.68,.8]],'Sprays water-ice plumes from a subsurface ocean.'],
 ['Rhea','Saturn',5.27e8,4.518,7.64e5,0,[[.55,.54,.52],[.82,.8,.77]],'Saturn’s second-largest moon.'],
 ['Titan','Saturn',1.2219e9,15.95,2.575e6,3,[[.66,.45,.17],[.86,.66,.3]],'Has a thick nitrogen atmosphere and lakes of liquid methane.'],
 ['Iapetus','Saturn',3.561e9,79.3,7.34e5,0,[[.14,.1,.07],[.82,.79,.72]],'Two-toned: one hemisphere dark, the other bright.'],
 ['Miranda','Uranus',1.299e8,1.413,2.36e5,7,[[.6,.6,.6],[.45,.45,.46],[.3,.3,.3]],'Home to Verona Rupes, a cliff about 20 km high.'],
 ['Titania','Uranus',4.359e8,8.706,7.88e5,0,[[.4,.37,.34],[.66,.62,.58]],'Largest moon of Uranus.'],
 ['Oberon','Uranus',5.835e8,13.46,7.61e5,0,[[.32,.28,.26],[.58,.52,.48]],'Outermost major Uranian moon.'],
 ['Triton','Neptune',3.548e8,-5.877,1.353e6,7,[[.82,.74,.72],[.68,.72,.74],[.55,.45,.43]],'Orbits backwards — probably a captured Kuiper belt object.'],
 ['Charon','Pluto',1.9596e7,6.387,6.06e5,0,[[.36,.33,.31],[.62,.6,.58]],'So large that Pluto and Charon orbit a point outside Pluto.']
].forEach(([name,pn,a,per,r,type,c,desc],i)=>{
  const parent=byName[pn];
  const P=planet({name,radius:r,type,c,seed:20+i,res:1024,bump:type===0?1.2:0,spin:per*24,tilt:0,atm:name==='Titan'?[[.95,.66,.25],.12,.9]:null});
  const e=add({name,cat:'Solar System',type:'Moon of '+pn,radius:r,group:P.root,P,body:true,parent,a,per,phase:rnd()*6.28,desc,
    facts:[['Radius',(r/1000).toLocaleString()+' km'],['Orbital radius',Math.round(a/1000).toLocaleString()+' km'],['Period',Math.abs(per).toFixed(2)+' days'+(per<0?' (retrograde)':'')]],
    label:[Math.log10(r)+1.2,Math.log10(a)+1.4],pri:name==='Moon'?5.5:3,view:Math.log10(r*4.5),minD:r*1.3});
  e.qt=new THREE.Quaternion().setFromAxisAngle(new V3(0,0,1),(name==='Moon'?5.1:parent.P.tilt.rotation.z/DEG)*DEG);
  const pts=[];for(let k=0;k<360;k++){const t=k*DEG;pts.push(new V3(Math.cos(t),0,-Math.sin(t)).multiplyScalar(a).applyQuaternion(e.qt));}
  e.orbitG=new THREE.Group();const l=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x7788aa,transparent:true,opacity:.22,depthWrite:false}));
  l.frustumCulled=false;e.orbitG.add(l);scene.add(e.orbitG);moons.push(e);
});

/* ---- system-wide: orbits, belts, Oort ---- */
add({name:'_orbits',hidden:true,group:orbitGroup,unit:AU,fade:[7.5,9,15.0,16.0]});

function beltRadius(kuiper){
  if(kuiper){const u=rnd();return u<.25?39.4+gauss()*.35:u<.9?42+rnd()*6+gauss():48+rnd()*18;}
  let a;do{a=2.1+rnd()*1.25+gauss()*.04;}while([2.5,2.82,2.95].some(g=>Math.abs(a-g)<.035&&rnd()<.92));return a;
}
function belt(name,kuiper,nPts,nRock,color){
  const g=new THREE.Group();
  const orb=()=>[beltRadius(kuiper),rnd()*6.2832,Math.abs(gauss())*(kuiper?.11:.07),rnd()*6.2832];
  const data=[];for(let i=0;i<nPts;i++)data.push(...orb());
  const pg=new THREE.BufferGeometry();
  pg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(nPts*3),3));
  pg.setAttribute('aO',new THREE.BufferAttribute(new Float32Array(data),4));
  const pm=shader(`${ORBVS} attribute vec4 aO;uniform float uDpr;varying float vS;
    void main(){vec4 mv=modelViewMatrix*vec4(orbit(aO),1.);gl_Position=projectionMatrix*mv;vS=fract(aO.y*91.7);gl_PointSize=(1.+vS*1.3)*uDpr;}`,
    `uniform vec3 uColor;varying float vS;void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(uColor*(.6+vS*.6),.6*uOpacity);}`,{uColor:{value:new V3(...color)}},ADD);
  const pts=new THREE.Points(pg,pm);pts.frustumCulled=false;g.add(pts);
  // instanced rocks (sizes exaggerated for visibility)
  const base=new THREE.IcosahedronGeometry(1,1),bp=base.attributes.position,v=new V3();
  for(let i=0;i<bp.count;i++){v.fromBufferAttribute(bp,i);const k=.75+.5*Math.abs(Math.sin(v.x*5.1+v.y*3.7+v.z*7.3));bp.setXYZ(i,v.x*k,v.y*k*.8,v.z*k);}
  base.computeVertexNormals();
  const ig=new THREE.InstancedBufferGeometry();ig.index=base.index;ig.attributes.position=base.attributes.position;ig.attributes.normal=base.attributes.normal;ig.instanceCount=nRock;
  const rd=[],rs=[];for(let i=0;i<nRock;i++){rd.push(...orb());rs.push((kuiper?.0025:.00018)*(.3+Math.pow(rnd(),4)*2.5),rnd()*6.28);}
  ig.setAttribute('aO',new THREE.InstancedBufferAttribute(new Float32Array(rd),4));
  ig.setAttribute('aS',new THREE.InstancedBufferAttribute(new Float32Array(rs),2));
  const rm=shader(`${ORBVS} attribute vec4 aO;attribute vec2 aS;uniform float uTime;varying vec3 vN,vW;
    void main(){
      float t=aS.y+uTime*.15*(fract(aS.y*7.)-.5);float c=cos(t),s=sin(t);mat3 R=mat3(c,0.,-s, 0.,1.,0., s,0.,c);mat3 Q=mat3(1.,0.,0., 0.,cos(aS.y),sin(aS.y), 0.,-sin(aS.y),cos(aS.y));
      vec3 o=orbit(aO);vec3 p=o+R*Q*position*aS.x;vN=R*Q*normal;vW=o;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    `uniform vec3 uColor;varying vec3 vN,vW;void main(){float l=max(dot(normalize(vN),-normalize(vW)),0.);gl_FragColor=vec4(uColor*(.06+l*.85),uOpacity);}`,
    {uColor:{value:new V3(...color)}},{depthWrite:true});
  const rocks=new THREE.Mesh(ig,rm);rocks.frustumCulled=false;g.add(rocks);
  return g;
}
add({name:'Asteroid Belt',cat:'Solar System',type:'Circumstellar belt',pos:new V3(2.7*AU,0,0),anchor:new V3(),radius:3*AU,view:12.05,minD:1e8,group:belt('ab',false,22000,7000,[.72,.62,.5]),unit:AU,fade:[6,6.1,13.6,14.6],label:[10.8,12.6],pri:4,
  facts:[['Location','2.1 – 3.3 AU'],['Total mass','≈3% of the Moon'],['Largest','Ceres, 940 km'],['Gaps','Kirkwood (Jupiter resonances)']],desc:'Millions of rocky bodies, typically separated by around a million kilometres. Rock sizes here are exaggerated so they can be seen.'});
add({name:'Kuiper Belt',cat:'Solar System',type:'Trans-Neptunian belt',pos:new V3(-44*AU,0,0),anchor:new V3(),radius:50*AU,view:13.1,minD:1e9,group:belt('kb',true,26000,2500,[.55,.66,.85]),unit:AU,fade:[6,6.1,14.6,15.5],label:[12.4,13.8],pri:4,
  facts:[['Location','30 – 50+ AU'],['Members','>100,000 bodies over 100 km'],['Notable','Pluto, Arrokoth, Makemake']],desc:'A broad disk of icy remnants from the Solar System’s formation, and the source of many short-period comets.'});
{
  const p=[],c=[],s=[];for(let i=0;i<14000;i++){const v=rv().multiplyScalar(2000+Math.pow(rnd(),.7)*60000);p.push(v.x,v.y,v.z);c.push(.55,.7,.9);s.push(1.2+rnd());}
  add({name:'Oort Cloud',cat:'Solar System',type:'Hypothesised comet reservoir',pos:new V3(0,0,30000*AU),anchor:new V3(),radius:50000*AU,view:16,minD:1e12,group:new THREE.Group().add(cloud(p,c,s,{fixed:1,alpha:.45})),unit:AU,fade:[14.3,15.2,16.6,17.4],label:[15,16.5],pri:4,
    facts:[['Extent','≈2,000 – 100,000 AU'],['Objects','possibly trillions'],['Status','inferred, not directly observed']],desc:'A vast spherical halo thought to supply long-period comets.'});
}

/* ---- spacecraft (magnified low-poly models for visibility) ---- */
const craft=[];
const mMetal=(col,em=0x111827,ei=.35)=>new THREE.MeshStandardMaterial({color:col,roughness:.4,metalness:.35,emissive:em,emissiveIntensity:ei});
function makeISS(){
  const g=new THREE.Group();
  const truss=new THREE.Mesh(new THREE.BoxGeometry(1.7,.08,.08),mMetal(0xd8dee9,0x334155,.5));
  const core=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.95,12),mMetal(0xf1f5f9,0x475569,.4));
  core.rotation.x=Math.PI/2;
  const node=new THREE.Mesh(new THREE.BoxGeometry(.22,.16,.28),mMetal(0xcbd5e1,0x334155,.4));
  const wingMat=new THREE.MeshStandardMaterial({color:0x2d5ca8,emissive:0x1b3a70,emissiveIntensity:.55,roughness:.25,metalness:.4,side:THREE.DoubleSide});
  for(const sx of [-.72,-.46,.46,.72])for(const sz of [-1,1]){
    const w=new THREE.Mesh(new THREE.BoxGeometry(.16,.012,.64),wingMat);w.position.set(sx,0,sz*.38);g.add(w);
  }
  const rad=new THREE.Mesh(new THREE.BoxGeometry(.12,.38,.015),mMetal(0xe2e8f0,0x64748b,.4));rad.position.set(.26,0,0);
  g.add(truss,core,node,rad,sprite('#5ce1ff',.7,.45));
  return g;
}
function makeJWST(){
  const g=new THREE.Group();
  const shShape=new THREE.Shape();shShape.moveTo(0,1.0);shShape.lineTo(.52,0);shShape.lineTo(0,-.82);shShape.lineTo(-.52,0);shShape.closePath();
  const shieldMat=new THREE.MeshStandardMaterial({color:0xc8bfd8,emissive:0x4b3d68,emissiveIntensity:.45,roughness:.3,metalness:.5,side:THREE.DoubleSide});
  for(let i=0;i<3;i++){const sh=new THREE.Mesh(new THREE.ShapeGeometry(shShape),shieldMat);sh.rotation.x=-Math.PI/2;sh.position.y=-.08-i*.045;sh.scale.setScalar(1-i*.03);g.add(sh);}
  const mirror=new THREE.Mesh(new THREE.CylinderGeometry(.38,.38,.05,6),new THREE.MeshStandardMaterial({color:0xf5c84c,emissive:0x8a6410,emissiveIntensity:.55,roughness:.18,metalness:.75}));
  mirror.rotation.z=Math.PI/2;mirror.position.set(-.05,.38,0);
  const sec=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.04,12),mMetal(0x222630));sec.rotation.z=Math.PI/2;sec.position.set(.48,.42,0);
  const stMat=mMetal(0x475569,0x1e293b,.4);
  [[0,.38,.34],[0,.38,-.34],[0,.02,0]].forEach(([x,y,z])=>{
    const a=new V3(x-.04,y,z),b=new V3(.48,.42,0),len=a.distanceTo(b);
    const bar=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,len,6),stMat);
    bar.position.copy(a).lerp(b,.5);bar.quaternion.setFromUnitVectors(new V3(0,1,0),b.clone().sub(a).normalize());g.add(bar);
  });
  g.add(mirror,sec,sprite('#ffd97d',.75,.45));
  return g;
}
function makeVoyager(){
  const g=new THREE.Group();
  const dish=new THREE.Mesh(new THREE.ConeGeometry(.42,.18,24,1,true),new THREE.MeshStandardMaterial({color:0xf8fafc,emissive:0x475569,emissiveIntensity:.4,roughness:.35,metalness:.2,side:THREE.DoubleSide}));
  dish.rotation.x=Math.PI;dish.position.y=.12;
  const bus=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.14,10),new THREE.MeshStandardMaterial({color:0xd4a43b,emissive:0x5e410d,emissiveIntensity:.45,roughness:.35,metalness:.65}));
  const boom=new THREE.Mesh(new THREE.CylinderGeometry(.01,.01,1.35,6),mMetal(0x94a3b8));boom.rotation.z=Math.PI/2;boom.position.set(.75,0,0);
  const rtg=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.48,8),mMetal(0x475569,0x1e293b,.45));rtg.rotation.z=-Math.PI/2.4;rtg.position.set(-.34,-.08,0);
  g.add(dish,bus,boom,rtg,sprite('#9fd2ff',.75,.5));
  return g;
}
const DAYS_2026=(Date.UTC(2026,0,1)-Date.UTC(2000,0,1,12))/864e5;
{
  // ISS orbiting Earth
  const issG=makeISS(),issR=1.8e5,issA=7.0e6,qt=new THREE.Quaternion().setFromAxisAngle(new V3(0,0,1),51.6*DEG);
  const iss=add({name:'ISS',cat:'Spacecraft',type:'Space station (LEO)',radius:issR,unit:issR,group:issG,craft:true,parent:byName.Earth,a:issA,per:.0645,phase:.9,qt,
    view:Math.log10(issR*4.5),minD:issR*1.6,label:[6,8.2],pri:4.6,
    facts:[['Orbit','≈408 km above Earth'],['Inclination','51.6°'],['Period','92.9 minutes'],['Inhabited since','November 2000'],['Note','Model magnified for visibility']],
    desc:'A modular orbital laboratory circling Earth about 15.5 times a day.'});
  const pts=[];for(let k=0;k<180;k++){const t=k*2*DEG;pts.push(new V3(Math.cos(t),0,-Math.sin(t)).multiplyScalar(issA).applyQuaternion(qt));}
  iss.orbitG=new THREE.Group();const l=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x44e0ff,transparent:true,opacity:.35,depthWrite:false}));
  l.frustumCulled=false;iss.orbitG.add(l);scene.add(iss.orbitG);craft.push(iss);

  // JWST at Sun–Earth L2
  const jwstR=3.5e5;
  const jwst=add({name:'JWST',cat:'Spacecraft',type:'Space telescope (Sun–Earth L2)',radius:jwstR,unit:jwstR,group:makeJWST(),craft:true,l2:true,
    view:Math.log10(jwstR*4.8),minD:jwstR*1.8,label:[6.5,10.6],pri:4.3,
    facts:[['Location','Sun–Earth L2 (≈1.5M km)'],['Primary mirror','6.5 m gold-coated Be'],['Launched','December 25, 2021'],['Note','Model magnified for visibility']],
    desc:'An infrared observatory shielded behind Earth’s shadow line at L2, imaging the earliest galaxies and exoplanet atmospheres.'});
  craft.push(jwst);

  // Voyager 1 & 2 on hyperbolic interstellar escape trajectories
  [['Voyager 1',258.5,12.0,169,3.57,'September 5, 1977','Farthest human-made object from Earth; crossed the heliopause into interstellar space in August 2012.'],
   ['Voyager 2',300.5,-58.8,142,3.23,'August 20, 1977','The only spacecraft to visit all four giant planets; entered interstellar space in November 2018.']
  ].forEach(([name,ra,dec,au2026,rate,launch,desc])=>{
    const dir=eq(ra,dec).normalize(),vR=8e5;
    const e=add({name,cat:'Spacecraft',type:'Interstellar probe',radius:vR,unit:vR,group:makeVoyager(),craft:true,dir,au2026,auRate:rate,
      view:Math.log10(vR*4.5),minD:vR*1.6,label:[6.5,15.8],pri:4.4,
      facts:[['Launched',launch],['Speed','≈'+rate.toFixed(2)+' AU/yr'],['Status','Active in interstellar space'],['Note','Model magnified for visibility']],desc});
    const trailG=new THREE.BufferGeometry().setFromPoints([new V3(),dir.clone().multiplyScalar(220)]);
    const trail=new THREE.Line(trailG,new THREE.LineBasicMaterial({color:0x60a5fa,transparent:true,opacity:.28,depthWrite:false}));
    trail.frustumCulled=false;orbitGroup.add(trail);e.orbit=trail;
    craft.push(e);
  });
}

/* ---- comets ---- */
const comets=[];
function tail(n,color,spread,curve){
  const g=new THREE.BufferGeometry(),a=[];for(let i=0;i<n;i++){const v=rv();a.push(v.x,v.y,v.z,rnd());}
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));g.setAttribute('aR',new THREE.Float32BufferAttribute(a,4));
  const m=shader(`attribute vec4 aR;uniform vec3 uDir,uVel;uniform float uLen,uSpread,uCurve,uTime,uH;varying float vA;
    void main(){
      float t=fract(aR.w+uTime*.08);
      vec3 p=(uDir*t+uVel*t*t*uCurve)*uLen+aR.xyz*uLen*uSpread*(.04+t);
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      float s=length(modelMatrix[0].xyz);
      gl_PointSize=clamp(uLen*(.008+t*.05)*s*uH/max(-mv.z,1e-6),1.5,48.);vA=pow(1.-t,1.6);
    }`,`uniform vec3 uColor;varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(uColor,(1.-d)*(1.-d)*vA*.3*uOpacity);}`,
    {uDir:{value:new V3(1,0,0)},uVel:{value:new V3()},uLen:{value:1},uSpread:{value:spread},uCurve:{value:curve},uColor:{value:new V3(...color)}},ADD);
  const p=new THREE.Points(g,m);p.frustumCulled=false;return p;
}
[['Halley','1P/Halley',[['Period','≈76 years'],['Next perihelion','2061'],['Nucleus','15 × 8 km']],'The most famous comet; recorded since at least 240 BC.'],
 ['Encke','2P/Encke',[['Period','3.3 years'],['Nucleus','≈4.8 km']],'Shortest period of any bright comet; parent of the Taurid meteors.'],
 ['Hale–Bopp','C/1995 O1',[['Period','≈2,500 years'],['Nucleus','≈60 km'],['Perihelion','1997']],'Visible to the naked eye for a record 18 months.'],
 ['NEOWISE','C/2020 F3',[['Period','≈6,800 years'],['Perihelion','July 2020']],'A spectacular long-period comet of 2020.']
].forEach(([key,full,facts,desc],i)=>{
  const g=new THREE.Group(),ion=tail(2600,[.35,.65,1],.035,0),dust=tail(3200,[1,.85,.6],.1,.45),coma=sprite('#bfefff',1,.9),
    nuc=new THREE.Mesh(new THREE.IcosahedronGeometry(1,3),new THREE.MeshStandardMaterial({color:0x554f4a,roughness:1}));
  nuc.scale.set(8e3,5e3,4e3);g.add(ion,dust,coma,nuc);
  // days of a recent/next perihelion (since J2000) fix the mean anomaly
  const peri=[-5074,8689,-1003,7489][i], el=EL[key].slice();el[3]=el[4]-el[6]*peri/36525;EL[key]=el;
  const e=add({name:key==='Halley'?'Halley’s Comet':'Comet '+key,cat:'Solar System',type:'Comet '+full,radius:8e3,view:10.6,minD:1e6,group:g,el,facts,desc:desc+' Tails point away from the Sun; coma and tails are enhanced for visibility.',label:[8,13.3],pri:3});
  e.comet={ion,dust,coma};e.orbit=orbitLine(el,0x4fa8b8,.18);comets.push(e);
});

/* ================= SKY BACKDROP ================= */
const pickClass=()=>{let u=rnd();for(const c of CLASSES){if((u-=c[1])<0)return c;}return CLASSES[6];};
const hex=c=>'#'+new THREE.Color().setRGB(c[0],c[1],c[2],THREE.SRGBColorSpace).getHexString();
const sky=new THREE.Group();scene.add(sky);
{
  const p=[],c=[],s=[],p2=[],c2=[],s2=[];
  for(let i=0;i<7000;i++){const v=rv();if(i>3500){const y=v.dot(NGP);v.addScaledVector(NGP,-y*.82).normalize();}
    v.multiplyScalar(2000);p.push(v.x,v.y,v.z);const k=pickClass();const b=.35+Math.pow(rnd(),3)*.75;c.push(k[2][0]*b,k[2][1]*b,k[2][2]*b);s.push(.9+Math.pow(rnd(),6)*3);}
  const t=GC_DIR.clone().cross(NGP);
  for(let i=0;i<2600;i++){const l=rnd()<.45?gauss()*.7:rnd()*6.283,b=gauss()*.09*(1+Math.exp(-l*l*2));
    const v=GC_DIR.clone().multiplyScalar(Math.cos(l)).addScaledVector(t,Math.sin(l)).addScaledVector(NGP,b).normalize().multiplyScalar(2100);
    p2.push(v.x,v.y,v.z);const w=.5+rnd()*.5;c2.push(.55*w,.52*w,.62*w);s2.push(14+rnd()*30);}
  const band=cloud(p2,c2,s2,{fixed:1,max:44,alpha:.075}),st=cloud(p,c,s,{fixed:1,max:6});
  band.renderOrder=st.renderOrder=-10;sky.add(band,st);
}

/* ================= STELLAR NEIGHBOURHOOD ================= */
{
  const p=[],c=[],s=[],meta=[];
  for(let i=0;i<14000;i++){
    const k=pickClass(),r=i<3000?4+Math.pow(rnd(),.6)*120:Math.pow(rnd(),.55)*2200+20;
    const v=rv();const h=v.dot(NGP);v.addScaledVector(NGP,-h*.65).multiplyScalar(r/v.length());
    p.push(v.x,v.y,v.z);c.push(...k[2]);s.push(k[7]*(.7+rnd()*.6));meta.push(k);
  }
  const g=new THREE.Group().add(cloud(p,c,s,{fixed:1,max:8}));
  const e=add({name:'_field',hidden:true,group:g,unit:LY,fade:[15.2,16.6,20,20.9]});
  clouds.push({e,pos:p,pick(i){
    const k=meta[i],j=.75+((i*7919)%100)/200,id='HIP '+(10000+i*7%99999);
    return {name:id,type:`${k[0]}-type star`,kind:'star',radius:k[5]*j*RSUN,color:hex(k[2]),facts:[['Spectral class',k[0]],['Temperature',k[3]],['Mass','≈'+(k[4]*j).toFixed(2)+' M☉'],['Radius','≈'+(k[5]*j).toFixed(2)+' R☉'],['Luminosity','≈'+(+(k[6]*j*j).toPrecision(2)).toLocaleString()+' L☉']],
      desc:'A simulated field star with statistically plausible properties for its spectral class (not a real catalogue object).'};
  }});
}
// named stars: name, ra, dec, ly, class, radius, colour, temp, note
[['Proxima Centauri',217.43,-62.68,4.246,'M5.5 V',.154,'#ff7a4a','3,040 K','Nearest star to the Sun; hosts at least one planet in the habitable zone.'],
 ['Barnard’s Star',269.45,4.69,5.96,'M4 V',.19,'#ff8450','3,130 K','Has the largest proper motion of any star.'],
 ['Epsilon Eridani',53.23,-9.46,10.5,'K2 V',.74,'#ffbe77','5,080 K','A young Sun-like neighbour with a debris disk.'],
 ['Tau Ceti',26.02,-15.94,11.9,'G8 V',.79,'#ffdf9c','5,340 K','A nearby Sun-like star with candidate planets.'],
 ['Vega',279.23,38.78,25,'A0 V',2.4,'#cdd9ff','9,600 K','Spins so fast that it bulges at its equator.'],
 ['Arcturus',213.92,19.18,36.7,'K1.5 III',25,'#ffb45e','4,290 K','An orange giant, the brightest star in the northern celestial hemisphere.'],
 ['TRAPPIST-1',346.62,-5.04,40.7,'M8 V',.12,'#ff5e38','2,570 K','Seven Earth-sized planets orbit this ultracool dwarf.'],
 ['Aldebaran',68.98,16.51,65,'K5 III',45,'#ffa050','3,900 K','The eye of Taurus.'],
 ['Polaris',37.95,89.26,433,'F7 Ib',37,'#fff1d6','6,000 K','The current North Star, a Cepheid variable.'],
 ['Antares',247.35,-26.43,550,'M1.5 Iab',680,'#ff6a3a','3,660 K','A red supergiant at the heart of Scorpius.'],
 ['Betelgeuse',88.79,7.41,550,'M1 Ia',760,'#ff7038','3,600 K','A red supergiant expected to explode as a supernova within ~100,000 years.'],
 ['Rigel',78.63,-8.2,860,'B8 Ia',78,'#b4c8ff','12,100 K','A blue supergiant over 100,000 times as luminous as the Sun.'],
 ['Deneb',310.36,45.28,2600,'A2 Ia',203,'#dbe4ff','8,500 K','One of the most distant stars easily visible to the naked eye.']
].forEach(([name,ra,dec,ly,cls,r,col,temp,desc])=>{
  add({name,cat:'Stars',type:cls+' star',pos:eq(ra,dec).multiplyScalar(ly*LY),radius:r*RSUN,group:starBody(r*RSUN,col,{glow:.008}),view:Math.log10(r*RSUN*6),minD:r*RSUN*1.5,desc,
    facts:[['Distance',ly.toLocaleString()+' ly'],['Spectral class',cls],['Temperature',temp],['Radius',r+' R☉']],label:[15.8,ly<15?18.3:ly<100?19.2:20],pri:ly<15?4:3.5});
});
const binaries=[];
function binary(name,ra,dec,ly,sep,per,A,B,desc){
  const g=new THREE.Group(),a=starBody(A[0]*RSUN,A[1],{glow:.012}),b=starBody(B[0]*RSUN,B[1],{glow:.008});g.add(a,b);
  const tot=A[2]+B[2],ra1=sep*AU*B[2]/tot,rb=sep*AU*A[2]/tot;
  [ra1,rb].forEach((r,i)=>{const pts=[];for(let k=0;k<200;k++){const t=k/200*6.2832;pts.push(new V3(Math.cos(t)*r,0,Math.sin(t)*r));}
    g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:i?0x886655:0x6677aa,transparent:true,opacity:.35,depthWrite:false})));});
  binaries.push({a,b,ra:ra1,rb,per:per*365.25});
  add({name,cat:'Stars',type:'Binary star system',pos:eq(ra,dec).multiplyScalar(ly*LY),radius:sep*AU*.6,group:g,view:Math.log10(sep*AU*1.8),minD:A[0]*RSUN*2,desc,
    facts:[['Distance',ly+' ly'],['Separation','≈'+sep+' AU'],['Period',per.toLocaleString()+' yr'],['Primary',A[2]+' M☉ · '+A[0]+' R☉'],['Secondary',B[2]+' M☉ · '+B[0]+' R☉']],label:[13,ly<50?19:20],pri:4.5});
}
binary('Alpha Centauri',219.9,-60.83,4.37,23,79.9,[1.22,'#ffe3a8',1.1],[.86,'#ffbd73',.91],'The closest star system: two Sun-like stars orbiting each other, with Proxima far out.');
binary('Sirius',101.29,-16.72,8.6,20,50.1,[1.71,'#cbd8ff',2.06],[.0084,'#e8f0ff',1.02],'Brightest star in the night sky, paired with Sirius B, a white dwarf the size of Earth.');
binary('Albireo',292.68,27.96,430,400,100000,[16,'#ffb660',5],[3,'#a9c2ff',3.2],'A celebrated gold-and-blue pair (possibly only an optical double).');

/* ---- nebulae (ray-marched volumes) ---- */
function nebula(kind){
  const m=shader(`varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `${NOISE} uniform vec3 uCam;uniform float uSteps;varying vec3 vP;
  float pillar(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r*(1.-.45*h+.5*smoothstep(.85,1.,h));}
  void main(){
    vec3 rd=normalize(vP-uCam);float b=dot(uCam,rd),c=dot(uCam,uCam)-1.;float h=b*b-c;if(h<0.)discard;h=sqrt(h);
    float t0=max(-b-h,0.),t1=-b+h;float st=(t1-t0)/uSteps;
    float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec3 col=vec3(0.);float T=1.;float t=t0+st*j;
    for(int i=0;i<64;i++){
      if(float(i)>=uSteps)break;
      vec3 p=uCam+rd*t;float r=length(p);vec3 em=vec3(0.);float ab=0.;
      float edge=smoothstep(1.,.55,r);
      #if KIND==0
        vec3 w=vec3(fbm(p*2.),fbm(p*2.+5.),fbm(p*2.+9.))-.48;vec3 q=p+w*1.3;
        float f=fbm(q*3.5);float d=smoothstep(.42,.72,f)*edge*smoothstep(1.,.2,length(q*vec3(1.,1.4,1.)));
        float core=exp(-dot(p,p)*14.);
        vec3 tint=mix(vec3(1.,.22,.38),vec3(.32,.45,1.),smoothstep(.42,.6,fbm(q*2.+3.)));
        tint=mix(tint,vec3(.6,1.,.85),exp(-dot(p,p)*7.));
        em=tint*(d*2.8)+vec3(1.,.9,.8)*core*d*7.;
        ab=smoothstep(.55,.75,fbm(q*4.+21.))*edge*5.+smoothstep(.07,0.,abs(fbm(q*6.+7.)-.5))*edge*4.;
        em*=.6+.8*fbm(q*11.);em+=vec3(1.,.85,.75)*pow(noise(p*34.),12.)*d*18.;
      #elif KIND==1
        vec3 q=p+(vec3(fbm(p*5.),fbm(p*5.+4.),fbm(p*5.+8.))-.48)*.42;
        float s=pillar(q,vec3(-.45,-.8,0.),vec3(-.2,.55,.05),.2);
        s=min(s,pillar(q,vec3(.05,-.8,.1),vec3(.14,.2,0.),.14));
        s=min(s,pillar(q,vec3(.46,-.8,-.05),vec3(.4,-.05,0.),.11));
        s=min(s,q.y+.72);
        float dust=smoothstep(.04,-.04,s)*edge;
        float rim=exp(-abs(s)*28.)*smoothstep(-.6,.5,q.y)*edge;
        float bg=smoothstep(.35,.75,fbm(p*3.+2.))*edge;
        em=mix(vec3(.05,.5,.55),vec3(.85,.6,.2),smoothstep(.3,-.5,p.y+fbm(p*4.)-.5))*bg*1.3*(1.-dust)+vec3(1.,.78,.45)*rim*2.6+vec3(.16,.07,.03)*dust*2.;
        ab=dust*22.;em*=.7+.6*fbm(q*14.);em+=vec3(1.,.75,.55)*pow(noise(p*30.),14.)*rim*25.;
      #elif KIND==2
        float f=fbm(p*6.+fbm(p*3.)*2.);float shell=exp(-pow((length(p*vec3(1.,1.3,1.15))-.58)*4.,2.));
        float fil=smoothstep(.07,.0,abs(f-.48));
        em=(vec3(1.,.4,.18)*fil*4.+vec3(.2,.6,.5)*fil*f)*shell+vec3(.25,.4,1.)*exp(-r*r*7.)*fbm(p*8.)*2.;
      #else
        vec3 q=p*vec3(1.,1.25,1.);float rr=length(q)+(fbm(p*7.)-.48)*.2;
        float shell=exp(-pow((rr-.55)*7.,2.))*(.5+fbm(p*9.));
        em=mix(vec3(.2,.9,.8),vec3(1.,.3,.15),smoothstep(.5,.66,rr))*shell*2.6+vec3(.2,.3,.6)*smoothstep(.55,.2,rr)*.3;
      #endif
      col+=T*em*st;T*=exp(-ab*st);if(T<.03)break;t+=st;
    }
    col=col/(1.+col*.35);
    gl_FragColor=vec4(col*uOpacity,(1.-T)*uOpacity);
  }`,{uCam:{value:new V3()}},{side:THREE.BackSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor});
  m.defines={KIND:kind};
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1.02,32,24),m);mesh.userData.local=true;mesh.frustumCulled=false;mesh.renderOrder=1;return mesh;
}
const localShaders=[];
[['Orion Nebula','M42 · emission nebula',83.82,-5.39,1344,12,0,[['Distance','1,344 ly'],['Diameter','≈24 ly'],['Mass','≈2,000 M☉'],['Young stars','≈2,800']],'The nearest massive star-forming region, lit by the hot Trapezium stars.'],
 ['Pillars of Creation','Eagle Nebula (M16)',274.7,-13.81,5700,3.5,1,[['Distance','≈5,700 ly'],['Tallest pillar','≈4 ly'],['Imaged','Hubble 1995, JWST 2022']],'Columns of cold gas and dust being eroded by ultraviolet light while new stars form inside.'],
 ['Crab Nebula','M1 · supernova remnant',83.63,22.01,6500,5.5,2,[['Distance','≈6,500 ly'],['Supernova seen','1054 AD'],['Expansion','≈1,500 km/s']],'Debris of a stellar explosion recorded by Chinese astronomers. A pulsar spins at its centre.'],
 ['Ring Nebula','M57 · planetary nebula',283.4,33.03,2300,.8,3,[['Distance','≈2,300 ly'],['Diameter','≈1.3 ly']],'The glowing outer layers shed by a dying Sun-like star.']
].forEach(([name,type,ra,dec,ly,r,kind,facts,desc])=>{
  const g=new THREE.Group(),mesh=nebula(kind);g.add(mesh);
  const st=[],c=[],s=[];for(let i=0;i<(kind<2?120:30);i++){const v=rv().multiplyScalar(Math.pow(rnd(),.8)*.8);st.push(v.x,v.y,v.z);c.push(.8,.87,1);s.push(1.5+Math.pow(rnd(),4)*5);}
  const cl=cloud(st,c,s,{fixed:1,max:8});cl.renderOrder=2;g.add(cl);
  const pos=eq(ra,dec).multiplyScalar(ly*LY);
  // orient the volume so its front faces Earth
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new V3(),pos,new V3(0,1,0)));
  const e=add({name,face:new V3(0,0,1).applyQuaternion(g.quaternion),cat:'Nebulae & Exotics',type,pos,radius:r*LY,unit:r*LY,group:g,view:Math.log10(r*LY*2.6),minD:r*LY*.15,facts,desc,label:[16.3,20.8],pri:4.2});
  localShaders.push({mesh,e});
});

/* ---- neutron star & pulsar ---- */
function compact(beams){
  const g=new THREE.Group(),spin=new THREE.Group(),axis=new THREE.Group();g.add(spin);spin.add(axis);axis.rotation.z=.5;
  const body=new THREE.Mesh(sphereLo,starMat('#9fc4ff',.2));axis.add(body);
  for(let k=0;k<12;k++)for(const L of [3,6]){
    const pts=[];for(let i=0;i<=80;i++){const th=i/80*Math.PI,r=L*Math.sin(th)**2,ph=k/12*6.2832;pts.push(new V3(r*Math.sin(th)*Math.cos(ph),r*Math.cos(th),r*Math.sin(th)*Math.sin(ph)));}
    axis.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x5588ff,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending})));
  }
  if(beams)for(const s of [1,-1]){
    const geo=new THREE.ConeGeometry(2.4,30,48,16,true);geo.translate(0,-15,0);
    const b=new THREE.Mesh(geo,shader(`varying vec2 vU;varying vec3 vN,vV;void main(){vU=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    `${NOISE} varying vec2 vU;varying vec3 vN,vV;void main(){float f=pow(abs(dot(normalize(vN),normalize(vV))),2.8);float n=fbm(vec3(sin(vU.x*6.2832)*3.,cos(vU.x*6.2832)*3.,vU.y*9.+uTime*4.));gl_FragColor=vec4(.45,.7,1.,f*pow(vU.y,1.7)*(.4+n)*uOpacity);}`,{},{...ADD,side:THREE.DoubleSide}));
    if(s<0)b.rotation.z=Math.PI;axis.add(b);
  }
  g.add(sprite('#8fbaff',9,.8));
  g.userData.spin=spin;return g;
}
const spinners=[];
function exotic(name,type,pos,beams,facts,desc,rate){
  const R=1e7,g=compact(beams);spinners.push({o:g.userData.spin,rate});
  add({name,cat:'Nebulae & Exotics',type,pos,radius:R,unit:R,group:g,view:Math.log10(R*(beams?45:16)),minD:R*2,facts,desc,label:[8,beams?16.5:20],pri:4});
}
exotic('Crab Pulsar','Pulsar (spinning neutron star)',byName['Crab Nebula'].pos.clone(),true,[['Rotation','30 times per second'],['Radius','≈10 km'],['Mass','≈1.4 M☉'],['Magnetic field','≈4×10⁸ T']],'A lighthouse of radiation. Spin is slowed and size magnified ~1000× here for visibility.',2.4);
exotic('RX J1856.5−3754','Isolated neutron star',eq(284.15,-37.9).multiplyScalar(400*LY),false,[['Distance','≈400 ly'],['Radius','≈12 km'],['Density','≈4×10¹⁷ kg/m³'],['Surface','≈700,000 K']],'A teaspoon of its matter would weigh billions of tonnes. Magnified for visibility.',.5);

/* ---- black holes with geodesic ray-tracing ---- */
function blackHole(){
  const m=shader(`varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `${NOISE} uniform vec3 uCam;uniform float uBhSteps;varying vec3 vP;
  float dn(float rr,float a){return fbm(vec3(cos(a)*3.2,sin(a)*3.2,rr*3.7))*.65+fbm(vec3(cos(a)*7.,sin(a)*7.,rr*5.))*.35;}
  vec3 stars(vec3 d){
    vec3 c=vec3(0.);
    for(int k=0;k<2;k++){float s=k==0?90.:220.;vec3 p=d*s,i=floor(p),f=fract(p)-.5;
      float h=fract(sin(dot(i,vec3(12.9898,78.233,37.719)))*43758.5453);
      if(h>.955)c+=mix(vec3(1.,.8,.6),vec3(.7,.8,1.),fract(h*91.))*smoothstep(.3,.0,length(f))*(h-.955)*22.*(1.-smoothstep(.3,1.,length(fwidth(p))));}
    c+=vec3(.16,.11,.17)*pow(fbm(d*4.),3.)*2.*exp(-d.y*d.y*9.);
    return c;
  }
  void main(){
    const float R=30.;
    vec3 rd=normalize(vP-uCam);vec3 p=uCam;
    float b0=dot(p,rd),h0=b0*b0-dot(p,p)+R*R;if(h0<0.)discard;p+=rd*max(-b0-sqrt(h0),0.);
    vec3 v=rd;vec3 hv=cross(p,v);float h2=dot(hv,hv);
    vec3 col=vec3(0.);float a=0.;bool hole=false;
    float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    p+=v*j*.1;
    float sMul=clamp(300./uBhSteps,1.,2.6);
    for(int i=0;i<300;i++){
      if(float(i)>=uBhSteps)break;
      float r=length(p);
      if(r<1.02){hole=true;break;}
      if(r>R+.5&&dot(p,v)>0.)break;
      float dt=clamp(.075*(r-.75),.022,1.8)*(.55+.45*smoothstep(0.,1.2,abs(r-1.5)))*sMul;
      vec3 acc=-1.5*h2*p/pow(r,5.);
      v+=acc*dt;vec3 np=p+v*dt;
      if(np.y*p.y<0.){
        vec3 q=mix(p,np,p.y/(p.y-np.y));float rr=length(q.xz);
        if(rr>2.3&&rr<13.){
          float ang=atan(q.z,q.x);float om=3.2/pow(rr,1.5);float k=fract(uTime/24.);ang+=uTime*.12;
          float n=mix(dn(rr,ang+om*(k-.5)*24.),dn(rr+.37,ang+om*(fract(k+.5)-.5)*24.),abs(1.-2.*k));
          float dens=smoothstep(2.3,3.1,rr)*smoothstep(13.,6.5,rr)*(.25+1.5*smoothstep(.3,.7,n))*(.85+.15*sin(rr*11.+n*6.));
          float T=pow(3./rr,1.25);
          vec3 dc=mix(vec3(.75,.22,.04),vec3(1.,.66,.28),smoothstep(.15,.55,T));dc=mix(dc,vec3(1.,.95,.86),smoothstep(.55,1.,T));
          vec3 tang=normalize(vec3(q.z,0.,-q.x));
          float beta=clamp(sqrt(.5/(rr-1.)),0.,.6);
          float dop=pow(sqrt(1.-beta*beta)/(1.-beta*dot(tang,-normalize(v))),2.);
          float al=clamp(dens*.85,0.,1.);
          col+=(1.-a)*dc*(.5+2.1*T)*dop*dens;a+=(1.-a)*al;
          if(a>.99)break;
        }
      }
      p=np;
    }
    float bimp=sqrt(h2);float w=1.-smoothstep(R*.35,R*.8,bimp);
    col=col/(1.+col*.28);
    if(!hole){col+=(1.-a)*stars(normalize(v))*w;}
    float alpha=hole?1.:max(a,w*.97);
    gl_FragColor=vec4(col*uOpacity,alpha*uOpacity);
  }`,{uCam:{value:new V3()}},{side:THREE.BackSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor});
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(30,48,32),m);mesh.frustumCulled=false;mesh.renderOrder=4;return mesh;
}
function bhEntity(name,type,pos,rs,facts,desc,label,pri){
  const g=new THREE.Group(),mesh=blackHole();g.add(mesh);g.rotation.set(.12,0,-.08);
  const e=add({name,face:new V3(0,.1,1).applyQuaternion(g.quaternion).normalize(),cat:'Nebulae & Exotics',type,pos,radius:rs,unit:rs,group:g,view:Math.log10(rs*27),minD:rs*5,facts,desc,label,pri,fade:[0,1,Math.log10(rs)+3.2,Math.log10(rs)+4]});
  localShaders.push({mesh,e});
}
const gcPos=GC_DIR.clone().multiplyScalar(26670*LY);
bhEntity('Sagittarius A* (Gargantua view)','Supermassive black hole',gcPos,1.27e10,[['Distance','26,670 ly'],['Mass','4.3 million M☉'],['Schwarzschild radius','≈12.7 million km'],['First image','EHT, 2022']],'The Milky Way’s central black hole, drawn Gargantua-style with a bright disk. Light paths are ray-traced through curved spacetime: the arc over the top is the far side of the disk.',[9,21],6);
bhEntity('Cygnus X-1','Stellar-mass black hole',eq(299.59,35.2).multiplyScalar(7200*LY),6.3e4,[['Distance','≈7,200 ly'],['Mass','≈21 M☉'],['Companion','blue supergiant']],'The first widely accepted black hole. Shown at true horizon scale.',[5,20.5],3);
byName['Cygnus X-1'].view=6.3;byName['Cygnus X-1'].minD=1e6;

/* ================= GALAXIES ================= */
function makeGalaxy({type='spiral',n=30000,arms=2,wind=2.6,bar=0,tint=[1,1,1],flat=.6}={}){
  const p=[],c=[],s=[],dp=[],dc=[],ds=[];
  const put=(x,y,z,col,sz)=>{p.push(x,y,z);c.push(col[0]*tint[0],col[1]*tint[1],col[2]*tint[2]);s.push(sz);};
  const dust=(x,y,z,sz)=>{dp.push(x,y,z);const k=.6+rnd()*.6;dc.push(.07*k,.04*k,.025*k);ds.push(sz);};
  if(type==='spiral'){
    const r0=bar?bar:6;
    for(let i=0;i<n;i++){
      const u=rnd();
      if(u<.14){const r=Math.abs(gauss())*4.2;const v=rv().multiplyScalar(r);put(v.x,v.y*.65,v.z,[1,.82,.55],.28+rnd()*.3);}
      else if(u<.24&&bar){const x=gauss()*bar*.55;put(x,gauss()*1,gauss()*bar*.17,[1,.78,.52],.3+rnd()*.3);}
      else if(u<.8){
        const r=r0+Math.pow(rnd(),1.1)*(48-r0),k=(rnd()*arms)|0,off=gauss();
        const th=k*6.2832/arms+Math.log(r/r0)*wind+off*(.12+1.5/r);
        const near=Math.abs(off)<.6,q=rnd();
        const col=q<.018&&near?[1,.35,.55]:q<.55&&near?[.62,.74,1]:[.95,.88,.78];
        put(Math.cos(th)*r,gauss()*.7,Math.sin(th)*r,col,q<.018?.95:.2+Math.pow(rnd(),4)*.7);
      } else {const r=-Math.log(rnd()+1e-6)*13;if(r>55)continue;const th=rnd()*6.2832;put(Math.cos(th)*r,gauss()*(.8+2*Math.exp(-r/10)),Math.sin(th)*r,r<14?[1,.82,.6]:[.75,.78,.9],.2+rnd()*.25);}
    }
    for(let i=0;i<n*.14;i++){
      const r=r0+Math.pow(rnd(),1.2)*(40-r0),k=(rnd()*arms)|0;
      const th=k*6.2832/arms+Math.log(r/r0)*wind-.17+gauss()*.07+Math.sin(r*.9+k)*.05;
      dust(Math.cos(th)*r,gauss()*.2,Math.sin(th)*r,.6+rnd()*1.6);
    }
    if(bar)for(let i=0;i<n*.008;i++){const side=rnd()<.5?1:-1,x=rnd()*bar;dust(side*x,gauss()*.3,side*(1.6-x*.06)+gauss()*.4,1+rnd()*1.5);}
    for(let i=0;i<150;i++){const v=rv().multiplyScalar(8+Math.pow(rnd(),2)*55);put(v.x,v.y,v.z,[1,.85,.65],.6);} // globular clusters
  } else if(type==='elliptical'){
    for(let i=0;i<n;i++){const v=rv().multiplyScalar(Math.pow(rnd(),2.1)*50+Math.abs(gauss()));put(v.x,v.y*flat,v.z*.85,[1,.8+rnd()*.1,.55+rnd()*.12],.25+rnd()*.45);}
  } else {
    const cl=[];for(let i=0;i<14;i++)cl.push([gauss()*16,gauss()*5,gauss()*11,2+rnd()*7]);
    for(let i=0;i<n;i++){
      if(rnd()<.35){put(gauss()*18,gauss()*5,gauss()*9,[.9,.85,.8],.25+rnd()*.3);continue;}
      const k=cl[(rnd()*cl.length)|0];const q=rnd();
      put(k[0]+gauss()*k[3],k[1]+gauss()*k[3]*.5,k[2]+gauss()*k[3],q<.05?[1,.35,.6]:q<.6?[.6,.75,1]:[.95,.9,.85],.25+rnd()*.5);
    }
    for(let i=0;i<300;i++){const k=cl[(rnd()*5)|0];dust(k[0]+gauss()*5,gauss()*2,k[2]+gauss()*3,1.5+rnd()*2);}
  }
  const g=new THREE.Group();
  const st=cloud(p,c,s,{max:14,alpha:type==='elliptical'?.45:.75});st.renderOrder=1;g.add(st);
  if(dp.length){const d=cloud(dp,dc,ds,{max:48,dark:true,alpha:.55});d.renderOrder=2;g.add(d);}
  const core=sprite(type==='irregular'?'#8aa0ff':'#ffd59a',type==='elliptical'?40:type==='irregular'?30:18,type==='spiral'?.75:.45);core.renderOrder=3;g.add(core);
  return g;
}
function galaxy(name,type,pos,radiusLy,quat,opts,facts,desc,label,pri){
  const R=radiusLy*LY,g=makeGalaxy(opts),unit=R/50,lr=Math.log10(R);
  g.quaternion.copy(quat);
  return add({name,face:new V3(0,.8,.6).applyQuaternion(quat),cat:'Galaxies & Clusters',type,pos,radius:R,unit,group:g,view:Math.log10(R*2.7),minD:R*.02,facts,desc,label,pri,fade:[lr-2.6,lr-1.2,23.7,24.5]});
}
const rq=(x,y,z)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const mw=galaxy('Milky Way','Barred spiral galaxy (SBbc)',gcPos.clone(),52000,GALQ,{n:110000,arms:4,wind:2.7,bar:13},[['Diameter','≈100,000 ly'],['Stars','100–400 billion'],['Total mass','≈10¹² M☉'],['Sun’s distance','26,670 ly from centre'],['One galactic year','≈230 million yr']],'Our home galaxy. The green marker shows the Solar System, in the Orion Arm.',[20.5,23.9],7.5);
mw.fade=[18.4,19.9,23.7,24.5];mw.minD=1e16;mw.view=21.15;
const sunMark=add({name:'Solar System ◂ You are here',cat:'Galaxies & Clusters',type:'Our location',radius:100*AU,view:13.2,label:[17.4,22.3],pri:10,here:true,
  facts:[['Galactic radius','26,670 ly'],['Orbital speed','≈230 km/s'],['Arm','Orion (Local) Arm']],desc:'Everything humanity has ever visited is far smaller than this marker.'});
const at=(ra,dec,mly)=>eq(ra,dec).multiplyScalar(mly*1e6*LY);
galaxy('Andromeda (M31)','Spiral galaxy',at(10.68,41.27,2.54),76000,rq(.5,.3,.9),{n:60000,arms:2,wind:3.6,bar:7},[['Distance','2.54 million ly'],['Diameter','≈152,000 ly'],['Stars','≈1 trillion'],['Approach speed','≈110 km/s']],'Largest member of the Local Group. It may merge with the Milky Way several billion years from now.',[21,24],7);
galaxy('Triangulum (M33)','Spiral galaxy',at(23.46,30.66,2.73),30000,rq(.9,0,-.4),{n:22000,arms:3,wind:1.8,tint:[.9,.97,1.1]},[['Distance','2.73 million ly'],['Diameter','≈60,000 ly'],['Stars','≈40 billion']],'Third-largest member of the Local Group, rich in star formation.',[21.5,23.5],6);
galaxy('Large Magellanic Cloud','Irregular (barred) galaxy',at(80.9,-69.76,.163),16000,rq(.6,.4,0),{type:'irregular',n:14000},[['Distance','163,000 ly'],['Diameter','≈32,000 ly'],['Home of','Tarantula Nebula, SN 1987A']],'The Milky Way’s largest satellite galaxy.',[20.5,23],5.5);
galaxy('Small Magellanic Cloud','Irregular dwarf galaxy',at(13.19,-72.83,.2),9500,rq(1,.2,.5),{type:'irregular',n:7000},[['Distance','≈200,000 ly'],['Diameter','≈19,000 ly']],'A gas-rich dwarf companion of the Milky Way.',[20.5,23],5);
galaxy('M32','Compact elliptical galaxy',at(10.67,40.87,2.49),3500,rq(0,0,0),{type:'elliptical',n:3000,flat:.8},[['Distance','2.49 million ly']],'A dense little satellite of Andromeda.',[20,22],3);
galaxy('M110','Dwarf elliptical galaxy',at(10.09,41.69,2.69),8500,rq(0,.5,.6),{type:'elliptical',n:4000,flat:.55},[['Distance','2.69 million ly']],'Another satellite of Andromeda.',[20.6,22.3],3);
[['Sagittarius Dwarf',283.8,-30.5,.07,5000,'elliptical'],['Sculptor Dwarf',15.04,-33.7,.29,1500,'elliptical'],['Fornax Dwarf',40,-34.45,.46,3000,'elliptical'],['Leo I',152.1,12.3,.82,1200,'elliptical'],['NGC 6822',296.2,-14.8,1.6,3500,'irregular'],['IC 1613',16.2,2.1,2.4,5000,'irregular'],['Wolf–Lundmark–Melotte',.49,-15.46,3.0,4000,'irregular']]
.forEach(([n,ra,dec,m,r,t])=>galaxy(n,t==='irregular'?'Dwarf irregular galaxy':'Dwarf galaxy',at(ra,dec,m),r,rq(rnd(),rnd(),rnd()),{type:t,n:1600},[['Distance',m+' million ly'],['Group','Local Group']],'One of dozens of small galaxies in the Local Group.',[21,23],2));
galaxy('Centaurus A','Elliptical galaxy with dust lane',at(201.37,-43.02,12),48000,rq(.3,0,.6),{type:'elliptical',n:18000,flat:.85},[['Distance','≈12 million ly'],['Core','active black hole with jets']],'A merger remnant and one of the nearest radio galaxies.',[22,23.8],4);
{ // dust lane across Centaurus A
  const e=byName['Centaurus A'],p=[],c=[],s=[];for(let i=0;i<900;i++){const a=rnd()*6.28,r=6+rnd()*16;p.push(Math.cos(a)*r,gauss()*1.1,Math.sin(a)*r);c.push(.06,.035,.02);s.push(2+rnd()*3);}
  const d=cloud(p,c,s,{max:48,dark:true,alpha:.7});d.renderOrder=4;e.group.add(d);
}
galaxy('M81 (Bode’s Galaxy)','Grand-design spiral',at(148.89,69.07,11.8),45000,rq(.7,.8,.2),{n:16000,arms:2,wind:3},[['Distance','11.8 million ly']],'A textbook grand-design spiral.',[22,23.7],3.5);
galaxy('Sombrero (M104)','Spiral galaxy, huge bulge',at(189.998,-11.62,31),25000,rq(.1,0,.12),{n:18000,arms:6,wind:5},[['Distance','≈31 million ly']],'Seen nearly edge-on, with a prominent dust ring.',[22.4,24],3.5);

/* ---- galaxy impostor clouds (clusters, filaments) ---- */
function impostors(list){ // [x,y,z,size,type,angle,axis,r,g,b]
  const n=list.length,g=new THREE.BufferGeometry(),p=new Float32Array(n*3),a=new Float32Array(n*4),c=new Float32Array(n*3);
  list.forEach((l,i)=>{p.set(l.slice(0,3),i*3);a.set(l.slice(3,7),i*4);c.set(l.slice(7,10),i*3);});
  g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('aG',new THREE.BufferAttribute(a,4));g.setAttribute('aColor',new THREE.BufferAttribute(c,3));
  const m=shader(`attribute vec4 aG;attribute vec3 aColor;uniform float uH,uDpr;varying vec4 vG;varying vec3 vC;varying float vA;
    void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;float px=aG.x*length(modelMatrix[0].xyz)*uH/max(-mv.z,1e-6);
    vA=clamp(px/2.5,.3,1.);gl_PointSize=clamp(px,1.8,90.*uDpr);vG=aG;vC=aColor;}`,
    `varying vec4 vG;varying vec3 vC;varying float vA;
    void main(){
      vec2 q=(gl_PointCoord-.5)*2.;float c=cos(vG.z),s=sin(vG.z);q=mat2(c,-s,s,c)*q;q.y/=vG.w;float r=length(q);if(r>1.)discard;
      float a;vec3 col=vC;
      if(vG.y<.5){float arm=pow(.5+.5*cos(2.*atan(q.y,q.x)-log(r+.02)*7.),2.);a=exp(-r*r*40.)+arm*exp(-r*r*3.5)*.8+exp(-r*5.)*.3;col=mix(vec3(1.,.87,.65),vC,smoothstep(.05,.4,r));}
      else{a=exp(-r*r*14.)+exp(-r*4.)*.45;}
      gl_FragColor=vec4(col,a*(1.-r)*vA*uOpacity);
    }`,{},ADD);
  const pts=new THREE.Points(g,m);pts.frustumCulled=false;return pts;
}
function randGal(x,y,z,size,ell){
  const t=rnd()<ell?1:0;const col=t?[1,.8,.56]:rnd()<.5?[.65,.77,1]:[.92,.88,1];
  return [x,y,z,size*(.5+Math.pow(rnd(),3)*1.8),t,rnd()*6.28,t?.55+rnd()*.45:.25+rnd()*.75,...col];
}
function galInfo(prefix,i,l){
  const t=l[4]?'Elliptical galaxy':'Spiral galaxy';
  return {name:prefix+' '+(1000+i),type:t,kind:'galaxy',ell:!!l[4],radius:l[3]*.5,facts:[['Morphology',t],['Diameter','≈'+Math.round(l[3]/LY/1000)+' thousand ly'],['Stars','≈'+(5+i%400)+' billion']],desc:'A simulated galaxy representing the population in this region.'};
}
function cluster(name,ra,dec,mly,radiusMly,n,facts,desc,pri,label){
  const R=radiusMly*1e6*LY,unit=R/100,list=[];
  for(let i=0;i<n;i++){const v=rv().multiplyScalar(Math.pow(rnd(),1.6)*100);list.push(randGal(v.x,v.y,v.z,1.7,.65-v.length()/300));}
  list.push([0,0,0,8,1,0,.8,1,.85,.62]);
  const g=new THREE.Group().add(impostors(list));const gl=sprite('#6d5cff',150,.13);g.add(gl);
  const e=add({name,cat:'Galaxies & Clusters',type:'Galaxy cluster',pos:at(ra,dec,mly),radius:R,unit,group:g,view:Math.log10(R*3.2),minD:R*.01,facts,desc,label,pri,fade:[Math.log10(R)-3,Math.log10(R)-2,25,25.8]});
  clouds.push({e,list,pick(i){const l=list[i].slice();l[3]*=unit;return galInfo(name.split(' ')[0]+' member',i,l);}});
}
cluster('Virgo Cluster',187.7,12.39,53.8,7,1400,[['Distance','≈54 million ly'],['Members','1,300–2,000 galaxies'],['Mass','≈10¹⁵ M☉'],['Central giant','M87']],'The nearest large cluster, at the heart of the Virgo Supercluster.',6.5,[22.7,25]);
cluster('Fornax Cluster',54.6,-35.45,62,3,500,[['Distance','≈62 million ly'],['Members','≈350+']],'A compact, rich southern cluster.',4,[23,24.6]);
cluster('Coma Cluster',194.95,27.98,321,10,1900,[['Distance','≈320 million ly'],['Members','>1,000 galaxies'],['History','First evidence for dark matter (Zwicky, 1933)']],'A dense, spheroidal cluster dominated by ellipticals.',5,[23.6,25.4]);
cluster('Perseus Cluster',49.95,41.51,240,8,900,[['Distance','≈240 million ly'],['Notable','sound waves in hot gas']],'One of the most massive nearby objects, bright in X-rays.',3.5,[23.6,25.2]);
cluster('Norma (Great Attractor)',243.6,-60.9,222,9,900,[['Distance','≈220 million ly'],['Role','gravitational focus of Laniakea']],'Galaxies, including ours, are streaming toward this region hidden behind the Milky Way’s dust.',4.5,[23.5,25.3]);
bhEntity('M87* black hole','Supermassive black hole',byName['Virgo Cluster'].pos.clone(),1.9e13,[['Distance','≈53.5 million ly'],['Mass','6.5 billion M☉'],['Schwarzschild radius','≈128 AU'],['First image','EHT, 2019']],'The first black hole ever imaged, at the centre of galaxy M87.',[13,22.5],3);

/* ---- cosmic web ---- */
function webSkeleton(radius,nNodes){
  const nodes=[];while(nodes.length<nNodes){const v=new V3(rnd()*2-1,rnd()*2-1,rnd()*2-1);if(v.length()<=1)nodes.push(v.multiplyScalar(radius));}
  const edges=new Map();
  nodes.forEach((a,i)=>{const d=nodes.map((b,j)=>[a.distanceToSquared(b),j]).sort((x,y)=>x[0]-y[0]);for(let k=1;k<=4;k++){const j=d[k][1];edges.set(Math.min(i,j)+'_'+Math.max(i,j),[i,j]);}});
  return {nodes,edges:[...edges.values()]};
}
function filament(nodes,[i,j],radius){
  const a=nodes[i],b=nodes[j],m=a.clone().lerp(b,.5).add(rv().multiplyScalar(a.distanceTo(b)*.18));
  return t=>new V3().set((1-t)*(1-t)*a.x+2*t*(1-t)*m.x+t*t*b.x,(1-t)*(1-t)*a.y+2*t*(1-t)*m.y+t*t*b.y,(1-t)*(1-t)*a.z+2*t*(1-t)*m.z+t*t*b.z);
}
{ // nearby large-scale structure: galaxies along filaments (unit = 1e23 m)
  const {nodes,edges}=webSkeleton(170,320),list=[];
  for(const ed of edges){const f=filament(nodes,ed),L=nodes[ed[0]].distanceTo(nodes[ed[1]]);
    for(let k=0;k<L*1.5;k++){const v=f(rnd()).add(new V3(gauss(),gauss(),gauss()).multiplyScalar(1.3));if(v.length()>1.2)list.push(randGal(v.x,v.y,v.z,.16,.3));}}
  for(const n of nodes)for(let k=0;k<22;k++){const v=n.clone().add(new V3(gauss(),gauss(),gauss()).multiplyScalar(1.6));list.push(randGal(v.x,v.y,v.z,.2,.75));}
  const pts=impostors(list);
  const e=add({name:'_lss',hidden:true,group:new THREE.Group().add(pts),unit:1e23,fade:[22.6,23.6,25.2,25.9]});
  clouds.push({e,list,pick(i){const l=list[i].slice();l[3]*=1e23;return galInfo('Field galaxy',i,l);}});
}
{ // observable universe web (unit = 1e24 m)
  const R=440,{nodes,edges}=webSkeleton(R,1100),p=[],c=[],s=[],lp=[];
  const total=edges.reduce((t,e)=>t+nodes[e[0]].distanceTo(nodes[e[1]]),0);
  for(const ed of edges){
    const f=filament(nodes,ed,R),L=nodes[ed[0]].distanceTo(nodes[ed[1]]),n=L/total*230000;
    let prev=f(0);for(let k=1;k<=8;k++){const q=f(k/8);lp.push(prev.x,prev.y,prev.z,q.x,q.y,q.z);prev=q;}
    for(let k=0;k<n;k++){const t=rnd(),w=.8+2.6*Math.sin(t*3.1416)*rnd()*.6,v=f(t),end=Math.pow(Math.abs(t-.5)*2,3);
      p.push(v.x+gauss()*w,v.y+gauss()*w,v.z+gauss()*w);c.push(.36+end*.6,.3+end*.38,.85-end*.25);s.push(.7+rnd()*1.1);}
  }
  for(const n of nodes){for(let k=0;k<40;k++){p.push(n.x+gauss()*2.4,n.y+gauss()*2.4,n.z+gauss()*2.4);c.push(1,.75,.55);s.push(.8+rnd()*1.4);}
    p.push(n.x,n.y,n.z);c.push(.8,.45,.6);s.push(14);}
  const g=new THREE.Group().add(cloud(p,c,s,{max:7,alpha:.6,scalable:false}));
  const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(lp,3));
  const ln=new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0x4a3a9a,transparent:true,opacity:.16,depthWrite:false,blending:THREE.AdditiveBlending}));ln.frustumCulled=false;g.add(ln);
  add({name:'Cosmic Web',cat:'Large-Scale Structure',type:'Dark-matter filaments and voids',radius:1.5e25,unit:1e24,group:g,anchor:new V3(),view:25.7,minD:1e22,fade:[23.6,24.8,28,29],label:[30,31],pri:1,
    facts:[['Composition','≈27% dark matter, 5% ordinary, 68% dark energy'],['Filament length','up to hundreds of millions of ly'],['Voids','most of the volume']],desc:'Gravity has drawn matter into a sponge-like network of filaments and knots around enormous voids. This rendering is statistical, not a map.'});
  const cmb=new THREE.Mesh(new THREE.SphereGeometry(465,96,64),shader(`varying vec3 vP,vN,vV;void main(){vP=position/465.;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  `${NOISE} varying vec3 vP,vN,vV;void main(){
    float n=fbm(vP*14.)*.65+fbm(vP*44.)*.35;float t=smoothstep(.36,.6,n);
    vec3 col=mix(vec3(.04,.1,.5),vec3(.05,.55,.65),smoothstep(0.,.45,t));col=mix(col,vec3(.95,.75,.2),smoothstep(.45,.75,t));col=mix(col,vec3(.85,.16,.05),smoothstep(.75,1.,t));
    float mu=abs(dot(normalize(vN),normalize(vV)));
    gl_FragColor=vec4(col,(.07+.75*pow(1.-mu,3.))*uOpacity);}`,{},{side:THREE.DoubleSide,...ADD}));
  add({name:'Observable Universe',cat:'Large-Scale Structure',type:'Our cosmic horizon',radius:4.4e26,unit:1e24,group:new THREE.Group().add(cmb),view:27.07,minD:1e22,fade:[25,26.3,28,29],label:[26.3,27.1],pri:8,
    facts:[['Diameter','≈93 billion ly (8.8×10²⁶ m)'],['Age of universe','13.8 billion yr'],['Galaxies','hundreds of billions or more'],['Edge','cosmic microwave background, 2.725 K']],desc:'The region from which light has had time to reach us, centred on the observer. The shell depicts the CMB’s tiny temperature ripples, greatly exaggerated.'});
}
const lssMark=(name,ra,dec,mly,type,facts,desc,label)=>add({name,cat:'Large-Scale Structure',type,pos:at(ra,dec,mly),radius:8e7*LY,view:25,minD:1e22,facts,desc,label,pri:3});
lssMark('Laniakea Supercluster',243,-55,160,'Supercluster',[['Span','≈520 million ly'],['Galaxies','≈100,000']],'Our home supercluster, defined in 2014 by the flow of galaxies.',[24,25.4]);
lssMark('Boötes Void',218,46,700,'Cosmic void',[['Diameter','≈330 million ly']],'A huge region containing remarkably few galaxies.',[24.5,25.8]);
lssMark('Sloan Great Wall',195,0,1000,'Galaxy filament',[['Length','≈1.4 billion ly'],['Distance','≈1 billion ly']],'A colossal wall of galaxies found in Sloan Digital Sky Survey data.',[24.7,26]);

/* ---- proxy objects for picked field stars / galaxies ---- */
let proxies=[];
function makeProxy(info,pos){
  // discard earlier picks, except the one the camera is currently following
  proxies=proxies.filter(o=>{
    if(o===focus)return true;
    scene.remove(o.group);
    o.group.traverse(m=>{
      if(!m.isSprite&&m.geometry&&m.geometry!==sphereHi&&m.geometry!==sphereLo)m.geometry.dispose();
      if(m.material){if(Array.isArray(m.material))m.material.forEach(x=>x.dispose());else m.material.dispose();}
    });
    o.el_&&o.el_.remove();
    const k=coronas.findIndex(c=>c.g===o.group);if(k>=0)coronas.splice(k,1);
    for(const [idx,p] of made)if(p===o)made.delete(idx);
    return false;
  });
  let g,unit=1,view,minD,fade=null;
  if(info.kind==='star'){g=starBody(info.radius,info.color,{glow:.012});view=Math.log10(info.radius*6);minD=info.radius*1.5;}
  else{g=makeGalaxy({type:info.ell?'elliptical':'spiral',n:9000,arms:2+((rnd()*3)|0),bar:rnd()<.5?9:0,flat:.7});g.quaternion.setFromEuler(new THREE.Euler(rnd()*3,rnd()*3,0));unit=info.radius/50;view=Math.log10(info.radius*3);minD=info.radius*.05;
    const l=Math.log10(info.radius);fade=[l-2.6,l-1.2,l+1.3,l+2.2];}
  scene.add(g);g.visible=false;
  const proxy=Object.assign({pos,unit,view,minD,group:g,fade,label:[view-1,view+2],pri:5,cat:'Selected'},info);
  collect(proxy);
  proxies.push(proxy);
  return proxy;
}
entities.forEach(collect);
for(const [n,[g,v,m]] of Object.entries(EXTRA))byName[n]?.facts.push(['Surface gravity',g+' m/s²'],['Escape velocity',v+' km/s'],['Explored by',m]);
/* ---- catalogue: magnitude-scaled glow point cloud, objects are built only when picked ---- */
const CAT=window.CATALOG||[],made=new Map();
const catPos=CAT.map(o=>eq(o.ra,o.dec).multiplyScalar(o.ly*LY));
const catPosArr=[],catColArr=[];
const catSizes=CAT.map((o,i)=>{
  const v=catPos[i];catPosArr.push(v.x,v.y,v.z);
  const cl=new THREE.Color(o.c);catColArr.push(cl.r,cl.g,cl.b);
  if(o.k!=='star')return 4.6;
  const mf=o.f.find(r=>r[0]==='Apparent magnitude');
  const mag=mf?parseFloat(mf[1]):5.5;
  return Number.isFinite(mag)?clamp(2.2+(6-mag)*1.45,2,14):2.5;
});
const catPts=cloud(catPosArr,catColArr,catSizes,{max:18,fixed:1,alpha:.95});
scene.add(catPts);

/* ---- constellation wireframe overlay (celestial sphere projection) ---- */
const CONST_R=1950,constByName=Object.create(null);
CAT.forEach(o=>{if(o.k==='star')constByName[o.n]=eq(o.ra,o.dec);});
function starDir(n){if(constByName[n])return constByName[n];const e=byName[n];return e?e.pos.clone().normalize():null;}
const constVerts=[],constLabels=[];
for(const [cname,edges] of CONSTELLATIONS){
  const seen=new Set(),sum=new V3();
  for(const [a,b] of edges){
    const va=starDir(a),vb=starDir(b);if(!va||!vb)continue;
    constVerts.push(va.x*CONST_R,va.y*CONST_R,va.z*CONST_R,vb.x*CONST_R,vb.y*CONST_R,vb.z*CONST_R);
    if(!seen.has(a)){seen.add(a);sum.add(va);}
    if(!seen.has(b)){seen.add(b);sum.add(vb);}
  }
  if(seen.size)constLabels.push({name:cname,dir:sum.normalize(),el:null});
}
const constGeo=new THREE.BufferGeometry();
constGeo.setAttribute('position',new THREE.Float32BufferAttribute(constVerts,3));
const constLines=new THREE.LineSegments(constGeo,new THREE.LineBasicMaterial({color:0x6b8fd8,transparent:true,opacity:.36,depthWrite:false,blending:THREE.AdditiveBlending}));
constLines.frustumCulled=false;constLines.visible=false;constLines.renderOrder=-9;scene.add(constLines);

/* ---- ecliptic & galactic coordinate grids (celestial sphere projection) ---- */
function makeSkyGrid(lineCol,eqCol,quat,labels){
  const g=new THREE.Group(),segs=96;
  const minor=[],major=[];
  // latitude parallels
  for(const lat of [-60,-30,0,30,60]){
    const r=CONST_R*Math.cos(lat*DEG),y=CONST_R*Math.sin(lat*DEG),arr=lat===0?major:minor;
    for(let k=0;k<segs;k++){
      const a0=k/segs*Math.PI*2,a1=(k+1)/segs*Math.PI*2;
      arr.push(Math.cos(a0)*r,y,-Math.sin(a0)*r,Math.cos(a1)*r,y,-Math.sin(a1)*r);
    }
  }
  // longitude meridians every 30°
  for(let lon=0;lon<180;lon+=30){
    const c=Math.cos(lon*DEG),s=Math.sin(lon*DEG);
    for(let k=0;k<segs;k++){
      const a0=k/segs*Math.PI*2,a1=(k+1)/segs*Math.PI*2;
      const r0=CONST_R*Math.cos(a0),y0=CONST_R*Math.sin(a0),r1=CONST_R*Math.cos(a1),y1=CONST_R*Math.sin(a1);
      minor.push(c*r0,y0,-s*r0,c*r1,y1,-s*r1);
    }
  }
  const mGeo=new THREE.BufferGeometry();mGeo.setAttribute('position',new THREE.Float32BufferAttribute(minor,3));
  const eGeo=new THREE.BufferGeometry();eGeo.setAttribute('position',new THREE.Float32BufferAttribute(major,3));
  const mMat=new THREE.LineBasicMaterial({color:lineCol,transparent:true,opacity:.18,depthWrite:false,blending:THREE.AdditiveBlending});
  const eMat=new THREE.LineBasicMaterial({color:eqCol,transparent:true,opacity:.45,depthWrite:false,blending:THREE.AdditiveBlending});
  const ml=new THREE.LineSegments(mGeo,mMat),el=new THREE.LineSegments(eGeo,eMat);
  ml.frustumCulled=el.frustumCulled=false;ml.renderOrder=el.renderOrder=-10;
  g.add(ml,el);
  if(quat)g.quaternion.copy(quat);
  g.visible=false;scene.add(g);
  const lbs=labels.map(([txt,vec])=>{
    const dir=vec.clone().normalize();if(quat)dir.applyQuaternion(quat);
    return {name:txt,dir,el:null};
  });
  return {g,mMat,eMat,lbs,col:eqCol};
}
const eclGrid=makeSkyGrid(0x4e7ab8,0x7aa8ff,null,[
  ['0°',new V3(1,0,0)],['90°',new V3(0,0,-1)],['180°',new V3(-1,0,0)],['270°',new V3(0,0,1)],['NEP',new V3(0,1,0)],['SEP',new V3(0,-1,0)]
]);
const galGrid=makeSkyGrid(0x8d6bb8,0xffc978,GALQ,[
  ['GC 0°',new V3(1,0,0)],['90°',new V3(0,0,1)],['180°',new V3(-1,0,0)],['270°',new V3(0,0,-1)],['NGP',new V3(0,1,0)],['SGP',new V3(0,-1,0)]
]);
function openCat(i){
  if(made.has(i)&&proxies.includes(made.get(i)))return made.get(i);
  const o=CAT[i],info={name:o.n,type:o.t,facts:o.f,desc:o.d},pos=catPos[i].clone();let p;
  if(o.k==='star')p=makeProxy({...info,kind:'star',radius:o.r*RSUN,color:o.c},pos);
  else if(o.k==='galaxy')p=makeProxy({...info,kind:'galaxy',ell:!!o.ell,radius:o.size*LY},pos);
  else{
    const R0=o.size*LY,g=new THREE.Group(),neb=o.k==='neb',glob=!neb&&/globular/i.test(o.t);
    const base=new THREE.Color(o.c),sec=neb?new THREE.Color('#3b82f6'):new THREE.Color('#ffd8a0'),hot=new THREE.Color('#fff4e6');
    const pt=[],pc=[],ps=[];
    if(neb){
      const lobes=[];for(let k=0;k<5;k++)lobes.push([rv().multiplyScalar(rnd()*.45),.3+rnd()*.35]);
      for(let k=0;k<3600;k++){
        const [ctr,rad]=lobes[(rnd()*lobes.length)|0],v=ctr.clone().add(new V3(gauss(),gauss()*.85,gauss()).multiplyScalar(rad));
        const r=v.length();if(r>1.25)continue;
        pt.push(v.x,v.y,v.z);
        const mixT=clamp(r*.9+gauss()*.18,0,1),cc=base.clone().lerp(sec,mixT*.55).lerp(hot,Math.exp(-r*r*6)*.65);
        pc.push(cc.r,cc.g,cc.b);ps.push(.09+rnd()*.2);
      }
      g.add(cloud(pt,pc,ps,{max:46,alpha:.22}));
      const sp=[],sc=[],ss=[];for(let k=0;k<48;k++){const v=rv().multiplyScalar(Math.pow(rnd(),1.4)*.85);sp.push(v.x,v.y,v.z);sc.push(.82,.9,1);ss.push(.018+Math.pow(rnd(),3)*.045);}
      g.add(cloud(sp,sc,ss,{max:12,alpha:.95}));
      g.add(sprite(o.c,1.35,.32),sprite('#d8ecff',.6,.22));
    } else {
      const n=glob?4200:1300;
      for(let k=0;k<n;k++){
        const r=glob?Math.pow(rnd(),2.5)*1.0:Math.pow(rnd(),1.15)*1.05;
        const v=rv().multiplyScalar(r);pt.push(v.x,v.y,v.z);
        const u=rnd(),cc=glob?(u<.2?new THREE.Color('#ffb570'):u<.75?new THREE.Color('#ffebc2'):new THREE.Color('#dce6ff')):(u<.68?new THREE.Color('#bdd4ff'):u<.9?new THREE.Color('#eef3ff'):new THREE.Color('#ffd392'));
        pc.push(cc.r,cc.g,cc.b);ps.push(glob?.014+Math.pow(rnd(),5)*.045:.022+Math.pow(rnd(),4)*.055);
      }
      g.add(cloud(pt,pc,ps,{max:14,alpha:glob?.88:.92}));
      g.add(sprite(glob?'#ffdfa0':'#9ec2ff',glob?.85:.95,glob?.38:.14));
    }
    g.frustumCulled=false;scene.add(g);g.visible=false;const l=Math.log10(R0);
    p=Object.assign({pos,radius:R0,unit:R0,view:l+(neb?.55:.48),minD:R0*.08,group:g,fade:null,label:[l-.6,l+2],pri:5,cat:'Selected'},info);
    collect(p);proxies.push(p);
  }
  made.set(i,p);return p;
}
function pickCatalog(x,y){if(!catPts.visible)return null;const D=Math.pow(10,logD),w=new V3();let bd=9,f=-1;
  catPos.forEach((q,i)=>{const s=project(w.copy(q).sub(camT).divideScalar(D));if(!s)return;const d=Math.hypot(s.x-x,s.y-y);if(d<bd){bd=d;f=i;}});
  return f<0?null:openCat(f);}
function findCatalog(q,exact){const i=CAT.findIndex(o=>{const n=o.n.toLowerCase();return exact?n===q||n.split(' – ')[0]===q:n.includes(q)});return i<0?null:openCat(i);}

/* ================= LABELS ================= */
const labelRoot=document.getElementById('labels');
function labelFor(e){const d=document.createElement('div');d.className='lb'+(e.here?' here':'');d.textContent=e.name.replace(' (Gargantua view)','');d.onclick=()=>select(e);d.ondblclick=()=>flyTo(e);labelRoot.appendChild(d);return d;}
const labelled=entities.filter(e=>!e.hidden).sort((a,b)=>b.pri-a.pri);
labelled.forEach(e=>e.el_=labelFor(e));
constLabels.forEach(c=>{const d=document.createElement('div');d.className='clb';d.textContent=c.name;labelRoot.appendChild(d);c.el=d;});
for(const [gr,cssCol] of [[eclGrid,'rgba(122,168,255,.85)'],[galGrid,'rgba(255,201,120,.88)']]){
  gr.lbs.forEach(c=>{const d=document.createElement('div');d.className='clb';d.style.color=cssCol;d.textContent=c.name;labelRoot.appendChild(d);c.el=d;});
}

/* ================= STATE, FLIGHT, UI ================= */
const $=id=>document.getElementById(id);
let focus=byName.Earth, logD=Math.log10(3.0e7), targetLog=logD, flight=null, selected=null, showLabels=true, showOrbits=true, showConst=false, gridMode=0, hudHidden=false, toastTimer=0;
let stopTour=()=>{}, planetSystemTour=()=>null, startTour=()=>{}, openCompare=()=>{}, closeCompare=()=>{}, drawCompare=()=>{}, tourCtrl=null, compareCtrl=null;
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2200);}
function toggleConst(){showConst=!showConst;$('tConst').classList.toggle('on',showConst);}
function syncGridBtn(){const names=['Grid','Ecliptic','Galactic'];$('gridLbl').textContent=names[gridMode];$('tGrid').classList.toggle('on',gridMode>0);}
function cycleGrid(){gridMode=(gridMode+1)%3;syncGridBtn();toast(gridMode===0?'Coordinate grid off':gridMode===1?'Ecliptic coordinate grid':'Galactic coordinate grid');}
function toggleHud(){hudHidden=!hudHidden;document.body.classList.toggle('hud-off',hudHidden);$('tHud').classList.toggle('on',hudHidden);if(hudHidden){setDrawer(false);setTourMenu(false);$('speedPop').classList.remove('open');toast('HUD hidden — press H to restore');}}
function setDrawer(open){$('drawer').classList.toggle('open',open);$('menuBtn').classList.toggle('on',open);if(open)setTourMenu(false);}
function setTourMenu(open){$('tourMenu').classList.toggle('open',open);if(!tourCtrl?.isActive())$('tour').classList.toggle('on',open);}
function takeScreenshot(){
  renderer.render(scene,camera);if(enableBloom)bloom();
  const slug=focus.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const d=new Date();
  const a=document.createElement('a');
  a.href=renderer.domElement.toDataURL('image/png');
  a.download=`cosmos-${slug||'view'}-${d.toISOString().slice(0,10)}.png`;
  a.click();
  toast('Saved screenshot');
}
const offset=new V3(), camT=new V3();
let days=(Date.now()-Date.UTC(2000,0,1,12))/864e5;
let rateIdx=5, paused=false;
$('speed').oninput=ev=>{rateIdx=+ev.target.value;paused=false;updRate();};
$('pause').onclick=()=>{paused=!paused;updRate();};
$('rateBtn').onclick=()=>{const isOpen=$('speedPop').classList.toggle('open');$('rateBtn').classList.toggle('on',isOpen);};
$('menuBtn').onclick=()=>setDrawer(!$('drawer').classList.contains('open'));
$('now').onclick=()=>{days=(Date.now()-Date.UTC(2000,0,1,12))/864e5;rateIdx=5;$('speed').value=5;paused=false;updRate();};
function updRate(){$('rate').textContent=paused?'paused':RATES[rateIdx][1];$('pause').textContent=paused?'▶':'❚❚';}
updRate();
function detectLowEnd(){
  return (navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4)||/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}
function applyQualityTier(tier){
  qualityTier=tier;
  const lite=tier==='lite';
  enableBloom=!lite;
  maxDPR=lite?1.0:Math.min(devicePixelRatio,1.75);
  dpr=lite?Math.min(devicePixelRatio,1.0):Math.min(devicePixelRatio,1.25);
  uDpr.value=dpr;renderer.setPixelRatio(dpr);
  uSteps.value=lite?28:64;
  uBhSteps.value=lite?120:300;
  const frac=lite?.45:1;
  for(const [geo,cnt] of scalablePoints)geo.setDrawRange(0,Math.floor(cnt*frac));
}
function setQualityMode(mode,notify=true){
  qualityMode=mode==='lite'||mode==='high'?mode:'auto';
  lowFpsStrikes=0;
  try{localStorage.setItem('cosmos_quality',qualityMode);}catch{}
  document.querySelectorAll('#qualSeg button').forEach(b=>b.classList.toggle('on',b.dataset.q===qualityMode));
  const tier=qualityMode==='auto'?(detectLowEnd()?'lite':'high'):qualityMode;
  applyQualityTier(tier);
  if(notify)toast(qualityMode==='auto'?`Quality: Auto (${tier})`:`Quality: ${tier[0].toUpperCase()+tier.slice(1)}`);
}
document.querySelectorAll('#qualSeg button').forEach(b=>b.onclick=()=>setQualityMode(b.dataset.q,true));
try{const savedQ=localStorage.getItem('cosmos_quality');if(savedQ==='auto'||savedQ==='lite'||savedQ==='high')qualityMode=savedQ;}catch{}

$('tLabels').onclick=ev=>{showLabels=!showLabels;ev.target.classList.toggle('on',showLabels);};
$('tOrbits').onclick=ev=>{showOrbits=!showOrbits;ev.target.classList.toggle('on',showOrbits);};
$('tConst').onclick=toggleConst;
$('tGrid').onclick=cycleGrid;
$('tHud').onclick=toggleHud;
$('shot').onclick=takeScreenshot;

const floorLog=()=>Math.log10(focus.minD);
function flyTo(e,view){
  select(e);ensureTex(e.name);
  const from=camT.clone(), l0=logD, l1=clamp(view??e.view,Math.log10(e.minD),27.1);
  const dist=from.distanceTo(e.pos);
  const moving=dist>Math.pow(10,Math.min(l0,l1))*.02;
  const peak=moving?clamp(Math.max(l0,l1,Math.log10(dist)+.2),6,27.1):Math.max(l0,l1);
  // a pan that is invisible at this scale is skipped, so there is no dead time
  const zo=moving?(peak-l0)*.28+(peak>l0?.4:0):0, pan=moving?(dist/Math.pow(10,peak)<.01?.05:1.5):0;
  const zi=moving?(peak-l1)*.3+(peak>l1?.5:0):clamp(Math.abs(l1-l0)*.35,.8,3.5);
  focus=e;offset.set(0,0,0);
  flight={from,l0,l1,peak,zo,pan,zi,moving,t:0,dir0:camera.position.clone(),dir1:e.body?e.pos.clone().negate().normalize().applyAxisAngle(new V3(0,1,0),.55).add(new V3(0,.2,0)).normalize():e.face};
}
function stopFlight(){if(!flight)return;offset.copy(camT).sub(focus.pos);flight=null;targetLog=logD;}
function zoomBy(d){stopTour();stopFlight();targetLog=clamp(targetLog+d,floorLog(),27.1);}

function select(e){
  selected=e;ensureTex(e.name);
  const dist=e.pos.length();
  let rows=e.facts.slice();
  if(e.el&&!e.comet)rows.push(['Distance from Sun',(e.pos.length()/AU).toFixed(3)+' AU']);
  if(e.comet||e.craft&&!e.parent&&!e.l2)rows.push(['Distance from Sun',(e.pos.length()/AU).toFixed(1)+' AU']);
  if(e.craft&&byName.Earth&&e!==byName.ISS)rows.push(['Distance from Earth',(e.pos.distanceTo(byName.Earth.pos)/AU).toFixed(3)+' AU']);
  if(byName.Earth&&e!==byName.Earth&&dist<1e15)rows.push(['Light time from Earth',fmtLightTime(e.pos.distanceTo(byName.Earth.pos))]);
  if(dist>1e15&&!rows.some(r=>r[0]==='Distance'))rows.push(['Distance from Sun',fmtLy(dist/LY)]);
  const sysTour=planetSystemTour(e);
  $('infoBody').innerHTML=`<h2>${e.name}</h2><div class="type">${e.type}</div><table>${rows.map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table><p>${e.desc}</p><div class="infoActs"><button id="go">Fly here</button><button id="cmpBtn">Compare</button>${sysTour?'<button id="tourSysBtn">Tour system</button>':''}</div>`;
  $('go').onclick=()=>{stopTour();flyTo(e);};
  $('cmpBtn').onclick=()=>openCompare(e);
  if(sysTour)$('tourSysBtn').onclick=()=>startTour(sysTour);
  $('info').classList.add('open');
}
$('close').onclick=()=>$('info').classList.remove('open');

/* quick jumps + search */
const openCats=new Set(['Quick jumps']);
function renderList(){
  const q=$('search').value.trim().toLowerCase(),list=$('list');list.innerHTML='';
  const section=(cat,items)=>{
    if(!items.length)return;const open=q||openCats.has(cat);
    const h=document.createElement('div');h.className='cat';h.textContent=(open?'▾ ':'▸ ')+cat;h.onclick=()=>{openCats.has(cat)?openCats.delete(cat):openCats.add(cat);renderList();};list.appendChild(h);
    if(open)for(const [label,sub,fn] of items){const d=document.createElement('div');d.className='item';d.innerHTML=`<span>${label}</span><small>${sub}</small>`;d.onclick=()=>{stopTour();setDrawer(false);fn();};list.appendChild(d);}
  };
  if(!q)section('Quick jumps',JUMPS.map(([l,n,v])=>[l,'',()=>flyTo(byName[n],v)]));
  for(const cat of ['Solar System','Spacecraft','Stars','Nebulae & Exotics','Galaxies & Clusters','Large-Scale Structure']){
    section(cat,entities.filter(e=>e.cat===cat&&!e.hidden&&(!q||(e.name+' '+e.type).toLowerCase().includes(q))).map(e=>[e.name.replace(' (Gargantua view)',''),e.type.startsWith('Moon')?'moon':e.type==='Dwarf planet'?'dwarf':'',()=>flyTo(e)]));
  }
}
$('search').onfocus=()=>setDrawer(true);
$('search').oninput=()=>{setDrawer(true);renderList();};
$('search').onkeydown=ev=>{if(ev.key==='Enter'){const q=ev.target.value.trim().toLowerCase();if(!q)return;const mExact=labelled.find(e=>e.name.toLowerCase()===q);const m=labelled.find(e=>e.name.toLowerCase().startsWith(q))||labelled.find(e=>(e.name+' '+e.type).toLowerCase().includes(q));const hit=mExact||findCatalog(q,true)||m||findCatalog(q);if(hit){stopTour();setDrawer(false);flyTo(hit);ev.target.blur();}}if(ev.key==='Escape'){ev.target.value='';ev.target.blur();setDrawer(false);renderList();}};
renderList();

/* scale slider + ticks */
$('scale').oninput=ev=>zoomBy(+ev.target.value-targetLog);
[['Planet',7.4,'Earth'],['Sun',9.5,'Sun'],['Solar System',12.8],['Oort',15.6],['Stars',17.6],['Galaxy',21.1],['Local Group',22.7],['Clusters',23.9],['Cosmic Web',25.6],['Universe',26.8]].forEach(([n,l,who],i)=>{
  const s=document.createElement('span');s.innerHTML=`<b>${n}</b>10<sup>${Math.round(l)}</sup>`;s.title=n;s.style.left=((l-6)/21.1*100)+'%';
  s.onclick=()=>{stopTour();if(who)flyTo(byName[who],l);else if(l>20&&l<23)flyTo(mw,l);else flyTo(byName.Sun,l);};$('ticks').appendChild(s);
});

/* curated tours + planet-wise system tours (src/ui/tours.js) */
tourCtrl = createTourController({ $, byName, findCatalog, entities, flyTo, setDrawer, setTourMenu, isHudHidden: () => hudHidden });
({ planetSystemTour, startTour, stopTour } = tourCtrl);

/* size comparison modal (src/ui/compare.js) */
compareCtrl = createCompareModal({ $, getSelected: () => selected });
({ openCompare, closeCompare, drawCompare } = compareCtrl);

/* ---- input ---- */
const dom=renderer.domElement;
dom.addEventListener('wheel',ev=>{ev.preventDefault();const k=ev.deltaMode===1?33:1;zoomBy(clamp(ev.deltaY*k,-240,240)*.0016);},{passive:false});
const ptr=new Map();let down=null,pinch=0;
dom.addEventListener('contextmenu',e=>e.preventDefault());
dom.addEventListener('pointerdown',ev=>{ptr.set(ev.pointerId,[ev.clientX,ev.clientY]);down={x:ev.clientX,y:ev.clientY,t:performance.now(),b:ev.button,multi:ptr.size>1};$('search').blur();setDrawer(false);setTourMenu(false);$('speedPop').classList.remove('open');$('rateBtn').classList.remove('on');});
addEventListener('pointermove',ev=>{
  const p=ptr.get(ev.pointerId);if(!p)return;const dx=ev.clientX-p[0],dy=ev.clientY-p[1];ptr.set(ev.pointerId,[ev.clientX,ev.clientY]);
  if(ptr.size===2){const [a,b]=[...ptr.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoomBy(Math.log10(pinch/d)*1.8);pinch=d;}
  else if(down&&down.b===2){stopTour();stopFlight();const k=Math.pow(10,logD)*2*Math.tan(25*DEG)/innerHeight;
    offset.addScaledVector(new V3().setFromMatrixColumn(camera.matrixWorld,0),-dx*k).addScaledVector(new V3().setFromMatrixColumn(camera.matrixWorld,1),dy*k);}
});
const up=ev=>{
  ptr.delete(ev.pointerId);if(ptr.size<2)pinch=0;
  if(ev.type==='pointerup'&&ev.target===dom&&down&&!down.multi&&down.b===0&&Math.hypot(ev.clientX-down.x,ev.clientY-down.y)<5&&performance.now()-down.t<500){const hit=pickAt(ev.clientX,ev.clientY);if(hit)select(hit);}
};
addEventListener('pointerup',up);addEventListener('pointercancel',up);
dom.addEventListener('dblclick',ev=>{const hit=pickAt(ev.clientX,ev.clientY);if(hit){stopTour();flyTo(hit);}});
const keys=new Set();
addEventListener('keydown',ev=>{
  if(ev.target===$('search'))return;
  if(ev.key==='/'){ev.preventDefault();$('search').focus();return;}
  if(ev.code==='Space'){ev.preventDefault();paused=!paused;updRate();return;}
  if(ev.code==='KeyH'){toggleHud();return;}
  if(ev.code==='KeyC'){toggleConst();return;}
  if(ev.code==='KeyG'){cycleGrid();return;}
  if(ev.key==='Escape'){if($('compare').style.display==='flex'){closeCompare();return;}if($('tourMenu').classList.contains('open')){setTourMenu(false);return;}if($('drawer').classList.contains('open')){setDrawer(false);return;}if($('speedPop').classList.contains('open')){$('speedPop').classList.remove('open');$('rateBtn').classList.remove('on');return;}}
  keys.add(ev.code);
});
addEventListener('keyup',ev=>keys.delete(ev.code));addEventListener('blur',()=>keys.clear());

const pv=new V3();
function project(v){pv.copy(v).applyMatrix4(camera.matrixWorldInverse);if(pv.z>-camera.near)return null;const z=-pv.z;pv.applyMatrix4(camera.projectionMatrix);return {x:(pv.x+1)/2*innerWidth,y:(1-pv.y)/2*innerHeight,z};}
function pickAt(x,y){
  const D=Math.pow(10,logD),pxPer=innerHeight/(2*Math.tan(25*DEG)),w=new V3();
  let best=null,bs=1e9;
  const list=[...entities,...proxies];
  for(const e of list){
    if(e.hidden||e.anchor)continue;
    w.copy(e.pos).sub(camT).divideScalar(D);const s=project(w);if(!s)continue;
    const rp=e.radius/D/s.z*pxPer,d=Math.hypot(s.x-x,s.y-y);
    const inRange=logD>=e.label[0]-.5&&logD<=e.label[1]+.5;
    if(!inRange&&!(rp>3&&e.group&&e.group.visible))continue;
    if(rp>innerHeight*1.5)continue;
    if(d<Math.max(14,Math.min(rp,400))){const score=d/Math.max(14,rp)+rp/4000;if(score<bs){bs=score;best=e;}}
  }
  if(best)return best;
  const cp=pickCatalog(x,y);if(cp)return cp;
  let bd=9,found=null;
  for(const c of clouds){
    if(!c.e.group.visible||c.e.f<.3)continue;
    const m=c.e.group.matrixWorld,n=c.pos?c.pos.length/3:c.list.length;
    for(let i=0;i<n;i++){
      if(c.pos)w.set(c.pos[i*3],c.pos[i*3+1],c.pos[i*3+2]);else w.fromArray(c.list[i]);
      w.applyMatrix4(m);const s=project(w);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);
      if(d<bd){bd=d;found=[c,i];}
    }
  }
  if(found){
    const [c,i]=found,l=c.pos?c.pos.slice(i*3,i*3+3):c.list[i].slice(0,3);
    const pos=new V3(...l).multiplyScalar(c.e.unit).add(c.e.pos);
    return makeProxy(c.pick(i),pos);
  }
  // asteroids near the belts
  if(logD<13.6){
    for(const [name,lo,hi] of [['Asteroid Belt',2.1,3.3],['Kuiper Belt',33,50]]){
      const ray=new V3((x/innerWidth)*2-1,1-(y/innerHeight)*2,.5).unproject(camera).sub(camera.position).normalize();
      const o=camera.position.clone().multiplyScalar(D).add(camT);const t=-o.y/ray.y;
      if(t>0){const r=Math.hypot(o.x+ray.x*t,o.z+ray.z*t)/AU;if(r>lo&&r<hi)return byName[name];}
    }
  }
  return null;
}

/* ================= FORMATTING ================= */
/* ================= BLOOM ================= */
const bSize=new THREE.Vector2(),bZero=new THREE.Vector2(),bScene=new THREE.Scene(),bCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const bRT=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{depthBuffer:false}));let bTex=null;
const bMat=new THREE.ShaderMaterial({uniforms:{t:{value:null},d:{value:new THREE.Vector2()},m:{value:0}},depthTest:false,depthWrite:false,
vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
fragmentShader:`uniform sampler2D t;uniform vec2 d;uniform int m;varying vec2 v;
void main(){vec3 c=vec3(0.);
if(m==0){for(int i=0;i<4;i++){vec3 s=texture2D(t,v+d*(vec2(i%2,i/2)*2.-1.)).rgb;c+=s*smoothstep(.86,1.02,max(s.r,max(s.g,s.b)))*.25;}}
else{float W=0.;for(int i=-6;i<=6;i++){float w=exp(-float(i*i)/14.);c+=texture2D(t,v+d*float(i)).rgb*w;W+=w;}c/=W;if(m==2)c*=.32;}
gl_FragColor=vec4(c,1.);}`});
bScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),bMat));
function bPass(tex,dx,dy,m,target){const u=bMat.uniforms;u.t.value=tex;u.d.value.set(dx,dy);u.m.value=m;renderer.setRenderTarget(target);renderer.render(bScene,bCam);}
function bloom(){
  renderer.getDrawingBufferSize(bSize);const W=bSize.x,H=bSize.y,w=Math.max(1,W>>2),h=Math.max(1,H>>2);
  if(!bTex||bTex.image.width!==W||bTex.image.height!==H){bTex?.dispose();bTex=new THREE.FramebufferTexture(W,H);bTex.minFilter=bTex.magFilter=THREE.LinearFilter;bRT.forEach(r=>r.setSize(w,h));}
  renderer.copyFramebufferToTexture(bZero,bTex);
  bPass(bTex,1/W,1/H,0,bRT[0]);bPass(bRT[0].texture,1.3/w,0,1,bRT[1]);
  bMat.blending=THREE.AdditiveBlending;bMat.transparent=true;renderer.autoClear=false;
  bPass(bRT[1].texture,0,1.3/h,2,null);
  renderer.autoClear=true;bMat.blending=THREE.NormalBlending;bMat.transparent=false;
}

/* ================= EARTH VIEW CONTROLS ================= */
// real orientation: north pole and equinox from the equatorial frame, spin from sidereal time
byName.Earth.P.tilt.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(eq(0,0).normalize(),eq(0,90).normalize(),eq(270,0).normalize()));
const earthBar=document.createElement('div');earthBar.id='earthBar';earthBar.style.cssText='position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:20;display:none;gap:3px;padding:3px;background:rgba(24,24,26,.62);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.12);border-radius:999px';
function btn(text,fn){const b=document.createElement('button');b.textContent=text;b.style.cssText='background:transparent;color:#e5e5ea;border:1px solid transparent;border-radius:999px;padding:4px 12px;font-size:11.5px;cursor:pointer';b.onclick=fn;earthBar.append(b);return b;}
const toggleBorders=()=>{uBorders.value=1-uBorders.value;bBtn.textContent=uBorders.value?'Hide borders':'Show borders';planets.find(e=>e.name==='Earth').P.clouds.material.opacity=uBorders.value?.3:.7;};
const bBtn=btn('Hide borders',toggleBorders);
btn('Face India',()=>{const m=byName.Earth.P.mesh,la=21*DEG,lo=79*DEG;m.updateWorldMatrix(true,false);
  const v=new V3(Math.cos(la)*Math.cos(lo),Math.sin(la),-Math.cos(la)*Math.sin(lo)).transformDirection(m.matrixWorld);camera.position.copy(v.multiplyScalar(camera.position.length()));});
document.body.append(earthBar);
byName.Earth.P.clouds.material.opacity=.3;
addEventListener('keydown',e=>{if(e.key==='b'&&!/INPUT|TEXTAREA/.test(e.target.tagName))toggleBorders();});

const dl=document.createElement('datalist');dl.id='catNames';
[...labelled,...CAT.map(o=>({name:o.n}))].forEach(e=>{const o=document.createElement('option');o.value=e.name;dl.append(o);});
document.body.append(dl);$('search').setAttribute('list','catNames');
// binary textures lazy-load on demand via ensureTex() when focused, selected, or clearly visible

/* ================= MAIN LOOP ================= */
const clock=new THREE.Clock();
let frames=0,fpsT=0,uiT=0;
const tmp=new V3(),tmp2=new V3(),qi=new THREE.Quaternion(),mi=new THREE.Matrix4();

function updatePositions(){
  for(const e of planets){kepler(e.el,days,e.pos);}
  for(const e of moons){const a=e.phase+days/e.per*6.283185;e.pos.set(Math.cos(a)*e.a,0,-Math.sin(a)*e.a).applyQuaternion(e.qt).add(e.parent.pos);}
  for(const e of craft){
    if(e.parent){const a=e.phase+days/e.per*6.283185;e.pos.set(Math.cos(a)*e.a,0,-Math.sin(a)*e.a).applyQuaternion(e.qt).add(e.parent.pos);}
    else if(e.l2){e.pos.copy(byName.Earth.pos).normalize().multiplyScalar(1.5e9).add(byName.Earth.pos);}
    else{const auDist=Math.max(5,e.au2026+(days-DAYS_2026)/365.25*e.auRate);e.pos.copy(e.dir).multiplyScalar(auDist*AU);}
  }
  for(const e of comets)kepler(e.el,days,e.pos);
}
function localCam(mesh,u){mi.copy(mesh.matrixWorld).invert();u.value.copy(camera.position).applyMatrix4(mi);}

function frame(){
  requestAnimationFrame(frame);
  const dt=Math.min(clock.getDelta(),.05);
  uTime.value+=dt;
  if(!paused)days+=RATES[rateIdx][0]*dt/86400;
  uDays.value=days%2000000;
  updatePositions();

  // keyboard flight
  if(keys.size){
    const D=Math.pow(10,logD),k=D*dt*.7;
    const fwd=camera.position.clone().negate().normalize(),right=new V3().setFromMatrixColumn(camera.matrixWorld,0),upv=new V3().setFromMatrixColumn(camera.matrixWorld,1);
    const mv=new V3();
    if(keys.has('KeyA'))mv.sub(right);if(keys.has('KeyD'))mv.add(right);
    if(keys.has('KeyQ'))mv.sub(upv);if(keys.has('KeyE'))mv.add(upv);
    if(mv.lengthSq()){stopTour();stopFlight();offset.addScaledVector(mv,k);}
    if(keys.has('KeyW'))zoomBy(-dt*.8);if(keys.has('KeyS'))zoomBy(dt*.8);
    if(keys.has('ArrowUp'))offset.addScaledVector(fwd,k);if(keys.has('ArrowDown'))offset.addScaledVector(fwd,-k);
  }

  if(flight){
    const f=flight;f.t+=dt;
    const total=f.moving?f.zo+f.pan+f.zi*.95:f.zi;
    if(f.dir1)camera.position.lerpVectors(f.dir0,f.dir1,smooth(0,total,f.t)).normalize();
    if(f.moving){
      const p=smooth(f.zo*.75,f.zo+f.pan,f.t);
      camT.copy(f.from).sub(focus.pos).multiplyScalar(1-p).add(focus.pos);
      const zs=f.zo+f.pan*.8;
      logD=f.t<zs?THREE.MathUtils.lerp(f.l0,f.peak,smooth(0,f.zo||.01,f.t)):THREE.MathUtils.lerp(f.peak,f.l1,smooth(zs,zs+f.zi,f.t));
      if(f.t>=Math.max(total,zs+f.zi)){logD=targetLog=f.l1;flight=null;}
    } else {
      const p=smooth(0,f.zi,f.t);
      camT.copy(f.from).sub(focus.pos).multiplyScalar(1-p).add(focus.pos);
      logD=THREE.MathUtils.lerp(f.l0,f.l1,p);
      if(f.t>=f.zi){logD=targetLog=f.l1;flight=null;}
    }
    if(flight)targetLog=logD;
  } else {
    const prev=logD;
    logD+=(targetLog-logD)*Math.min(1,dt*9);
    if(logD<prev)offset.multiplyScalar(Math.pow(10,logD-prev)); // zoom converges on focus
    camT.copy(focus.pos).add(offset);
  }
  if(tourCtrl.isActive()){controls.autoRotate=true;controls.autoRotateSpeed=1.0;tourCtrl.tick(dt,!!flight);}
  else controls.autoRotate=false;
  controls.update();
  camera.position.normalize();camera.lookAt(0,0,0);camera.updateMatrixWorld();

  const D=Math.pow(10,logD);
  uH.value=innerHeight*dpr/(2*Math.tan(25*DEG));
  const pxPer=innerHeight/(2*Math.tan(25*DEG));
  sunLight.position.copy(camT).multiplyScalar(-1/D);

  // sky, constellations & coordinate grids
  const skyF=1-smooth(15.6,17.2,logD);
  sky.visible=skyF>.01;sky.children.forEach(c=>c.material.uniforms.uOpacity.value=skyF*c.material.userData.base);
  constLines.visible=showConst&&skyF>.01;
  if(constLines.visible)constLines.material.opacity=skyF*.38;
  const gridF=gridMode===1?skyF:1-smooth(17.5,19.2,logD);
  eclGrid.g.visible=gridMode===1&&gridF>.01;
  galGrid.g.visible=gridMode===2&&gridF>.01;
  if(eclGrid.g.visible){eclGrid.mMat.opacity=gridF*.2;eclGrid.eMat.opacity=gridF*.48;}
  if(galGrid.g.visible){galGrid.mMat.opacity=gridF*.2;galGrid.eMat.opacity=gridF*.5;}

  // entity placement & LOD cross-fade
  const all=[...entities,...proxies];
  for(const e of all){
    const g=e.group;if(!g)continue;
    const anchor=e.anchor||e.pos;
    tmp.copy(anchor).sub(camT).divideScalar(D);
    const dist=tmp.length();
    let f=e.fade?smooth(e.fade[0],e.fade[1],logD)*(1-smooth(e.fade[2],e.fade[3],logD)):1;
    e.f=f;
    const rp=e.radius/D/Math.max(tmp.distanceTo(camera.position),1e-9)*pxPer;
    let vis=f>.005&&dist<8e6;
    if(e.body)vis=vis&&rp>.35;
    else if(!e.hidden&&!e.anchor&&!e.comet&&e.cat!=='Large-Scale Structure')vis=vis&&rp>.25;
    if(e.cat==='Stars'&&logD<20.3&&dist<8e6)vis=f>.005;
    if(e.comet)vis=logD<13.8&&dist<8e6;
    if(e===sunE)vis=logD<19&&dist<8e6;
    g.visible=vis;
    if(!vis)continue;
    g.position.copy(tmp);g.scale.setScalar(e.unit/D);
    for(const [m,base] of e.mats){if(m.uniforms){if(m.uniforms.uOpacity)m.uniforms.uOpacity.value=base*f;}else m.opacity=base*f;}
  }
  orbitGroup.visible=orbitGroup.visible&&showOrbits;

  // planets: spin, atmosphere and ring lighting
  for(const e of [...planets,...moons]){
    if(e.orbit&&e.group){ // hide own orbit line when very close
      e.orbit.visible=!(focus===e&&logD<Math.log10(e.radius)+3);
    }
    if(e.orbitG){
      const v=showOrbits&&logD<Math.log10(e.a)+1.3&&logD>Math.log10(e.a)-1.6&&focus.pos.distanceTo(e.parent.pos)<e.a*40;
      e.orbitG.visible=v&&!(focus===e&&logD<Math.log10(e.radius)+2);
      if(v){e.orbitG.position.copy(e.parent.pos).sub(camT).divideScalar(D);e.orbitG.scale.setScalar(1/D);}
    }
    if(!e.group.visible)continue;
    const appPx=e.radius/D/Math.max(e.group.position.distanceTo(camera.position),1e-9)*pxPer;
    if(appPx>8)ensureTex(e.name);
    const P=e.P,spin=(days*24/(P.spinH||24))%1*6.283185;
    P.mesh.rotation.y=spin;
    if(e.name==='Earth'){P.mesh.rotation.y=((280.46061837+360.98564736629*days)%360)*DEG;const drift=(days*.03)%1;P.clouds.rotation.y=P.mesh.rotation.y+drift*6.283185;P.off.value=drift;}
    const geo=appPx>60?sphereHi:sphereLo;
    if(P.mesh.geometry!==geo){P.mesh.geometry=geo;if(P.clouds)P.clouds.geometry=geo;}
    if(P.atm||P.rings){
      e.group.updateMatrixWorld(true);
      P.tilt.getWorldQuaternion(qi).invert();
      tmp2.copy(e.pos).negate().normalize().applyQuaternion(qi); // sun dir in tilt frame
      tmp.copy(camera.position).sub(e.group.position).applyQuaternion(qi).divideScalar(e.radius/D);
      if(P.atm){P.atm.material.uniforms.uSun.value.copy(tmp2);P.atm.material.uniforms.uCam.value.copy(tmp);}
      if(P.rings){P.rings.material.uniforms.uSun.value.copy(tmp2);P.rings.material.uniforms.uCam.value.copy(tmp);
        P.sunLocal.value.copy(tmp2).applyAxisAngle(tmp.set(0,1,0),-spin);}
    }
  }

  // spacecraft orbits & gentle rotation
  for(const e of craft){
    if(e.orbitG){
      const v=showOrbits&&logD<Math.log10(e.a)+1.8&&logD>Math.log10(e.a)-1.2&&camT.distanceTo(e.parent.pos)<e.a*40;
      e.orbitG.visible=v;
      if(v){e.orbitG.position.copy(e.parent.pos).sub(camT).divideScalar(D);e.orbitG.scale.setScalar(1/D);}
    }
    if(e.group.visible){
      e.group.rotation.y=uTime.value*(e.dir?.12:.18);
    }
  }

  // comets
  for(const e of comets){
    if(!e.group.visible)continue;
    const r=e.pos.length()/AU,len=Math.min(.6,.28/(r*r*.4+.4)+.012)*AU;
    const dir=tmp.copy(e.pos).normalize();
    kepler(e.el,days+1,tmp2).sub(e.pos).normalize().negate();
    for(const t of [e.comet.ion,e.comet.dust]){const u=t.material.uniforms;u.uDir.value.copy(dir);u.uVel.value.copy(tmp2);u.uLen.value=len*(t===e.comet.dust?.65:1);}
    const d2=e.group.position.distanceTo(camera.position)*D;
    e.comet.coma.scale.setScalar(Math.min(Math.max(len*.04,d2*.012),d2*.25));
  }

  // binaries & spinners
  for(const b of binaries){const a=(days/b.per)*6.283185%6.283185+.7;b.a.position.set(Math.cos(a)*b.ra,0,Math.sin(a)*b.ra);b.b.position.set(-Math.cos(a)*b.rb,0,-Math.sin(a)*b.rb);}
  for(const s of spinners)s.o.rotation.y+=dt*s.rate;

  // stellar coronas: billboard and minimum apparent size
  scene.updateMatrixWorld();
  for(const c of coronas){
    if(!c.g.visible&&!c.g.parent?.visible)continue;
    c.g.getWorldPosition(tmp);
    const sc=c.g.getWorldScale(tmp2).x;
    const dist=tmp.distanceTo(camera.position);
    c.g.getWorldQuaternion(qi).invert();c.c.quaternion.copy(qi).multiply(camera.quaternion);
    const apparent=c.radius*sc/dist;
    c.f.scale.setScalar(Math.max(c.radius*3,dist*c.glow*3/sc));
    c.f.material.opacity=.95*(1-smooth(.01,.12,apparent))+.08;
  }

  // ray-marched objects need the camera in local space
  for(const {mesh,e} of localShaders){if(e.group.visible){mesh.updateWorldMatrix(true,false);localCam(mesh,mesh.material.uniforms.uCam);}}

  earthBar.style.display=!hudHidden&&focus===byName.Earth&&byName.Earth.group.visible&&logD<9.0?'flex':'none';
  $('tourBar').style.display=tourCtrl.isActive()&&!hudHidden?'flex':'none';
  const catF=smooth(15.3,16.2,logD)*(1-smooth(22.8,24,logD));
  catPts.visible=catF>.01;
  if(catPts.visible){catPts.material.uniforms.uOpacity.value=catF*catPts.material.userData.base;catPts.scale.setScalar(1/D);catPts.position.copy(camT).multiplyScalar(-1/D);}
  renderer.render(scene,camera);
  if(enableBloom)bloom();

  // constellation & grid labels
  for(const c of constLabels){
    const show=showConst&&!hudHidden&&skyF>.1;
    let s=null;
    if(show){tmp.copy(c.dir).multiplyScalar(CONST_R);s=project(tmp);}
    const on=!!s&&s.x>0&&s.x<innerWidth&&s.y>0&&s.y<innerHeight;
    c.el.style.display=on?'block':'none';
    if(on){c.el.style.opacity=(skyF*.82).toFixed(2);c.el.style.transform=`translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;}
  }
  for(const [gr,mode] of [[eclGrid,1],[galGrid,2]]){
    const show=gridMode===mode&&!hudHidden&&gridF>.1;
    for(const c of gr.lbs){
      let s=null;
      if(show){tmp.copy(c.dir).multiplyScalar(CONST_R);s=project(tmp);}
      const on=!!s&&s.x>0&&s.x<innerWidth&&s.y>0&&s.y<innerHeight;
      c.el.style.display=on?'block':'none';
      if(on){c.el.style.opacity=(gridF*.85).toFixed(2);c.el.style.transform=`translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;}
    }
  }

  // labels with de-cluttering (+ hide behind open #info popover)
  const boxes=[];
  const infoOpen=!hudHidden&&$('info').classList.contains('open');
  const infoRect=infoOpen?$('info').getBoundingClientRect():null;
  const lab=[...proxies,...labelled];
  for(const e of lab){
    if(!e.el_)e.el_=labelFor(e);
    const el=e.el_;let show=showLabels&&!e.anchor&&logD>=e.label[0]&&logD<=e.label[1];
    if(e===selected&&!e.anchor&&logD>e.label[0])show=showLabels&&logD<e.label[1]+1;
    if(show&&e.parent&&e!==selected&&camT.distanceTo(e.parent.pos)>e.a*40)show=false;
    let s;
    if(show){tmp.copy(e.pos).sub(camT).divideScalar(D);s=tmp.length()<3e5?project(tmp):null;show=!!s&&s.x>0&&s.x<innerWidth&&s.y>0&&s.y<innerHeight;
      if(show&&e.radius/D/s.z*pxPer>innerHeight*.12&&!e.here)show=false;
      if(show&&focus.body&&e!==focus){const fs=project(tmp2.copy(focus.pos).sub(camT).divideScalar(D));if(fs&&s.z>fs.z&&Math.hypot(s.x-fs.x,s.y-fs.y)<focus.radius/D/fs.z*pxPer*1.04)show=false;}}
    if(show){
      const w=e.name.length*6.3+16;
      if(infoRect&&s.x+w>infoRect.left-4&&s.x<infoRect.right+4&&s.y+8>infoRect.top-4&&s.y-10<infoRect.bottom+4)show=false;
      if(show){for(const b of boxes){if(s.x<b[0]+b[2]&&s.x+w>b[0]&&Math.abs(s.y-b[1])<14){show=false;break;}}}
      if(show)boxes.push([s.x,s.y,w]);
    }
    el.style.display=show?'block':'none';
    if(show)el.style.transform=`translate(${s.x}px,${s.y}px)`;
  }

  // HUD & shareable URL hash
  uiT+=dt;
  if(uiT>.1){
    uiT=0;
    const vals={uKm:D/1000,uAu:D/AU,uLy:D/LY,uMpc:D/MPC},units={uKm:' km',uAu:' AU',uLy:' ly',uMpc:' Mpc'},main=logD<10.5?'uKm':logD<15?'uAu':logD<22?'uLy':'uMpc';
    for(const k in vals){const el=$(k);el.querySelector('b').textContent=fmt(vals[k]);el.classList.toggle('hi',k===main);}
    $('hiVal').textContent=fmt(vals[main])+units[main];
    $('regime').textContent='· '+REGIMES.find(r=>logD<r[0])[1];
    const sc=$('scale');
    if(document.activeElement!==sc)sc.value=logD;
    sc.style.setProperty('--p',clamp((logD-6)/21.1*100,0,100).toFixed(2)+'%');
    const dms=Date.UTC(2000,0,1,12)+days*864e5,dd=new Date(dms);
    $('date').textContent=isNaN(dd)?'—':dd.getUTCFullYear()+'-'+String(dd.getUTCMonth()+1).padStart(2,'0')+'-'+String(dd.getUTCDate()).padStart(2,'0');
    syncHash(dt);
  }

  // adaptive resolution to hold 60 fps (+ Auto quality fallback)
  frames++;fpsT+=dt;
  if(fpsT>1.5){
    const fps=frames/fpsT;frames=0;fpsT=0;
    if(qualityMode==='auto'&&qualityTier==='high'){
      if(fps<36){lowFpsStrikes++;if(lowFpsStrikes>=2){applyQualityTier('lite');toast('Switched to Lite quality for smoother FPS');return;}}
      else lowFpsStrikes=0;
    }
    let n=dpr;if(fps<48)n=Math.max(.6,dpr*.85);else if(fps>57)n=Math.min(maxDPR,dpr*1.07);
    if(Math.abs(n-dpr)>.02){dpr=n;uDpr.value=n;renderer.setPixelRatio(n);}
  }
}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);if($('compare').style.display==='flex')drawCompare();});

/* ================= SHAREABLE URL HASH STATE ================= */
let hashT=0,lastHash='';
function syncHash(dt){
  hashT+=dt;if(hashT<.05)return;hashT=0;
  const p=new URLSearchParams();
  p.set('f',focus.name);
  p.set('d',logD.toFixed(3));
  p.set('t',days.toFixed(2));
  const cp=camera.position;
  p.set('c',`${cp.x.toFixed(3)},${cp.y.toFixed(3)},${cp.z.toFixed(3)}`);
  if(offset.lengthSq()>1)p.set('off',`${offset.x.toExponential(3)},${offset.y.toExponential(3)},${offset.z.toExponential(3)}`);
  if(!showLabels)p.set('l','0');
  if(!showOrbits)p.set('o','0');
  if(showConst)p.set('cs','1');
  if(gridMode)p.set('gr',String(gridMode));
  const h='#'+p.toString();
  if(h!==lastHash){lastHash=h;history.replaceState(null,'',h);}
}
function loadHash(){
  const raw=location.hash.slice(1);if(!raw)return false;
  try{
    const p=new URLSearchParams(raw);
    const t=parseFloat(p.get('t'));if(Number.isFinite(t))days=t;
    updatePositions();
    const fn=p.get('f');
    if(fn){const e=byName[fn]||findCatalog(fn,true);if(e)focus=e;}
    const d=parseFloat(p.get('d'));if(Number.isFinite(d))logD=targetLog=clamp(d,floorLog(),27.1);
    const cs=p.get('c');
    if(cs){const v=cs.split(',').map(Number);if(v.length===3&&v.every(Number.isFinite)&&Math.hypot(...v)>0)camera.position.set(v[0],v[1],v[2]).normalize();}
    const os=p.get('off');
    if(os){const v=os.split(',').map(Number);if(v.length===3&&v.every(Number.isFinite))offset.set(v[0],v[1],v[2]);}
    if(p.get('l')==='0'){showLabels=false;$('tLabels').classList.remove('on');}
    if(p.get('o')==='0'){showOrbits=false;$('tOrbits').classList.remove('on');}
    if(p.get('cs')==='1'){showConst=true;$('tConst').classList.add('on');}
    const gm=parseInt(p.get('gr'),10);if(gm===1||gm===2){gridMode=gm;syncGridBtn();}
    lastHash='#'+raw;
    return !!cs;
  }catch{return false;}
}

updatePositions();
setQualityMode(qualityMode,false);
const hasCam=loadHash();
camT.copy(focus.pos).add(offset);
// open on Earth's day side when no hash camera direction is provided
if(!hasCam)camera.position.copy(focus.pos).negate().normalize().applyAxisAngle(new V3(0,1,0),.75).add(new V3(0,.22,0)).normalize();
select(focus);if(innerWidth<860)$('info').classList.remove('open');
frame();
$('load').style.opacity=0;setTimeout(()=>$('load').remove(),900);
