// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {copyJson} from '@umf/core';
import {editVisual,getVisual,inspectVisual,readVisualDocument,writeVisualDocument} from '../../src';

const path='fixtures/visual/patterns/optional-flow-step.json';
const text=await Bun.file(path).text();

test('an optional flow step is a walkthrough step with when: optional that focuses the skippable items',()=>{
 const document=readVisualDocument(text,'json');
 expect(inspectVisual(document)).toMatchObject({valid:true,complete:true});
 const visual=getVisual(document);
 const optional=visual.steps!.filter(step=>step.when==='optional');
 expect(optional).toHaveLength(1);
 // The optional step stands outside the numbering; the skippable node and its edges are its focus.
 expect(optional[0]!.focus).toEqual(['invite','verify--invite','invite--first-project']);
 expect(visual.steps!.filter(step=>step.when===undefined).map(step=>step.focus[0])).toEqual(['sign-up','verify','first-project']);
 // The bypass is an ordinary edge: every focused id resolves and the pipeline stays acyclic.
 expect(visual.edges!.some(edge=>edge.from==='verify'&&edge.to==='first-project')).toBe(true);
});

test('the optional marker round-trips as JSON and YAML and survives an edit',()=>{
 const document=readVisualDocument(text,'json');
 for(const format of ['json','yaml'] as const)expect(readVisualDocument(writeVisualDocument(document,format),format)).toEqual(document);
 const edited=editVisual(document,visual=>({...visual,steps:visual.steps!.map(step=>step.when==='optional'?{...step,title:'Invite colleagues later'}:step)}));
 expect(getVisual(edited).steps!.find(step=>step.when==='optional')!.title).toBe('Invite colleagues later');
 expect(getVisual(edited).steps!.find(step=>step.when==='optional')!.focus).toEqual(['invite','verify--invite','invite--first-project']);
});

test('optional steps hold the walkthrough rules: a focus that does not resolve is rejected',()=>{
 const broken=copyJson(readVisualDocument(text,'json')) as any;
 broken.extensions['umf.visual'].steps[3].focus=['missing-node'];
 expect(inspectVisual(broken).diagnostics.map(d=>d.code)).toContain('VISUAL_REFERENCE');
});
