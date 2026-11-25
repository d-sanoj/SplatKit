// SplatKit core: maths, seeded randomness, signed-distance shapes and the even-spacing splat sampler.
// Pure JavaScript with no browser or three.js dependency, so Node can load it too (validation, hashing, tests).

/* ---------------- seeded randomness ----------------
   Every asset build reseeds from its own key, so a cached asset never shifts the random
   stream of anything built after it. Same scene + same seed = the same pixels every run. */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
let gen=mulberry32(4242);
export const rnd=()=>gen();
export function hashStr(s){let h=2166136261>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
export function seed(v){gen=mulberry32(typeof v==='number'?v:hashStr(String(v)));}

/* ---------------- maths and colour ---------------- */
export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const TAU=Math.PI*2;
export const lerp=(a,b,k)=>a+(b-a)*k;
export const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const hex=h=>{if(typeof h==='string')h=parseInt(h.replace('#',''),16);return [((h>>16)&255)/255,((h>>8)&255)/255,(h&255)/255];};
export const col=c=>Array.isArray(c)?c:hex(c);
export const mixc=(a,b,t)=>{t=clamp(t,0,1);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];};
export const vary=(c,amt)=>{const k=1-amt+rnd()*amt*2;return [c[0]*k,c[1]*k,c[2]*k];};
export const mul=(c,k)=>[c[0]*k,c[1]*k,c[2]*k];
export const nrm=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function noise3(x,y,z){return (Math.sin(x*1.7+Math.sin(z*1.3))*Math.sin(z*1.9+Math.sin(y*1.1))+0.5*Math.sin(y*2.3+Math.sin(x*0.7)))/1.5;}

/* ---------------- signed distance functions ---------------- */
export function sdSphere(x,y,z,cx,cy,cz,r){const dx=x-cx,dy=y-cy,dz=z-cz;return Math.sqrt(dx*dx+dy*dy+dz*dz)-r;}
export function sdBox(x,y,z,cx,cy,cz,hx,hy,hz){const qx=Math.abs(x-cx)-hx,qy=Math.abs(y-cy)-hy,qz=Math.abs(z-cz)-hz;const ox=Math.max(qx,0),oy=Math.max(qy,0),oz=Math.max(qz,0);return Math.sqrt(ox*ox+oy*oy+oz*oz)+Math.min(Math.max(qx,Math.max(qy,qz)),0);}
export function sdCylY(x,y,z,cx,cy,cz,r,h){const dx=Math.sqrt((x-cx)*(x-cx)+(z-cz)*(z-cz))-r,dy=Math.abs(y-cy)-h;const ox=Math.max(dx,0),oy=Math.max(dy,0);return Math.min(Math.max(dx,dy),0)+Math.sqrt(ox*ox+oy*oy);}
export function sdCone(x,y,z,cx,cy,cz,h,r1,r2){const qx=Math.sqrt((x-cx)*(x-cx)+(z-cz)*(z-cz)),qy=y-cy;const k1x=r2,k1y=h,k2x=r2-r1,k2y=2*h;const cax=qx-Math.min(qx,qy<0?r1:r2),cay=Math.abs(qy)-h;const tt=clamp(((k1x-qx)*k2x+(k1y-qy)*k2y)/(k2x*k2x+k2y*k2y),0,1);const cbx=qx-k1x+k2x*tt,cby=qy-k1y+k2y*tt;const s=(cbx<0&&cay<0)?-1:1;return s*Math.sqrt(Math.min(cax*cax+cay*cay,cbx*cbx+cby*cby));}
export function sdEll(x,y,z,rx,ry,rz){const ax=x/rx,ay=y/ry,az=z/rz;const k0=Math.sqrt(ax*ax+ay*ay+az*az);const bx=x/(rx*rx),by=y/(ry*ry),bz=z/(rz*rz);const k1=Math.sqrt(bx*bx+by*by+bz*bz)||1e-6;return k0*(k0-1)/k1;}
export function sdCap(x,y,z,a,b,r){const pax=x-a[0],pay=y-a[1],paz=z-a[2],bax=b[0]-a[0],bay=b[1]-a[1],baz=b[2]-a[2];const h=clamp((pax*bax+pay*bay+paz*baz)/(bax*bax+bay*bay+baz*baz),0,1);const dx=pax-bax*h,dy=pay-bay*h,dz=paz-baz*h;return Math.sqrt(dx*dx+dy*dy+dz*dz)-r;}
export function sdRC(x,y,z,a,b,r1,r2){
  const bax=b[0]-a[0],bay=b[1]-a[1],baz=b[2]-a[2];const l2=bax*bax+bay*bay+baz*baz;const rr=r1-r2;const a2=l2-rr*rr;const il2=1/l2;
  const pax=x-a[0],pay=y-a[1],paz=z-a[2];const yy=pax*bax+pay*bay+paz*baz;const zz=yy-l2;
  const qx=pax*l2-bax*yy,qy=pay*l2-bay*yy,qz=paz*l2-baz*yy;const x2=qx*qx+qy*qy+qz*qz;const y2=yy*yy*l2;const z2=zz*zz*l2;
  const k=Math.sign(rr)*rr*rr*x2;
  if(Math.sign(zz)*a2*z2>k)return Math.sqrt(x2+z2)*il2-r2;
  if(Math.sign(yy)*a2*y2<k)return Math.sqrt(x2+y2)*il2-r1;
  return (Math.sqrt(x2*a2*il2)+yy*rr)*il2-r1;
}
export function smin(a,b,k){if(k<=0)return Math.min(a,b);const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*0.25;}

