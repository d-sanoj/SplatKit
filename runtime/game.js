// SplatKit game mode: the scene's `game.player` character is driven by the keyboard. The world reacts live:
// footprints and landing dust, grass bending, other characters turning to watch the player.
import {clamp} from '../engine/core.js';
export function startGame(d){
  const g=d.def.game||{};const name=g.player||d.order[0];const A=d.actors[name];
  const keys=new Set();addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Space')e.preventDefault();});addEventListener('keyup',e=>keys.delete(e.code));
  let camYaw=Math.PI,camPitch=0.25,drag=null;
  d.out.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];d.out.setPointerCapture(e.pointerId);});
  d.out.addEventListener('pointermove',e=>{if(!drag)return;camYaw-=(e.clientX-drag[0])*0.005;camPitch=clamp(camPitch+(e.clientY-drag[1])*0.003,-0.1,0.9);drag=[e.clientX,e.clientY];});
  d.out.addEventListener('pointerup',()=>drag=null);
  const st=A.start||{};const ctl={name,pos:[...(st.at||[0,0])],yaw:A.yaw||0,pose:'stand',from:'stand',k:1,speed:0,lift:0};d.control=ctl;
  let vy=0,air=false,t=0,last=performance.now();const prev={};
  // game time keeps running; other characters hold their last keyframes once their tracks end
  d.def.shots=[{id:'game',from:0,to:1e9,camera:{follow:name}}];d.def.letterbox=false;d.def.captions=[];d.def.titles=[];d.def.fade={in:0.4,out:0};d.meta.duration=1e9;
  const loop=now=>{
    const dt=Math.min((now-last)/1000,0.05);last=now;t+=dt;
    const f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
    const s=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
    const run=keys.has('ShiftLeft')||keys.has('ShiftRight');const sp=(g.speed??2.2)*(run?1.9:1);
    // the camera sits at camYaw behind the player: forward is away from it, right is perpendicular
    const fx=-Math.sin(camYaw),fz=-Math.cos(camYaw);let mx=fx*f-fz*s,mz=fz*f+fx*s;
    const len=Math.hypot(mx,mz);
    if(len>0.01){mx/=len;mz/=len;const nx=ctl.pos[0]+mx*sp*dt,nz=ctl.pos[1]+mz*sp*dt;const bound=g.bounds||[-18,-12,18,12];
      if(nx>bound[0]&&nx<bound[2]&&nz>bound[1]&&nz<bound[3]&&(d.world.shore==null||nz>d.world.shore+0.3)){const step=d.world.height(nx,nz)-d.world.height(...ctl.pos);if(step<0.5||air){ctl.pos=[nx,nz];}}
      const ty=Math.atan2(mx,mz);let dy=((ty-ctl.yaw+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;ctl.yaw+=dy*Math.min(1,dt*10);}
    ctl.speed=len>0.01?sp:0;
    if(keys.has('Space')&&!air){vy=g.jump??4.2;air=true;}
    if(air){vy-=9.8*dt;ctl.lift+=vy*dt;if(ctl.lift<=0){ctl.lift=0;air=false;ctl.squash=clamp(-vy*0.02,0,0.12);vy=0;}}
    ctl.squash=Math.max(0,(ctl.squash||0)-dt*0.6);
    const want=air?'jump':'stand';if(want!==ctl.pose){ctl.from=ctl.pose;ctl.pose=want;ctl.k=0;}ctl.k=Math.min(1,ctl.k+dt*5);
    d.simulate(t,dt);
    // camera follow
    const r=A.c.root.position;const dist=g.cameraDistance??4.2;
    d.camera.position.set(r.x+Math.sin(camYaw)*dist*Math.cos(camPitch),r.y+1.3+Math.sin(camPitch)*dist,r.z+Math.cos(camYaw)*dist*Math.cos(camPitch));d.camera.lookAt(r.x,r.y+1.1,r.z);
    // live environment reaction
    const before=d.particles.count;d.contactStep(t,dt,prev);
    if(d.particles.count!==before)d.particles.build(d.scene3);
    d.draw(t);requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
