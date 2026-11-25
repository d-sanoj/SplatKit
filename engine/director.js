// SplatKit director: turns a scene description (plain data) into a deterministic animated film.
// The same Director drives the live dev player, the stills/preview/final renders and the game mode.
import * as THREE from 'three';
import {seed,rnd,clamp,lerp,smooth,col,TAU,Splats} from './core.js';
import {G,splatMesh,Particles,Post,MAX_SHOCKS,MAX_PUSH} from './render.js';
import {World} from './world.js';
import {buildBiped,POSES,blendPose,applyPose,springTail,lookAt,reachIK,plant,walkCycle,blink} from './rig.js';

const V=(a)=>new THREE.Vector3(...a);
// ---- keyframe helpers -------------------------------------------------------------
// value tracks: [[t, value], ...] eased between keys, held before the first and after the last
function valueAt(track,t,def){
  if(!track||!track.length)return def;if(t<=track[0][0])return track[0][1];const L=track[track.length-1];if(t>=L[0])return L[1];
  let i=0;while(t>track[i+1][0])i++;const [t0,a]=track[i],[t1,b]=track[i+1];const k=smooth((t-t0)/(t1-t0||1));
  return Array.isArray(a)?a.map((v,j)=>lerp(v,b[j],k)):lerp(a,b,k);
}
// switch tracks: [[t, value, blendSeconds=0.6], ...]: from time t, blend from the previous value over blendSeconds
function switchAt(track,t){
  if(!track||!track.length)return {a:null,b:null,k:1};let i=-1;for(let j=0;j<track.length;j++)if(t>=track[j][0])i=j;
  if(i<0)return {a:track[0][1],b:track[0][1],k:1};const cur=track[i],prev=i>0?track[i-1][1]:cur[1];const d=cur[2]??0.6;
  return {a:prev,b:cur[1],k:smooth((t-cur[0])/d)};
}

