// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createVisualDocument,inspectVisual,upgradeVisualDocument,LATEST_VISUAL_VERSION,latestVisualPackage,visualForms,type Visual} from '../../src';
const hash=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');

test('1.4 schema, manifest and semantics are frozen while 1.5 adds the architecture form, open provider and disclosure/flow semantics',()=>{
 const frozen=JSON.parse(readFileSync('spec/extensions/visual/1.4.0/schema.json','utf8')),frozenManifest=JSON.parse(readFileSync('spec/extensions/visual/1.4.0/package.json','utf8'));
 const schema=JSON.parse(readFileSync('spec/extensions/visual/schema.json','utf8')),manifest=JSON.parse(readFileSync('spec/extensions/visual/package.json','utf8'));
 expect(frozen.$id).toBe('urn:umf:visual:1.4.0');expect(frozenManifest.version).toBe('1.4.0');expect(frozenManifest.schema).toEqual(frozen);
 expect(schema.$id).toBe('urn:umf:visual:1.5.0');expect(manifest.version).toBe('1.5.0');expect(manifest.schema).toEqual(schema);
 expect(LATEST_VISUAL_VERSION).toBe('1.5.0');expect(latestVisualPackage.version).toBe('1.5.0');
 expect(frozen.properties.form.enum).not.toContain('architecture');expect(schema.properties.form.enum).toContain('architecture');
 expect(frozen.$defs.node.properties.provider).toBeUndefined();
 expect(schema.$defs.node.properties.provider.$ref).toBe('#/$defs/id');
 expect(schema.$defs.group.properties.role.enum).toContain('foundation');
 expect(schema.$defs.edge.properties.kind.enum).toContain('forbidden');
 expect(schema.$defs.edge.properties.bidirectional.type).toBe('boolean');
 expect(schema.$defs.edge.properties.presentation.enum).toEqual(['wire','implicit']);
 expect(schema.properties.audience.enum).toEqual(['developer','operator','user','data','executive','architect','security']);
 expect(schema.$defs.maturity.enum).toEqual(['ga','public-preview','beta','private-preview','open','planned']);
 expect(schema.$defs.node.properties.maturity.$ref).toBe('#/$defs/maturity');
 expect(schema.$defs.part.properties.maturity.$ref).toBe('#/$defs/maturity');
 expect(schema.$defs.edge.properties.maturity.$ref).toBe('#/$defs/maturity');
 expect(schema.$defs.node.properties.links.items.$ref).toBe('#/$defs/link');
 expect(schema.$defs.edge.properties.links.items.$ref).toBe('#/$defs/link');
 expect(schema.properties.invariants).toBeDefined();
 expect(schema.properties.flows).toBeDefined();
 expect(hash(readFileSync('spec/extensions/visual/1.4.0/schema.json'))).toBe('a3f2558c1525e8929807f0b1a1ee67c8a9fbfe52cd633e7bc2b2f53eb4b30b07');
 expect(hash(readFileSync('spec/extensions/visual/1.4.0/package.json'))).toBe('b24a0cbb60e92714547949c439b70f60304fad884fd93e43500cb1ecce1ca8f1');
 expect(hash(readFileSync('src/extensions/visual/legacy-1-4.ts'))).toBe('cc575c80d239a474365afcf608739009429d049aca698b86eb2f17de28fc139e');
 expect(visualForms.flow).toEqual(['network','pipeline','zoned','lanes','architecture']);
});

test('an architecture document is valid in 1.5.0 only, and a 1.4.0 document upgrades to 1.5.0 unchanged',()=>{
 const arch:Visual={id:'a',kind:'flow',form:'architecture',question:'q',nodes:[{id:'n',label:'N',group:'g',provider:'aws'}],groups:[{id:'g',label:'G',role:'zone',tier:1}]};
 expect(inspectVisual(createVisualDocument(arch,'test:a','1.5.0')).valid).toBe(true);
 expect(()=>createVisualDocument(arch,'test:a','1.4.0')).toThrow();
 const zoned:Visual={...arch,form:'zoned',nodes:[{id:'n',label:'N',group:'g'}]};
 const old=createVisualDocument(zoned,'test:z','1.4.0'),next=upgradeVisualDocument(old,'1.5.0');
 expect(next.vocabularies['umf.visual']!.version).toBe('1.5.0');expect(next.extensions).toEqual(old.extensions);expect(inspectVisual(next).valid).toBe(true);
 expect(()=>upgradeVisualDocument(next,'1.4.0')).toThrow();
});

