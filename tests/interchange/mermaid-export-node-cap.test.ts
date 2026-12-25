// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import type {Document} from '@umf/core';
import {exportVisual} from '../../src/interchange';
import {mermaidAdapter} from '../../src/interchange/mermaid';

const context={id:'node-cap',question:'What is connected?'};
const network=(count:number)=>({id:'node-cap',kind:'flow' as const,form:'network' as const,question:context.question,
 nodes:Array.from({length:count},(_,i)=>({id:'n'+i,label:'Node '+i}))});
const entitiesSource=(count:number)=>'erDiagram\n'+Array.from({length:count},(_,i)=>`  E${i} {\n    string id PK\n  }`).join('\n')+'\n';
const sizeRefusal={code:'MERMAID_SIZE',path:'/extensions/umf.visual/nodes',severity:'error'};

// CONTRACT-086
test('Mermaid flowchart export accepts 15 nodes, refuses 16 without text, and reads its own output back',()=>{
 const fifteen=mermaidAdapter.serialize(network(15),context);
 expect(fifteen.text).toBeString();
 expect(mermaidAdapter.parse(fifteen.text!,context).visual?.nodes).toHaveLength(15);
 const sixteen=mermaidAdapter.serialize(network(16),context);
 expect(sixteen.text).toBeUndefined();
 expect(sixteen.diagnostics).toContainEqual(expect.objectContaining(sizeRefusal));
});

test('Mermaid ER export refuses 16 entities without text',()=>{
 const fifteen=mermaidAdapter.parse(entitiesSource(15),context).visual!;
 expect(mermaidAdapter.serialize(fifteen,context).text).toBeString();
 const sixteen=structuredClone(fifteen) as any;
 sixteen.nodes.push({...sixteen.nodes[0],id:'extra',label:'EXTRA'});
 sixteen.structure.entities.push({...sixteen.structure.entities[0],node:'extra'});
 const result=mermaidAdapter.serialize(sixteen,context);
 expect(result.text).toBeUndefined();
 expect(result.diagnostics).toContainEqual(expect.objectContaining(sizeRefusal));
});

test('a valid 16-node 1.1.0 network is refused by Mermaid export as it is by DOT and Lini',()=>{
 const document=JSON.parse(readFileSync('fixtures/integrations/complex-miro/common/network-16x24.json','utf8')) as Document;
 for(const [format,code] of [['mermaid','MERMAID_SIZE'],['dot','DOT_VISUAL_SIZE'],['lini','LINI_VISUAL_SIZE']] as const){
  const result=exportVisual(document,{format,mode:'allow-reported-loss'});
  expect(result.ok,format).toBe(false);
  expect(result.diagnostics,format).toContainEqual(expect.objectContaining({code,severity:'error'}));
 }
});
