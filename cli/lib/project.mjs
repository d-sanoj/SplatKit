// Project loading, validation and content hashing.
// A shot's hash changes only when something that can affect its pixels changes, so approvals and render
// caches stay valid for every shot you did not touch.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {ENGINE_VERSION} from '../../engine/core.js';
import {POSE_NAMES} from './poses.mjs';

export const REPO=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..','..');

export function resolveProject(arg){
  if(!arg)throw new UserError('Name a project folder, for example: splatkit stills examples/meadow-film');
  let dir=path.resolve(arg);
  if(!fs.existsSync(dir)&&fs.existsSync(path.join(REPO,'projects',arg)))dir=path.join(REPO,'projects',arg);
  const scene=path.join(dir,'scene.js');
  if(!fs.existsSync(scene))throw new UserError(`No scene.js in ${dir}`);
  return {dir,scene,name:path.basename(dir),out:path.join(dir,'out'),review:path.join(dir,'review')};
}
export async function loadScene(p,{skipAudio=false}={}){
  const mod=await import(pathToFileURL(p.scene).href+'?v='+Date.now());
  const def=mod.default;if(!def||typeof def!=='object')throw new UserError(`${p.scene} must "export default" a scene object`);
  const errors=validate(def,skipAudio?null:p);if(errors.length)throw new UserError('Scene has problems:\n  - '+errors.join('\n  - '));
  def.meta={fps:30,duration:10,seed:1,...(def.meta||{})};def.shots??=[];
  return def;
}

// stable JSON: sorted keys, functions by source text
export function stable(v){
  if(typeof v==='function')return JSON.stringify('fn:'+v.toString());
  if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
  if(v&&typeof v==='object')return '{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
  return JSON.stringify(v??null);
}
const sha=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,16);
export function fileHash(f){return fs.existsSync(f)?sha(fs.readFileSync(f)):'none';}
// the renderer's own source is part of every shot's hash: an engine change re-renders, never silently reuses
let engineHash=null;
export function engineFingerprint(){
  if(engineHash)return engineHash;
  const files=['engine','runtime'].flatMap(d=>fs.readdirSync(path.join(REPO,d)).filter(f=>f.endsWith('.js')).sort().map(f=>path.join(REPO,d,f)));
  return engineHash=sha(ENGINE_VERSION+files.map(f=>fs.readFileSync(f,'utf8')).join('\n'));
}

// Everything except shots/captions/titles affects every shot; those three only affect the shots they overlap.
export function shotHashes(def,p){
  const {shots=[],captions=[],titles=[],events=[],game,...shared}=def;
  const audio=def.audio?.file?fileHash(path.join(p.dir,def.audio.file)):'';
  const base=stable({engine:engineFingerprint(),shared});
  const out={};
  for(const s of shots){
    const over=x=>x.from<s.to&&x.to>s.from;
    // an effect can only change frames from the moment it starts (its marks and particles then persist)
    const reaches=e=>(e.t??e.from??0)<s.to;
    out[s.id]=sha(base+stable(s)+stable(captions.filter(over))+stable(titles.filter(over))+stable(events.filter(reaches)));
  }
  out.__audio=audio;
  return out;
}
export function stillTimes(s){
  if(s.stills?.length)return s.stills;
  const d=s.to-s.from;return d<1.2?[s.from+d/2]:[s.from+Math.min(0.25,d*0.15),s.from+d/2,s.to-Math.min(0.25,d*0.15)];
}

