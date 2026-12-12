// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('the cycle fallback does not call a getter after a deep chain is refused',()=>{
 const directory=mkdtempSync(join(tmpdir(),'umf-getter-'));
 const file=join(directory,'repro.ts');
 const checkEntry=JSON.stringify(join(process.cwd(),'src/check.ts'));
 writeFileSync(file,`
  import {checkVisual} from ${checkEntry};
  let chain={end:true};
  for(let index=0;index<180;index++)chain={next:chain};
  let calls=0;
  const other={};
  Object.defineProperty(other,'probe',{enumerable:true,get(){calls+=1;return 1;}});
  const doc={umf:'0.10.0',id:'getter',vocabularies:{'umf.visual':{version:'1.6.0'}},extensions:{'umf.visual':{id:'getter',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'Node'}],extra:chain,other}}};
  const result=checkVisual(doc);
  console.log(JSON.stringify({ok:result.ok,calls}));
 `);
 const result=spawnSync(process.execPath,[file],{timeout:20_000,encoding:'utf8',cwd:process.cwd()});
 rmSync(directory,{recursive:true,force:true});
 expect(result.error).toBeUndefined();
 expect(result.status).toBe(0);
 const reported=JSON.parse(result.stdout) as {ok:boolean;calls:number};
 expect(reported.ok).toBe(false);
 expect(reported.calls).toBe(0);
},30_000);
