// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createVisualDocument,inspectVisual,upgradeVisualDocument,type Visual} from '../../src/extensions/visual';

const hash=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex');
const plain:Visual={
 id:'v',kind:'flow',form:'architecture',question:'q',
 groups:[{id:'g',label:'G',role:'zone',tier:1}],
 nodes:[{id:'a',label:'A',group:'g',parts:[{id:'p',label:'P'}]},{id:'b',label:'B',group:'g'}],
 edges:[{id:'e',from:'a',to:'b'}]
};
const link=[{label:'Spec',href:'docs/spec.md',kind:'doc' as const}];
const staged:Visual={...plain,audience:'security',
 nodes:[{id:'a',label:'A',group:'g',maturity:'ga',links:link,parts:[{id:'p',label:'P',maturity:'beta'}]},{id:'b',label:'B',group:'g'}],
 edges:[{id:'e',from:'a',to:'b',maturity:'planned',links:link}]
};

test('1.5.0 stays frozen as released',()=>{
 const frozen=JSON.parse(readFileSync('spec/extensions/visual/1.5.0/schema.json','utf8')),manifest=JSON.parse(readFileSync('spec/extensions/visual/1.5.0/package.json','utf8'));
 expect(frozen.$id).toBe('urn:umf:visual:1.5.0');expect(manifest.version).toBe('1.5.0');expect(manifest.schema).toEqual(frozen);
 expect(frozen.$defs.maturity).toBeUndefined();expect(frozen.$defs.link).toBeUndefined();
 expect(hash('spec/extensions/visual/1.5.0/schema.json')).toBe('9317157637eedb1631c11959a8170e0d52932158cc8643796dbf494888717fb1');
 expect(hash('spec/extensions/visual/1.5.0/package.json')).toBe('8c3699be87219f84cfb32b41cf727377544638eb8aae67f1c51ede5c067fa87e');
 expect(hash('src/extensions/visual/legacy-1-5.ts')).toBe('bfe6d01ab6e23eb9837ae8b64d3050af1e534bcd64a91a60f198dcafaf910211');
});

test('1.6.0 adds maturity, links, and audiences that 1.5.0 does not read',()=>{
 expect(inspectVisual(createVisualDocument(staged,'test:s','1.6.0'))).toMatchObject({valid:true,complete:true});
 for(const audience of ['architect','security'] as const){
  expect(inspectVisual(createVisualDocument({...plain,audience},'test:a','1.6.0')).valid).toBe(true);
  expect(()=>createVisualDocument({...plain,audience},'test:a','1.5.0')).toThrow();
 }
 const old=createVisualDocument(plain,'test:old','1.5.0');
 const withFields={...old,extensions:{'umf.visual':{...staged,audience:'developer'}}} as unknown as typeof old;
 const report=inspectVisual(withFields);
 expect(report).toMatchObject({valid:true,complete:false});
 expect(report.diagnostics.every(d=>d.code==='VISUAL_UNKNOWN')).toBe(true);
 const bad=structuredClone(staged);(bad.nodes![0] as {maturity:string}).maturity='alpha';
 expect(()=>createVisualDocument(bad,'test:bad','1.6.0')).toThrow();
});

test('a 1.5.0 architecture document upgrades to 1.6.0 unchanged',()=>{
 const old=createVisualDocument(plain,'test:up','1.5.0'),next=upgradeVisualDocument(old,'1.6.0');
 expect(next.vocabularies['umf.visual']!.version).toBe('1.6.0');expect(next.extensions).toEqual(old.extensions);
 expect(inspectVisual(next)).toMatchObject({valid:true,complete:true});
 expect(()=>upgradeVisualDocument(next,'1.5.0')).toThrow();
});
