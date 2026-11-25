// SplatKit rigs: a skeleton of bones, splats sculpted per bone, and linear blend skinning on the GPU.
// Also the parametric biped builder used for most characters, the pose library and animation helpers.
import * as THREE from 'three';
import {Splats,model,sample,stick,lay,S,E,Cy,Co,RB,Cap,RC,nz,folds,col,mixc,vary,mul,noise3,clamp,lerp,smooth,kit} from './core.js';
import {splatMesh} from './render.js';

/* ======================= skinned character ======================= */
export class Char{
  constructor(name){this.name=name;this.bones=[];this.byName={};this.b=new Splats();this.b.bone=[];this.b.w=[];this.rigid=new Set();this.blendR={};this.root=null;this.contacts=[];}
  bone(name,parent,pos,{blend=0.08,rigid=false}={}){
    const g=new THREE.Group();g.name=name;g.position.set(...pos);
    if(parent)this.byName[parent].add(g);else this.root=g;
    g.userData.i=this.bones.length;this.bones.push(g);this.byName[name]=g;this.blendR[name]=blend;if(rigid)this.rigid.add(name);return g;
  }
  restOf(name){const p=new THREE.Vector3();let g=this.byName[name];while(g&&g!==this.root){p.add(g.position);g=g.parent;}return p;}
  // sculpt parts in a bone's local space; returns the model so marks can be laid on it
  add(name,parts,box,r,extra,{rigid=false,k=0.035}={}){const tmp=new Splats();const m=model(parts,k);sample(tmp,m,box,r);if(extra)extra(tmp,m);this.push(name,tmp,rigid);return m;}
  push(name,tmp,rigid=false){
    const B=this.byName[name],rest=this.restOf(name),bi=B.userData.i,par=B.parent!==this.root?B.parent:null;
    const kids=B.children.filter(c=>this.byName[c.name]===c);const R=this.blendR[name];
    for(let i=0;i<tmp.count;i++){
      const lx=tmp.p[i*3],ly=tmp.p[i*3+1],lz=tmp.p[i*3+2];let b2=bi,w=0;
      if(!rigid&&!this.rigid.has(name)){
        const d=Math.hypot(lx,ly,lz);if(par&&par!==this.root&&d<R){b2=par.userData.i;w=0.5*(1-d/R);}
        for(const c of kids){if(this.rigid.has(c.name))continue;const dc=Math.hypot(lx-c.position.x,ly-c.position.y,lz-c.position.z),Rc=this.blendR[c.name];if(dc<Rc&&0.5*(1-dc/Rc)>w){b2=c.userData.i;w=0.5*(1-dc/Rc);}}
      }
      this.b.push(lx+rest.x,ly+rest.y,lz+rest.z,[tmp.c[i*3],tmp.c[i*3+1],tmp.c[i*3+2]],tmp.s[i*2],tmp.s[i*2+1],tmp.k[i],[tmp.n[i*3],tmp.n[i*3+1],tmp.n[i*3+2]],[tmp.t[i*3],tmp.t[i*3+1],tmp.t[i*3+2]],tmp.h[i]);
      this.b.bone.push(bi,b2);this.b.w.push(w);
    }
  }
  // contact points used to plant the character on the ground (feet, knees, seat)
  contact(bone,offset){this.contacts.push({bone,offset:new THREE.Vector3(...offset)});}
  finish(scene){
    this.root.updateMatrixWorld(true);
    this.inv=this.bones.map(g=>new THREE.Matrix4().makeTranslation(...this.restOf(g.name).toArray()).invert());
    this.data=new Float32Array(this.bones.length*16);
    this.tex=new THREE.DataTexture(this.data,this.bones.length*4,1,THREE.RGBAFormat,THREE.FloatType);this.tex.minFilter=this.tex.magFilter=THREE.NearestFilter;this.tex.needsUpdate=true;
    this.mesh=splatMesh(this.b,{skin:this.tex});scene.add(this.mesh);scene.add(this.root);
    this.tails=this.bones.filter(b=>/^tail\d+$/.test(b.name));this.tailState=this.tails.map(()=>({a:0,v:0}));
    return this;
  }
  upload(){this.root.updateMatrixWorld(true);const m=new THREE.Matrix4();this.bones.forEach((g,i)=>{m.multiplyMatrices(g.matrixWorld,this.inv[i]);this.data.set(m.elements,i*16);});this.tex.needsUpdate=true;}
  get count(){return this.b.count;}
}

