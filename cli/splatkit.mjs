#!/usr/bin/env node
// SplatKit command line. Run `splatkit help` for the full list.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {REPO,resolveProject,loadScene,shotHashes,UserError} from './lib/project.mjs';
import {readReview,writeReview,decide,audit,statusOf,gate,writeNotes,reviewer} from './lib/review.mjs';
import {startServer} from './lib/server.mjs';
import {openRenderer} from './lib/renderer.mjs';
import {SETTINGS,RES,runStage,encode,contactSheet,readManifest} from './lib/stages.mjs';
import {writeScore} from './lib/score.mjs';

const C={b:s=>`\x1b[1m${s}\x1b[0m`,d:s=>`\x1b[2m${s}\x1b[0m`,g:s=>`\x1b[32m${s}\x1b[0m`,y:s=>`\x1b[33m${s}\x1b[0m`,r:s=>`\x1b[31m${s}\x1b[0m`,c:s=>`\x1b[36m${s}\x1b[0m`};
const log=(...a)=>console.log(...a);
const [cmd='help',...rest]=process.argv.slice(2);
const flags={},args=[];for(let i=0;i<rest.length;i++){const a=rest[i];if(a.startsWith('--')){const [k,v]=a.slice(2).split('=');flags[k]=v??(rest[i+1]&&!rest[i+1].startsWith('--')?rest[++i]:true);}else args.push(a);}

const HELP=`
${C.b('SplatKit')}: films and games in a Gaussian-splat style, with human approval at every stage.

${C.b('Pipeline')}  (each step only re-renders shots that changed)
  splatkit stills  <project>        render key frames of every shot for review
  splatkit review  <project>        open the review page: approve or request changes per shot
  splatkit preview <project>        low-res full clip with timecode (needs approved stills)
  splatkit final   <project>        full-quality film (needs approved preview)
  splatkit status  <project>        where every shot stands

${C.b('Make')}
  splatkit new <name> [--template film|game]   start a project in projects/<name>
  splatkit dev  <project>           live player with scrubbing, reloads on refresh
  splatkit play <project>           play the scene as a game
  splatkit check <project>          validate the scene file
  splatkit score <project>          generate music timed to the scene's music cues
  splatkit approve <project> --stage stills|preview [--shot id] [--notes "…"]
  splatkit doctor                   check Node, ffmpeg, Chrome and GPU rendering

${C.b('Options')}
  --shot a,b       limit stills to these shots          --force      bypass an approval gate (logged)
  --res 720|1080|1440|2160   final resolution            --rerender   ignore the render cache
  --fps N          override frames per second
  --allow-cpu      allow software rendering              --port N     server port for dev/review
`;

async function main(){
  switch(cmd){
    case 'help':case '--help':case '-h':return log(HELP);
    case 'doctor':return doctor();
    case 'new':return create();
    case 'check':{const p=resolveProject(args[0]);const def=await loadScene(p);log(C.g('✓'),`${p.name}: ${def.game?'game, ':''}${def.shots.length} shots, ${def.meta.duration}s at ${def.meta.fps} fps, cast: ${Object.keys(def.cast||{}).join(', ')||'none'}`);return;}
    case 'status':return status();
    case 'stills':return stage('stills');
    case 'preview':return stage('preview');
    case 'final':return stage('final');
    case 'approve':return approve();
    case 'score':{const p=resolveProject(args[0]);const def=await loadScene(p,{skipAudio:true});const f=path.join(p.dir,def.audio?.file||'audio/score.wav');writeScore(def,f);log(C.g('✓'),`wrote ${rel(f)} (${def.meta.duration}s)`);return;}
    case 'review':return serve('review');
    case 'dev':return serve('dev');
    case 'play':return serve('play');
    default:throw new UserError(`Unknown command "${cmd}". Run: splatkit help`);
  }
}

