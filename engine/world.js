// SplatKit world: ground, platforms, rocks, water, grass, trees, distant silhouettes and the sky.
// The ground remembers contacts (footprints, impacts) in a float texture: R = depth, G = time pressed.
import * as THREE from 'three';
import {Splats,sample,col,mixc,vary,mul,noise3,rnd,TAU,sdBox,seed} from './core.js';
import {G,splatMesh} from './render.js';

export const SKIES={
  sunset:{stops:['#1a1638','#5a3a66','#d0684a','#f5a050','#f8c070'],sun:[-0.3,0.35,-1],sunCol:[1.25,0.8,0.52],amb:[0.36,0.34,0.5],fill:[0.55,0.5,0.62],fog:[0.93,0.6,0.45],disc:[-38,12,-160]},
  day:{stops:['#3d7cc9','#6ea6e0','#a9d0f0','#d8ecf8','#eef6fb'],sun:[0.4,0.8,0.3],sunCol:[0.78,0.74,0.66],amb:[0.3,0.34,0.42],fill:[0.22,0.25,0.3],fog:[0.82,0.89,0.96],disc:null},
  dawn:{stops:['#2a3a6a','#6a6a9a','#e0a0a0','#f8d0a8','#fde8c8'],sun:[0.6,0.25,-1],sunCol:[1.2,0.92,0.7],amb:[0.42,0.42,0.58],fill:[0.55,0.55,0.66],fog:[0.95,0.82,0.72],disc:[40,9,-160]},
  night:{stops:['#05060f','#0b1028','#16224a','#22346a','#2e4680'],sun:[-0.4,0.6,-0.5],sunCol:[0.45,0.55,0.85],amb:[0.2,0.24,0.4],fill:[0.25,0.3,0.45],fog:[0.12,0.16,0.3],disc:[-30,30,-160],moon:true}
};
const GROUNDS={sand:[0xe6c89a,0xd4b080],grass:[0x7ea648,0x95b85a],snow:[0xf2f4f8,0xdde4ee],stone:[0x8a8580,0x77726e],dirt:[0x9a7452,0x86623f]};

