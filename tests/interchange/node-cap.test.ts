// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {liniAdapter} from '../../src/interchange/lini';
import {mermaidAdapter} from '../../src/interchange/mermaid';

const context={id:'node-cap',question:'What is connected?'};
const flowchart=(count:number)=>'flowchart TD\n'+Array.from({length:count},(_,i)=>`  n${i}["Node ${i}"]`).join('\n')+'\n';
const entities=(count:number)=>'erDiagram\n'+Array.from({length:count},(_,i)=>`  E${i} {\n    string id PK\n  }`).join('\n')+'\n';
const cards=(count:number)=>Array.from({length:count},(_,i)=>`|block#c${i}| "Card ${i}"`).join('\n')+'\n';

// CONTRACT-086: more than 15 nodes is an error without truncation.
const cases=[
 {name:'Mermaid flowchart',adapter:mermaidAdapter,source:flowchart,code:'MERMAID_SIZE',count:(visual:any)=>visual.nodes.length},
 {name:'Mermaid ER diagram',adapter:mermaidAdapter,source:entities,code:'MERMAID_SIZE',count:(visual:any)=>visual.structure.entities.length},
 {name:'Lini cards',adapter:liniAdapter,source:cards,code:'LINI_VISUAL_SIZE',count:(visual:any)=>visual.nodes.length},
];

for(const {name,adapter,source,code,count} of cases){
 test(`${name} import accepts 15 nodes and refuses 16 without truncating`,()=>{
  const fifteen=adapter.parse(source(15),context);
  expect(fifteen.diagnostics.filter(item=>item.severity==='error')).toEqual([]);
  expect(count(fifteen.visual)).toBe(15);
  const sixteen=adapter.parse(source(16),context);
  expect(sixteen.visual).toBeUndefined();
  expect(sixteen.diagnostics).toContainEqual(expect.objectContaining({code,severity:'error'}));
 });
}
