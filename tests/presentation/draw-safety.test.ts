// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {drawUncheckedArchitectureHtml,drawUncheckedArchitectureSvg,drawUncheckedPresentation} from '../../src/draw';

const drawEntry=JSON.stringify(join(process.cwd(),'src/draw.ts'));
const tierMarkup='1"><desc id="review-marker">Marker</desc></g><g data-tier="1';

function document(visual:Record<string,unknown>){
 return {extensions:{'umf.visual':visual}};
}

/** Run one reproduction in a child so a synchronous hang cannot stall the suite. */
function isolated(source:string,timeout:number){
 const directory=mkdtempSync(join(tmpdir(),'umf-draw-repro-'));
 const file=join(directory,'repro.ts');
 writeFileSync(file,source);
 const result=spawnSync(process.execPath,[file],{timeout,encoding:'utf8',cwd:process.cwd()});
 rmSync(directory,{recursive:true,force:true});
 return result;
}

function expectRefused(source:string){
 const result=isolated(source,1500);
 expect(result.error).toBeUndefined();
 expect(result.status).toBe(0);
 expect(result.stdout).toContain('refused');
}

test('parent cycles and a huge omissions object finish within one second',()=>{
 expectRefused(`
  import {drawUncheckedPresentation} from ${drawEntry};
  const doc={extensions:{'umf.visual':{id:'self',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'N',group:'g'},{id:'m',label:'M'}],edges:[{id:'e',from:'n',to:'m'}],groups:[{id:'g',label:'G',role:'zone',parent:'g'}]}}};
  const result=drawUncheckedPresentation(doc,{backend:'lini'});
  if(result.ok)process.exit(2);
  console.log('refused');
 `);
 expectRefused(`
  import {drawUncheckedPresentation} from ${drawEntry};
  const doc={extensions:{'umf.visual':{id:'long',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'N',group:'g'},{id:'m',label:'M'}],edges:[{id:'e',from:'n',to:'m'}],groups:[{id:'g',label:'G',role:'zone',parent:'h'},{id:'h',label:'H',role:'zone',parent:'g'}]}}};
  const result=drawUncheckedPresentation(doc,{backend:'lini'});
  if(result.ok)process.exit(2);
  console.log('refused');
 `);
 expectRefused(`
  import {drawUncheckedPresentation} from ${drawEntry};
  const doc={extensions:{'umf.visual':{id:'sequence',kind:'sequence',form:'lifelines',question:'What happens?',groups:[{id:'g',label:'Loop',role:'loop',parent:'g'},{id:'h',label:'Other',role:'loop'}],sequence:{participants:[{id:'a',label:'A'},{id:'b',label:'B'}],messages:[{id:'m',from:'a',to:'b',label:'Hi',group:'g'}]}}}};
  const result=drawUncheckedPresentation(doc,{backend:'lini'});
  if(result.ok)process.exit(2);
  console.log('refused');
 `);
 expectRefused(`
  import {drawUncheckedPresentation} from ${drawEntry};
  const doc={extensions:{'umf.visual':{id:'omissions',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'N'}],omissions:{length:300000}}}};
  const started=Date.now();
  const result=drawUncheckedPresentation(doc,{backend:'graphviz'});
  if(result.ok||Date.now()-started>1000)process.exit(2);
  console.log('refused');
 `);
});

test('a non-integer architecture tier cannot inject markup',()=>{
 const architecture=document({id:'arch',kind:'flow',form:'architecture',question:'How is it deployed?',nodes:[{id:'n',label:'API',group:'g'}],groups:[{id:'g',label:'Zone',role:'zone',tier:tierMarkup}]});
 const svg=drawUncheckedArchitectureSvg(architecture as never);
 const html=drawUncheckedArchitectureHtml(architecture as never);
 expect(svg.ok).toBe(false);
 expect(html.ok).toBe(false);
 expect(JSON.stringify(svg)).not.toContain('review-marker');
 expect(JSON.stringify(html)).not.toContain('review-marker');
 if(!svg.ok)expect(svg.diagnostics[0]?.path).toContain('/tier');
 expect(readFileSync('src/presentation/architecture-svg.ts','utf8')).toContain('data-tier="${esc(String(z.tier))}"');
});

