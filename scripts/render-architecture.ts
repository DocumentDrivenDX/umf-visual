// Render a umf.visual 1.5.0 `flow/architecture` document to SVG.
// Usage: bun scripts/render-architecture.ts <in.visual.json> <out.svg> [width]
import {readFileSync,writeFileSync} from 'node:fs';
import {renderArchitectureSvg} from '../src/presentation';

const [input,output,width]=process.argv.slice(2);
if(!input||!output){console.error('usage: bun scripts/render-architecture.ts <in.visual.json> <out.svg> [width]');process.exit(2);}
const result=renderArchitectureSvg(JSON.parse(readFileSync(input,'utf8')),width?{width:Number(width)}:{});
if(!result.ok){console.error(JSON.stringify(result.diagnostics,null,2));process.exit(1);}
writeFileSync(output,result.svg);
for(const w of result.layout.warnings)console.error('warning: '+w);
console.log(`${output} ${result.width}x${result.height}`);
