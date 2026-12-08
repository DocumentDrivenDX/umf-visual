// SPDX-License-Identifier: MIT OR Apache-2.0
import {describe,expect,it} from 'bun:test';
import {SaxesParser} from 'saxes';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {renderTimelineSvg} from '../../src/presentation';

const history=(events:Array<{id:string;label:string;at:string}>,extra:Partial<Visual>={}):Visual=>({id:'releases',kind:'timeline',form:'history',question:'When did each feature ship?',title:'Releases & <more>',timeline:{scale:{kind:'date'},events},...extra} as Visual);
const doc=(v:Visual)=>createVisualDocument(v,'test:'+v.id,'1.4.0');
const wellFormed=(svg:string)=>{const p=new SaxesParser({xmlns:true});let error:unknown;p.on('error',e=>{error=e;});p.write(svg).close();expect(error).toBeUndefined();};

describe('timeline SVG',()=>{
 const events=[{id:'b',label:'Second',at:'2026-09-01'},{id:'a',label:'First, with a rather long label that must wrap onto several lines inside its box (GA, 28 Apr)',at:'2026-04-28'},{id:'c',label:'Same day',at:'2026-09-01'}];
 it('draws events in date order with exact dates, stable ids, and escaped text',()=>{
  const r=renderTimelineSvg(doc(history(events)));expect(r.ok).toBe(true);if(!r.ok)return;
  wellFormed(r.svg);
  expect(r.svg).toContain('Releases &amp; &lt;more&gt;');
  expect(r.svg.indexOf('2026-04-28')).toBeLessThan(r.svg.indexOf('2026-09-01'));
  expect(r.svg.indexOf('id="event_2"')).toBeLessThan(r.svg.indexOf('id="event_1"'));
  expect(r.svg.indexOf('id="event_1"')).toBeLessThan(r.svg.indexOf('id="event_3"')); // equal dates keep source order
  expect(r.svg).toContain('<tspan');
  expect(r.approximations[0]!.representation).toContain('not proportional to elapsed time');
  expect(r.elementMap.filter(e=>e.kind==='event').map(e=>e.logicalId).sort()).toEqual(['a','b','c']);
 });
 it('is deterministic, honours the width, and keeps every box inside the viewBox',()=>{
  const a=renderTimelineSvg(doc(history(events)),{width:400}),b=renderTimelineSvg(doc(history(events)),{width:400});
  expect(a.ok&&b.ok&&a.svg===b.svg).toBe(true);if(!a.ok)return;
  expect(a.width).toBe(400);expect(a.svg).toContain('viewBox="0 0 400 ');
  for(const m of a.svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g))expect(Number(m[1])+Number(m[2])).toBeLessThanOrEqual(400);
 });
 it('refuses what the history projection refuses, and a bad width',()=>{
  const lane=renderTimelineSvg(doc(history(events,{timeline:{scale:{kind:'date'},events,lanes:[{id:'l',label:'L'}]}} as Partial<Visual>)));
  expect(lane.ok).toBe(false);
  const flow=renderTimelineSvg(doc({id:'f',kind:'flow',form:'network',question:'q',nodes:[{id:'n',label:'N'}]} as Visual));
  expect(flow.ok).toBe(false);
  const width=renderTimelineSvg(doc(history(events)),{width:10});expect(width.ok).toBe(false);
 });
});
