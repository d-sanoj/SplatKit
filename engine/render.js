// SplatKit GPU renderer: one instanced quad per splat. Skinning, lighting, water, sand memory,
// shockwaves and grass bending all run in the vertex shader, so the CPU only uploads a few bone matrices per frame.
import * as THREE from 'three';
THREE.ColorManagement.enabled=false;

export const MAX_SHOCKS=4,MAX_PUSH=8;
// shared uniforms; every splat material references the same objects
export const G={
  uTime:{value:0},
  uSun:{value:new THREE.Vector3(-0.3,0.35,-1)},
  uSunCol:{value:new THREE.Vector3(1.25,0.8,0.52)},
  uAmb:{value:new THREE.Vector3(0.36,0.34,0.5)},
  uFill:{value:new THREE.Vector3(0.55,0.5,0.62)},
  uFog:{value:new THREE.Vector3(0.93,0.6,0.45)},
  uFogRange:{value:new THREE.Vector2(40,170)},
  uShock:{value:Array.from({length:MAX_SHOCKS},()=>new THREE.Vector4(0,0,-99,0))},
  uPush:{value:Array.from({length:MAX_PUSH},()=>new THREE.Vector4(0,0,0,0))},
  uSandTex:{value:null},
  uSandRect:{value:new THREE.Vector4(-20,-20,40,40)}
};

