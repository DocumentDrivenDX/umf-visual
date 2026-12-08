// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createVisualDocument,inspectVisual,upgradeVisualDocument,LATEST_VISUAL_VERSION,latestVisualPackage,visualForms,type Visual} from '../../src';
const hash=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');

test('1.4 schema, manifest and semantics are frozen while 1.5 adds the architecture form and provider',()=>{
 const frozen=JSON.parse(readFileSync('spec/extensions/visual/1.4.0/schema.json','utf8')),frozenManifest=JSON.parse(readFileSync('spec/extensions/visual/1.4.0/package.json','utf8'));
 const schema=JSON.parse(readFileSync('spec/extensions/visual/schema.json','utf8')),manifest=JSON.parse(readFileSync('spec/extensions/visual/package.json','utf8'));
 expect(frozen.$id).toBe('urn:umf:visual:1.4.0');expect(frozenManifest.version).toBe('1.4.0');expect(frozenManifest.schema).toEqual(frozen);
 expect(schema.$id).toBe('urn:umf:visual:1.5.0');expect(manifest.version).toBe('1.5.0');expect(manifest.schema).toEqual(schema);
 expect(LATEST_VISUAL_VERSION).toBe('1.5.0');expect(latestVisualPackage.version).toBe('1.5.0');
 expect(frozen.properties.form.enum).not.toContain('architecture');expect(schema.properties.form.enum).toContain('architecture');
 expect(frozen.$defs.node.properties.provider).toBeUndefined();expect(schema.$defs.node.properties.provider.enum).toEqual(['azure','databricks','custom','external','user']);
 // every other definition is as it was in 1.4
 const {provider:_p,...nodeNow}=schema.$defs.node.properties;expect(nodeNow).toEqual(frozen.$defs.node.properties);
 expect({...schema.$defs,node:null}).toEqual({...frozen.$defs,node:null});
 expect(hash(readFileSync('spec/extensions/visual/1.4.0/schema.json'))).toBe('a3f2558c1525e8929807f0b1a1ee67c8a9fbfe52cd633e7bc2b2f53eb4b30b07');
 expect(hash(readFileSync('spec/extensions/visual/1.4.0/package.json'))).toBe('b24a0cbb60e92714547949c439b70f60304fad884fd93e43500cb1ecce1ca8f1');
 expect(hash(readFileSync('src/extensions/visual/legacy-1-4.ts'))).toBe('cc575c80d239a474365afcf608739009429d049aca698b86eb2f17de28fc139e');
 expect(visualForms.flow).toEqual(['network','pipeline','zoned','lanes','architecture']);
});

test('an architecture document is valid in 1.5.0 only, and a 1.4.0 document upgrades to 1.5.0 unchanged',()=>{
 const arch:Visual={id:'a',kind:'flow',form:'architecture',question:'q',nodes:[{id:'n',label:'N',group:'g',provider:'azure'}],groups:[{id:'g',label:'G',role:'zone',tier:1}]};
 expect(inspectVisual(createVisualDocument(arch,'test:a','1.5.0')).valid).toBe(true);
 expect(()=>createVisualDocument(arch,'test:a','1.4.0')).toThrow();
 const zoned:Visual={...arch,form:'zoned',nodes:[{id:'n',label:'N',group:'g'}]};
 const old=createVisualDocument(zoned,'test:z','1.4.0'),next=upgradeVisualDocument(old,'1.5.0');
 expect(next.vocabularies['umf.visual']!.version).toBe('1.5.0');expect(next.extensions).toEqual(old.extensions);expect(inspectVisual(next).valid).toBe(true);
 expect(()=>upgradeVisualDocument(next,'1.4.0')).toThrow();
});
