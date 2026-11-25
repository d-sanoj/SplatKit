// Headless Chrome driven by Puppeteer. The page renders with the GPU (WebGL through Metal on macOS,
// ANGLE elsewhere). If Chrome falls back to software rendering we stop, because that would load the CPU
// heavily for no reason; pass --allow-cpu to render anyway (for CI machines without a GPU).
import puppeteer from 'puppeteer';
import {UserError} from './project.mjs';

import {getInstalledBrowsers} from '@puppeteer/browsers';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const GPU_ARGS={darwin:['--use-angle=metal'],win32:['--use-angle=d3d11'],linux:['--use-angle=vulkan','--enable-features=Vulkan']};
export const LAUNCH_ARGS=['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding',...(GPU_ARGS[process.platform]||[])];
// Pick a Chrome that actually starts: $SPLATKIT_CHROME, else the newest working Chrome for Testing in the
// Puppeteer cache (an interrupted download can leave a build that cannot run), else Puppeteer's default.
export async function findChrome(){
  if(process.env.SPLATKIT_CHROME)return process.env.SPLATKIT_CHROME;
  const cacheDir=process.env.PUPPETEER_CACHE_DIR||path.join(os.homedir(),'.cache','puppeteer');
  try{const list=(await getInstalledBrowsers({cacheDir})).filter(b=>b.browser==='chrome').sort((a,b)=>b.buildId.localeCompare(a.buildId,undefined,{numeric:true}));
    for(const b of list){if(!fs.existsSync(b.executablePath))continue;const r=spawnSync(b.executablePath,['--headless=new','--version'],{timeout:20000});if(r.status===0)return b.executablePath;}}catch{}
  return undefined;
}
export async function launch(){return puppeteer.launch({headless:true,executablePath:await findChrome(),args:LAUNCH_ARGS,protocolTimeout:600000});}
export async function openRenderer(server,p,{allowCpu=false,log=console.log}={}){
  const browser=await launch();
  const pages=new Map();let checked=false;
  return {server,browser,
    async page(w,h){
      const k=w+'x'+h;if(pages.has(k))return pages.get(k);
      const page=await browser.newPage();await page.setViewport({width:Math.min(w,1920),height:Math.min(h,1080)});
      const errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
      await page.goto(`${server.url}/runtime/index.html?scene=/project/scene.js&mode=render&w=${w}&h=${h}`);
      const ok=await page.evaluate(()=>Promise.race([window.splatkit.ready.then(()=>'ok'),new Promise(r=>setTimeout(()=>r('timeout'),180000))])).catch(e=>'error: '+e.message);
      const err=await page.evaluate(()=>window.splatkit.error||null);
      if(ok!=='ok'||err)throw new UserError(`The scene failed to build in the browser: ${err||ok}${errs.length?'\n  '+errs.slice(0,3).join('\n  '):''}`);
      if(!checked){const info=await page.evaluate(()=>window.splatkit.info());checked=true;
        const cpu=/swiftshader|llvmpipe|software/i.test(info.gl);
        log(`  GPU: ${info.gl}  ·  ${info.splats.toLocaleString()} splats`);
        if(cpu&&!allowCpu){await browser.close();throw new UserError('Chrome is using software (CPU) rendering, which would be slow and heavy on the CPU. Run on a machine with a GPU, or pass --allow-cpu.');}}
      pages.set(k,page);return page;
    },
    close:()=>browser.close()};
}