/* ======================= parametric biped ======================= */
// One builder covers animals, people and robots. See docs/scene-format.md for every option.
export const DETAIL={hero:0.016,normal:0.019,crowd:0.024};
export function bipedSkeleton(c,{tail=0}={}){
  c.bone('root',null,[0,0,0]);
  c.bone('hips','root',[0,1.0,0],{blend:0.1});c.bone('torso','hips',[0,0.12,0],{blend:0.12});c.bone('head','torso',[0,0.52,0.01],{blend:0.07});
  c.bone('eyes','head',[0,0.205,0.17],{rigid:true});c.bone('jaw','head',[0,0.09,0.06],{blend:0.03});
  for(const s of ['l','r']){const x=s==='l'?-1:1;c.bone(s+'Sh','torso',[x*0.33,0.42,0],{blend:0.1});c.bone(s+'El',s+'Sh',[0,-0.3,0],{blend:0.07});c.bone(s+'Hip','hips',[x*0.13,-0.03,0],{blend:0.1});c.bone(s+'Knee',s+'Hip',[0,-0.45,0],{blend:0.08});}
  let prev='hips';for(let i=0;i<tail;i++){c.bone('tail'+i,prev,i?[0,0,-0.15]:[0,0.02,-0.17],{blend:0.05});prev='tail'+i;}
  for(const s of ['l','r']){c.contact(s+'Knee',[0,-0.5,0.06]);c.contact(s+'Knee',[0,-0.02,0.04]);}
  c.contact('hips',[0,-0.16,-0.02]);
}
export function buildBiped(name,o={},scene){
  const c=new Char(name);
  const hard=o.style==='robot';
  const tailN=o.tail?(o.tail.segments??7):0;
  bipedSkeleton(c,{tail:tailN});
  const R=DETAIL[o.detail||'normal']??0.019;
  const body=col(o.body?.color??0xd98a4a),belly=o.body?.belly?col(o.body.belly):null,bw=o.body?.build==='stocky'?1.15:o.body?.build==='slim'?0.88:1;
  const headC=col(o.head?.color??o.body?.color??0xd98a4a),muzzle=o.head?.muzzle?col(o.head.muzzle):null;
  const top=o.outfit?.top?col(o.outfit.top):null,bottom=o.outfit?.bottom?col(o.outfit.bottom):null,trim=o.outfit?.trim?col(o.outfit.trim):null;
  const tex=(base,seed=0)=>(x,y,z)=>hard?vary(base,0.025):vary(noise3(x*9+seed,y*9,z*9)>0.55?mul(base,0.86):base,0.05);
  const skin=tex(body,1),FUR=o.body?.fur?{aspect:2.1,flow:'down'}:{};
  const opt=hard?{shape:1,res:0.9}:FUR;
  // hips and legs
  const hipsC=bottom?tex(bottom,2):skin;
  c.add('hips',[hard?RB(0,0,0,0.22*bw,0.15,0.17,0.06,hipsC,0.04):E(0,0,0,0.23*bw,0.16,0.18,hipsC,0,opt),...(trim?[E(0,0.09,0,0.25*bw,0.045,0.19,tex(trim,3),0.03,{flow:'around',aspect:2})]:[])],[-0.35,-0.25,-0.3,0.35,0.16,0.32],R);
  const torsoC=top?(x,y,z)=>{if(belly&&!top)return z>0.08?vary(belly,0.04):skin(x,y,z);return tex(top,4)(x,y,z);}:(x,y,z)=>belly&&z>0.1&&Math.abs(x)<0.16?vary(belly,0.04):skin(x,y,z);
  c.add('torso',hard?[RB(0,0.25,0,0.28*bw,0.3,0.2,0.07,torsoC,0.05),Cy(0,0.5,0,0.07,0.06,skin,0.02,{shape:1})]:[E(0,0.06,0.02,0.22*bw,0.17,0.17,torsoC,0,opt),E(0,0.28,0,0.3*bw,0.24,0.2,torsoC,0.08,opt),Cy(0,0.47,0,0.08,0.07,skin,0.05)],[-0.42,-0.15,-0.28,0.42,0.58,0.28],R,(b,m)=>{
    if(hard)for(let i=0;i<3;i++)lay(b,stick(m,[-0.08+i*0.08,0.3,0.1],[0,0,1]),i===1?[1.4,1.9,2.2]:mul(body,0.55),0.03,0.03,2,[1,0,0],1);
    if(o.outfit?.buttons)for(let i=0;i<3;i++)lay(b,stick(m,[0,0.14+i*0.11,0.1],[0,0,1]),col(o.outfit.buttons),0.02,0.02,2);});
  // head
  const hs=o.head?.size??1,snout=o.head?.snout??0,hair=o.head?.hair?col(o.head.hair):null;
  const faceC=(x,y,z)=>{if(muzzle&&z>0.08&&y<0.2&&!hard)return vary(muzzle,0.03);if(hair&&(y>0.25||(z<-0.02&&y>0.1)))return vary(noise3(x*30,y*30,z*30)>0.3?hair:mul(hair,0.8),0.04);return tex(headC,5)(x,y,z);};
  const hp=hard?[RB(0,0.19,0.01,0.17*hs,0.16*hs,0.15*hs,0.05,faceC,0.03,{res:0.7})]:[S(0,0.18,0.02,0.165*hs,faceC,0.05,{res:0.6})];
  if(snout>0&&!hard)hp.push(E(0,0.13,0.14+snout*0.06,0.08,0.06,0.08+snout*0.06,muzzle?()=>vary(muzzle,0.03):faceC,0.05,{res:0.5}));
  else if(!hard&&muzzle)hp.push(E(0,0.12,0.13,0.1,0.07,0.08,()=>vary(muzzle,0.03),0.05,{res:0.5}));
  const ears=o.head?.ears??'none',earC=o.head?.earColor?col(o.head.earColor):null;
  for(const s of [-1,1]){
    if(ears==='pointy')hp.push(Co(s*0.11*hs,0.36*hs,-0.01,0.08,0.06,0.012,earC?(x,y,z)=>z>0.0?vary(earC,0.04):faceC(x,y,z):faceC,0.03,{res:0.5}));
    else if(ears==='round')hp.push(E(s*0.165*hs,0.19,0,0.035,0.055,0.045,faceC,0.02,{res:0.5}));
    else if(ears==='long')hp.push(Cap([s*0.07,0.3,-0.02],[s*0.12,0.6,-0.05],0.045,earC?()=>vary(earC,0.04):faceC,0.03,{res:0.5,flow:'down'}));
  }
  if(hair&&!hard)hp.push(nz(E(0,0.27,-0.02,0.175*hs,0.09,0.175*hs,faceC,0.03,{res:0.6,aspect:2.2,flow:'down'}),0.012,30));
  const eyeY=0.205,eyeX=0.062*hs;
  const hm=c.add('head',hp,[-0.3,-0.06,-0.26,0.3,0.7,0.36],R*0.72,(b,m)=>{
    if(!hard&&snout>0)lay(b,stick(m,[0,0.145,0.25],[0,0.2,1]),[0.06,0.05,0.05],0.03,0.022,3);
    else if(!hard)for(const s of [-1,1])lay(b,stick(m,[s*0.02,0.14,0.1],[0,0.3,1]),[0.08,0.06,0.06],0.011,0.008,2);
    if(o.head?.blush)for(const s of [-1,1])lay(b,stick(m,[s*0.1,0.15,0.08],[s*0.4,0,1]),col(o.head.blush),0.03,0.02,1);
    for(const a of (o.accessories||[]))if(a.type==='hat'){/* hats are added below on the head bone */}
  });
  // eyes on their own bone so they can blink: simple black ovals (or glowing for robots)
  {const tmp=new Splats();const eye=c.byName.eyes.position;const ec=o.head?.eyes==='glow'?col(o.head.eyeColor??0x9ff0ff).map(v=>v*1.8):[0.04,0.035,0.04];
   for(const s of [-1,1]){const h=stick(hm,[s*eyeX,eyeY,0.05],[s*0.15,0,1]);tmp.push(h.p[0]-eye.x,h.p[1]-eye.y,h.p[2]-eye.z+0.004,ec,0.032*hs,0.04*hs,0,h.n,[1,0,0],hard?1:0);}c.push('eyes',tmp,true);}
  c.add('jaw',[hard?RB(0,-0.04,0.07,0.07,0.025,0.06,0.02,mul(headC,0.8),0.02):E(0,-0.04,0.06,0.07,0.04,0.065,muzzle?()=>vary(mul(muzzle,0.92),0.04):()=>vary(mul(headC,0.92),0.04),0.03,{res:0.5})],[-0.1,-0.12,-0.04,0.1,0.02,0.16],R*0.6,(b,m)=>{lay(b,stick(m,[0,-0.01,0.05],[0,0.2,1]),[0.06,0.04,0.04],0.035,0.007,2,[1,0,0]);});
  // arms
  const sleeve=o.outfit?.sleeves&&top?tex(top,6):skin;
  for(const s of ['l','r']){
    c.add(s+'Sh',hard?[S(0,0,0,0.09,skin,0.03,{shape:1}),RC([0,0,0],[0,-0.3,0],0.07,0.06,skin,0.03,{shape:1})]:[S(0,0,0,0.095*bw,sleeve,0.05,opt),RC([0,0,0],[0,-0.3,0],0.078*bw,0.062,sleeve,0.05,{flow:'down',aspect:1.4,...opt})],[-0.15,-0.34,-0.15,0.15,0.12,0.15],R);
    c.add(s+'El',hard?[RC([0,0,0],[0,-0.27,0],0.06,0.05,skin,0.03,{shape:1}),RB(0,-0.34,0.01,0.055,0.06,0.04,0.02,mul(body,0.7),0.02)]:[RC([0,0,0],[0,-0.27,0],0.06,0.05,skin,0.04,{flow:'down',aspect:1.4,...opt}),E(0,-0.33,0.01,0.052,0.066,0.046,o.hands?()=>vary(col(o.hands),0.04):skin,0.03,{res:0.6})],[-0.1,-0.42,-0.1,0.1,0.08,0.1],R*0.9);
  }
  // legs
  const legC=bottom&&o.outfit?.trousers?tex(bottom,7):skin;
  for(const s of ['l','r']){
    c.add(s+'Hip',[hard?RC([0,0,0],[0,-0.45,0],0.09,0.07,skin,0.04,{shape:1}):RC([0,0,0],[0,-0.45,0],0.11*bw,0.08,legC,0.05,{flow:'down',aspect:1.5,...opt})],[-0.16,-0.52,-0.16,0.16,0.14,0.16],R);
    const feet=o.feet?col(o.feet):null;
    c.add(s+'Knee',[hard?RC([0,0,0],[0,-0.42,0],0.065,0.055,skin,0.03,{shape:1}):RC([0,0,0],[0,-0.42,0],0.075,0.05,legC,0.04,{flow:'down',aspect:1.4,...opt}),
      hard?RB(0,-0.46,0.05,0.07,0.04,0.12,0.03,mul(body,0.6),0.02):E(0,-0.46,0.06,0.06,0.04,0.12,feet?()=>vary(feet,0.04):skin,0.03,{res:0.7})],[-0.12,-0.52,-0.14,0.12,0.06,0.22],R*0.9);
  }
  // tail
  if(tailN){const tc=col(o.tail.color??o.body?.color??0xd98a4a),tip=o.tail.tip?col(o.tail.tip):null,th=o.tail.thickness??0.045,bushy=!!o.tail.bushy;
    for(let i=0;i<tailN;i++){const f=i/(tailN-1);const r1=bushy?th*(0.8+Math.sin(f*Math.PI)*1.2):th-i*0.003,r2=bushy?th*(0.8+Math.sin(Math.min(1,f+1/tailN)*Math.PI)*1.2):r1-0.003;
      const cc=tip&&f>0.7?()=>vary(tip,0.04):()=>vary(tc,0.05);
      const p=[RC([0,0,0],[0,0,-0.16],Math.max(0.015,r1),Math.max(0.012,r2),cc,0.03,{flow:[0,0,1],aspect:bushy?2:1.4})];
      if(i===tailN-1)p.push(E(0,0,-0.18,Math.max(0.03,r2),Math.max(0.03,r2),0.08,cc,0.03,{res:0.7}));
      c.add('tail'+i,p,[-0.2,-0.2,-0.32,0.2,0.2,0.06],R);}}
  // accessories
  for(const a of (o.accessories||[])){
    const ac=col(a.color??0x444444);
    if(a.type==='antenna')c.add('head',[Cap([0,0.33,0],[0,0.48,0],0.012,()=>vary(mul(ac,0.8),0.03),0.01),S(0,0.5,0,0.03,ac.map(v=>v*1.6),0.01)],[-0.06,0.3,-0.06,0.06,0.56,0.06],R*0.5,null,{rigid:true});
    if(a.type==='scarf')c.add('torso',[folds(Cy(0,0.47,0,0.11,0.04,()=>vary(ac,0.05),0.03,{flow:'around',aspect:1.8}),0.006,10),Cap([0.06,0.45,0.1],[0.1,0.25,0.14],0.035,()=>vary(ac,0.05),0.02,{flow:'down',aspect:2})],[-0.16,0.2,-0.14,0.18,0.54,0.2],R*0.8,null);
    if(a.type==='backpack')c.add('torso',[RB(0,0.27,-0.24,0.18,0.2,0.08,0.05,()=>vary(ac,0.05),0.02)],[-0.22,0.04,-0.36,0.22,0.5,-0.14],R,null);
    if(a.type==='hat')c.add('head',[Cy(0,0.34*hs,0,0.2*hs,0.012,()=>vary(ac,0.04),0.01,{shape:1}),Cy(0,0.4*hs,0,0.12*hs,0.06,()=>vary(ac,0.04),0.02)],[-0.24,0.3,-0.24,0.24,0.5,0.24],R*0.7,null,{rigid:true});
  }
  if(o.custom)o.custom(kit,(bone,parts,box,r=R,opts)=>c.add(bone,parts,box,r,null,opts));
  return c.finish(scene);
}