export class Director{
  constructor(scene,{width=1280,height=720,canvas,out,pixelRatio=1}={}){
    this.def=scene;this.meta={fps:30,duration:10,seed:1,...(scene.meta||{})};
    this.W=width;this.H=height;
    this.gl=canvas||document.createElement('canvas');this.out=out||document.createElement('canvas');
    this.renderer=new THREE.WebGLRenderer({canvas:this.gl,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(pixelRatio);this.renderer.setSize(width,height,false);
    this.out.width=width;this.out.height=height;this.ctx=this.out.getContext('2d');
    this.scene3=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(42,width/height,0.05,400);
    this.post=new Post(this.renderer,width,height);
    this.actors={};this.order=[];this.shadows={};this.particles=new Particles();this.last=null;
  }
  resize(W,H){this.W=W;this.H=H;this.renderer.setSize(W,H,false);this.out.width=W;this.out.height=H;this.camera.aspect=W/H;this.camera.updateProjectionMatrix();this.post.resize(W,H);}
  glInfo(){const g=this.renderer.getContext();const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);}

  async build(progress=()=>{}){
    const tick=()=>new Promise(r=>setTimeout(r,0));const d=this.def;
    progress('world');this.world=await new World(d.world||{}).build(this.scene3,tick);
    for(const [name,a] of Object.entries(d.cast||{})){
      progress('cast: '+name);seed('cast:'+name+':'+(this.meta.seed));
      const c=buildBiped(name,a.build||{},this.scene3);
      const st=a.start||{};const sc=a.build?.height??1;
      this.actors[name]={name,c,def:a,i:this.order.length,scale:sc,start:st,lastY:0,lastV:0,yaw:st.yaw??0};this.order.push(name);
      const sb=new Splats();seed('shadow:'+name);for(let i=0;i<160;i++){const an=rnd()*TAU,r=Math.sqrt(rnd())*0.45;sb.push(Math.cos(an)*r,0.012,Math.sin(an)*r,[0.14,0.11,0.13],0.06,0.06,0,[0,1,0],[1,0,0],0);}
      const sm=splatMesh(sb,{lit:0});this.scene3.add(sm);this.shadows[name]=sm;await tick();
    }
    progress('contacts');this.precompute();
    progress('effects');this.buildEvents();
    this.reset();return this;
  }
  get splatCount(){return this.world.splatCount+this.order.reduce((s,n)=>s+this.actors[n].c.count,0)+this.particles.count;}
  reset(){for(const n of this.order){const A=this.actors[n];A.c.tailState.forEach(s=>{s.a=0;s.v=0;});A.lastY=null;A.lastV=0;}this.last=null;}

  /* ---------------- per-frame simulation ---------------- */
  target(spec,fallback){
    if(spec==null)return fallback;if(Array.isArray(spec))return spec.length===2?V([spec[0],1.2,spec[1]]):V(spec);
    const [name,bone='head']=String(spec).split('.');const A=this.actors[name];if(!A)return fallback;return A.c.byName[bone].getWorldPosition(new THREE.Vector3());
  }
  simulate(t,dt=1/30){
    G.uTime.value=t;const W=this.world,ground=(x,z)=>W.height(x,z);
    // 1. body: pose, position, facing, scale, planting
    for(const n of this.order){
      const A=this.actors[n],a=A.def,c=A.c,ctl=this.control&&this.control.name===n?this.control:null;
      const poseOf=k=>POSES[k]||a.poses?.[k]||this.def.poses?.[k]||POSES.stand;
      const pz=ctl?{a:ctl.from||ctl.pose,b:ctl.pose,k:ctl.k??1}:switchAt(a.pose,t);
      let p=blendPose(poseOf(pz.a),poseOf(pz.b),pz.k);
      const pos=ctl?ctl.pos:valueAt(a.move,t,A.start.at||[0,0]);const pos2=ctl?ctl.pos:valueAt(a.move,t+0.05,A.start.at||[0,0]);const speed=ctl?ctl.speed:Math.hypot(pos2[0]-pos[0],pos2[1]-pos[1])/0.05;
      const walkAmt=clamp(speed/1.2,0,1);p=walkCycle(p,t*Math.min(12,4+speed*3.2),walkAmt);
      if(p._wave){const s=p._wave+'El';p[s]=[...p[s]];p[s][2]=(p[s][2]||0)+Math.sin(t*9)*0.35;}
      p.torso=[...(p.torso||[0,0,0])];p.torso[0]=(p.torso[0]||0)+Math.sin(t*2.1+A.i)*0.015;
      applyPose(c,p);
      // facing: explicit track, else direction of travel, else start yaw
      const f=switchAt(a.face,t);let yaw=A.yaw;
      const yawOf=v=>{if(typeof v==='number')return v;const tp=this.target(v,null);return tp?Math.atan2(tp.x-pos[0],tp.z-pos[1]):A.yaw;};
      if(ctl)yaw=ctl.yaw;
      else if(a.face?.length){const ya=yawOf(f.a),yb=yawOf(f.b);let d=((yb-ya+Math.PI)%TAU+TAU)%TAU-Math.PI;yaw=ya+d*f.k;}
      else if(speed>0.2)yaw=Math.atan2(pos2[0]-pos[0],pos2[1]-pos[1]);
      else if(A.start.face!=null)yaw=yawOf(A.start.face);
      A.yaw=yaw;
      const scale=valueAt(a.scale,t,1)*A.scale,sq=ctl?(ctl.squash||0):valueAt(a.squash,t,0),lift=ctl?(ctl.lift||0):valueAt(a.lift,t,0);
      c.root.position.set(pos[0],0,pos[1]);c.root.rotation.set(0,yaw,0);c.root.scale.set(scale*(1+sq*0.6),scale*(1-sq),scale*(1+sq*0.6));
      plant(c,ground);c.root.position.y+=lift;
      A.tail=p.tail;A.pos=pos;
    }
    // 2. heads, hands, faces (need everyone placed first)
    for(const n of this.order){
      const A=this.actors[n],a=A.def,c=A.c;
      const lk=switchAt(a.look,t);let tb=lk.b!=null?this.target(lk.b,null):null;
      // in game mode, characters without a look track turn to watch the player when they come near
      if(!tb&&this.control&&n!==this.control.name){const P=this.actors[this.control.name].c.root.position;if(P.distanceTo(c.root.position)<5)tb=this.target(this.control.name,null);}
      if(tb){const ta=lk.a!=null?this.target(lk.a,tb):null;lookAt(c,ta&&lk.k<1?ta.lerp(tb,lk.k):tb,lk.a==null?lk.k:1,1.1);}
      else{c.byName.head.rotation.y+=Math.sin(t*0.6+A.i*1.7)*0.12;}
      for(const r of (a.reach||[])){const [t0,t1,side,spec]=r;if(t<t0-0.4||t>t1+0.4)continue;const w=Math.min(smooth((t-t0+0.4)/0.4),smooth((t1+0.4-t)/0.4));const tp=this.target(spec,null);if(tp)reachIK(c,side,tp,w);}
      let jaw=0;for(const [s0,s1] of (a.say||[]))if(t>s0&&t<s1)jaw=Math.max(0,Math.sin(t*14)*Math.sin(t*3.1+1+A.i))*0.32;c.byName.jaw.rotation.x=jaw;
      c.byName.eyes.scale.y=a.eyesClosed&&valueAt(a.eyesClosed,t,0)>0.5?0.1:blink(A.i+1,t);
      // tail springs kicked by vertical acceleration (jumps, landings)
      const y=c.root.position.y;const vy=A.lastY==null?0:(y-A.lastY)/Math.max(dt,1e-3);const acc=(vy-A.lastV)/Math.max(dt,1e-3);A.lastY=y;A.lastV=vy;
      springTail(c,A.tail,t,dt,clamp(-acc*0.02,-6,6));
      c.mesh.material.uniforms.uBright.value=valueAt(a.glow,t,0);
      c.upload();
      const r=c.root.position,g=this.world.height(r.x,r.z),h=Math.max(0,r.y-g);const sh=this.shadows[n];sh.position.set(r.x,g,r.z);sh.scale.setScalar(Math.max(0.15,c.root.scale.x*(1-Math.min(0.85,h*0.15))));
    }
    // 3. grass pushers (nearest characters to the camera get the slots)
    this.order.slice(0,MAX_PUSH).forEach((n,i)=>{const r=this.actors[n].c.root;G.uPush.value[i].set(r.position.x,r.position.z,0.7*r.scale.x,0);});
    this.cameraAt(t);this.last=t;
  }
  // continuous simulation: step from the last simulated time (or pre-roll) so springs behave identically
  seek(t,fps=this.meta.fps){
    const dt=1/fps;
    if(this.last==null||t<this.last||t-this.last>1.01){this.reset();let s=Math.max(0,t-2);for(;s<t-1e-6;s+=dt)this.simulate(s,dt);}
    else{for(let s=this.last+dt;s<t-1e-6;s+=dt)this.simulate(s,dt);}
    this.simulate(t,dt);
  }

  /* ---------------- cameras ---------------- */
  shotAt(t){const s=this.def.shots||[];return s.find(x=>t>=x.from&&t<x.to)||s[s.length-1];}
  cameraAt(t){
    const s=this.shotAt(t);if(!s)return;const cam=s.camera||{};const k=(cam.ease==='linear'?x=>clamp(x,0,1):smooth)((t-s.from)/Math.max(1e-3,s.to-s.from));
    if(cam.follow){const tp=this.target(cam.follow,V([0,1,0]));const off=cam.offset?(Array.isArray(cam.offset[0])?cam.offset[0].map((v,i)=>lerp(v,cam.offset[1][i],k)):cam.offset):[0,1.5,5];
      this.camera.position.set(tp.x+off[0],tp.y+off[1],tp.z+off[2]);const lo=cam.lookOffset||[0,0,0];this.camera.lookAt(tp.x+lo[0],tp.y+lo[1],tp.z+lo[2]);}
    else{const P=Array.isArray(cam.pos?.[0])?cam.pos[0].map((v,i)=>lerp(v,cam.pos[1][i],k)):(cam.pos||[0,1.6,6]);this.camera.position.set(...P);
      let L;if(Array.isArray(cam.look)&&Array.isArray(cam.look[0]))L=V(cam.look[0].map((v,i)=>lerp(v,cam.look[1][i],k)));else if(Array.isArray(cam.look)&&cam.look.length===2&&typeof cam.look[0]==='string'){const a=this.target(cam.look[0]),b=this.target(cam.look[1]);L=a.lerp(b,k);}else L=this.target(cam.look,V([0,1,0]));
      if(cam.lookOffset)L.add(V(cam.lookOffset));this.camera.lookAt(L);}
    if(cam.shake){const a=cam.shake*(cam.shakeAt?Math.exp(-Math.max(0,t-cam.shakeAt)*3)*(t>=cam.shakeAt?1:0):1);this.camera.position.x+=Math.sin(t*37)*a*0.05;this.camera.position.y+=Math.sin(t*41+1)*a*0.05;}
    const fov=Array.isArray(cam.fov)?lerp(cam.fov[0],cam.fov[1],k):(cam.fov??42);if(this.camera.fov!==fov){this.camera.fov=fov;this.camera.updateProjectionMatrix();}
  }

  /* ---------------- environment reaction ----------------
     Walk the whole timeline once at build time: every time a foot, knee or seat touches down, press a mark
     into the ground (with dust if the landing was hard). The result is stored in the ground texture and the
     particle buffer, so later frames can be rendered in any order with no CPU physics. */
  precompute(){
    const fps=30,dt=1/fps,D=this.meta.duration;this.reset();seed('contacts:'+this.meta.seed);
    const prev={};
    for(let f=0;f<=D*fps;f++){const t=f*dt;this.simulate(t,dt);this.contactStep(t,dt,prev);}
    this.reset();
  }
  // detect touch-downs since the previous step; returns how many marks were made
  contactStep(t,dt,prev){
    const tmp=new THREE.Vector3();let made=0;
    for(const n of this.order){const A=this.actors[n];if(A.def.footprints===false)continue;const c=A.c;
      c.contacts.forEach((k,j)=>{const p=c.byName[k.bone].localToWorld(tmp.copy(k.offset));const g=this.world.height(p.x,p.z);const h=p.y-g;const key=n+j;const was=prev[key];
        const isFoot=j%2===0&&j<4,isSeat=j===4;
        if(was&&was.h>0.035&&h<0.03&&this.world.height(p.x,p.z)===this.world.ground(p.x,p.z)){const v=(was.y-p.y)/dt;const sc=c.root.scale.x;
          if(isFoot)this.world.stamp(p.x,p.z+0.02,0.055*sc,0.1*sc,0.03*sc,t,-A.yaw);
          else this.world.stamp(p.x,p.z,(isSeat?0.16:0.06)*sc,(isSeat?0.12:0.06)*sc,(isSeat?0.05:0.03)*sc,t,-A.yaw);
          const strength=clamp(v/2.5,0,1)*(isSeat?1.5:1);made++;
          if(strength>0.15||isSeat)this.dust(p.x,p.z,t,Math.round(10+strength*40),sc);}
        prev[key]={h,y:p.y};});}
    return made;
  }
  dust(x,z,t,n=24,s=1,color){const c=color||this.dustColor();for(let i=0;i<n;i++){const a=rnd()*TAU,v=(0.4+rnd()*1.1)*s;this.particles.emit([x,this.world.height(x,z)+0.04,z],[Math.cos(a)*v,(0.3+rnd()*0.8)*s,Math.sin(a)*v],t+rnd()*0.03,0.5+rnd()*0.5,2.5,2.5,c.map(q=>q*(0.9+rnd()*0.2)),0.05+rnd()*0.03);}}
  dustColor(){const g=this.def.world?.ground?.type||'sand';return {sand:[0.85,0.75,0.6],grass:[0.6,0.55,0.4],snow:[0.95,0.97,1.0],stone:[0.6,0.58,0.56],dirt:[0.6,0.48,0.36]}[g]||[0.8,0.72,0.6];}

  /* ---------------- scripted events ---------------- */
  buildEvents(){
    seed('events:'+this.meta.seed);let shock=0;const pt=this.particles;
    const at3=(e,t)=>{if(Array.isArray(e.at))return e.at.length===2?V([e.at[0],this.world.height(e.at[0],e.at[1])+0.05,e.at[1]]):V(e.at);this.seek(t);return this.target(e.at,V([0,1,0]));};
    for(const e of (this.def.events||[])){
      const c=e.color?col(e.color):null;
      if(e.type==='shockwave'){if(shock<MAX_SHOCKS){const p=at3(e,e.t);G.uShock.value[shock++].set(p.x,p.z,e.t,e.strength??0.8);
          for(let i=0;i<(e.dust??700);i++){const a=rnd()*TAU,r=1.5+rnd()*9;const x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;if(this.world.shore!=null&&z<this.world.shore)continue;pt.emit([x,this.world.height(x,z)+0.03,z],[Math.cos(a)*1.4,0.6+rnd()*1.2,Math.sin(a)*1.4],e.t+r/7.5,0.8+rnd()*0.6,1.8,1.2,(rnd()<0.7?this.dustColor():(c||[0.95,0.7,0.35])).map(q=>q*(0.75+rnd()*0.2)),(e.size??0.028)*(0.7+rnd()*0.7));}}}
      else if(e.type==='burst'){const p=at3(e,e.t);const s=e.speed??4;for(let i=0;i<(e.count??260);i++){const a=rnd()*TAU,v=s*(0.4+rnd()*0.8);pt.emit([p.x+Math.cos(a)*0.4,p.y,p.z+Math.sin(a)*0.4],[Math.cos(a)*v,0.8+rnd()*2.4,Math.sin(a)*v],e.t+rnd()*0.05,0.9+rnd()*0.7,e.gravity??4,1.6,(c||[0.9,0.8,0.62]).map(q=>q*(0.8+rnd()*0.4)),0.05+rnd()*0.04);}}
      else if(e.type==='dust'){const p=at3(e,e.t);this.dust(p.x,p.z,e.t,e.count??40,e.size??1,c);}
      else if(e.type==='splash'){const p=at3(e,e.t);for(let i=0;i<(e.count??500);i++){const a=-Math.PI*rnd(),r=(e.radius??3)+rnd()*1.5;pt.emit([p.x+Math.cos(a)*r,this.world.waterY+0.1,p.z+Math.sin(a)*r*0.5],[(rnd()-0.5)*0.8,2+rnd()*3,(rnd()-0.5)*0.8],e.t+rnd()*0.3,0.8+rnd()*0.5,7,0.6,[0.92,0.95,1.0],0.05+rnd()*0.03);}}
      else if(e.type==='sparkle'){for(let i=0;i<(e.count??600);i++){const t0=e.from+rnd()*(e.to-e.from);const p=at3(e,t0);const a=rnd()*TAU,r=(e.radius??0.5)+rnd()*(e.spread??2);pt.emit([p.x+Math.cos(a)*r,p.y-0.6+rnd()*0.5,p.z+Math.sin(a)*r],[0,1.2+rnd()*1.6,0],t0,1.2+rnd()*0.8,-0.2,0.4,(c||(rnd()<0.5?[1.35,1.0,0.4]:[1.25,0.6,0.2])).map(q=>q*(0.85+rnd()*0.3)),(e.size??0.025)*(0.7+rnd()*0.8));}}
      else if(e.type==='trail'){for(let t=e.from;t<e.to;t+=1/60){const p=at3(e,t);for(let k=0;k<(e.density??4);k++)pt.emit([p.x+(rnd()-0.5)*(e.width??1),p.y+(rnd()-0.5)*(e.width??1),p.z+(rnd()-0.5)*(e.width??1)],[(rnd()-0.5)*0.4,-0.3-rnd()*0.4,(rnd()-0.5)*0.4],t,1.2+rnd()*0.6,0,0.4,(c||(rnd()<0.5?[1.35,1.0,0.45]:[1.25,0.6,0.2])).map(q=>q*(0.85+rnd()*0.3)),(e.size??0.03)*(0.7+rnd()*0.8));}}
      else if(e.type==='footprint'){const p=at3(e,e.t);this.world.stamp(p.x,p.z,e.rx??0.06,e.rz??0.1,e.depth??0.03,e.t,e.rot??0);}
    }
    pt.build(this.scene3);this.reset();
  }

  /* ---------------- drawing ---------------- */
  gradeAt(t){const s=this.shotAt(t)||{};const base={...(this.def.grade||{}),...(s.grade||{})};if(this.def.gradeTrack){const g=valueAt(this.def.gradeTrack.map(([tt,o])=>[tt,o.warm??0]),t,base.warm??0);base.warm=g;}return base;}
  draw(t,overlay={}){
    this.post.render(this.scene3,this.camera,this.gradeAt(t));
    const ctx=this.ctx,W=this.W,H=this.H,S=W/1280;ctx.drawImage(this.gl,0,0);
    if(this.def.letterbox!==false){ctx.fillStyle='#000';ctx.fillRect(0,0,W,52*S);ctx.fillRect(0,H-52*S,W,52*S);}
    const font=this.def.style?.font||'Inter, "Avenir Next", system-ui, sans-serif';
    for(const c of (this.def.captions||[]))if(t>=c.from&&t<c.to){const a=Math.min(1,(t-c.from)/0.35,(c.to-t)/0.35);ctx.save();ctx.globalAlpha=a;ctx.textAlign='center';ctx.font=`500 ${30*S}px ${font}`;
      const lines=wrap(ctx,c.text,1000*S),lh=40*S;let y=H-60*S-lines.length*lh;
      if(c.who){ctx.font=`600 ${19*S}px ${font}`;ctx.fillStyle=this.def.style?.accent||'#f5b84a';ctx.fillText(c.who.toUpperCase(),W/2,y-4*S);ctx.font=`500 ${30*S}px ${font}`;}
      for(const l of lines){y+=lh;ctx.lineWidth=6*S;ctx.strokeStyle='rgba(0,0,0,.65)';ctx.strokeText(l,W/2,y);ctx.fillStyle='#fbf1e2';ctx.fillText(l,W/2,y);}ctx.restore();}
    for(const c of (this.def.titles||[]))if(t>=c.from&&t<c.to){const a=Math.min(1,(t-c.from)/0.8,(c.to-t)/0.6);ctx.save();ctx.globalAlpha=a;ctx.textAlign='center';
      ctx.font=`700 ${72*S}px ${this.def.style?.titleFont||font}`;ctx.lineWidth=5*S;ctx.strokeStyle='rgba(30,15,5,.7)';ctx.strokeText(c.title,W/2,H/2);ctx.fillStyle=this.def.style?.accent||'#f5c050';ctx.fillText(c.title,W/2,H/2);
      if(c.subtitle){ctx.font=`500 ${26*S}px ${font}`;ctx.fillStyle='#fbf1e2';ctx.fillText(c.subtitle,W/2,H/2+46*S);}ctx.restore();}
    const fd=this.def.fade??{in:0.6,out:0.6};const D=this.meta.duration;const fade=fd.in>0&&t<fd.in?1-t/fd.in:fd.out>0&&t>D-fd.out?(t-(D-fd.out))/fd.out:0;
    if(fade>0){ctx.fillStyle=`rgba(0,0,0,${clamp(fade,0,1)})`;ctx.fillRect(0,0,W,H);}
    if(overlay.burnIn){const s=this.shotAt(t);ctx.save();ctx.font=`600 ${14*S}px ui-monospace, Menlo, monospace`;ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(10*S,10*S,330*S,26*S);
      ctx.fillStyle='#ffd27a';ctx.fillText(`${overlay.burnIn}  ${s?.id||''}  ${tc(t,this.meta.fps)}`,18*S,28*S);ctx.restore();}
  }
}
function wrap(ctx,text,max){const words=text.split(' ');const lines=[];let cur='';for(const w of words){const test=cur?cur+' '+w:w;if(ctx.measureText(test).width>max&&cur){lines.push(cur);cur=w;}else cur=test;}if(cur)lines.push(cur);return lines;}
export function tc(t,fps=30){const f=Math.round(t*fps);const s=Math.floor(f/fps);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}:${String(f%fps).padStart(2,'0')}`;}
export {POSES};
