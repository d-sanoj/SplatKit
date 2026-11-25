// End-to-end: copies the sample film to a temp folder and runs stills -> preview -> final with a test reviewer.
// Needs Chrome and ffmpeg; run with `npm run test:e2e` (about 30 seconds on a laptop GPU).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {REPO} from '../cli/lib/project.mjs';

const CLI=path.join(REPO,'cli/splatkit.mjs');
const run=(...a)=>spawnSync(process.execPath,[CLI,...a],{encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:'/dev/null'}});

test('stills, preview and final with approval gates', {skip:!process.env.SPLATKIT_E2E&&'set SPLATKIT_E2E=1'}, () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'splatkit-e2e-'));
  fs.cpSync(path.join(REPO,'examples/meadow-film'),dir,{recursive:true,filter:f=>!/[\/\\](out|review)([\/\\]|$)/.test(f)});
  try{
    let r=run('stills',dir);assert.equal(r.status,0,r.stderr+r.stdout);
    const stills=fs.readdirSync(path.join(dir,'out/stills/shots/arrive'));assert.equal(stills.length,3);
    assert.ok(fs.existsSync(path.join(dir,'out/stills/contact-sheet.jpg')));

    r=run('preview',dir);assert.equal(r.status,2,'preview must be blocked before stills are approved');

    r=run('approve',dir,'--stage','stills');assert.equal(r.status,0,r.stderr);
    let t=Date.now();r=run('preview',dir);console.log(`  preview 854x480@30: ${((Date.now()-t)/1000).toFixed(1)}s`);assert.equal(r.status,0,r.stderr+r.stdout);
    assert.ok(fs.statSync(path.join(dir,'out/preview/preview.mp4')).size>10000);

    r=run('final',dir);assert.equal(r.status,2,'final must be blocked before the preview is approved');
    r=run('approve',dir,'--stage','preview');assert.equal(r.status,0);
    t=Date.now();r=run('final',dir);console.log(`  final 1920x1080@30: ${((Date.now()-t)/1000).toFixed(1)}s`);assert.equal(r.status,0,r.stderr+r.stdout);
    const mp4=fs.readdirSync(path.join(dir,'out/final')).find(f=>f.endsWith('.mp4'));
    const probe=execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height','-of','csv=p=0',path.join(dir,'out/final',mp4)]).toString();
    assert.match(probe,/video,1920,1080/);assert.match(probe,/audio/);

    // re-running with nothing changed renders nothing
    r=run('stills',dir);assert.match(r.stdout,/reusing 3 unchanged shots/);
    const log=fs.readFileSync(path.join(dir,'review/audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    assert.ok(log.some(e=>e.type==='review'&&e.stage==='preview'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