async function stage(name){
  const p=resolveProject(args[0]);const def=await loadScene(p);const hashes=shotHashes(def,p);const review=readReview(p);
  if(!def.shots.length)throw new UserError(`${p.name} has no shots to render. It is a game: run splatkit play ${rel(p.dir)}`);
  log(C.b(`\n${name.toUpperCase()}`)+C.d(`  ${def.meta.title||p.name} · ${def.shots.length} shots · ${def.meta.duration}s`));
  const g=gate(review,hashes,def.shots,name);
  if(!g.ok){
    const list=g.blocking.map(b=>`${b.id} (${b.status})`).join(', ');
    if(!flags.force){log(C.r(`\n  Blocked: these shots need approved ${g.need} first: ${list}`),`\n  Review them with: ${C.c(`splatkit review ${rel(p.dir)}`)}   (or pass --force to override; it is logged)\n`);process.exitCode=2;return;}
    log(C.y(`  Gate overridden with --force. Unapproved: ${list}`));audit(p,{type:'gate-override',stage:name,by:reviewer(),blocking:g.blocking});
  }
  const S={...SETTINGS[name]};
  if(name==='final'&&flags.res){const r=RES[flags.res];if(!r)throw new UserError('--res must be 720, 1080, 1440 or 2160');[S.w,S.h]=r;}
  if(flags.fps&&name!=='stills')S.fps=+flags.fps;
  const only=name==='stills'&&flags.shot?String(flags.shot).split(','):null;
  const server=await startServer(p);const renderer=await openRenderer(server,p,{allowCpu:!!flags['allow-cpu'],log});
  const t0=Date.now();
  try{
    const m=await runStage(p,def,hashes,name,{renderer,settings:S,only,force:!!flags.rerender,log});
    if(name==='stills'){const cs=contactSheet(p,def,m);if(cs)log(`  contact sheet: ${C.c(rel(path.join(p.dir,cs)))}`);}
    else{
      const out=path.join(p.out,name,name==='preview'?'preview.mp4':`${(def.meta.title||p.name).replace(/[^\w-]+/g,'-').toLowerCase()}-${S.h}p.mp4`);
      log('  encoding…');const e=encode(p,def,name,m,{crf:name==='preview'?26:16,out});m.file=e.file;
      fs.writeFileSync(path.join(p.out,name,'manifest.json'),JSON.stringify(m,null,2));
      log(`  ${C.g('✓')} ${C.c(rel(out))}  ${e.frames} frames, ${e.seconds.toFixed(1)}s`);
    }
    audit(p,{type:'render',stage:name,by:reviewer(),seconds:+((Date.now()-t0)/1000).toFixed(1),shots:Object.fromEntries(def.shots.map(s=>[s.id,hashes[s.id]]))});
  }finally{await renderer.close();await server.close();}
  log(C.d(`  done in ${((Date.now()-t0)/1000).toFixed(1)}s`));
  const next={stills:`approve the stills: ${C.c(`splatkit review ${rel(p.dir)}`)}`,preview:`approve the preview: ${C.c(`splatkit review ${rel(p.dir)}`)}`,final:'the film is ready.'}[name];
  log(`\n  Next: ${next}\n`);
}

async function status(){
  const p=resolveProject(args[0]);const def=await loadScene(p);const hashes=shotHashes(def,p);const r=readReview(p);
  const st=readManifest(p,'stills'),pv=readManifest(p,'preview'),fi=readManifest(p,'final');
  const pill=s=>{const t=s.padEnd(16);return ({approved:C.g,changes:C.r,stale:C.y,pending:C.d}[s]||(x=>x))(t);};
  const rendered=(m,id)=>m.shots?.[id]?.hash===hashes[id]?C.g('●'):m.shots?.[id]?C.y('○'):C.d('·');
  log(C.b(`\n${def.meta.title||p.name}`)+C.d(`  ${def.shots.length} shots · ${def.meta.duration}s · ${def.meta.fps} fps`));
  log(C.d('\n  shot              time          stills            preview           final'));
  for(const s of def.shots){const a=statusOf(r,s.id,'stills',hashes[s.id]).status,b=statusOf(r,s.id,'preview',hashes[s.id]).status;
    log(`  ${s.id.padEnd(16)}  ${(s.from.toFixed(1)+'–'+s.to.toFixed(1)+'s').padEnd(12)}  ${rendered(st,s.id)} ${pill(a)}${rendered(pv,s.id)} ${pill(b)}${rendered(fi,s.id)}`);}
  const gp=gate(r,hashes,def.shots,'preview'),gf=gate(r,hashes,def.shots,'final');
  log(C.d('\n  ● rendered and current   ○ rendered from an older version   · not rendered'));
  log(`\n  preview: ${gp.ok?C.g('ready to render'):C.y(`waiting on stills for ${gp.blocking.map(b=>b.id).join(', ')}`)}`);
  log(`  final:   ${gf.ok?C.g('ready to render'):C.y(`waiting on preview for ${gf.blocking.map(b=>b.id).join(', ')}`)}`);
  if(fi.file)log(`  latest film: ${C.c(rel(path.join(p.dir,fi.file)))}`);
  log('');
}

