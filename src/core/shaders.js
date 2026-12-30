// Shared GLSL shader chunks for COSMOS
export const NOISE=`
uniform highp sampler3D uNoise;
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return texture(uNoise,(i+f+.5)/64.).r;}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;

export const PVS=`
attribute vec3 aColor;attribute float aSize;uniform float uH,uMax,uFixed,uDpr;varying vec3 vC;varying float vA,vS;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
  float s=length(modelMatrix[0].xyz);
  float px=uFixed>.5?aSize*uDpr:aSize*s*uH/max(-mv.z,1e-6);
  vA=clamp(px,.22,1.);vS=uFixed>.5?smoothstep(4.,7.,px):0.;gl_PointSize=clamp(px,1.3,uMax*uDpr);vC=aColor;
}`;

export const PFS=`varying vec3 vC;varying float vA,vS;
void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;vec2 q=abs(gl_PointCoord-.5)*2.;float a=(exp(-d*d*3.)*.8+exp(-d*d*18.)*.3)*(1.-d*d*d);
a=mix(a,exp(-d*d*9.)+.12*exp(-d*3.)*(1.-d)+.5*(exp(-q.x*28.)+exp(-q.y*28.))*(1.-d)*(1.-d),vS);gl_FragColor=vec4(vC,a*vA*uOpacity);}`;

export const RINGFN=`
float ringD(float r){ // radius in Saturn radii
  if(r<1.24||r>2.33)return 0.;
  float n=noise(vec3(r*60.,1.,1.))*.6+noise(vec3(r*230.,2.,2.))*.4;
  float aa=fwidth(r);
  n=mix(n,noise(vec3(r*700.,3.,3.)),.35*(1.-smoothstep(.0005,.002,aa)));
  float d=0.;
  if(r<1.525)d=.18+.18*n;                         // C ring
  else if(r<1.95)d=.65+.55*n;                     // B ring
  else if(r<2.025)d=.04+.06*step(.7,n);           // Cassini division
  else if(r<2.27)d=.45+.4*n;                      // A ring
  else d=smoothstep(.006,.0,abs(r-2.326))*.6;     // F ring
  d*=smoothstep(.0035-aa,.0035+aa,abs(r-2.214));d*=1.-.7*(1.-smoothstep(.0015,.0015+aa,abs(r-2.265)));       // Encke gap
  return clamp(d*smoothstep(1.24,1.27,r),0.,1.);
}
`;

export const ORBVS=`
uniform float uDays;
vec3 orbit(vec4 o){ // a(AU), phase, inclination, node
  float n=0.01720209895/pow(o.x,1.5);
  float t=o.y+n*uDays;
  vec3 p=vec3(cos(t)*o.x,0.,-sin(t)*o.x);
  float ci=cos(o.z),si=sin(o.z);p=vec3(p.x,p.y*ci-p.z*si,p.y*si+p.z*ci);
  float c=cos(o.w),s=sin(o.w);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}`;