/* ---------------- parts ----------------
   A part is {d, c, k, res, aspect, flow, shape}:
   d      signed distance function
   c      colour [r,g,b] or a function (x,y,z,n) => colour
   k      blend radius with neighbouring parts (0 = hard join)
   res    splat spacing multiplier (smaller = finer detail)
   aspect splat length/width (1 round, 2+ strands, fur, cloth)
   flow   'down' | 'around' | 'x' | [x,y,z]: direction the long axis follows
   shape  0 soft oval, 1 rounded square (hard materials) */
const mk=(d,c,k,o)=>Object.assign({d,c:typeof c==='function'?c:col(c),k},o||{});
export const S=(cx,cy,cz,r,c,k,o)=>mk((x,y,z)=>sdSphere(x,y,z,cx,cy,cz,r),c,k,o);
export const E=(cx,cy,cz,rx,ry,rz,c,k,o)=>mk((x,y,z)=>sdEll(x-cx,y-cy,z-cz,rx,ry,rz),c,k,o);
export const Cy=(cx,cy,cz,r,h,c,k,o)=>mk((x,y,z)=>sdCylY(x,y,z,cx,cy,cz,r,h),c,k,o);
export const Co=(cx,cy,cz,h,r1,r2,c,k,o)=>mk((x,y,z)=>sdCone(x,y,z,cx,cy,cz,h,r1,r2),c,k,o);
export const RB=(cx,cy,cz,hx,hy,hz,r,c,k,o)=>mk((x,y,z)=>sdBox(x,y,z,cx,cy,cz,hx-r,hy-r,hz-r)-r,c,k,Object.assign({shape:1},o||{}));
export const Cap=(a,b,r,c,k,o)=>mk((x,y,z)=>sdCap(x,y,z,a,b,r),c,k,o);
export const RC=(a,b,r1,r2,c,k,o)=>mk((x,y,z)=>sdRC(x,y,z,a,b,r1,r2),c,k,o);
export const F=(d,c,k,o)=>mk(d,c,k,o);
export function nz(p,amp,freq){const d0=p.d;p.d=(x,y,z)=>d0(x,y,z)+noise3(x*freq,y*freq,z*freq)*amp;return p;}
export function folds(p,amp,n,cx=0,cz=0){const d0=p.d;p.d=(x,y,z)=>d0(x,y,z)+Math.sin(Math.atan2(z-cz,x-cx)*n+y*3)*amp;return p;}
export function model(parts,k=0.035){
  const f=(x,y,z)=>{let d=1e9;for(const p of parts){const pd=p.d(x,y,z);d=d===1e9?pd:smin(d,pd,p.k??k);}return d;};
  const part=(x,y,z)=>{let best=1e9,bp=parts[0];for(const p of parts){const d=p.d(x,y,z);if(d<best){best=d;bp=p;}}return bp;};
  return {f,part};
}

/* ---------------- splat buffer ----------------
   kinds: 0 surface splat (oriented oval), 1 grass blade */
export class Splats{
  constructor(){this.p=[];this.c=[];this.s=[];this.k=[];this.n=[];this.t=[];this.h=[];}
  push(x,y,z,c,sx,sy,k=0,n=[0,0,1],t=[1,0,0],shape=0){this.p.push(x,y,z);this.c.push(c[0],c[1],c[2]);this.s.push(sx,sy);this.k.push(k);this.n.push(n[0],n[1],n[2]);this.t.push(t[0],t[1],t[2]);this.h.push(shape);}
  get count(){return this.k.length;}
}

