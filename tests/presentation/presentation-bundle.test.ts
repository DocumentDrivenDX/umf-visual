// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

test('the built presentation bundle does not import @umf/core',()=>{
 const source=readFileSync('dist/presentation.js','utf8');
 expect(source).not.toContain('@umf/core');
 expect(source).not.toMatch(/from\s*['"][^'"]*umf\/core['"]/u);
 expect(source).not.toMatch(/import\s*\(\s*['"][^'"]*umf\/core['"]\s*\)/u);
});

test('chromium can import presentation without requesting wasm',async()=>{
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/presentation.js')return new Response(Bun.file('dist/presentation.js'),{headers:{'content-type':'text/javascript'}});
  if(path==='/')return new Response('<!doctype html><script type="module">import * as presentation from "/presentation.js";window.presentationReady=typeof presentation.compilePresentation==="function"&&typeof presentation.renderArchitectureSvg==="function";</script>',{headers:{'content-type':'text/html'}});
  return new Response('missing',{status:404});
 }});
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  const urls:string[]=[];const errors:string[]=[];
  page.on('request',request=>urls.push(request.url()));
  page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(server.url.href);
  await page.waitForFunction(()=>(window as unknown as {presentationReady?:boolean}).presentationReady===true,undefined,{timeout:15000});
  expect(errors).toEqual([]);
  expect(urls.some(url=>/wasm|umf_core|@umf/u.test(url))).toBe(false);
 }finally{await browser.close();await server.stop(true);}
},30_000);
