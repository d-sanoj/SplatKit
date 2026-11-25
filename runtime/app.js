// SplatKit runtime page. Modes (query string):
//   ?scene=/path/scene.js&mode=dev      live player with scrubbing (default)
//   ?scene=/path/scene.js&mode=render   driven by the CLI through window.splatkit (stills, preview, final)
//   ?scene=/path/scene.js&mode=play     game mode: control the scene's player character
import {Director,tc} from '../engine/director.js';
const $=id=>document.getElementById(id);
const Q=new URLSearchParams(location.search);
const mode=Q.get('mode')||'dev';
const W=+(Q.get('w')||1280),H=+(Q.get('h')||720);

async function boot(){
  const url=Q.get('scene');if(!url)throw new Error('Add ?scene=/path/to/scene.js to the URL');
  const def=(await import(url+(url.includes('?')?'&':'?')+'v='+Date.now())).default;
  try{await document.fonts.load('600 20px Inter');}catch{}
  const d=new Director(def,{width:W,height:H,canvas:$('gl'),out:$('out')});
  await d.build(s=>{$('load').textContent='Building '+s+'…';});
  $('load').remove();
  return d;
}

const ready=boot();
// API used by the CLI renderer (Puppeteer). Frames are posted straight to the local pipeline server.
window.splatkit={
  ready:ready.then(()=>true),
  async info(){const d=await ready;return {gl:d.glInfo(),splats:d.splatCount,meta:d.meta,shots:(d.def.shots||[]).map(s=>({id:s.id,from:s.from,to:s.to}))};},
  async renderFrames({frames,post,quality=0.92,burnIn=null}){
    const d=await ready;
    for(const f of frames){
      d.seek(f.t);d.draw(f.t,{burnIn});
      const blob=await new Promise(r=>d.out.toBlob(r,'image/jpeg',quality));
      const res=await fetch(post+f.name,{method:'POST',body:blob});if(!res.ok)throw new Error('frame upload failed: '+res.status);
    }
    return frames.length;
  }
};

if(mode==='dev'){
  ready.then(d=>{
    const D=d.meta.duration;let t=0,playing=true,last=performance.now();
    $('bar').style.display='flex';$('scrub').max=D;
    for(const s of (d.def.shots||[])){const b=document.createElement('button');b.type='button';b.textContent=s.id;b.title=`${s.from}s – ${s.to}s`;b.onclick=()=>{t=s.from+0.001;};$('shots').append(b);}
    $('st').textContent=`${d.splatCount.toLocaleString()} splats · ${d.glInfo()}`;
    $('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'Pause':'Play';};
    $('scrub').oninput=e=>{t=+e.target.value;};
    addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();$('play').click();}if(e.code==='ArrowRight')t=Math.min(D,t+1/d.meta.fps);if(e.code==='ArrowLeft')t=Math.max(0,t-1/d.meta.fps);});
    const loop=now=>{const dt=Math.min((now-last)/1000,0.05);last=now;if(playing){t+=dt;if(t>=D)t=0;}d.seek(t);d.draw(t);$('scrub').value=t;$('tl').textContent=tc(t,d.meta.fps);requestAnimationFrame(loop);};
    requestAnimationFrame(loop);
    window.__director=d;
  }).catch(showError);
}else if(mode==='play'){
  ready.then(async d=>{const {startGame}=await import('./game.js');$('help').style.display='block';startGame(d);}).catch(showError);
}else ready.catch(showError);

function showError(e){console.error(e);const el=$('load')||document.body.appendChild(Object.assign(document.createElement('div'),{id:'load'}));el.style.color='#ff8a7a';el.textContent='Error: '+e.message;window.splatkit.error=e.message;}