test('the checked architecture drawers also refuse that tier',async()=>{
 const {renderArchitectureHtml,renderArchitectureSvg}=await import('../../src/presentation');
 const architecture=document({id:'arch',kind:'flow',form:'architecture',question:'How is it deployed?',nodes:[{id:'n',label:'API',group:'g'}],groups:[{id:'g',label:'Zone',role:'zone',tier:tierMarkup}]});
 const svg=renderArchitectureSvg(architecture as never);
 const html=renderArchitectureHtml(architecture as never);
 expect(svg.ok).toBe(false);
 expect(html.ok).toBe(false);
 expect(JSON.stringify(svg)).not.toContain('review-marker');
 expect(JSON.stringify(html)).not.toContain('review-marker');
});

test('native syntax outside the closed lists is refused',()=>{
 const network={id:'net',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'N'}]};
 const direction=drawUncheckedPresentation(document({...network,layout:{kind:'flow',direction:'LR\n  probe["Marker"]'}}) as never,{backend:'mermaid'});
 const role=drawUncheckedPresentation(document({...network,nodes:[{id:'n',label:'N',role:'actor;\n  probe["Marker"]\n  class n1 role_actor'}]}) as never,{backend:'mermaid'});
 const columns=drawUncheckedPresentation(document({...network,layout:{kind:'grid',columns:'2); opacity: 0.4; rows: repeat(1'}}) as never,{backend:'lini'});
 const keys=drawUncheckedPresentation(document({id:'er',kind:'structure',form:'entities',question:'What is stored?',nodes:[{id:'n',label:'Order'}],structure:{entities:[{node:'n',fields:[{name:'id',type:'string',keys:['pk\n  probe["Marker"]']}]}]}}) as never,{backend:'mermaid'});
 for(const result of [direction,role,columns,keys]){
  expect(result.ok).toBe(false);
  expect(JSON.stringify(result)).not.toContain('probe["Marker"]');
  expect(JSON.stringify(result)).not.toContain('opacity');
 }
});

test('drawing admits plain data and refuses broken references without throwing',()=>{
 let calls=0;
 const visual={id:'json',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'Client'}],toJSON(){calls+=1;return undefined;}};
 const drawn=drawUncheckedPresentation(document(visual) as never,{backend:'graphviz'});
 expect(calls).toBe(0);
 expect(drawn.ok).toBe(true);
 if(drawn.ok)expect(drawn.source).toContain('Client');

 const unlabeled=drawUncheckedPresentation(document({id:'bare',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n'}]}) as never,{backend:'graphviz'});
 expect(unlabeled.ok).toBe(false);

 const missingEntity=drawUncheckedPresentation(document({id:'er',kind:'structure',form:'entities',question:'What is stored?',nodes:[{id:'n',label:'Order'}],structure:{entities:[{node:'missing',fields:[]}]}}) as never,{backend:'mermaid'});
 expect(missingEntity.ok).toBe(false);

 const dangling=drawUncheckedPresentation(document({id:'edge',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'n',label:'N'}],edges:[{id:'e',from:'n',to:'missing'}]}) as never,{backend:'graphviz'});
 expect(dangling.ok).toBe(false);
 expect(JSON.stringify(dangling)).not.toContain('undefined');

 const valid=drawUncheckedPresentation(document({id:'ok',kind:'flow',form:'network',question:'What calls what?',nodes:[{id:'client',label:'Client'},{id:'api',label:'API'}],edges:[{id:'call',from:'client',to:'api'}]}) as never,{backend:'mermaid'});
 expect(valid.ok).toBe(true);
});
