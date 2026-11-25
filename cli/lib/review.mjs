// Review state and approval gates.
// review/review.json holds the latest decision per shot and stage; review/audit.jsonl is an append-only log of
// every decision, render and gate override. An approval is tied to the shot's content hash: edit the shot and
// the approval becomes "stale", so nothing reaches the final render without someone seeing it.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execSync} from 'node:child_process';
import {REPO} from './project.mjs';

export const STAGES=['stills','preview'];
export function readReview(p){const f=path.join(p.review,'review.json');try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return {shots:{}};}}
function writeAtomic(f,data){fs.mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.tmp-'+process.pid;fs.writeFileSync(tmp,data);fs.renameSync(tmp,f);}
export function writeReview(p,r){writeAtomic(path.join(p.review,'review.json'),JSON.stringify(r,null,2)+'\n');}
export function audit(p,event){fs.mkdirSync(p.review,{recursive:true});fs.appendFileSync(path.join(p.review,'audit.jsonl'),JSON.stringify({at:new Date().toISOString(),...event})+'\n');}
export function readAudit(p,limit=200){try{return fs.readFileSync(path.join(p.review,'audit.jsonl'),'utf8').trim().split('\n').filter(Boolean).slice(-limit).map(l=>JSON.parse(l));}catch{return [];}}

let who=null;
export function reviewer(){
  if(who)return who;
  try{who=execSync('git config user.name',{stdio:['ignore','pipe','ignore']}).toString().trim();}catch{}
  return who||=os.userInfo().username;
}

// status of one shot at one stage, given its current content hash
export function statusOf(review,shot,stage,hash){
  const r=review.shots?.[shot]?.[stage];
  if(!r)return {status:'pending'};
  if(r.hash!==hash)return {...r,status:'stale',was:r.status};
  return r;
}
export function decide(review,{shot,stage,decision,notes='',by,hash}){
  if(!STAGES.includes(stage))throw new Error(`stage must be one of ${STAGES.join(', ')}`);
  if(!['approved','changes'].includes(decision))throw new Error('decision must be "approved" or "changes"');
  review.shots??={};review.shots[shot]??={};
  review.shots[shot][stage]={status:decision,hash,by,at:new Date().toISOString(),notes};
  // approving or rejecting stills invalidates any earlier preview decision for that shot
  if(stage==='stills'&&review.shots[shot].preview&&review.shots[shot].preview.hash!==hash)delete review.shots[shot].preview;
  return review;
}
// gate: which shots block a stage from starting
export function gate(review,hashes,shots,stage){
  const need=stage==='preview'?'stills':stage==='final'?'preview':null;if(!need)return {ok:true,blocking:[]};
  const blocking=shots.filter(s=>statusOf(review,s.id,need,hashes[s.id]).status!=='approved').map(s=>({id:s.id,status:statusOf(review,s.id,need,hashes[s.id]).status}));
  return {ok:blocking.length===0,need,blocking};
}
// notes for whoever edits the scene next (a person or an AI agent)
export function writeNotes(p,review,hashes,shots){
  const lines=[`# Review notes: ${p.name}`,'',`Updated ${new Date().toISOString()}. Edit scene.js to address each request, then run \`splatkit stills ${p.dir.startsWith(REPO+path.sep)?path.relative(REPO,p.dir):p.dir}\` again. Only changed shots re-render.`,''];
  let any=false;
  for(const s of shots)for(const st of STAGES){const r=statusOf(review,s.id,st,hashes[s.id]);
    if(r.status==='changes'||(r.status==='stale'&&r.was==='changes')){any=true;lines.push(`## Shot "${s.id}" (${s.from}s – ${s.to}s), ${st}${r.status==='stale'?' (scene edited since this note)':''}`,'',`Requested by ${r.by} at ${r.at}:`,'',...(r.notes||'(no notes)').split('\n').map(l=>'> '+l),'');}}
  if(!any)lines.push('No open change requests.');
  writeAtomic(path.join(p.review,'notes.md'),lines.join('\n')+'\n');
}