/* ======================= pose library =======================
   A pose maps bone name -> [x,y,z] euler radians. 'tail' is [base, curl, wave].
   Signs: negative hip x = thigh forward; positive knee x = shin back; negative shoulder x = arm forward/up;
   negative elbow x = forearm bends forward; lSh z negative / rSh z positive = arm out to the side; negative head x = look up. */
export const POSES={
  stand:{torso:[0.04],head:[-0.05],lSh:[0.1,0,-0.12],lEl:[-0.2],rSh:[0.1,0,0.12],rEl:[-0.2],lHip:[-0.04],lKnee:[0.08],rHip:[0.04],rKnee:[0.1],tail:[-0.5,0.3,0.05]},
  relaxed:{torso:[0.08],head:[0.05],lSh:[0.15,0,-0.08],lEl:[-0.35],rSh:[0.05,0,0.1],rEl:[-0.15],lHip:[-0.08],lKnee:[0.14],rHip:[0.06],rKnee:[0.06],tail:[-0.4,0.35,0.04]},
  sit:{torso:[0.2],head:[0.05],lSh:[-0.4,0,-0.15],lEl:[-0.6],rSh:[-0.4,0,0.15],rEl:[-0.6],lHip:[-1.5],lKnee:[0.25],rHip:[-1.45],rKnee:[0.3],tail:[-0.1,0.2,0.03]},
  sitEdge:{torso:[0.3],head:[0.1],lSh:[-0.55,0,-0.12],lEl:[-0.85],rSh:[-0.45,0,0.2],rEl:[-0.55],lHip:[-1.45],lKnee:[1.5],rHip:[-1.4],rKnee:[1.55],tail:[-0.2,0.25,0.03]},
  slump:{hips:[0.1],torso:[0.45],head:[0.45],lSh:[-0.7,0,-0.15],lEl:[-0.9],rSh:[-0.7,0,0.15],rEl:[-0.9],lHip:[-1.55],lKnee:[2.0],rHip:[-1.55],rKnee:[2.0],tail:[-0.4,0.3,0.03]},
  hug:{hips:[0.25],torso:[0.55],head:[0.55],lSh:[-0.9,0,0.1],lEl:[-1.5],rSh:[-0.9,0,-0.1],rEl:[-1.5],lHip:[-1.65],lKnee:[2.2],rHip:[-1.6],rKnee:[2.15],tail:[-0.2,0.4,0.02]},
  kneel:{torso:[0.1],head:[-0.1],lSh:[-0.95,0,0.32],lEl:[-1.45],rSh:[-0.95,0,-0.32],rEl:[-1.45],lHip:[-0.1],lKnee:[1.55],rHip:[-1.4],rKnee:[1.5],tail:[-0.5,0.3,0.05]},
  crouch:{hips:[0.4],torso:[0.38],head:[-0.45],lSh:[0.9,0,-0.25],lEl:[-0.35],rSh:[0.35,0,0.45],rEl:[-0.3],lHip:[-1.3],lKnee:[2.0],rHip:[-1.2],rKnee:[1.9],tail:[-0.2,0.2,0.05]},
  jump:{hips:[-0.1],torso:[-0.15],head:[-0.25],lSh:[-2.85,0,-0.1],lEl:[-0.1],rSh:[-2.2,0,0.35],rEl:[-0.9],lHip:[0.15],lKnee:[0.2],rHip:[0.45],rKnee:[0.35],tail:[0.2,0.05,0.15]},
  fly:{hips:[0.75],torso:[0.35],head:[-0.75],lSh:[-3.0,0,-0.05],lEl:[-0.05],rSh:[-1.4,0,0.55],rEl:[-1.7],lHip:[-1.45],lKnee:[2.1],rHip:[0.55],rKnee:[0.35],tail:[0.35,0.06,0.25]},
  power:{torso:[-0.2],head:[-0.35],lSh:[0.35,0,-0.85],lEl:[-0.3],rSh:[-0.35,0,0.6],rEl:[-0.25],lHip:[-0.05],lKnee:[0.1],rHip:[0.08],rKnee:[0.12],tail:[-0.7,0.35,0.12]},
  wave:{torso:[0.02],head:[-0.05,0,0.06],lSh:[0.1,0,-0.12],lEl:[-0.2],rSh:[-2.6,0,0.5],rEl:[-0.6],lHip:[-0.04],lKnee:[0.08],rHip:[0.04],rKnee:[0.1],tail:[-0.6,0.3,0.12],_wave:'r'},
  cheer:{torso:[-0.1],head:[-0.7],lSh:[-2.7,0,-0.35],lEl:[-0.25],rSh:[-2.7,0,0.35],rEl:[-0.25],lHip:[-0.05],lKnee:[0.1],rHip:[0.05],rKnee:[0.1],tail:[-0.7,0.35,0.15]},
  point:{torso:[-0.05],head:[-0.6],lSh:[0.2,0,-0.2],lEl:[-0.3],rSh:[-2.5,0,0.15],rEl:[-0.1],lHip:[-0.05],lKnee:[0.08],rHip:[0.05],rKnee:[0.1],tail:[-0.6,0.3,0.08]},
  think:{torso:[0.12],head:[0.15,0.2,0],lSh:[-0.3,0,-0.3],lEl:[-1.8],rSh:[-1.1,0,0.15],rEl:[-1.9],lHip:[-0.04],lKnee:[0.08],rHip:[0.04],rKnee:[0.1],tail:[-0.3,0.35,0.02]},
  pray:{torso:[0.1],head:[-0.4],lSh:[-0.95,0,0.32],lEl:[-1.45],rSh:[-0.95,0,-0.32],rEl:[-1.45],lHip:[-1.5],lKnee:[2.0],rHip:[-1.5],rKnee:[2.0],tail:[-0.5,0.3,0.05]},
  gasp:{hips:[-0.2],torso:[-0.3],head:[-0.7],lSh:[-0.6,0,-0.7],lEl:[-0.9],rSh:[-0.6,0,0.7],rEl:[-0.9],lHip:[-0.1],lKnee:[0.2],rHip:[0.1],rKnee:[0.15],tail:[-0.6,0.3,0.1]},
  cover:{torso:[0.25],head:[0.35],lSh:[-1.3,0,0.2],lEl:[-2.2],rSh:[-1.3,0,-0.2],rEl:[-2.2],lHip:[-0.04],lKnee:[0.1],rHip:[0.04],rKnee:[0.1],tail:[-0.3,0.3,0.03]},
  fallBack:{hips:[-0.6],torso:[-0.4],head:[-0.9],lSh:[0.6,0,-0.6],lEl:[-0.3],rSh:[0.6,0,0.6],rEl:[-0.3],lHip:[-1.2],lKnee:[1.1],rHip:[-1.3],rKnee:[1.2],tail:[-0.3,0.2,0.1]},
  bow:{hips:[0.3],torso:[0.6],head:[0.4],lSh:[0.1,0,-0.1],lEl:[-0.2],rSh:[-0.6,0,0.1],rEl:[-1.4],lHip:[-0.1],lKnee:[0.1],rHip:[-0.1],rKnee:[0.1],tail:[-0.3,0.3,0.03]},
  shrug:{torso:[0.0],head:[0,0,0.2],lSh:[-0.3,0,-0.7],lEl:[-1.4],rSh:[-0.3,0,0.7],rEl:[-1.4],lHip:[-0.04],lKnee:[0.08],rHip:[0.04],rKnee:[0.1],tail:[-0.5,0.3,0.06]}
};
POSES.idle=POSES.stand;
export const BONES=['hips','torso','head','lSh','lEl','rSh','rEl','lHip','lKnee','rHip','rKnee'];
export function blendPose(a,b,k){const o={};for(const n of [...BONES,'tail']){const pa=a[n]||[0,0,0],pb=b[n]||[0,0,0];o[n]=[0,1,2].map(i=>lerp(pa[i]??0,pb[i]??0,k));}o._wave=k<0.5?a._wave:b._wave;return o;}
export function applyPose(c,p){for(const n of BONES){const B=c.byName[n];if(!B)continue;const r=p[n]||[0,0,0];B.rotation.set(r[0]??0,r[1]??0,r[2]??0);}}