export class World{
  constructor(cfg={}){
    this.cfg=cfg;
    const g=cfg.ground||{};this.size=g.size||[40,30];this.center=g.center||[0,0];
    this.platforms=(cfg.platforms||[]).map(p=>({x0:p.box[0],z0:p.box[1],x1:p.box[2],z1:p.box[3],h:p.h??0.7,color:p.color}));
    this.shore=cfg.water?.shore??null;this.waterY=cfg.water?.level??-0.32;
    const [w,d]=this.size,[cx,cz]=this.center;
    G.uSandRect.value.set(cx-w/2,cz-d/2,w,d);this.SW=Math.min(1024,Math.round(w*12));this.SH=Math.min(1024,Math.round(d*12));
    this.sand=new Float32Array(this.SW*this.SH*4);
    this.tex=new THREE.DataTexture(this.sand,this.SW,this.SH,THREE.RGBAFormat,THREE.FloatType);this.tex.magFilter=this.tex.minFilter=THREE.LinearFilter;this.tex.needsUpdate=true;G.uSandTex.value=this.tex;
  }
  ground(x,z){const g=this.cfg.ground||{};let h=noise3(x*0.4,0,z*0.4)*(g.bumps??0.04);
    for(const h0 of (this.cfg.hills||[])){const d=Math.hypot(x-h0.at[0],z-h0.at[1])/h0.r;if(d<1)h+=h0.h*(0.5+0.5*Math.cos(d*Math.PI));}
    if(this.shore!=null&&z<this.shore)h=-0.25*Math.min(1,(this.shore-z)/1.5)-0.04;return h;}
  height(x,z){for(const p of this.platforms)if(x>p.x0&&x<p.x1&&z>p.z0&&z<p.z1)return p.h;return this.ground(x,z);}
  // press a mark into the ground: ellipse rx,rz metres, depth metres, appears at time t
  stamp(x,z,rx,rz,depth,time,rot=0){
    const R=G.uSandRect.value,SW=this.SW,SH=this.SH,cx=(x-R.x)/R.z*SW,cz=(z-R.y)/R.w*SH,px=Math.max(0.6,rx/R.z*SW),pz=Math.max(0.6,rz/R.w*SH),c=Math.cos(rot),s=Math.sin(rot);
    for(let j=Math.floor(cz-pz*1.6);j<=cz+pz*1.6;j++)for(let i=Math.floor(cx-px*1.6);i<=cx+px*1.6;i++){
      if(i<0||j<0||i>=SW||j>=SH)continue;const dx=(i-cx)/px,dz=(j-cz)/pz,u=dx*c-dz*s,v=dx*s+dz*c,r2=u*u+v*v;if(r2>1.6)continue;
      const d=depth*(r2<1?Math.cos(Math.sqrt(r2)*Math.PI/2):-0.25*Math.sin((Math.sqrt(r2)-1)/0.27*Math.PI));const k=(j*SW+i)*4;
      if(Math.abs(d)>Math.abs(this.sand[k])||time<this.sand[k+1]&&Math.abs(d)>0.5*Math.abs(this.sand[k])){this.sand[k]=d;this.sand[k+1]=time;}
    }
    this.tex.needsUpdate=true;
  }
  clearMarks(){this.sand.fill(0);this.tex.needsUpdate=true;}
  async build(scene,tick=async()=>{}){
    const cfg=this.cfg,meshes=[];seed('world');
    const sky=typeof cfg.sky==='object'?{...SKIES.sunset,...cfg.sky}:SKIES[cfg.sky||'sunset'];this.sky=sky;
    G.uSun.value.set(...(cfg.sun?.dir||sky.sun));G.uSunCol.value.set(...(cfg.sun?.color||sky.sunCol));G.uAmb.value.set(...sky.amb);G.uFill.value.set(...sky.fill);G.uFog.value.set(...(cfg.fog?.color||sky.fog));
    if(cfg.fog?.near)G.uFogRange.value.set(cfg.fog.near,cfg.fog.far??170);
    const cv=document.createElement('canvas');cv.width=4;cv.height=256;const g2=cv.getContext('2d');const gr=g2.createLinearGradient(0,0,0,256);sky.stops.forEach((s,i)=>gr.addColorStop([0,0.45,0.72,0.86,1][i],s));g2.fillStyle=gr;g2.fillRect(0,0,4,256);scene.background=new THREE.CanvasTexture(cv);
    // ground
    const gt=cfg.ground?.type||'sand',gc=cfg.ground?.color?[col(cfg.ground.color),mul(col(cfg.ground.color),0.9)]:(GROUNDS[gt]||GROUNDS.sand).map(col);
    const [w,d]=this.size,[cx,cz]=this.center;const bb=new Splats();const step=0.1;
    for(let x=cx-w/2;x<cx+w/2;x+=step)for(let z=cz-d/2;z<cz+d/2;z+=step){const px=x+(rnd()-0.5)*0.06,pz=z+(rnd()-0.5)*0.06;const py=this.ground(px,pz);const wet=this.shore!=null&&pz<this.shore;const c=vary(wet?mul(gc[1],0.62):mixc(gc[0],gc[1],noise3(px*0.8,0,pz*0.8)*0.5+0.5),0.05);bb.push(px,py,pz,c,0.14,0.125,0,[0,1,0],[1,0,0.2],0);}
    meshes.push(splatMesh(bb,{sand:1}));await tick();
    // grass blades (kind 1) bend away from characters and flatten in shockwaves
    for(const ga of [].concat(cfg.grass||[])){const [x0,z0,x1,z1]=ga.area;const n=Math.round((x1-x0)*(z1-z0)*(ga.density??12));const c1=col(ga.colors?.[0]??0x8aa04a),c2=col(ga.colors?.[1]??0xb8c060);const gb=new Splats();
      for(let i=0;i<n;i++){const x=x0+rnd()*(x1-x0),z=z0+rnd()*(z1-z0);if(this.height(x,z)!==this.ground(x,z))continue;for(let k=0;k<6;k++)gb.push(x+(rnd()-0.5)*0.12,this.ground(x,z),z+(rnd()-0.5)*0.12,vary(mixc(c1,c2,rnd()),0.1),0.012+rnd()*0.01,(ga.height??0.1)*(0.6+rnd()*0.8),1);}
      meshes.push(splatMesh(gb,{lit:0}));}
    // platforms and rocks
    for(const p of this.platforms){const rb=new Splats();const top=p.color?col(p.color):col(0x7a7068),side=mul(top,0.78);
      const f=(x,y,z)=>sdBox(x,y,z,(p.x0+p.x1)/2,p.h/2-0.2,(p.z0+p.z1)/2,(p.x1-p.x0)/2-0.12,p.h/2+0.2-0.12,(p.z1-p.z0)/2-0.12)-0.12+noise3(x*3,y*3,z*3)*0.05;
      sample(rb,{f,part:()=>({c:(x,y,z,n)=>n[1]>0.75?vary(mixc(top,mul(top,1.1),noise3(x*4,0,z*4)*0.5+0.5),0.06):vary(noise3(x*5,y*5,z*5)>0.2?side:mul(side,1.1),0.07),aspect:1.3})},[p.x0-0.1,-0.4,p.z0-0.1,p.x1+0.1,p.h+0.1,p.z1+0.1],0.028,{fail:2000});
      meshes.push(splatMesh(rb));await tick();}
    for(const r of (cfg.rocks||[])){const [x,z]=r.at,s=r.r??0.7,c=col(r.color??0x5e5662);const b=new Splats();
      sample(b,{f:(px,py,pz)=>Math.hypot((px-x)/1.2,py/0.8,pz-z)-s+noise3(px*2,py*2,pz*2)*0.08,part:()=>({c:()=>vary(c,0.08),aspect:1.3})},[x-s*1.5,-0.2,z-s*1.3,x+s*1.5,s,z+s*1.3],0.035,{fail:900});meshes.push(splatMesh(b));}
    // trees: trunk + clustered canopy
    for(const t of (cfg.trees||[])){const [x,z]=t.at,h=t.h??3,b=new Splats();const trunk=col(t.trunk??0x6a4a32),leaf=col(t.leaf??0x4f8a3a);const y0=this.ground(x,z);
      for(let y=0;y<h*0.6;y+=0.05)for(let k=0;k<10;k++){const a=k/10*TAU;const rr=0.12*(1-y/h*0.5);b.push(x+Math.cos(a)*rr,y0+y,z+Math.sin(a)*rr,vary(trunk,0.08),0.06,0.05,0,[Math.cos(a),0,Math.sin(a)],[0,1,0],0);}
      for(let i=0;i<5;i++){const cx2=x+(rnd()-0.5)*h*0.35,cy=y0+h*0.7+(rnd()-0.3)*h*0.25,cz2=z+(rnd()-0.5)*h*0.35,rr=h*(0.18+rnd()*0.08);
        sample(b,{f:(px,py,pz)=>Math.hypot(px-cx2,(py-cy)*1.15,pz-cz2)-rr+noise3(px*4,py*4,pz*4)*0.06,part:()=>({c:(px,py)=>vary(mixc(mul(leaf,0.7),mixc(leaf,[1,1,0.7],0.25),(py-cy)/rr*0.5+0.5),0.08),aspect:1.6})},[cx2-rr*1.2,cy-rr*1.2,cz2-rr*1.2,cx2+rr*1.2,cy+rr*1.2,cz2+rr*1.2],0.06,{fail:600});}
      meshes.push(splatMesh(b));await tick();}
    // water (animated in the vertex shader) and the foam line
    if(cfg.water){const wc=col(cfg.water.color??0x1e5a7a),wc2=mixc(wc,[0.3,0.55,0.6],0.4);const ob=new Splats();let z=this.shore-0.05;
      while(z>this.shore-170){const s=0.15+0.02*(this.shore-z);for(let x=-90;x<90;x+=s){ob.push(x+(rnd()-0.5)*s*0.6,0,z+(rnd()-0.5)*s*0.5,vary(mixc(wc,wc2,rnd()*0.5),0.05),s*1.35,s*1.2,0,[0,1,0],[1,0,0],0);}z-=s;}
      meshes.push(splatMesh(ob,{wave:1,waterY:this.waterY}));
      const fb=new Splats();for(let x=-w/2+cx;x<w/2+cx;x+=0.045)for(let k=0;k<3;k++)fb.push(x,0,this.shore-0.1-k*0.08+(rnd()-0.5)*0.1,[0.95,0.93,0.88],0.055,0.05,0,[0,1,0],[1,0,0],0);
      meshes.push(splatMesh(fb,{wave:1,waterY:this.waterY+0.14}));await tick();}
    // distant silhouettes: a city, hills or a forest line, unlit so they read against the sky
    for(const s of (cfg.silhouettes||[])){const b=new Splats();const [x0,z0]=s.at,W=s.width??40,c=col(s.color??0xd8a040);
      if(s.type==='city'){for(let i=0;i<22;i++){const x=x0+(rnd()-0.5)*W,zz=z0+(rnd()-0.5)*10,h=4+rnd()*12,ww=1.2+rnd()*2.2;
        for(let y=0;y<h;y+=0.5)for(let k=0;k<Math.ceil(ww*4);k++){const a=k/(ww*4)*TAU;b.push(x+Math.cos(a)*ww*0.6,y-0.3,zz+Math.sin(a)*ww*0.6,vary(mixc(c,mul(c,0.6),y/h*0.6),0.08),0.6,0.55,0,[Math.cos(a),0,Math.sin(a)],[0,1,0],1);}
        for(let k=0;k<60;k++){const a=rnd()*TAU,rr=ww*0.75*Math.sqrt(rnd());b.push(x+Math.cos(a)*rr*0.8,h-0.3+Math.sqrt(Math.max(0,1-(rr/(ww*0.75))**2))*ww*0.8,zz+Math.sin(a)*rr*0.8,vary(mixc(c,[1,1,0.8],0.2),0.06),0.5,0.5,0,[0,1,0],[1,0,0],0);}}}
      else{const peaks=s.type==='forest'?60:9;for(let i=0;i<peaks;i++){const x=x0+(i/peaks-0.5)*W+(rnd()-0.5)*3,hh=s.type==='forest'?3+rnd()*3:6+rnd()*10,rad=s.type==='forest'?1.2:8+rnd()*6;
        for(let k=0;k<(s.type==='forest'?120:900);k++){const u=rnd(),v=rnd()-0.5;const y=u*hh,rr=Math.sqrt(1-u)*rad;b.push(x+v*2*rr,y-0.3,z0+(rnd()-0.5)*4,vary(mixc(c,mul(c,0.75),u),0.06),0.6,0.6,0,[0,0,1],[1,0,0],0);}}}
      meshes.push(splatMesh(b,{lit:0}));}
    // sun or moon disc
    if(sky.disc){const sb=new Splats();const [dx,dy,dz]=sky.disc;const c=sky.moon?[1.3,1.35,1.5]:[1.6,1.15,0.6];for(let k=0;k<500;k++){const a=rnd()*TAU,rr=Math.sqrt(rnd())*(sky.moon?5:9);sb.push(dx+Math.cos(a)*rr,dy+Math.sin(a)*rr,dz,c,1.6,1.6,0,[0,0,1],[1,0,0],0);}meshes.push(splatMesh(sb,{lit:0}));}
    if(sky.moon||cfg.stars){const st=new Splats();for(let k=0;k<1500;k++){const a=rnd()*TAU,e=0.08+rnd()*1.2;const r=180;st.push(Math.cos(a)*Math.cos(e)*r,Math.sin(e)*r,Math.sin(a)*Math.cos(e)*r,[1.3,1.3,1.4].map(v=>v*(0.5+rnd()*0.6)),0.35,0.35,0,[0,0,1],[1,0,0],0);}meshes.push(splatMesh(st,{lit:0}));}
    for(const m of meshes)scene.add(m);
    this.splatCount=meshes.reduce((a,m)=>a+m.userData.count,0);
    return this;
  }
}
