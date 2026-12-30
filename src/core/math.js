import * as THREE from 'three';
import { AU, LY, DEG, C_LIGHT } from './constants.js';

export const V3 = THREE.Vector3;
export const rnd = Math.random;
export const gauss=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(6.28318*rnd());
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export const rv=()=>new V3(gauss(),gauss(),gauss()).normalize();

export function eq(ra,dec){ // equatorial -> ecliptic -> three.js axes
  const a=ra*DEG,d=dec*DEG,e=23.439*DEG;
  const x=Math.cos(d)*Math.cos(a),y=Math.cos(d)*Math.sin(a),z=Math.sin(d);
  return new V3(x,-y*Math.sin(e)+z*Math.cos(e),-(y*Math.cos(e)+z*Math.sin(e)));
}

export const GC_DIR=eq(266.417,-29.008);
export const NGP=eq(192.859,27.128);
NGP.addScaledVector(GC_DIR,-NGP.dot(GC_DIR)).normalize();
export const GALQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(GC_DIR,NGP,GC_DIR.clone().cross(NGP)));

export function orbitPos(el,E,out){
  const [a,e,I,,wp,O]=el, w=(wp-O)*DEG, i=I*DEG, o=O*DEG;
  const x=a*(Math.cos(E)-e), y=a*Math.sqrt(1-e*e)*Math.sin(E);
  const cw=Math.cos(w),sw=Math.sin(w),co=Math.cos(o),so=Math.sin(o),ci=Math.cos(i),si=Math.sin(i);
  const X=(cw*co-sw*so*ci)*x+(-sw*co-cw*so*ci)*y;
  const Y=(cw*so+sw*co*ci)*x+(-sw*so+cw*co*ci)*y;
  const Z=(sw*si)*x+(cw*si)*y;
  return out.set(X,Z,-Y).multiplyScalar(AU);
}
export function kepler(el,days,out){
  let M=((el[3]-el[4]+el[6]*days/36525)%360)*DEG;
  if(M>Math.PI)M-=2*Math.PI;if(M<-Math.PI)M+=2*Math.PI;
  let E=el[1]>.8?(M<0?-Math.PI:Math.PI):M;
  for(let k=0;k<30;k++){const step=(E-el[1]*Math.sin(E)-M)/(1-el[1]*Math.cos(E));E-=step;if(Math.abs(step)<1e-10)break;}
  return orbitPos(el,E,out);
}

export function sup(n){return String(n).split('').map(c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[c]??'⁻').join('');}
export function fmt(x){if(x>=1e6||x<1e-3){const e=Math.floor(Math.log10(x));return (x/10**e).toFixed(2)+'×10'+sup(e);}return x>=100?Math.round(x).toLocaleString():x.toPrecision(3);}
export function fmtLy(x){return x>=1e9?(x/1e9).toFixed(2)+' billion ly':x>=1e6?(x/1e6).toFixed(2)+' million ly':fmt(x)+' ly';}

export function fmtLightTime(m){const s=m/C_LIGHT;return s<60?s.toFixed(s<10?2:1)+' sec':s<3600?(s/60).toFixed(1)+' min':s<86400?(s/3600).toFixed(2)+' hr':s<86400*30?(s/86400).toFixed(2)+' days':fmtLy(m/LY);}