const VERT=`
precision highp float; precision highp sampler2D;
attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iScale; attribute float iKind; attribute vec3 iNrm; attribute vec3 iTan; attribute float iShape; attribute vec2 iBone; attribute float iW;
uniform float uTime, uSkin, uWave, uSand, uLit, uBright, uWaterY; uniform vec3 uSun, uSunCol, uAmb, uFill, uTint; uniform vec2 uFogRange;
uniform sampler2D uBones; uniform sampler2D uSandTex; uniform vec4 uSandRect;
uniform vec4 uShock[${MAX_SHOCKS}]; uniform vec4 uPush[${MAX_PUSH}];
varying vec3 vCol; varying vec2 vUv; varying float vKind; varying float vShape; varying float vFog;
mat4 bone(float i){ int b=int(i+0.5)*4; return mat4(texelFetch(uBones,ivec2(b,0),0),texelFetch(uBones,ivec2(b+1,0),0),texelFetch(uBones,ivec2(b+2,0),0),texelFetch(uBones,ivec2(b+3,0),0)); }
float wave(vec2 p){ return sin(p.x*0.35+uTime*1.3)*0.16+sin(p.y*0.52+p.x*0.21+uTime*0.9)*0.12+sin(p.x*1.3-p.y*0.9+uTime*2.1)*0.04; }
float shock(vec2 p){ float s=0.0; for(int i=0;i<${MAX_SHOCKS};i++){ vec4 k=uShock[i]; float a=uTime-k.z; if(a<0.0||k.w<=0.0) continue; float d=length(p-k.xy)-a*7.5; s+=k.w*exp(-d*d*1.6)*exp(-a*0.55); } return s; }
vec2 shockDir(vec2 p){ vec2 v=vec2(0.0); for(int i=0;i<${MAX_SHOCKS};i++){ vec4 k=uShock[i]; float a=uTime-k.z; if(a<0.0||k.w<=0.0) continue; vec2 d=p-k.xy; float l=length(d); float r=l-a*7.5; v+=d/max(l,1e-3)*k.w*exp(-r*r*1.6)*exp(-a*0.55); } return v; }
void main(){
  vUv=position.xy; vKind=iKind; vShape=iShape;
  vec3 camRight=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 center,n,t; vec2 sc=iScale;
  if(uSkin>0.5){
    mat4 M=bone(iBone.x)*(1.0-iW)+bone(iBone.y)*iW;
    center=(M*vec4(iPos,1.0)).xyz; n=normalize(mat3(M)*iNrm); t=mat3(M)*iTan; sc*=length(M[0].xyz);
  } else { center=(modelMatrix*vec4(iPos,1.0)).xyz; n=normalize(mat3(modelMatrix)*iNrm); t=mat3(modelMatrix)*iTan; sc*=length(modelMatrix[0].xyz); }
  vec3 col=iCol;
  if(uWave>0.5){
    float h=wave(center.xz)+shock(center.xz)*1.4; center.y=uWaterY+h;
    float e=0.3; n=normalize(vec3(-(wave(center.xz+vec2(e,0.0))-wave(center.xz))/e,1.0,-(wave(center.xz+vec2(0.0,e))-wave(center.xz))/e));
    col=mix(col,vec3(0.94,0.92,0.86),smoothstep(0.2,0.32,h));
  }
  if(uSand>0.5){
    vec2 uv=(center.xz-uSandRect.xy)/uSandRect.zw;
    if(uv.x>0.0&&uv.y>0.0&&uv.x<1.0&&uv.y<1.0){ vec4 s=texture2D(uSandTex,uv); float k=smoothstep(s.g,s.g+0.12,uTime)*step(0.0005,abs(s.r)); center.y-=s.r*k; col*=1.0-max(s.r,0.0)*2.2*k; }
    center.y+=shock(center.xz)*0.35;
  }
  vec3 toCam=normalize(cameraPosition-center);
  if(uLit>0.5){
    vec3 sun=normalize(uSun);
    float diff=max(dot(n,sun),0.0), fill=max(dot(n,normalize(vec3(-0.3,0.35,0.85))),0.0), sky=0.6+0.4*n.y, rim=pow(1.0-max(dot(n,toCam),0.0),3.0);
    if(uWave>0.5){ float spec=pow(max(dot(reflect(-toCam,n),sun),0.0),24.0); col+=uSunCol*0.8*spec*1.4; }
    vCol=col*(uAmb*sky+uSunCol*diff+uFill*fill)+uSunCol*0.8*rim*0.45;
  } else vCol=col;
  vCol=vCol*uTint+vec3(1.0,0.72,0.28)*uBright;
  vec3 wp;
  if(iKind<0.5){
    vec3 nb=n; if(dot(nb,toCam)<0.0) nb=-nb; nb=normalize(mix(nb,toCam,0.38));
    t=t-nb*dot(t,nb); float tl=length(t); t=tl>1e-4?t/tl:normalize(cross(nb,vec3(0.0,1.0,0.3)));
    wp=center+t*position.x*sc.x+cross(nb,t)*position.y*sc.y;
  } else {
    vec3 r=normalize(vec3(camRight.x,0.0,camRight.z)+vec3(1e-4,0.0,0.0)); float h=position.y*0.5+0.5;
    vec2 bend=vec2(sin(uTime*1.7+center.x*3.0),cos(uTime*1.3+center.z*3.0))*0.04;
    for(int i=0;i<${MAX_PUSH};i++){ vec2 d=center.xz-uPush[i].xy; float l=length(d); if(uPush[i].z>0.0&&l<uPush[i].z) bend+=d/max(l,1e-3)*(1.0-l/uPush[i].z)*0.18; }
    bend+=shockDir(center.xz)*0.25;
    wp=center+r*position.x*sc.x+vec3(bend.x*h*h,h*2.0*sc.y*(1.0-min(0.6,length(bend))),bend.y*h*h);
  }
  vec4 mv=viewMatrix*vec4(wp,1.0); vFog=smoothstep(uFogRange.x,uFogRange.y,-mv.z);
  gl_Position=projectionMatrix*mv;
}`;
const FRAG=`
precision highp float;
uniform vec3 uFog; varying vec3 vCol; varying vec2 vUv; varying float vKind; varying float vShape; varying float vFog;
void main(){ vec3 col=vCol;
  if(vKind<0.5){ float r2=vShape<0.5?dot(vUv,vUv):pow(pow(abs(vUv.x),4.0)+pow(abs(vUv.y),4.0),0.5); if(exp(-3.0*r2)<0.36) discard; col*=0.93+0.12*(1.0-r2); }
  else { float h=vUv.y*0.5+0.5; if(abs(vUv.x)>1.0-h*0.9) discard; col*=mix(0.62,1.18,h); }
  col=mix(col,uFog,vFog*0.85); gl_FragColor=vec4(col,1.0); }`;