export function validate(def,p){
  const e=[];const meta={fps:30,duration:10,...(def.meta||{})};
  if(!(meta.fps>0&&meta.fps<=120))e.push('meta.fps must be between 1 and 120');
  if(!(meta.duration>0&&meta.duration<=3600))e.push('meta.duration must be between 0 and 3600 seconds');
  const cast=def.cast||{};const names=Object.keys(cast);
  if(!def.shots?.length&&!def.game)e.push('add at least one shot (or a game section)');
  const ids=new Set();let lastTo=0;
  for(const [i,s] of (def.shots||[]).entries()){
    const at=`shots[${i}]${s.id?` "${s.id}"`:''}`;
    if(!s.id||!/^[a-z0-9][a-z0-9_-]*$/i.test(s.id))e.push(`${at}: id must be letters, numbers, - or _`);
    if(ids.has(s.id))e.push(`${at}: duplicate id`);ids.add(s.id);
    if(!(s.to>s.from))e.push(`${at}: "to" must be after "from"`);
    if(Math.abs(s.from-lastTo)>1e-6)e.push(`${at}: starts at ${s.from}s but the previous shot ends at ${lastTo}s (shots must be back to back)`);
    lastTo=s.to;
    if(!s.camera)e.push(`${at}: needs a camera`);
    for(const t of (s.stills||[]))if(t<s.from||t>s.to)e.push(`${at}: still at ${t}s is outside the shot`);
    checkTarget(s.camera?.follow,at+'.camera.follow');
    if(typeof s.camera?.look==='string')checkTarget(s.camera.look,at+'.camera.look');
  }
  if(def.shots?.length&&Math.abs(lastTo-meta.duration)>1e-6)e.push(`shots end at ${lastTo}s but meta.duration is ${meta.duration}s`);
  const poses=new Set([...POSE_NAMES,...Object.keys(def.poses||{})]);
  for(const [n,a] of Object.entries(cast)){
    if(!/^[a-z][a-z0-9_]*$/i.test(n))e.push(`cast "${n}": names must start with a letter and use letters, numbers or _`);
    const local=new Set([...poses,...Object.keys(a.poses||{})]);
    for(const k of (a.pose||[]))if(!local.has(k[1]))e.push(`cast.${n}.pose: unknown pose "${k[1]}" at ${k[0]}s (known: ${[...local].join(', ')})`);
    for(const tr of ['move','lift','scale','squash','glow'])checkTrack(a[tr],`cast.${n}.${tr}`);
    for(const k of (a.look||[]))if(typeof k[1]==='string')checkTarget(k[1],`cast.${n}.look`);
    for(const k of (a.face||[]))if(typeof k[1]==='string')checkTarget(k[1],`cast.${n}.face`);
    for(const r of (a.reach||[])){if(!['l','r'].includes(r[2]))e.push(`cast.${n}.reach: side must be "l" or "r"`);if(typeof r[3]==='string')checkTarget(r[3],`cast.${n}.reach`);}
  }
  const TYPES=['shockwave','burst','dust','splash','sparkle','trail','footprint'];
  for(const [i,ev] of (def.events||[]).entries()){if(!TYPES.includes(ev.type))e.push(`events[${i}]: unknown type "${ev.type}" (use ${TYPES.join(', ')})`);if(typeof ev.at==='string')checkTarget(ev.at,`events[${i}].at`);}
  if(def.audio?.file&&p&&!fs.existsSync(path.join(p.dir,def.audio.file)))e.push(`audio.file "${def.audio.file}" not found in the project folder (generate one with: splatkit score <project>)`);
  if(def.game&&def.game.player&&!cast[def.game.player])e.push(`game.player "${def.game.player}" is not in the cast`);
  function checkTrack(tr,at){if(!tr)return;if(!Array.isArray(tr))return e.push(`${at} must be a list of [time, value] keys`);let last=-1;for(const k of tr){if(!Array.isArray(k)||typeof k[0]!=='number')return e.push(`${at}: each key is [time, value]`);if(k[0]<last)e.push(`${at}: keys must be in time order`);last=k[0];}}
  function checkTarget(t,at){if(t==null||Array.isArray(t))return;const [n,b]=String(t).split('.');if(!names.includes(n))e.push(`${at}: "${t}" is not a cast member`);else if(b&&!/^(root|hips|torso|head|eyes|jaw|[lr](Sh|El|Hip|Knee)|tail\d+)$/.test(b))e.push(`${at}: unknown bone "${b}"`);}
  return e;
}
export class UserError extends Error{}
