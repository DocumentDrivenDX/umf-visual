// SPDX-License-Identifier: MIT OR Apache-2.0
import {describe,expect,it} from 'bun:test';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {compilePresentation} from '../../src/presentation';

const doc=(v:Visual)=>createVisualDocument(v,'test:'+v.id,'1.4.0');
const zoned=doc({id:'z',kind:'flow',form:'zoned',question:'Which zone?',groups:[{id:'g',label:'Edge',role:'boundary',tier:1},{id:'h',label:'Core',role:'boundary',tier:2}],nodes:[{id:'a',label:'A',group:'g'},{id:'b',label:'B',group:'h',detail:'a rather long detail line that wraps in a narrow column'}],edges:[{id:'e',from:'a',to:'b',label:'a long edge caption that has to wrap in a narrow column'}]} as Visual);

describe('compact presentation option',()=>{
 it('keeps today\'s Graphviz drawing by default and narrows it when asked',()=>{
  const normal=compilePresentation(zoned,{backend:'graphviz'}),compact=compilePresentation(zoned,{backend:'graphviz',compact:true});
  expect(normal.ok&&compact.ok).toBe(true);if(!normal.ok||!compact.ok)return;
  expect(normal.source).toContain('width=2.35, height=1.08');expect(normal.source).toContain('Tier 1');
  expect(compact.source).toContain('width=1.5, height=0.8');expect(compact.source).not.toContain('Tier 1');
  expect(compact.source).toMatch(/label="a long edge caption\\nthat has to wrap/);
  expect(compilePresentation(zoned,{backend:'graphviz',compact:false})).toEqual(normal);
 });
 it('narrows Lini node boxes, gaps and detail lines',()=>{
  const normal=compilePresentation(zoned,{backend:'lini'}),compact=compilePresentation(zoned,{backend:'lini',compact:true});
  expect(normal.ok&&compact.ok).toBe(true);if(!normal.ok||!compact.ok)return;
  expect(normal.source).toContain('width: 240');expect(compact.source).not.toContain('width: 240');expect(compact.source).toContain('width: 176');
  expect(compact.source).toContain('padding: 24;');expect(normal.source).toContain('Tier 1');expect(compact.source).not.toContain('Tier 1');
 });
 it('refuses a non-boolean compact value',()=>{
  const bad=compilePresentation(zoned,{backend:'graphviz',compact:'yes'} as never);
  expect(bad.ok).toBe(false);if(!bad.ok)expect(bad.diagnostics[0]!.code).toBe('PRESENTATION_COMPACT');
 });
});
