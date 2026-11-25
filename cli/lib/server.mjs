// Local pipeline server (127.0.0.1 only): serves the engine, the runtime and the project, receives rendered
// frames, and hosts the review API used by the review UI.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {REPO,loadScene,shotHashes,stillTimes} from './project.mjs';
import {readReview,writeReview,decide,audit,statusOf,gate,writeNotes,reviewer,readAudit,STAGES} from './review.mjs';
import {readManifest} from './stages.mjs';

const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4','.wav':'audio/wav','.md':'text/markdown; charset=utf-8'};
const ALLOWED=['engine','runtime','cli/review','node_modules/three'];

export function startServer(p,{port=0}={}){
  const jobs=new Map();
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://x');const u=decodeURIComponent(url.pathname);
      if(req.method==='POST'&&u.startsWith('/api/frames/')){
        const [,,,job,name]=u.split('/');const dir=jobs.get(job);if(!dir||!/^[\w.-]+\.jpg$/.test(name))return send(res,404,'unknown job');
        const chunks=[];for await(const c of req)chunks.push(c);fs.writeFileSync(path.join(dir,name),Buffer.concat(chunks));return send(res,200,'ok');
      }
      if(u==='/api/state')return json(res,await state(p));
      if(u==='/api/review'&&req.method==='POST'){
        const body=JSON.parse(await readBody(req));const def=await loadScene(p);const hashes=shotHashes(def,p);const r=readReview(p);
        const ids=body.shot==='*'?def.shots.map(s=>s.id):[body.shot];
        for(const id of ids){if(!hashes[id])return send(res,400,'unknown shot '+id);
          decide(r,{shot:id,stage:body.stage,decision:body.decision,notes:body.notes||'',by:(body.by||reviewer()).slice(0,80),hash:hashes[id]});
          audit(p,{type:'review',shot:id,stage:body.stage,decision:body.decision,by:body.by||reviewer(),hash:hashes[id],notes:body.notes||''});}
        writeReview(p,r);writeNotes(p,r,hashes,def.shots);return json(res,await state(p));
      }
      if(u.startsWith('/project/'))return file(res,path.join(p.dir,u.slice(9)),p.dir);
      if(u==='/'||u==='/review'||u==='/review/')return file(res,path.join(REPO,'cli/review/index.html'),REPO);
      const rel=u.slice(1);if(ALLOWED.some(a=>rel.startsWith(a+'/')))return file(res,path.join(REPO,rel),REPO);
      send(res,404,'not found');
    }catch(e){send(res,500,String(e.message||e));}
  });
  return new Promise(ok=>server.listen(port,'127.0.0.1',()=>{const port2=server.address().port;
    ok({server,port:port2,url:`http://127.0.0.1:${port2}`,job(id,dir){fs.mkdirSync(dir,{recursive:true});jobs.set(id,dir);},close:()=>new Promise(r=>server.close(r))});}));
}
async function state(p){
  const def=await loadScene(p);const hashes=shotHashes(def,p);const r=readReview(p);
  const st=readManifest(p,'stills'),pv=readManifest(p,'preview'),fi=readManifest(p,'final');
  return {
    project:p.name,title:def.meta.title||p.name,meta:def.meta,reviewer:reviewer(),
    shots:def.shots.map(s=>({id:s.id,from:s.from,to:s.to,note:s.note||'',hash:hashes[s.id],
      stills:{...statusOf(r,s.id,'stills',hashes[s.id]),files:(st.shots?.[s.id]?.hash===hashes[s.id]?st.shots[s.id].files:[]),times:stillTimes(s),rendered:st.shots?.[s.id]?.hash===hashes[s.id]},
      preview:{...statusOf(r,s.id,'preview',hashes[s.id]),rendered:pv.shots?.[s.id]?.hash===hashes[s.id]}})),
    preview:{file:pv.file&&fs.existsSync(path.join(p.dir,pv.file))?pv.file:null,at:pv.at,current:def.shots.every(s=>pv.shots?.[s.id]?.hash===hashes[s.id])},
    final:{file:fi.file&&fs.existsSync(path.join(p.dir,fi.file))?fi.file:null,at:fi.at,current:def.shots.every(s=>fi.shots?.[s.id]?.hash===hashes[s.id])},
    gates:{preview:gate(r,hashes,def.shots,'preview'),final:gate(r,hashes,def.shots,'final')},
    audit:readAudit(p,60).reverse(),stages:STAGES
  };
}
function readBody(req){return new Promise((ok,bad)=>{let s='';req.on('data',c=>{s+=c;if(s.length>1e6)bad(new Error('too large'));});req.on('end',()=>ok(s));});}
function send(res,code,msg){res.writeHead(code,{'content-type':'text/plain'});res.end(msg);}
function json(res,o){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(o));}
function file(res,f,root){
  const full=path.resolve(f);if(!full.startsWith(path.resolve(root)+path.sep)&&full!==path.resolve(root))return send(res,403,'forbidden');
  fs.stat(full,(err,st)=>{if(err||!st.isFile())return send(res,404,'not found');
    const type=TYPES[path.extname(full)]||'application/octet-stream';const range=res.req.headers.range;
    if(range&&type==='video/mp4'){const [a,b]=range.replace('bytes=','').split('-');const s=+a,e=b?+b:st.size-1;res.writeHead(206,{'content-type':type,'content-range':`bytes ${s}-${e}/${st.size}`,'accept-ranges':'bytes','content-length':e-s+1});return fs.createReadStream(full,{start:s,end:e}).pipe(res);}
    res.writeHead(200,{'content-type':type,'content-length':st.size,'cache-control':'no-store','accept-ranges':'bytes'});fs.createReadStream(full).pipe(res);});
}