const quad=new THREE.PlaneGeometry(2,2);
const DUMMY=new THREE.DataTexture(new Float32Array(16),4,1,THREE.RGBAFormat,THREE.FloatType);DUMMY.needsUpdate=true;
const A=(a,n)=>new THREE.InstancedBufferAttribute(a instanceof Float32Array?a:new Float32Array(a),n);

// b: a Splats buffer (optionally with .bone and .w arrays for skinning)
export function splatMesh(b,{skin=null,wave=0,sand=0,lit=1,waterY=0}={}){
  const g=new THREE.InstancedBufferGeometry();g.index=quad.index;g.setAttribute('position',quad.getAttribute('position'));
  g.setAttribute('iPos',A(b.p,3));g.setAttribute('iCol',A(b.c,3));g.setAttribute('iScale',A(b.s,2));g.setAttribute('iKind',A(b.k,1));
  g.setAttribute('iNrm',A(b.n,3));g.setAttribute('iTan',A(b.t,3));g.setAttribute('iShape',A(b.h,1));
  g.setAttribute('iBone',A(b.bone||new Float32Array(b.count*2),2));g.setAttribute('iW',A(b.w||new Float32Array(b.count),1));
  g.instanceCount=b.count;
  const mat=new THREE.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,uniforms:{...G,uSkin:{value:skin?1:0},uBones:{value:skin||DUMMY},uWave:{value:wave},uSand:{value:sand},uLit:{value:lit},uWaterY:{value:waterY},uBright:{value:0},uTint:{value:new THREE.Vector3(1,1,1)}}});
  const m=new THREE.Mesh(g,mat);m.frustumCulled=false;m.userData.count=b.count;return m;
}

/* ---------------- GPU particles ----------------
   Stateless: each particle stores spawn position, velocity, spawn time, life, gravity and drag.
   The shader computes where it is at any time, so any frame can be rendered in any order. */
const PVERT=`attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iT; attribute vec3 iCol; attribute float iSize; uniform float uTime; varying vec3 vCol; varying vec2 vUv;
void main(){ vUv=position.xy; float age=uTime-iT.x; float alive=step(0.0,age)*step(age,iT.y); float k=clamp(age/iT.y,0.0,1.0);
  float drag=iT.w; vec3 p=iPos+iVel*(1.0-exp(-drag*age))/max(drag,1e-3)+vec3(0.0,-0.5*iT.z*age*age,0.0);
  vec3 camRight=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 camUp=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  float sz=alive*(1.0-k*k)*iSize; vCol=iCol;
  gl_Position=projectionMatrix*viewMatrix*vec4(p+camRight*position.x*sz+camUp*position.y*sz,1.0); }`;
const PFRAG=`varying vec3 vCol; varying vec2 vUv; void main(){ float r2=dot(vUv,vUv); if(r2>1.0) discard; gl_FragColor=vec4(vCol*(0.6+0.9*exp(-r2*3.0)),1.0); }`;
export class Particles{
  constructor(){this.p=[];this.v=[];this.t=[];this.c=[];this.s=[];this.mesh=null;}
  emit(p,v,t0,life,grav,drag,c,size=0.06){this.p.push(...p);this.v.push(...v);this.t.push(t0,life,grav,drag);this.c.push(...c);this.s.push(size);}
  get count(){return this.s.length;}
  build(scene){
    if(this.mesh){scene.remove(this.mesh);this.mesh.geometry.dispose();}
    const g=new THREE.InstancedBufferGeometry();g.index=quad.index;g.setAttribute('position',quad.getAttribute('position'));
    g.setAttribute('iPos',A(this.p,3));g.setAttribute('iVel',A(this.v,3));g.setAttribute('iT',A(this.t,4));g.setAttribute('iCol',A(this.c,3));g.setAttribute('iSize',A(this.s,1));g.instanceCount=this.count;
    this.mesh=new THREE.Mesh(g,new THREE.ShaderMaterial({vertexShader:PVERT,fragmentShader:PFRAG,uniforms:{uTime:G.uTime}}));this.mesh.frustumCulled=false;scene.add(this.mesh);
  }
}