/* ---------------- even-spacing sampler ---------------- */
function grad(f,x,y,z,e){const a=f(x+e,y-e,z-e),b=f(x-e,y-e,z+e),c=f(x-e,y+e,z-e),d=f(x+e,y+e,z+e);return [a-b-c+d,-a-b+c+d,-a+b-c+d];}
export function normalAt(f,x,y,z){return nrm(grad(f,x,y,z,0.002));}
function project(f,x,y,z){for(let i=0;i<8;i++){const d=f(x,y,z);if(Math.abs(d)<0.0008)break;const g=nrm(grad(f,x,y,z,0.0015));x-=g[0]*d;y-=g[1]*d;z-=g[2]*d;}return [x,y,z,f(x,y,z)];}
class Grid{
  constructor(cell){this.cell=cell;this.m=new Map();}
  key(i,j,l){return ((i+2048)*4096+(j+2048))*4096+(l+2048);}
  add(x,y,z,r){const c=this.cell,key=this.key(Math.floor(x/c),Math.floor(y/c),Math.floor(z/c));let a=this.m.get(key);if(!a){a=[];this.m.set(key,a);}a.push(x,y,z,r);}
  near(x,y,z,r){const c=this.cell,i0=Math.floor(x/c),j0=Math.floor(y/c),l0=Math.floor(z/c);
    for(let i=i0-1;i<=i0+1;i++)for(let j=j0-1;j<=j0+1;j++)for(let l=l0-1;l<=l0+1;l++){const a=this.m.get(this.key(i,j,l));if(!a)continue;
      for(let q=0;q<a.length;q+=4){const dx=a[q]-x,dy=a[q+1]-y,dz=a[q+2]-z,m=(r+a[q+3])*0.5;if(dx*dx+dy*dy+dz*dz<m*m)return true;}}
    return false;}
}
const inBox=(x,y,z,b)=>x>=b[0]&&x<=b[3]&&y>=b[1]&&y<=b[4]&&z>=b[2]&&z<=b[5];
function tangentFor(part,n){
  let t;const fl=part.flow;
  if(fl==='down')t=[0,-1,0];else if(fl==='around')t=cross(n,[0,1,0]);else if(fl==='x')t=[1,0,0];else if(Array.isArray(fl))t=fl;else t=[rnd()-0.5,rnd()-0.5,rnd()-0.5];
  const d=dot(t,n);t=[t[0]-n[0]*d,t[1]-n[1]*d,t[2]-n[2]*d];const l=Math.hypot(t[0],t[1],t[2]);
  if(l<1e-4){const a=Math.abs(n[1])<0.9?[0,1,0]:[1,0,0];return nrm(cross(n,a));}
  return [t[0]/l,t[1]/l,t[2]/l];
}
// Cover a model's surface with evenly spaced oriented splats (albedo only; lighting happens on the GPU).
// box = [x0,y0,z0,x1,y1,z1] search bounds, r = base spacing in metres.
export function sample(buf,m,box,r,{max=60000,fail=1800,size=2.1}={}){
  const grid=new Grid(r);const pts=[];let acc=0,streak=0,iter=0;
  while(acc<max&&streak<fail&&iter<max*80){
    iter++;let sx,sy,sz;
    if(pts.length&&rnd()<0.8){const q=pts[(rnd()*pts.length)|0];const u=rnd()*2-1,a=rnd()*TAU,s=Math.sqrt(1-u*u),d=q[3]*(1.05+rnd()*1.1);sx=q[0]+s*Math.cos(a)*d;sy=q[1]+u*d;sz=q[2]+s*Math.sin(a)*d;}
    else{sx=box[0]+rnd()*(box[3]-box[0]);sy=box[1]+rnd()*(box[4]-box[1]);sz=box[2]+rnd()*(box[5]-box[2]);}
    const [x,y,z,d]=project(m.f,sx,sy,sz);
    if(Math.abs(d)>0.003||!inBox(x,y,z,box)){streak++;continue;}
    const part=m.part(x,y,z);const rl=r*(part.res??1);
    if(grid.near(x,y,z,rl)){streak++;continue;}
    streak=0;grid.add(x,y,z,rl);pts.push([x,y,z,rl]);
    const nn=normalAt(m.f,x,y,z);
    const base=typeof part.c==='function'?part.c(x,y,z,nn):vary(part.c,0.05);
    const asp=part.aspect??(1.1+rnd()*0.5);const s=rl*size*(0.9+rnd()*0.2);
    buf.push(x,y,z,base,s*asp,s,0,nn,tangentFor(part,nn),part.shape??0);acc++;
  }
  return acc;
}
// march from in front of p back along dir to find the surface
export function stick(m,p,dir){const d=nrm(dir);let x=p[0]+d[0]*0.45,y=p[1]+d[1]*0.45,z=p[2]+d[2]*0.45;for(let i=0;i<80;i++){const h=m.f(x,y,z);if(h<0.0004)break;const s=Math.max(h,0.0008);x-=d[0]*s;y-=d[1]*s;z-=d[2]*s;}return {p:[x,y,z],n:normalAt(m.f,x,y,z)};}
// lay a flat mark (eye, stripe, button) on a surface hit; layer lifts it above earlier marks
export function lay(b,hit,c,sx,sy,layer=0,t=[1,0,0],shape=0){const n=hit.n,o=0.0015+layer*0.0012;b.push(hit.p[0]+n[0]*o,hit.p[1]+n[1]*o,hit.p[2]+n[2]*o,c,sx,sy,0,n,t,shape);}

// everything a custom character or prop function receives as its toolkit
export const kit={S,E,Cy,Co,RB,Cap,RC,F,nz,folds,model,sample,stick,lay,hex,col,mixc,vary,mul,noise3,rnd,clamp,TAU,Splats};
export const ENGINE_VERSION='0.1.0';
