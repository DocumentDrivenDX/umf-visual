// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';

const directory=mkdtempSync(join(tmpdir(),'umf-draw-bundle-'));
const built=await Bun.build({entrypoints:['src/draw.ts'],outdir:directory,naming:'draw.js',target:'browser',format:'esm',external:['@umf/core']});
if(!built.success)throw new Error(built.logs.join('\n'));
const bundle=join(directory,'draw.js');

test('a fresh checkout can build the draw bundle, and that bundle does not import @umf/core',async()=>{
 const source=await Bun.file(bundle).text();
 expect(source.length).toBeGreaterThan(0);
 expect(source).not.toContain('@umf/core');
 expect(source).not.toMatch(/from\s*['"][^'"]*umf\/core['"]/u);
 expect(source).not.toMatch(/import\s*\(\s*['"][^'"]*umf\/core['"]\s*\)/u);
});

test('chromium can import the draw bundle without requesting wasm',async()=>{
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/draw.js')return new Response(Bun.file(bundle),{headers:{'content-type':'text/javascript'}});
  if(path==='/')return new Response('<!doctype html><script type="module">import * as draw from "/draw.js";window.drawReady=typeof draw.drawUncheckedPresentation==="function"&&typeof draw.drawUncheckedArchitectureSvg==="function";</script>',{headers:{'content-type':'text/html'}});
  return new Response('missing',{status:404});
 }});
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  const urls:string[]=[];const errors:string[]=[];
  page.on('request',request=>urls.push(request.url()));
  page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(server.url.href);
  await page.waitForFunction(()=>(window as unknown as {drawReady?:boolean}).drawReady===true,undefined,{timeout:15000});
  expect(errors).toEqual([]);
  expect(urls.some(url=>/wasm|umf_core|@umf/u.test(url))).toBe(false);
 }finally{await browser.close();await server.stop(true);}
},30_000);