/* ======================= animation helpers ======================= */
const vA=new THREE.Vector3(),vB=new THREE.Vector3();
// tail: damped springs chasing the pose target, kicked by the body's vertical acceleration
export function springTail(c,tail,t,dt,kick=0){
  const n=c.tails.length;if(!n)return;const [base,curl,wave]=tail||[-0.5,0.3,0.05];
  c.tailState.forEach((s,i)=>{const target=(i===0?base:curl*(7/n))+wave*Math.sin(t*7-i*0.8);const k=60-i*4,d=8;s.v+=((target-s.a)*k-s.v*d+kick*(0.6+i*0.25))*dt;s.a+=s.v*dt;c.tails[i].rotation.set(s.a,0.06*Math.sin(t*3-i*0.5),0);});
}
// turn the head toward a world point, within limits, blended by w
export function lookAt(c,target,w=1,limit=1.0){
  const head=c.byName.head;head.parent.updateMatrixWorld(true);
  const p=head.getWorldPosition(vA);const a=head.parent.worldToLocal(vB.copy(target)).clone(),b=head.parent.worldToLocal(p.clone());const d=a.sub(b);
  const yaw=Math.atan2(d.x,d.z),pitch=-Math.atan2(d.y,Math.hypot(d.x,d.z));
  head.rotation.y=lerp(head.rotation.y,clamp(yaw,-limit,limit),w);head.rotation.x=lerp(head.rotation.x,clamp(pitch,-0.8,0.6),w);
}
// two-bone IK: aim the upper arm at the target and bend the elbow so the hand lands on it
export function reachIK(c,side,target,w=1,len=[0.3,0.36]){
  const Sb=c.byName[side+'Sh'],Eb=c.byName[side+'El'];Sb.parent.updateMatrixWorld(true);
  const local=Sb.parent.worldToLocal(target.clone()).sub(Sb.position);
  const D=clamp(local.length(),0.05,len[0]+len[1]-0.01),dir=local.clone().normalize();
  const bend=Math.acos(clamp((len[0]*len[0]+D*D-len[1]*len[1])/(2*len[0]*D),-1,1));
  const elbow=Math.PI-Math.acos(clamp((len[0]*len[0]+len[1]*len[1]-D*D)/(2*len[0]*len[1]),-1,1));
  const aim=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,-1,0),dir);
  const side3=new THREE.Vector3(1,0,0).applyQuaternion(aim);const want=new THREE.Quaternion().setFromAxisAngle(side3,bend).multiply(aim);
  Sb.quaternion.slerp(want,w);Eb.rotation.set(lerp(Eb.rotation.x,-elbow,w),0,0);
}
// place the root so the lowest contact point (foot, knee or seat) rests on the ground under it
export function plant(c,ground){
  c.root.updateMatrixWorld(true);let need=-1e9;
  for(const k of c.contacts){const p=c.byName[k.bone].localToWorld(vA.copy(k.offset));need=Math.max(need,ground(p.x,p.z)-p.y);}
  c.root.position.y+=need+0.015*c.root.scale.y;c.root.updateMatrixWorld(true);
}
// procedural walk cycle layered on top of the pose (phase in radians, amount 0..1)
export function walkCycle(p,phase,amt){
  if(amt<=0)return p;const s=Math.sin(phase),c2=Math.cos(phase);
  const add=(n,i,v)=>{p[n]=[...(p[n]||[0,0,0])];p[n][i]=(p[n][i]??0)+v*amt;};
  add('lHip',0,-0.45*s);add('rHip',0,0.45*s);add('lKnee',0,0.55*Math.max(0,c2));add('rKnee',0,0.55*Math.max(0,-c2));
  add('lSh',0,0.35*s);add('rSh',0,-0.35*s);add('torso',1,0.06*s);add('hips',1,-0.08*s);
  return p;
}
export function blink(seedOffset,t){const period=2.6+((seedOffset*7.13)%1.7);const ph=(t+seedOffset*1.37)%period;if(ph<0.07)return 0.12;if(ph<0.12)return 0.5;return 1;}
export {smooth};
