// The three render stages. Each renders only the shots whose content hash changed since its last run.
//   stills   a few key frames per shot, for a quick look at framing, poses and lighting
//   preview  the whole film at low resolution with a burned-in timecode, for timing and motion
//   final    full resolution, only after every shot's preview is approved
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {stillTimes} from './project.mjs';

export const SETTINGS={
  stills:{w:1280,h:720,quality:0.9},
  preview:{w:854,h:480,quality:0.82,burnIn:'PREVIEW'},
  final:{w:1920,h:1080,quality:0.95}
};
export const RES={720:[1280,720],1080:[1920,1080],1440:[2560,1440],2160:[3840,2160]};

export function readManifest(p,stage){try{return JSON.parse(fs.readFileSync(path.join(p.out,stage,'manifest.json'),'utf8'));}catch{return {shots:{}};}}
function writeManifest(p,stage,m){const f=path.join(p.out,stage,'manifest.json');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify(m,null,2));fs.renameSync(f+'.tmp',f);}
const key=(hash,s)=>hash+':'+s.w+'x'+s.h+':'+(s.fps||'')+':'+s.quality;
export function frameRange(s,fps){return [Math.round(s.from*fps),Math.round(s.to*fps)];}

// plan: which shots need rendering for this stage (cache hits are skipped)
export function plan(p,def,hashes,stage,settings,{only=null,force=false}={}){
  const m=readManifest(p,stage);const todo=[],cached=[];
  for(const s of def.shots){if(only&&!only.includes(s.id))continue;const k=key(hashes[s.id],settings);const prev=m.shots?.[s.id];
    const filesOk=prev?.files?.every(f=>fs.existsSync(path.join(p.dir,f)));
    if(!force&&prev?.key===k&&filesOk)cached.push(s.id);else todo.push(s);}
  return {todo,cached,manifest:m};
}

export async function runStage(p,def,hashes,stage,{renderer,settings,only,force,log}){
  const S=settings,fps=S.fps||def.meta.fps;const {todo,cached,manifest}=plan(p,def,hashes,stage,S,{only,force});
  if(cached.length)log(`  reusing ${cached.length} unchanged shot${cached.length>1?'s':''}: ${cached.join(', ')}`);
  if(!todo.length){log('  nothing to render');}
  else{
    const page=await renderer.page(S.w,S.h);
    let frames=0;const total=todo.reduce((a,s)=>a+(stage==='stills'?stillTimes(s).length:frameRange(s,fps)[1]-frameRange(s,fps)[0]),0);const t0=Date.now();
    for(const s of todo){
      const dir=path.join(p.out,stage,'shots',s.id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
      const jobId=stage+'-'+s.id+'-'+Date.now();renderer.server.job(jobId,dir);
      const list=stage==='stills'?stillTimes(s).map((t,i)=>({t,name:`${s.id}-${String(i+1).padStart(2,'0')}-${t.toFixed(2)}s.jpg`})):
        (()=>{const [a,b]=frameRange(s,fps);return Array.from({length:b-a},(_,i)=>({t:(a+i)/fps,name:`f${String(a+i).padStart(5,'0')}.jpg`}));})();
      for(let i=0;i<list.length;i+=24){const chunk=list.slice(i,i+24);
        await page.evaluate(job=>window.splatkit.renderFrames(job),{frames:chunk,post:`/api/frames/${jobId}/`,quality:S.quality,burnIn:S.burnIn||null});
        frames+=chunk.length;progress(stage,frames,total,t0);}
      manifest.shots[s.id]={hash:hashes[s.id],key:key(hashes[s.id],S),files:list.map(f=>path.relative(p.dir,path.join(dir,f.name))),at:new Date().toISOString()};
      writeManifest(p,stage,manifest);
    }
    process.stdout.write('\n');
  }
  manifest.settings=S;manifest.at=new Date().toISOString();writeManifest(p,stage,manifest);
  return manifest;
}
function progress(stage,n,total,t0){const k=n/total,el=(Date.now()-t0)/1000,eta=k>0?el/k-el:0;const w=28;
  process.stdout.write(`\r  ${stage.padEnd(8)}[${'█'.repeat(Math.round(k*w)).padEnd(w,'·')}] ${n}/${total} frames  ${(n/Math.max(el,0.01)).toFixed(1)} fps  eta ${Math.ceil(eta)}s   `);}

// stitch shot frames into one numbered sequence, add the soundtrack, encode H.264
export function encode(p,def,stage,manifest,{crf=18,out}){
  const seq=path.join(p.out,stage,'.seq');fs.rmSync(seq,{recursive:true,force:true});fs.mkdirSync(seq,{recursive:true});
  let n=0;for(const s of def.shots)for(const f of manifest.shots[s.id].files)fs.symlinkSync(path.join(p.dir,f),path.join(seq,`f${String(n++).padStart(5,'0')}.jpg`));
  const fps=manifest.settings.fps||def.meta.fps;const D=n/fps;
  const args=['-y','-loglevel','error','-framerate',String(fps),'-i',path.join(seq,'f%05d.jpg')];
  const a=def.audio;
  if(a?.file){const fi=a.fadeIn??0.5,fo=a.fadeOut??0.8;args.push('-ss',String(a.start||0),'-t',String(D),'-i',path.join(p.dir,a.file),'-af',`volume=${a.volume??1},afade=t=in:d=${fi},afade=t=out:st=${Math.max(0,D-fo)}:d=${fo}`,'-c:a','aac','-b:a','192k','-shortest');}
  args.push('-c:v','libx264','-pix_fmt','yuv420p','-crf',String(crf),'-preset','medium','-movflags','+faststart',out);
  execFileSync('ffmpeg',args,{stdio:'inherit'});fs.rmSync(seq,{recursive:true,force:true});
  return {file:path.relative(p.dir,out),frames:n,seconds:D};
}
// one image with every still, labelled by shot, for sharing in chat or email
export function contactSheet(p,def,manifest){
  const files=def.shots.flatMap(s=>manifest.shots[s.id]?.files||[]).map(f=>path.join(p.dir,f));if(!files.length)return null;
  const cols=Math.min(3,files.length),rows=Math.ceil(files.length/cols),out=path.join(p.out,'stills','contact-sheet.jpg');
  const args=['-y','-loglevel','error'];files.forEach(f=>args.push('-i',f));
  const pads=files.map((_,i)=>`[${i}:v]scale=640:360[v${i}]`).join(';');const missing=cols*rows-files.length;
  let inputs=files.map((_,i)=>`[v${i}]`).join('');let filter=pads;
  if(missing>0){filter+=`;color=c=black:s=640x360:d=1[blank];[blank]split=${missing}${Array.from({length:missing},(_,i)=>`[b${i}]`).join('')}`;inputs+=Array.from({length:missing},(_,i)=>`[b${i}]`).join('');}
  filter+=`;${inputs}xstack=inputs=${cols*rows}:layout=${Array.from({length:cols*rows},(_,i)=>`${(i%cols)*640}_${Math.floor(i/cols)*360}`).join('|')}[out]`;
  const r=spawnSync('ffmpeg',[...args,'-filter_complex',filter,'-map','[out]','-frames:v','1','-q:v','3',out],{stdio:'pipe'});
  return r.status===0?path.relative(p.dir,out):null;
}