test('1.5.0 validates parts, invariants, named flows, foundation groups, and bidirectional/forbidden/implicit edges',()=>{
 const full:Visual={
  id:'arch-full',kind:'flow',form:'architecture',question:'How does it work?',audience:'security',
  invariants:[{id:'inv-1',label:'Authority',value:'Cold S3',scope:['b','p1']}],
  groups:[
   {id:'g-top',label:'Compute',role:'boundary',tier:1},
   {id:'g-base',label:'Foundation',role:'foundation',tier:2}
  ],
  nodes:[
   {id:'a',label:'Node A',group:'g-top',provider:'rust',statusLabel:'Active',maturity:'ga',summary:'Ingests events',parts:[{id:'p1',label:'Hot WAL',detail:'NVMe',maturity:'beta'}],attributes:[{label:'Authority',value:'None'}],artifacts:['crate-a'],links:[{label:'Spec',href:'https://example.com/a',kind:'doc'}]},
   {id:'b',label:'Node B',group:'g-top',provider:'postgres',drilldown:'view-b'},
   {id:'base',label:'Core',group:'g-base',provider:'umf'}
  ],
  edges:[
   {id:'e-bi',from:'a',to:'b',label:'sync',bidirectional:true,maturity:'planned',links:[{label:'Sync ADR',href:'https://example.com/adr',kind:'adr'}]},
   {id:'e-forb',from:'b',to:'a',label:'no mesh',kind:'forbidden'},
   {id:'e-imp',from:'a',to:'base',label:'uses core',presentation:'implicit'}
  ],
  flows:[
   {id:'f-write',title:'Write path',goal:'Durable append',invariant:'Zero loss',steps:[{id:'s-1',title:'Ingest',caption:'Append WAL',focus:['a','p1','e-bi']}]}
  ]
 };
 expect(inspectVisual(createVisualDocument(full,'test:arch-full','1.5.0')).valid).toBe(true);
 expect(inspectVisual(createVisualDocument({...full,audience:'architect'},'test:arch-audience','1.5.0')).valid).toBe(true);
 const badMaturity:Visual=structuredClone(full);(badMaturity.nodes![0] as {maturity:string}).maturity='alpha';
 expect(()=>createVisualDocument(badMaturity,'test:bad-maturity','1.5.0')).toThrow();

 // Contradictory undirected + bidirectional edge is rejected.
 const badBi:Visual={...full,edges:[{id:'e-bi',from:'a',to:'b',directed:false,bidirectional:true}]};
 expect(()=>createVisualDocument(badBi,'test:bad-bi','1.5.0')).toThrow('VISUAL_VALUE');

 // Dangling invariant scope reference is rejected.
 const badInv:Visual={...full,invariants:[{id:'inv-1',label:'Bad',scope:['missing']}]};
 expect(()=>createVisualDocument(badInv,'test:bad-inv','1.5.0')).toThrow('VISUAL_REFERENCE');

 // Duplicate ID between part and flow step is rejected in the shared namespace.
 const dupId:Visual={...full,flows:[{id:'f-write',title:'W',steps:[{id:'p1',title:'Dup',focus:['a']}]}]};
 expect(()=>createVisualDocument(dupId,'test:dup-id','1.5.0')).toThrow('VISUAL_ID');

 // Flows are forbidden on non-walkthrough kinds (e.g., comparison).
 const badFlowKind:Visual={
  id:'cmp',kind:'comparison',form:'matrix',question:'Which?',
  comparison:{items:[{id:'i1',label:'A'},{id:'i2',label:'B'}],criteria:[{id:'c1',label:'C',measure:'text'}],values:[{item:'i1',criterion:'c1',text:'x'},{item:'i2',criterion:'c1',text:'y'}]},
  flows:[{id:'f1',title:'F',steps:[{id:'s1',title:'S',focus:['i1']}]}]
 };
 expect(()=>createVisualDocument(badFlowKind,'test:bad-flow-kind','1.5.0')).toThrow('VISUAL_STEPS');
});