/* ---------------- post: bloom + colour grade ---------------- */
const V2=`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
export class Post{
  constructor(renderer,W,H){
    this.r=renderer;this.resize(W,H);
    this.fsq=new THREE.Mesh(new THREE.PlaneGeometry(2,2));this.fs=new THREE.Scene();this.fs.add(this.fsq);this.fc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.bright=new THREE.ShaderMaterial({uniforms:{t:{value:null},th:{value:0.72}},vertexShader:V2,fragmentShader:`uniform sampler2D t; uniform float th; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb; float l=dot(c,vec3(0.3,0.55,0.15)); gl_FragColor=vec4(c*smoothstep(th,th+0.33,l),1.0); }`});
    this.blur=new THREE.ShaderMaterial({uniforms:{t:{value:null},d:{value:new THREE.Vector2()}},vertexShader:V2,fragmentShader:`uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ float w[5]; w[0]=0.227; w[1]=0.194; w[2]=0.121; w[3]=0.054; w[4]=0.016; vec3 c=texture2D(t,vUv).rgb*w[0]; for(int i=1;i<5;i++){ c+=texture2D(t,vUv+d*float(i)).rgb*w[i]; c+=texture2D(t,vUv-d*float(i)).rgb*w[i]; } gl_FragColor=vec4(c,1.0); }`});
    this.comp=new THREE.ShaderMaterial({uniforms:{s:{value:null},b:{value:null},bloom:{value:0.85},warm:{value:0},contrast:{value:1.06},vignette:{value:0.5},exposure:{value:1}},vertexShader:V2,fragmentShader:`uniform sampler2D s,b; uniform float bloom,warm,contrast,vignette,exposure; varying vec2 vUv; void main(){ vec3 c=(texture2D(s,vUv).rgb+texture2D(b,vUv).rgb*bloom)*exposure;
      c=mix(c*vec3(0.9,0.95,1.06),c*vec3(1.08,1.0,0.86),clamp(warm*0.5+0.5,0.0,1.0)); c=(c-0.5)*contrast+0.5; vec2 q=vUv-0.5; c*=1.0-dot(q,q)*vignette; gl_FragColor=vec4(c,1.0); }`});
  }
  resize(W,H){this.W=W;this.H=H;this.rtS?.dispose();this.rtA?.dispose();this.rtB?.dispose();
    this.rtS=new THREE.WebGLRenderTarget(W,H,{depthBuffer:true,samples:4});this.rtA=new THREE.WebGLRenderTarget(W>>2,H>>2,{type:THREE.HalfFloatType});this.rtB=new THREE.WebGLRenderTarget(W>>2,H>>2,{type:THREE.HalfFloatType});}
  pass(mat,target){this.fsq.material=mat;this.r.setRenderTarget(target);this.r.render(this.fs,this.fc);}
  render(scene,camera,grade={}){
    this.r.setRenderTarget(this.rtS);this.r.render(scene,camera);
    this.bright.uniforms.t.value=this.rtS.texture;this.pass(this.bright,this.rtA);
    for(let i=0;i<2;i++){this.blur.uniforms.t.value=this.rtA.texture;this.blur.uniforms.d.value.set(4/this.W,0);this.pass(this.blur,this.rtB);this.blur.uniforms.t.value=this.rtB.texture;this.blur.uniforms.d.value.set(0,4/this.H);this.pass(this.blur,this.rtA);}
    const u=this.comp.uniforms;u.s.value=this.rtS.texture;u.b.value=this.rtA.texture;
    u.bloom.value=grade.bloom??0.85;u.warm.value=grade.warm??0;u.contrast.value=grade.contrast??1.06;u.vignette.value=grade.vignette??0.5;u.exposure.value=grade.exposure??1;
    this.pass(this.comp,null);
  }
}
export {THREE};
