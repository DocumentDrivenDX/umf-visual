// Render one or more umf.visual 1.5.0 or 1.6.0 `flow/architecture` documents to SVG or interactive HTML.
// Usage:
//   bun scripts/render-architecture.ts <in.visual.json> <out.svg> [width]
//   bun scripts/render-architecture.ts --html [--mode inline|standalone] [--compact] [--width N] <out.html> <in1.visual.json> [in2.visual.json ...]
import {readFileSync,writeFileSync} from 'node:fs';
import type {Document} from '@umf/core';
import {renderArchitectureHtml,renderArchitectureSvg} from '../src/presentation';

const args=process.argv.slice(2);
if(args.includes('--html')){
 let mode:'inline'|'standalone'='standalone',compact:boolean|undefined,width:number|undefined;
 const rest:string[]=[];
 for(let i=0;i<args.length;i++){
  const a=args[i]!;
  if(a==='--html')continue;
  if(a==='--mode'){mode=(args[++i] as 'inline'|'standalone')??'standalone';continue;}
  if(a==='--compact'){compact=true;continue;}
  if(a==='--width'){width=Number(args[++i]);continue;}
  rest.push(a);
 }
 const [output,...inputs]=rest;
 if(!output||!inputs.length){console.error('usage: bun scripts/render-architecture.ts --html [--mode inline|standalone] [--compact] [--width N] <out.html> <in1.json> [in2.json ...]');process.exit(2);}
 const docs=inputs.map(p=>JSON.parse(readFileSync(p,'utf8')) as Document);
 const result=renderArchitectureHtml(docs,{mode,compact,width});
 if(!result.ok){console.error(JSON.stringify(result.diagnostics,null,2));process.exit(1);}
 writeFileSync(output,result.html);
 console.log(`${output} (${mode}, ${result.views.length} view${result.views.length===1?'':'s'})`);
 process.exit(0);
}

const [input,output,width]=args;
if(!input||!output){console.error('usage: bun scripts/render-architecture.ts <in.visual.json> <out.svg> [width]');process.exit(2);}
const result=renderArchitectureSvg(JSON.parse(readFileSync(input,'utf8')),width?{width:Number(width)}:{});
if(!result.ok){console.error(JSON.stringify(result.diagnostics,null,2));process.exit(1);}
writeFileSync(output,result.svg);
for(const w of result.layout.warnings)console.error('warning: '+w);
console.log(`${output} ${result.width}x${result.height}`);