async function approve(){
  const p=resolveProject(args[0]);const def=await loadScene(p);const hashes=shotHashes(def,p);const r=readReview(p);
  const stage=flags.stage;const decision=flags.reject?'changes':'approved';const ids=flags.shot?String(flags.shot).split(','):def.shots.map(s=>s.id);
  for(const id of ids){if(!hashes[id])throw new UserError(`No shot "${id}"`);decide(r,{shot:id,stage,decision,notes:flags.notes===true?'':(flags.notes||''),by:reviewer(),hash:hashes[id]});audit(p,{type:'review',via:'cli',shot:id,stage,decision,by:reviewer(),hash:hashes[id],notes:flags.notes||''});}
  writeReview(p,r);writeNotes(p,r,hashes,def.shots);log(C.g('✓'),`${decision==='approved'?'approved':'changes requested on'} ${stage} for ${ids.join(', ')}`);
}

async function serve(kind){
  const p=resolveProject(args[0]);await loadScene(p);
  const server=await startServer(p,{port:+(flags.port||0)||(kind==='review'?4300:kind==='dev'?4301:4302)}).catch(async e=>{if(e.code==='EADDRINUSE')return startServer(p);throw e;});
  const url=kind==='review'?`${server.url}/review`:`${server.url}/runtime/index.html?scene=/project/scene.js&mode=${kind}`;
  log(`\n  ${C.b({review:'Review',dev:'Live player',play:'Game'}[kind])}: ${C.c(url)}\n  ${C.d('Ctrl+C to stop')}\n`);
  if(!flags['no-open'])spawnSync(process.platform==='darwin'?'open':process.platform==='win32'?'start':'xdg-open',[url],{stdio:'ignore',shell:process.platform==='win32'});
  await new Promise(()=>{});
}

function create(){
  const name=args[0];if(!name||!/^[a-z0-9][a-z0-9-]*$/.test(name))throw new UserError('Usage: splatkit new <name>  (lowercase letters, numbers and -)');
  const tpl=flags.template==='game'?'meadow-game':'meadow-film';const src=path.join(REPO,'examples',tpl),dst=path.join(REPO,'projects',name);
  if(fs.existsSync(dst))throw new UserError(`projects/${name} already exists`);
  fs.cpSync(src,dst,{recursive:true,filter:f=>!/[\/\\](out|review)([\/\\]|$)/.test(f)});
  log(C.g('✓'),`created ${C.c('projects/'+name)} from the ${tpl} example\n\n  Edit ${C.c(`projects/${name}/scene.js`)}, then:\n    splatkit dev ${name}\n    splatkit stills ${name}\n`);
}

async function doctor(){
  const ok=(b,m,fix)=>log(`  ${b?C.g('✓'):C.r('✗')} ${m}${!b&&fix?C.d('  → '+fix):''}`);
  log(C.b('\nSplatKit doctor'));
  ok(+process.versions.node.split('.')[0]>=20,`Node ${process.versions.node}`,'install Node 20 or newer');
  let ff=false;try{ff=execFileSync('ffmpeg',['-version']).toString().split('\n')[0];}catch{}ok(!!ff,ff||'ffmpeg not found','brew install ffmpeg  (or your package manager)');
  try{const {launch}=await import('./lib/renderer.mjs');const b=await launch();
    const ver=await b.version();const pg=await b.newPage();const gl=await pg.evaluate(()=>{const c=document.createElement('canvas').getContext('webgl2');if(!c)return null;const e=c.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):c.getParameter(c.RENDERER);});
    await b.close();ok(true,ver);ok(gl&&!/swiftshader|llvmpipe|software/i.test(gl),`WebGL2 renderer: ${gl||'none'}`,'renders would use the CPU; run on a machine with a GPU or pass --allow-cpu');}
  catch(e){ok(false,'Chrome for rendering: '+e.message.split('\n')[0],'npx puppeteer browsers install chrome');}
  log('');
}
const rel=f=>path.relative(process.cwd(),f)||'.';

main().catch(e=>{if(e instanceof UserError){console.error(C.r('\n  '+e.message.replace(/\n/g,'\n  '))+'\n');process.exitCode=1;}else{console.error(e);process.exitCode=1;}});
