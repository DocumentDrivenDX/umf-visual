// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createVisualDocument,inspectVisual,upgradeVisualDocument,type Visual} from '../../src/extensions/visual';
import {compilePresentation,renderTimelineSvg} from '../../src/presentation';

const hash=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex');
const plain:Visual={
 id:'v',kind:'flow',form:'architecture',question:'q',
 groups:[{id:'g',label:'G',role:'zone',tier:1}],
 nodes:[{id:'a',label:'A',group:'g',parts:[{id:'p',label:'P'}]},{id:'b',label:'B',group:'g'}],
 edges:[{id:'e',from:'a#p',to:'b'}]
};

test('1.7.0 stays frozen as released',()=>{
 const frozen=JSON.parse(readFileSync('spec/extensions/visual/1.7.0/schema.json','utf8')),manifest=JSON.parse(readFileSync('spec/extensions/visual/1.7.0/package.json','utf8'));
 expect(frozen.$id).toBe('urn:umf:visual:1.7.0');expect(manifest.version).toBe('1.7.0');expect(manifest.schema).toEqual(frozen);
 expect(frozen.properties.evidenceStates).toBeDefined();expect(frozen.properties.feedback).toBeUndefined();expect(frozen.$defs.feedbackItem).toBeUndefined();
 expect(hash('spec/extensions/visual/1.7.0/schema.json')).toBe('da74b64cc6876fb15aa3a201ed7c14c0970617cd3062b561f1853fc43cb7c109');
 expect(hash('spec/extensions/visual/1.7.0/package.json')).toBe('68ff25b7a34864ef058a3ad6657629e76db6196faf6ee670d055049e8dea2c8f');
});

test('1.8.0 is 1.7.0 plus feedback',()=>{
 const frozen=JSON.parse(readFileSync('spec/extensions/visual/1.7.0/schema.json','utf8')),latest=JSON.parse(readFileSync('spec/extensions/visual/schema.json','utf8'));
 expect(latest.$id).toBe('urn:umf:visual:1.8.0');
 expect(Object.keys(latest.properties).filter(key=>!(key in frozen.properties))).toEqual(['feedback']);
 expect(Object.keys(latest.$defs).filter(key=>!(key in frozen.$defs))).toEqual(['feedbackItem']);
 const {feedback:_,...rest}=latest.properties,{feedbackItem:__,...defs}=latest.$defs;
 expect(rest).toEqual(frozen.properties);expect(defs).toEqual(frozen.$defs);
});

test('a 1.7.0 architecture document upgrades to 1.8.0 unchanged',()=>{
 const old=createVisualDocument(plain,'test:up','1.7.0'),next=upgradeVisualDocument(old,'1.8.0');
 expect(next.vocabularies['umf.visual']!.version).toBe('1.8.0');expect(next.extensions).toEqual(old.extensions);
 expect(inspectVisual(next)).toMatchObject({valid:true,complete:true});
 expect(()=>upgradeVisualDocument(next,'1.7.0')).toThrow();
});

const worried:Visual={...plain,feedback:[
 {id:'c1',kind:'risk',text:'B has one instance.',detail:'A restart stops A.',scope:['b','e']},
 {id:'c2',kind:'question',text:'Who runs this?'}
]};
const codes=(visual:unknown,version:'1.7.0'|'1.8.0'='1.8.0')=>{try{createVisualDocument(visual as Visual,'test:c',version);return [];}catch(error){return (JSON.parse((error as Error).message) as {code:string;path:string}[]).map(d=>d.code+' '+d.path.replace('/extensions/umf.visual',''));}};

test('1.8.0 adds feedback that 1.7.0 does not read',()=>{
 expect(inspectVisual(createVisualDocument(worried,'test:c','1.8.0'))).toMatchObject({valid:true,complete:true});
 const old=createVisualDocument(plain,'test:old','1.7.0');
 const report=inspectVisual({...old,extensions:{'umf.visual':worried}} as unknown as typeof old);
 expect(report).toMatchObject({valid:true,complete:false});
 expect(report.diagnostics.map(d=>d.code)).toEqual(['VISUAL_UNKNOWN']);
});

test('feedback ids are unique and a scope names existing boxes and lines',()=>{
 const scoped=(scope:string[])=>({...plain,feedback:[{id:'c',kind:'risk',text:'T',scope}]});
 expect(codes(scoped(['a','e']))).toEqual([]);
 expect(codes(scoped(['a','gone']))).toEqual(['VISUAL_REFERENCE /feedback/0/scope/1']);
 for(const id of ['g','p','c'])expect(codes(scoped([id])),id).toEqual(['VISUAL_REFERENCE /feedback/0/scope/0']);
 expect(codes({...plain,feedback:[{id:'a',kind:'risk',text:'T'}]}).join()).toContain('VISUAL_ID');
 expect(codes({...plain,feedback:[{id:'c',kind:'worry',text:'T'}]}).join()).toContain('EXTENSION_STRUCTURE');
 expect(codes({...plain,feedback:[{id:'c',kind:'risk'}]}).join()).toContain('EXTENSION_STRUCTURE');
 const state={id:'s',kind:'state',form:'machine',question:'q',nodes:[{id:'x',label:'X'},{id:'y',label:'Y'}],state:{initial:'x',transitions:[{id:'t',from:'x',to:'y',event:'go'}]},feedback:[{id:'c',kind:'question',text:'T',scope:['x','t']}]};
 expect(codes(state)).toEqual([]);
});

test('a presentation that does not draw feedback says so, and one without feedback is unchanged',()=>{
 const network:Visual={id:'n',kind:'flow',form:'network',question:'q',nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[{id:'e',from:'a',to:'b'}]};
 const feedback:Visual['feedback']=[{id:'c',kind:'risk',text:'T',scope:['a']}];
 for(const backend of ['graphviz','mermaid','lini'] as const){
  const before=compilePresentation(createVisualDocument(network,'test:n','1.8.0'),{backend}),after=compilePresentation(createVisualDocument({...network,feedback},'test:n','1.8.0'),{backend});
  if(!before.ok||!after.ok)throw new Error(backend);
  expect(after.source).toBe(before.source);
  expect(before.omissions.some(o=>o.sourcePath.endsWith('/feedback'))).toBe(false);
  expect(after.omissions).toEqual([...before.omissions,{sourcePath:'/extensions/umf.visual/feedback',reason:'Feedback is not drawn by this form; it remains in the source document.'}]);
 }
 const history:Visual={id:'h',kind:'timeline',form:'history',question:'q',timeline:{scale:{kind:'date'},events:[{id:'x',label:'X',at:'2024-01-01'},{id:'y',label:'Y',at:'2024-02-01'}]},feedback:[{id:'c',kind:'question',text:'T'}]};
 const drawn=renderTimelineSvg(createVisualDocument(history,'test:h','1.8.0'));
 if(!drawn.ok)throw new Error(JSON.stringify(drawn.diagnostics));
 expect(drawn.omissions.map(o=>o.sourcePath)).toContain('/extensions/umf.visual/feedback');
}, 30_000);
