// SPDX-License-Identifier: MIT OR Apache-2.0
import {describe,expect,it} from 'bun:test';
import {readFileSync} from 'node:fs';
import {SaxesParser} from 'saxes';
import {chromium} from 'playwright';
import {architectureLinkTarget,resolveArchitectureMaturity} from '../../src/presentation/architecture-maturity';
import type {Document} from '@umf/core';
import {createVisualDocument,inspectVisual,getVisual,visualForms,type Visual} from '../../src/extensions/visual';
import {checkVisual} from '../../src/check';
import {buildArchitecturePptx,compilePresentation,renderArchitectureHtml,renderArchitectureSvg,type ArchLayout,type ArchitecturePptxModel,type ArchitectureSvgResult} from '../../src/presentation';
import {inspectZip,partText} from '../../src/adapters/powerpoint/zip.js';

const portal=()=>JSON.parse(readFileSync('fixtures/visual/architecture/portal-platform.json','utf8')) as Document;
const aiqEco=()=>JSON.parse(readFileSync('fixtures/visual/architecture/aiq-studio-ecosystem.json','utf8')) as Document;
const aiqInt=()=>JSON.parse(readFileSync('fixtures/visual/architecture/aiq-studio-internals.json','utf8')) as Document;
const telemetry=()=>JSON.parse(readFileSync('fixtures/visual/architecture/telemetry-lakehouse.json','utf8')) as Document;
const wellFormed=(svg:string)=>{const p=new SaxesParser({xmlns:true});let error:unknown;p.on('error',e=>{error=e;});p.write(svg).close();expect(error).toBeUndefined();};
const draw=(doc:Document,width?:number)=>{const r=renderArchitectureSvg(doc,width?{width}:{});expect(r.ok).toBe(true);if(!r.ok)throw new Error(JSON.stringify(r.diagnostics));return r as Extract<ArchitectureSvgResult,{ok:true}>;};

type Rect={x0:number;y0:number;x1:number;y1:number};
const rect=(x:number,y:number,w:number,h:number):Rect=>({x0:x,y0:y,x1:x+w,y1:y+h});
const overlaps=(a:Rect,b:Rect,pad=0)=>a.x0<b.x1+pad&&b.x0<a.x1+pad&&a.y0<b.y1+pad&&b.y0<a.y1+pad;
const segments=(layout:ArchLayout)=>layout.routes.flatMap(r=>r.points.slice(1).map((q,i)=>({route:r,a:r.points[i]!,b:q})));
const segRect=(s:{a:[number,number];b:[number,number]})=>rect(Math.min(s.a[0],s.b[0]),Math.min(s.a[1],s.b[1]),Math.abs(s.a[0]-s.b[0]),Math.abs(s.a[1]-s.b[1]));

/** Every geometric rule the drawing promises, checked on any layout. */
function expectClean(layout:ArchLayout,strict=true){
 if(strict)expect(layout.warnings).toEqual([]);
 const boxes=layout.boxes.map(b=>({b,r:rect(b.x,b.y,b.w,b.h)}));
 // boxes never overlap, and lie inside their zone and inside the canvas
 for(const[i,p]of boxes.entries()){
  expect(p.r.x0).toBeGreaterThanOrEqual(0);expect(p.r.x1).toBeLessThanOrEqual(layout.width);expect(p.r.y1).toBeLessThanOrEqual(layout.height);
  const zone=layout.zones.find(z=>z.id===p.b.zone)!;expect(overlaps(p.r,rect(zone.x,zone.y,zone.w,zone.h))).toBe(true);
  expect(p.r.x0).toBeGreaterThanOrEqual(zone.x);expect(p.r.x1).toBeLessThanOrEqual(zone.x+zone.w);expect(p.r.y0).toBeGreaterThanOrEqual(zone.y);expect(p.r.y1).toBeLessThanOrEqual(zone.y+zone.h);
  for(const q of boxes.slice(i+1))expect(overlaps(p.r,q.r),p.b.id+' overlaps '+q.b.id).toBe(false);
 }
 // a child zone sits inside its parent, clear of the parent header; every other pair stays apart
 for(const[i,z]of layout.zones.entries())for(const w of layout.zones.slice(i+1)){
  const child=z.parent===w.id?z:w.parent===z.id?w:undefined,parent=child===z?w:child===w?z:undefined;
  if(child&&parent){
   expect(child.x,child.id+' is left of '+parent.id).toBeGreaterThan(parent.x);
   expect(child.y,child.id+' overlaps the header of '+parent.id).toBeGreaterThanOrEqual(parent.y+8);
   expect(child.x+child.w,child.id+' spills past '+parent.id).toBeLessThanOrEqual(parent.x+parent.w);
   expect(child.y+child.h,child.id+' spills past '+parent.id).toBeLessThanOrEqual(parent.y+parent.h);
  }else expect(overlaps(rect(z.x,z.y,z.w,z.h),rect(w.x,w.y,w.w,w.h)),z.id+' overlaps '+w.id).toBe(false);
 }
 for(const z of layout.zones){
  expect(z.x,z.id+' clipped left').toBeGreaterThanOrEqual(0);
  expect(z.x+z.w,z.id+' clipped right').toBeLessThanOrEqual(layout.width);
  expect(z.header.x,z.id+' header clipped left').toBeGreaterThanOrEqual(0);
  expect(z.header.x+z.header.w,z.id+' header clipped right').toBeLessThanOrEqual(layout.width);
 }
 // every line is axis-aligned and passes through no box except at its two ends
 const segs=segments(layout);
 for(const s of segs){
  expect(s.a[0]===s.b[0]||s.a[1]===s.b[1],s.route.id+' has a diagonal').toBe(true);
  for(const p of boxes){
   const inner=rect(p.r.x0+1,p.r.y0+1,p.r.x1-p.r.x0-2,p.r.y1-p.r.y0-2);
   expect(overlaps(segRect(s),inner),s.route.id+' crosses box '+p.b.id).toBe(false);
  }
 }
 // a line is straight (one x) or has one jog per lane, never more than two jogs
 for(const r of layout.routes){
  if(r.kind==='straight')expect(new Set(r.points.map(p=>p[0])).size).toBe(1);
  if(r.kind==='jog')expect(r.points).toHaveLength(4);
  if(r.kind==='jog2')expect(r.points).toHaveLength(6);
  if(r.kind==='side')expect(new Set(r.points.map(p=>p[1])).size).toBe(1);
 }
 // ports on one box edge are at least 16 apart
 const ports=new Map<string,number[]>();
 for(const r of layout.routes)for(const[end,id]of [[r.points[0]!,r.from],[r.points.at(-1)!,r.to]] as const){
  const box=layout.boxes.find(b=>b.id===id)!;
  const side=end[1]===box.y?'top':end[1]===box.y+box.h?'bottom':end[0]===box.x?'left':'right';
  const key=id+':'+side,list=ports.get(key)??[];list.push(side==='top'||side==='bottom'?end[0]:end[1]);ports.set(key,list);
  expect(end[0]>=box.x&&end[0]<=box.x+box.w&&end[1]>=box.y&&end[1]<=box.y+box.h,r.id+' does not end on '+id).toBe(true);
 }
 for(const[key,list]of ports){const s=[...list].sort((a,b)=>a-b);s.forEach((v,i)=>{if(i)expect(v-s[i-1]!,key+' ports too close').toBeGreaterThanOrEqual(16);});}
 // no two parallel lines run on top of each other
 for(const[i,s]of segs.entries())for(const t of segs.slice(i+1)){
  if(s.route===t.route)continue;
  if(s.a[0]===s.b[0]&&t.a[0]===t.b[0]&&Math.abs(s.a[0]-t.a[0])<4)expect(overlaps(segRect(s),segRect(t))&&Math.min(Math.max(s.a[1],s.b[1]),Math.max(t.a[1],t.b[1]))-Math.max(Math.min(s.a[1],s.b[1]),Math.min(t.a[1],t.b[1]))>1,s.route.id+' overlaps '+t.route.id).toBe(false);
  if(s.a[1]===s.b[1]&&t.a[1]===t.b[1]&&Math.abs(s.a[1]-t.a[1])<4)expect(Math.min(Math.max(s.a[0],s.b[0]),Math.max(t.a[0],t.b[0]))-Math.max(Math.min(s.a[0],s.b[0]),Math.min(t.a[0],t.b[0]))>1,s.route.id+' overlaps '+t.route.id).toBe(false);
 }
 if(!strict)return;
 // label pills sit on their own line, clear of boxes, other pills, other lines and every zone header
 const pills=layout.routes.filter(r=>r.label).map(r=>({r,p:rect(r.label!.x-r.label!.w/2,r.label!.y-r.label!.h/2,r.label!.w,r.label!.h)}));
 for(const[i,a]of pills.entries()){
  expect(a.p.x0,'pill '+a.r.label!.text+' clipped left').toBeGreaterThanOrEqual(0);
  expect(a.p.x1,'pill '+a.r.label!.text+' clipped right').toBeLessThanOrEqual(layout.width);
  for(const b of boxes)expect(overlaps(a.p,b.r),'pill '+a.r.label!.text+' over box '+b.b.id).toBe(false);
  for(const b of pills.slice(i+1))expect(overlaps(a.p,b.p),'pills '+a.r.label!.text+' and '+b.r.label!.text+' overlap').toBe(false);
  for(const z of layout.zones){const h=rect(z.header.x,z.y+4,z.header.w,layout.zones.length?z.header.lines.length*17+4:0);expect(overlaps(a.p,h),'pill '+a.r.label!.text+' over header '+z.id).toBe(false);}
  for(const s of segs)if(s.route!==a.r)expect(overlaps(a.p,segRect(s)),'pill '+a.r.label!.text+' covers line '+s.route.id).toBe(false);
  // the pill is centred on a segment of its own line
  expect(segments(layout).some(s=>s.route===a.r&&(s.a[0]===s.b[0]?s.a[0]===a.r.label!.x&&a.r.label!.y>=Math.min(s.a[1],s.b[1])&&a.r.label!.y<=Math.max(s.a[1],s.b[1]):s.a[1]===a.r.label!.y&&a.r.label!.x>=Math.min(s.a[0],s.b[0])&&a.r.label!.x<=Math.max(s.a[0],s.b[0])))).toBe(true);
 }
 // zone headers are clear of every line
 for(const z of layout.zones){
  const h=rect(z.header.x,z.y+4,z.header.w,z.header.lines.length*17+4);
  for(const s of segs)expect(overlaps(h,segRect(s)),'line '+s.route.id+' crosses the header of '+z.id).toBe(false);
 }
}

describe('architecture form validation',()=>{
 it('is a flow form of the latest vocabulary',()=>{
  expect(visualForms.flow).toContain('architecture');
  const result=inspectVisual(portal());expect(result.valid).toBe(true);expect(result.complete).toBe(true);expect(result.diagnostics.filter(d=>d.severity==='error')).toEqual([]);
  expect(getVisual(portal()).nodes).toHaveLength(16);expect(getVisual(portal()).edges).toHaveLength(17);
 });
 const base=():Visual=>JSON.parse(JSON.stringify(getVisual(portal())));
 const codes=(v:Visual,version:'1.6.0'|'1.5.0'|'1.4.0'='1.5.0')=>{try{createVisualDocument(v,'test:'+v.id,version);return [];}catch(e){return JSON.parse((e as Error).message).map((d:{code:string})=>d.code) as string[];}};
 it('requires every node in a zone and every root zone to carry a tier',()=>{
  const noZone=base();delete noZone.nodes![0]!.group;expect(codes(noZone)).toContain('VISUAL_FORM_RULE');
  const noTier=base();delete noTier.groups![0]!.tier;expect(codes(noTier)).toContain('VISUAL_FORM_RULE');
 });
 it('admits at least 24 nodes without the fifteen-node split advice, and advises only far above that',()=>{
  const many:Visual=base();many.nodes=[];delete many.edges;
  for(let i=0;i<30;i++)many.nodes.push({id:'n'+i,label:'Node '+i,group:'u'});
  const doc=createVisualDocument(many,'test:many','1.5.0');
  expect(inspectVisual(doc).advice.some(d=>d.code==='VISUAL_SPLIT')).toBe(false);
  const huge:Visual=base();huge.nodes=Array.from({length:41},(_,i)=>({id:'n'+i,label:'Node '+i,group:'u'}));delete huge.edges;
  expect(inspectVisual(createVisualDocument(huge,'test:huge','1.5.0')).advice.some(d=>d.code==='VISUAL_SPLIT')).toBe(true);
 });
 it('anchors an edge to a part and rejects a missing part or a part on the same node',()=>{
  const anchored=base();
  anchored.nodes!.find(n=>n.id==='cdn')!.parts=[{id:'edge',label:'Edge'}];
  anchored.edges!.push({id:'part-edge',from:'users',to:'cdn#edge'});
  expect(codes(anchored,'1.6.0')).toEqual([]);
  expect(codes(anchored,'1.5.0')).toContain('EXTENSION_STRUCTURE');
  const missing=base();
  missing.edges!.push({id:'part-edge',from:'users',to:'cdn#missing'});
  expect(codes(missing,'1.6.0')).toContain('VISUAL_REFERENCE');
  const same=base();
  same.nodes!.find(n=>n.id==='cdn')!.parts=[{id:'edge',label:'Edge'},{id:'origin',label:'Origin'}];
  same.edges!.push({id:'part-loop',from:'cdn#edge',to:'cdn#origin'});
  expect(codes(same,'1.6.0')).toContain('VISUAL_FORM_RULE');
  const zoned=base();
  zoned.form='zoned';
  zoned.nodes!.find(n=>n.id==='cdn')!.parts=[{id:'edge',label:'Edge'}];
  zoned.edges!.push({id:'part-edge',from:'users',to:'cdn#edge'});
  expect(()=>createVisualDocument(zoned,'test:zoned','1.6.0')).toThrow();
 });
 it('reports group.order on forms that do not read it and names parts in the inspector text',()=>{
  const zoned=base();zoned.form='zoned';zoned.groups![0]!.order='preserve';
  const doc=createVisualDocument(zoned,'test:zoned-order','1.6.0');
  const released={...createVisualDocument(base(),'test:released','1.5.0')};
  released.extensions={'umf.visual':zoned as never};
  expect(inspectVisual(released).complete).toBe(false);
  expect(inspectVisual(doc).advice.map(d=>d.code)).toContain('VISUAL_HINT_IGNORED');
  for(const backend of ['graphviz','mermaid'] as const){
   const plan=compilePresentation(doc,{backend});
   expect(plan.ok).toBe(true);if(!plan.ok)throw new Error();
   expect(plan.omissions.map(o=>o.sourcePath)).toContain('/extensions/umf.visual/groups/0/order');
  }
  const architecture=base();architecture.groups![0]!.order='preserve';
  architecture.nodes!.find(n=>n.id==='cdn')!.parts=[{id:'edge',label:'Edge cache'}];
  architecture.edges!.push({id:'part-edge',from:'users',to:'cdn#edge'});
  const source=createVisualDocument(architecture,'test:inspector','1.6.0');
  expect(inspectVisual(source).advice.map(d=>d.code)).not.toContain('VISUAL_HINT_IGNORED');
  const page=renderArchitectureHtml(source,{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  expect(page.html).toContain('"toPart":"edge"');
  expect(page.html).toContain('"partLabels":{"edge":"Edge cache"}');
  expect(page.html).toContain('endName(e.to,e.toPart)');
 });
 it('accepts open symbolic providers, rejects malformed provider ids, and rejects a line from a box to itself',()=>{
  const aws=base();aws.nodes![0]!.provider='aws';expect(codes(aws)).toEqual([]);
  const bad=base();(bad.nodes![0] as {provider:string}).provider='AWS Cloud!';expect(codes(bad).length).toBeGreaterThan(0);
  const loop=base();loop.edges!.push({id:'loop',from:'site',to:'site'});expect(codes(loop)).toContain('VISUAL_FORM_RULE');
 });
 it('is not part of the frozen 1.4.0 vocabulary',()=>{
  const old=base();old.nodes=old.nodes!.map(({provider:_p,...n})=>n);expect(codes(old,'1.4.0').length).toBeGreaterThan(0);
  const flow:Visual={id:'x',kind:'flow',form:'zoned',question:'q',nodes:[{id:'a',label:'A',group:'g'}],groups:[{id:'g',label:'G',role:'zone',tier:1}]};
  expect(codes(flow,'1.4.0')).toEqual([]);
 });
});

describe('architecture SVG',()=>{
 it('draws the portal platform components deterministically as well-formed standalone SVG',()=>{
  const a=draw(portal()),b=draw(portal());
  expect(a.svg).toBe(b.svg);expect(JSON.stringify(a.layout)).toBe(JSON.stringify(b.layout));
  wellFormed(a.svg);
  expect(a.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  expect(a.width).toBe(1500);expect(a.height).toBeGreaterThan(a.width*0.7); // a page, not a landscape slide
  expect(a.elementMap.filter(e=>e.kind==='node')).toHaveLength(16);expect(a.elementMap.filter(e=>e.kind==='edge')).toHaveLength(17);
 });
 it('is invariant to the order of the keys in the document',()=>{
  const d=portal(),v=d.extensions!['umf.visual'] as Record<string,unknown>;
  const reordered={...d,extensions:{'umf.visual':Object.fromEntries(Object.entries(v).reverse())}} as Document;
  expect(draw(reordered).svg).toBe(draw(d).svg);
 });
 it('keeps every box, zone, line, label and header apart and every line clear of boxes',()=>{expectClean(draw(portal()).layout);});
 it('makes a line between boxes that overlap in x one straight vertical',()=>{
  const {layout}=draw(portal());
  const bandOf=new Map(layout.boxes.map(b=>[b.id,b.band]));
  let checked=0;
  for(const r of layout.routes){
   const a=layout.boxes.find(b=>b.id===r.from)!,b=layout.boxes.find(b=>b.id===r.to)!;
   if(bandOf.get(a.id)===bandOf.get(b.id))continue;
   const overlap=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
   if(r.kind==='straight'){expect(new Set(r.points.map(p=>p[0])).size).toBe(1);const x=r.points[0]![0];expect(x>=Math.max(a.x,b.x)&&x<=Math.min(a.x+a.w,b.x+b.w)).toBe(true);checked++;}
   else{
    // a line jogs only when its boxes barely overlap, or when a box in a band between blocks every column of the overlap
    const lo=Math.max(a.x,b.x)+26,hi=Math.min(a.x+a.w,b.x+b.w)-26,between=layout.boxes.filter(o=>o.band>Math.min(a.band,b.band)&&o.band<Math.max(a.band,b.band));
    const zonesBetween=layout.zones.filter(z=>z.band>Math.min(a.band,b.band)&&z.band<Math.max(a.band,b.band));
    // the gap between neighbours joined side to side carries that line and its pill
    const sideGaps:[number,number][]=layout.routes.filter(q=>q.kind==='side').flatMap(q=>{const f=layout.boxes.find(o=>o.id===q.from)!,t=layout.boxes.find(o=>o.id===q.to)!;return between.includes(f)?[[Math.min(f.x+f.w,t.x+t.w),Math.max(f.x,t.x)] as [number,number]]:[];});
    let open=false;for(let x=lo;x<=hi;x+=2)if(between.every(o=>x<o.x-12||x>o.x+o.w+12)&&zonesBetween.every(z=>x<z.x-4||x>z.x+z.w+4)&&!sideGaps.some(([g0,g1])=>x>=g0&&x<=g1))open=true;
    expect(hi<lo+16||!open,'line '+r.id+' jogs although its boxes overlap by '+overlap).toBe(true);
   }
  }
  expect(checked).toBeGreaterThanOrEqual(10);
  // at most one orthogonal jog for the lines that jog, and the others of the portal's lines are straight
  expect(layout.routes.filter(r=>r.kind==='jog2')).toHaveLength(0);
  expect(layout.routes.filter(r=>r.kind==='straight').length).toBeGreaterThanOrEqual(10);
 });
 it('joins neighbours in one band side to side',()=>{
  const {layout}=draw(portal());
  for(const id of ['partner--pn','delta--regional']){const r=layout.routes.find(x=>x.id===id)!;expect(r.kind).toBe('side');expect(r.points[0]![1]).toBe(r.points[1]![1]);}
 });
 it('sets box names at 20px and details at 16.5px on a 1500px canvas',()=>{
  const{svg,width}=draw(portal());expect(width).toBe(1500);
  expect(svg).toContain('font-size:20px;font-weight:600');expect(svg).toContain('font-size:16.5px');
  // every text but the corner badge glyphs (white on a coloured disc) is at least 15.5px
  for(const m of svg.matchAll(/<text[^>]*style="([^"]*)"/g))if(!m[1]!.includes('fill:#FFFFFF'))expect(Number(/font-size:([\d.]+)px/.exec(m[1]!)![1])).toBeGreaterThanOrEqual(15.5);
 });
 it('colours by provider with a badge, dashes decided or unknown boxes and generates the legend from what is present',()=>{
  const{svg}=draw(portal());
  for(const colour of ['#0F6CBD','#C2570C','#1B7A6E','#E3EFFA','#FCEBDC','#DDF1ED'])expect(svg).toContain(colour);
  expect(svg).toContain('data-provider="azure"');expect(svg).toContain('data-provider="databricks"');expect(svg).toContain('data-provider="custom"');
  const legend=svg.slice(svg.indexOf('uxb-legend'));
  for(const label of ['Azure service','Databricks service','Custom code','External system','Users','Dashed: decided or unproven','Primary path'])expect(legend).toContain(label);
  const dashed=[...svg.matchAll(/id="portal-platform-architecture--(\w+)" data-provider="\w+"[^>]*><rect[^>]*stroke-dasharray/g)].map(m=>m[1]).sort();
  expect(dashed).toEqual(['cdn','cms','pipe','regional','site']);
  // a document with one provider shows one provider in its legend
  const v=getVisual(portal());v.nodes=v.nodes!.filter(n=>n.id==='cdn'||n.id==='sso'||n.id==='pn').map(({status:_s,...n})=>n);delete v.edges;v.groups=v.groups!.filter(g=>g.id==='az1');
  const small=draw(createVisualDocument(v,'test:small','1.5.0')).svg,smallLegend=small.slice(small.indexOf('uxb-legend'));
  expect(smallLegend).toContain('Azure service');expect(smallLegend).not.toContain('Databricks');expect(smallLegend).not.toContain('Dashed');expect(smallLegend).not.toContain('Primary');
 });
 it('draws the primary path heavier than other lines',()=>{
  const{svg}=draw(portal());
  expect(svg).toMatch(/portal-platform-architecture--users--cdn--users--cdn"[^>]*><path[^>]*stroke-width:2\.2px/);
  expect(svg).toMatch(/portal-platform-architecture--pn--pipe--pn--pipe"[^>]*><path[^>]*stroke-width:1\.5px/);
 });
 it('escapes authored text',()=>{
  const v=getVisual(portal());v.nodes![0]!.label='A & <B> "C"';
  const{svg}=draw(createVisualDocument(v,'test:esc','1.5.0'));wellFormed(svg);expect(svg).toContain('A &amp; &lt;B&gt; &quot;C&quot;');
 });
 it('lays out a larger, wider architecture with no overlaps and grows the canvas rather than shrinking text',()=>{
  const providers=['azure','databricks','custom','external','user'] as const;
  const nodes=Array.from({length:28},(_,i)=>({id:'n'+i,label:'Component number '+i,detail:'Does some work for part '+(i%5),provider:providers[i%5],group:'z'+(i%7)}));
  const groups=Array.from({length:7},(_,i)=>({id:'z'+i,label:'Zone '+i+' of the larger system',role:'zone' as const,tier:1+Math.floor(i/2)}));
  const edges=Array.from({length:10},(_,i)=>({id:'e'+i,from:'n'+(i*2),to:'n'+(i*2+4+(i%3)),...(i%3?{}:{label:'link '+i})})).filter(e=>Number(e.to.slice(1))<28);
  const v:Visual={id:'larger',kind:'flow',form:'architecture',question:'What is in the larger system?',nodes,edges,groups};
  const r=draw(createVisualDocument(v,'test:larger','1.5.0'));
  wellFormed(r.svg);expectClean(r.layout,false);
  expect(r.layout.boxes).toHaveLength(28);
  for(const b of r.layout.boxes)expect(b.nameLines.length).toBeLessThanOrEqual(2);
 });
 it('keeps lines out of boxes and ports apart even for a dense graph with back edges that no layout can make tidy',()=>{
  const providers=['azure','databricks','custom'] as const;
  const nodes=Array.from({length:20},(_,i)=>({id:'n'+i,label:'Component '+i,provider:providers[i%3],group:'z'+(i%5)}));
  const groups=Array.from({length:5},(_,i)=>({id:'z'+i,label:'Zone '+i,role:'zone' as const,tier:1+Math.floor(i/2)}));
  const edges=Array.from({length:30},(_,i)=>({id:'e'+i,from:'n'+(i%20),to:'n'+((i*7+3)%20)})).filter(e=>e.from!==e.to);
  const v:Visual={id:'dense',kind:'flow',form:'architecture',question:'q',nodes,edges,groups};
  const r=draw(createVisualDocument(v,'test:dense','1.5.0'));wellFormed(r.svg);expectClean(r.layout,false);
 });
 it('rejects a beside hint that names itself or a missing node',()=>{
  const base=():Visual=>JSON.parse(JSON.stringify(getVisual(portal())));
  const codes=(v:Visual)=>{try{createVisualDocument(v,'test:'+v.id,'1.5.0');return [] as string[];}catch(e){return JSON.parse((e as Error).message).map((d:{code:string})=>d.code) as string[];}};
  const self=base();self.nodes![0]!.beside=[self.nodes![0]!.id];expect(codes(self)).toContain('VISUAL_FORM_RULE');
  const gone=base();gone.nodes![0]!.beside=['no-such-node'];expect(codes(gone)).toContain('VISUAL_FORM_RULE');
 });
 it('keeps components declared beside one another neighbours in their band',()=>{
  const {layout}=draw(portal());
  const cms=layout.boxes.find(b=>b.id==='cms')!,site=layout.boxes.find(b=>b.id==='site')!;
  expect(cms.node.beside).toEqual(['site']);
  const band=layout.boxes.filter(b=>b.band===site.band).sort((a,b)=>a.x-b.x).map(b=>b.id);
  expect(Math.abs(band.indexOf('cms')-band.indexOf('site'))).toBe(1);
  expect(layout.warnings).toEqual([]);
 });
 it('refuses other forms and bad widths with located diagnostics',()=>{
  const flow=createVisualDocument({id:'f',kind:'flow',form:'network',question:'q',nodes:[{id:'n',label:'N'}]},'test:f','1.5.0');
  const r=renderArchitectureSvg(flow);expect(r.ok).toBe(false);if(!r.ok)expect(r.diagnostics[0]).toMatchObject({code:'PRESENTATION_ARCHITECTURE_SCOPE',path:'/extensions/umf.visual/form'});
  const w=renderArchitectureSvg(portal(),{width:10});expect(w.ok).toBe(false);
  const invalid=portal();(invalid.extensions!['umf.visual'] as Visual).nodes![0]!.group='nowhere';expect(checkVisual(invalid).ok).toBe(false);
 });
 it('renders telemetry lakehouse cleanly with composite parts, bidirectional edges, forbidden links, and invariants/flows omissions',()=>{
  const r=draw(telemetry());
  wellFormed(r.svg);
  expectClean(r.layout,true);
  // Composite parts lie strictly inside their owning boxes
  for(const b of r.layout.boxes){
   for(const p of b.parts){
    expect(p.x).toBeGreaterThanOrEqual(b.x);expect(p.x+p.w).toBeLessThanOrEqual(b.x+b.w);
    expect(p.y).toBeGreaterThanOrEqual(b.y);expect(p.y+p.h).toBeLessThanOrEqual(b.y+b.h);
   }
  }
  const bi=r.layout.routes.find(x=>x.id==='processor--meta')!;expect(bi.bidirectional).toBe(true);
  const forb=r.layout.routes.find(x=>x.id==='no-direct-rpc')!;expect(forb.forbidden).toBe(true);
  expect(r.svg).toContain('data-bidirectional="true"');
  expect(r.svg).toContain('data-forbidden="true"');
  expect(r.svg).toContain('Forbidden / no direct link');
  expect(r.omissions.some(o=>o.sourcePath.endsWith('/invariants'))).toBe(true);
  expect(r.omissions.some(o=>o.sourcePath.endsWith('/flows'))).toBe(true);
 });
 it('renders AIQ Studio ecosystem and internals with foundation bar, implicit edges, planned links, CSS vars, and compact mode',()=>{
  const ecoFull=draw(aiqEco());wellFormed(ecoFull.svg);expectClean(ecoFull.layout,true);
  const eco=renderArchitectureSvg(aiqEco(),{compact:true,staticColors:false,transparentBackground:true,edgeLabels:'on-focus',showLegend:false});
  expect(eco.ok).toBe(true);if(!eco.ok)throw new Error();
  wellFormed(eco.svg);expectClean(eco.layout,false);
  for(const route of eco.layout.routes){
   if(!route.label)continue;
   expect(route.label.x-route.label.w/2,'pill '+route.label.text+' clipped left').toBeGreaterThanOrEqual(0);
   expect(route.label.x+route.label.w/2,'pill '+route.label.text+' clipped right').toBeLessThanOrEqual(eco.layout.width);
  }
  expect(eco.layout.implicitEdges).toHaveLength(8);
  expect(eco.layout.hasPlanned).toBe(true);
  expect(eco.layout.boxes.find(b=>b.id==='studio')?.parts).toHaveLength(2);
  expect(eco.layout.boxes.some(b=>b.id==='users')).toBe(true);
  expect(eco.layout.boxes.some(b=>b.id==='apps')).toBe(true);
  expect(eco.svg).toContain('var(--umf-arch-');
  expect(eco.svg).toContain('data-role="foundation"');
  expect(eco.svg).toContain('data-reveal="on-focus"');
  expect(eco.svg).toContain('data-edge="studio--batten"');
  expect(eco.svg).not.toContain('uxb-legend');
  const intl=draw(aiqInt());wellFormed(intl.svg);expectClean(intl.layout,true);
  expect(intl.layout.hasPlanned).toBe(true);
  expect(intl.svg).toContain('Planned / experimental link');
 });
 it('renders self-contained interactive HTML in both multi-view inline and standalone inspector/flow modes',()=>{
  const inline=renderArchitectureHtml([aiqEco(),aiqInt()],{mode:'inline'});
  expect(inline.ok).toBe(true);if(!inline.ok)throw new Error();
  expect(inline.views).toHaveLength(2);
  expect(inline.html).toContain('class="arch-inline"');
  expect(inline.html).toContain('data-view-tab="0"');
  expect(inline.html).toContain('data-view-tab="1"');
  expect(inline.html).toContain('id="arch-maturity"');
  expect(inline.html).toContain('id="arch-toggle-compact-canvas"');
  expect(inline.html).toContain('Compact canvas');
  expect(inline.html).toContain('target="_blank"');
  expect(inline.html).toContain('rel="noopener noreferrer"');
  expect(inline.html).toContain('https://example.com/arras');
  expect(inline.html).toContain('class="uxb-node-detail"');
  expect(inline.html).toContain('class="uxb-maturity"');
  expect(inline.html).not.toContain('arch-toggle-planned');
  expect(inline.html).not.toContain('<script src=');
  // The first view's menu lists only stages that view contains, with a live count of nodes, parts, and edges.
  expect(stageCount(inline.html,'ga')).toBe('2');
  expect(stageCount(inline.html,'public-preview')).toBe('1');
  expect(stageCount(inline.html,'beta')).toBe('2');
  expect(stageCount(inline.html,'private-preview')).toBe('1');
  expect(stageCount(inline.html,'open')).toBe('1');
  expect(stageCount(inline.html,'planned')).toBe('4');

  const standalone=renderArchitectureHtml(telemetry(),{mode:'standalone'});
  expect(standalone.ok).toBe(true);if(!standalone.ok)throw new Error();
  expect(standalone.views).toHaveLength(1);
  expect(standalone.html).toContain('class="arch-standalone"');
  expect(standalone.html).toContain('id="arch-inspector"');
  expect(standalone.html).toContain('id="arch-flows"');
  expect(standalone.html).toContain('id="arch-breadcrumbs"');
  expect(standalone.html).toContain('id="arch-toggle-internals"');
  expect(standalone.html).toContain('id="arch-title"');
  expect(standalone.html).toContain('PostgreSQL Only');
  expect(standalone.html).toContain('1. Event Ingestion');
  expect(standalone.html).toContain('https://example.com/telemetry/producers');
  expect(standalone.html).not.toContain('<script src=');
  expect(stageCount(standalone.html,'ga')).toBe('2');
  expect(stageCount(standalone.html,'public-preview')).toBe('1');
  expect(stageCount(standalone.html,'beta')).toBe('1');
  expect(stageCount(standalone.html,'private-preview')).toBe('1');
  expect(stageCount(standalone.html,'open')).toBe('2');
  expect(stageCount(standalone.html,'planned')).toBe('1');
 });
 it('marks drilldown nodes and titles the inline widget',()=>{
  const r=renderArchitectureHtml([aiqEco(),aiqInt()],{mode:'inline'});
  expect(r.ok).toBe(true);if(!r.ok)throw new Error();
  expect(r.html).toContain('class="uxb-drill"');
  expect(r.html).toContain('id="arch-title"');
  expect(r.html).toContain('id="arch-subtitle"');
  const alone=renderArchitectureHtml(aiqEco(),{mode:'inline'});
  expect(alone.ok).toBe(true);if(!alone.ok)throw new Error();
  expect(alone.html).not.toContain('class="uxb-drill"');
 });
 it('exposes theme, internals, and download controls and keeps theme classes to color variables',()=>{
  for(const mode of ['inline','standalone'] as const){
   const page=renderArchitectureHtml([aiqEco(),aiqInt()],{mode});
   expect(page.ok).toBe(true);if(!page.ok)throw new Error();
   const html=page.html;
   const again=renderArchitectureHtml([aiqEco(),aiqInt()],{mode});
   expect(again.ok).toBe(true);if(!again.ok)throw new Error();
   expect(html).toBe(again.html);
   const start=html.indexOf('<div class="arch-controls">');
   const main=html.indexOf('<div class="arch-main');
   const canvas=html.indexOf('<div class="arch-canvas-card"');
   const controls=html.slice(start,main>=0?main:canvas);
   expect(controls).toContain('id="arch-toggle-internals"');
   expect(controls).toContain('Internals');
   expect(controls).toContain('data-theme="light"');
   expect(controls).toContain('>Light</button>');
   expect(controls).toContain('data-theme="dark"');
   expect(controls).toContain('>Dark</button>');
   expect(controls).toContain('data-theme="system"');
   expect(controls).toContain('>System</button>');
   expect(controls).toContain('id="arch-download-svg"');
   expect(controls).toContain('Download SVG');
   expect(controls).toContain('id="arch-download-png"');
   expect(controls).toContain('Download PNG');
   expect(controls).toContain('class="arch-download"');
   const css=html.slice(html.indexOf('<style>'),html.indexOf('</style>'));
   for(const name of ['theme-light','theme-dark']){
    const block=new RegExp('body\\.'+name+'\\{([^}]*)\\}').exec(css);
    expect(block,name).not.toBeNull();
    const decls=block![1]!.split(';').map(s=>s.trim()).filter(Boolean);
    expect(decls.length).toBeGreaterThan(10);
    for(const decl of decls)expect(decl.startsWith('--arch-')||decl.startsWith('--umf-arch-'),decl).toBe(true);
    expect(block![1]).toContain('--arch-bg:');
    expect(block![1]).toContain('--arch-fg:');
    expect(block![1]).toContain('--umf-arch-bg:');
    expect(block![1]).toContain('--umf-arch-ink:');
    expect(block![1]).toContain('--umf-arch-azure-fill:');
    expect(block![1]).toContain('--umf-arch-forbidden-fill:');
   }
   const light=/body\.theme-light\{([^}]*)\}/.exec(css)![1]!;
   const dark=/body\.theme-dark\{([^}]*)\}/.exec(css)![1]!;
   expect(light).toContain('--arch-bg:#ffffff');
   expect(light).toContain('--umf-arch-azure-fill:#e3effa');
   expect(light).not.toContain('#0f1419');
   expect(dark).toContain('--arch-bg:#0f1419');
   expect(dark).toContain('--umf-arch-azure-fill:#13283d');
   expect(dark).not.toContain('#ffffff');
   expect(html).toMatch(/<body class="arch-(?:inline|standalone)">/);
   expect(html).toContain("classList.add('theme-light')");
   expect(html).toContain("classList.add('theme-dark')");
   expect(html).toContain("classList.toggle('theme-light'");
   expect(html).toContain("classList.toggle('theme-dark'");
   expect(html).not.toContain('<script src=');
  }
 });
 it('initializes view, flow, step, internals, planned, and theme from the query string and syncs them',()=>{
  const page=renderArchitectureHtml([aiqEco(),aiqInt()],{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  const html=page.html;
  expect(html).toContain('history.replaceState');
  expect(html).toContain("params.get('view')");
  expect(html).toContain("params.get('flow')");
  expect(html).toContain("params.get('step')");
  expect(html).toContain("params.get('internals')");
  expect(html).toContain("params.get('planned')");
  expect(html).toContain("params.get('theme')");
  expect(html).toContain('getComputedStyle(document.body)');
  expect(html).toContain("querySelectorAll('.uxb-part')");
  expect(html).toContain("querySelectorAll('.is-hidden-maturity,.uxb-group.is-collapsed')");
  expect(html).toContain('new XMLSerializer()');
  expect(html).toContain("createElement('canvas')");
  expect(html).toContain('const scale=2');
  expect(html).not.toContain('appendChild(canvas)');

  const shared='?view=aiq-studio-internals&flow=flow-agent-edit&step=step-edit-2&internals=0&planned=0&theme=dark';
  const opened=bootArchitecture(html,shared);
  expect(opened.body.className.split(/\s+/)).toContain('theme-dark');
  expect(opened.body.className.split(/\s+/)).not.toContain('theme-light');
  expect(opened.tabs[1]!.className).toContain('is-active');
  expect(opened.tabs[0]!.className).not.toContain('is-active');
  expect(opened.tabs[1]!.getAttribute('aria-selected')).toBe('true');
  expect(opened.views[1]!.className).toContain('is-active');
  expect(opened.internals.checked).toBe(false);
  expect(opened.replaced).toEqual([]);
  expect(opened.themes.find(b=>b.getAttribute('data-theme')==='dark')!.getAttribute('aria-pressed')).toBe('true');
  expect(opened.themes.find(b=>b.getAttribute('data-theme')==='system')!.className).not.toContain('is-active');
  expect(opened.flows.innerHTML).toContain('data-flow-pick="flow-agent-edit"');
  expect(opened.flows.innerHTML).toContain('arch-flow-btn is-active');
  expect(opened.flows.innerHTML).toContain('data-step-pick="step-edit-2"');
  expect(opened.flows.innerHTML).toContain('arch-step is-active');
  expect(opened.clear.hidden).toBe(false);
  expect(opened.replaced).toEqual([]);

  const fresh=bootArchitecture(html,'');
  expect(fresh.body.className).toBe('arch-standalone');
  expect(fresh.internals.checked).toBe(true);
  expect(fresh.views[0]!.className).toContain('is-active');
  expect(fresh.flows.innerHTML).not.toContain('arch-step is-active');
  const freshUrl=new URL(fresh.replaced.at(-1)!,'https://example.test');
  expect(freshUrl.searchParams.get('view')).toBe('aiq-studio-ecosystem');
  expect(freshUrl.searchParams.get('internals')).toBe('1');
  expect(freshUrl.searchParams.get('planned')).toBe('1');
  expect(freshUrl.searchParams.has('flow')).toBe(false);
  expect(freshUrl.searchParams.has('step')).toBe(false);
  expect(freshUrl.searchParams.has('theme')).toBe(false);

  const ignored=bootArchitecture(html,'?view=missing&flow=missing&step=missing&internals=9&planned=no&theme=sepia');
  expect(ignored.views[0]!.className).toContain('is-active');
  expect(ignored.body.className).toBe('arch-standalone');
  expect(ignored.internals.checked).toBe(true);
  expect(ignored.clear.hidden).toBe(true);
  const ignoredUrl=new URL(ignored.replaced.at(-1)!,'https://example.test');
  expect(ignoredUrl.searchParams.get('view')).toBe('aiq-studio-ecosystem');
  expect(ignoredUrl.searchParams.get('theme')).toBeNull();

  const byDoc=bootArchitecture(html,'?view=visual:aiq-studio-internals&theme=light',state=>{
   expect(state.views[1]!.className).toContain('is-active');
   expect(state.body.className.split(/\s+/)).toContain('theme-light');
   expect(state.body.className.split(/\s+/)).not.toContain('theme-dark');
   state.themes.find(b=>b.getAttribute('data-theme')==='dark')!.listeners.click!.forEach(fn=>fn());
   expect(state.body.className.split(/\s+/)).toContain('theme-dark');
   expect(state.location.search).toContain('theme=dark');
   expect(state.location.search).toContain('view=aiq-studio-internals');
   state.internals.listeners.change!.forEach(fn=>fn({target:{checked:false}}));
   expect(new URLSearchParams(state.location.search).get('internals')).toBe('0');
  });
  expect(byDoc.body.className.split(/\s+/)).toContain('theme-dark');
 });
 it('re-checks canvas width after final ordering so side-connected boxes with parts never clip the right edge',()=>{
  const doc=createVisualDocument({
   id:'side-parts-width',kind:'flow',form:'architecture',
   title:'Side-connected boxes with parts',question:'Do side-connected boxes fit after ordering?',
   groups:[{id:'z',label:'Workspace',role:'zone',tier:1}],
   nodes:[
    {id:'a',label:'Service Alpha',detail:'First component in band',group:'z',provider:'databricks',parts:[{label:'Sub A1',detail:'Primary handler'},{label:'Sub A2',detail:'Fallback handler'}]},
    {id:'b',label:'Service Beta',detail:'Second component in band',group:'z',provider:'azure',parts:[{label:'Sub B1',detail:'Read replica'},{label:'Sub B2',detail:'Write primary'}]},
    {id:'c',label:'Service Gamma',detail:'Third component in band',group:'z',provider:'custom',parts:[{label:'Sub C1',detail:'API server'},{label:'Sub C2',detail:'UI bundle'}]},
    {id:'d',label:'Service Delta',detail:'Fourth component in band',group:'z',provider:'postgres',parts:[{label:'Sub D1',detail:'Ingestion worker'},{label:'Sub D2',detail:'Export worker'}]}
   ],
   edges:[
    {id:'a--c',from:'a',to:'c',label:'long side edge label one'},
    {id:'c--b',from:'c',to:'b',label:'long side edge label two'},
    {id:'b--d',from:'b',to:'d',label:'long side edge label three'}
   ]
  },'test:side-parts-width','1.5.0');
  const res=draw(doc,1200);
  wellFormed(res.svg);
  expectClean(res.layout,false);
  for(const box of res.layout.boxes){
   expect(box.x+box.w,'box '+box.id+' clipped right').toBeLessThanOrEqual(res.layout.width);
  }
 });
 it('normalizes statusLabel and edge status into maturity and keeps an explicit stage',()=>{
  const v:Visual={
   id:'norm',kind:'flow',form:'architecture',question:'q',audience:'architect',
   groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:[
    {id:'a',label:'Arras',detail:'Ontology API',group:'z',provider:'custom',statusLabel:'Beta (0.x)',parts:[{id:'p',label:'Read',detail:'Weft',maturity:'public-preview'}]},
    {id:'b',label:'Truss',detail:'Graph store',group:'z',statusLabel:'Experimental (umf-truss)',maturity:'ga',links:[{label:'Repo',href:'https://example.com/repo',kind:'repo'}]}
   ],
   edges:[
    {id:'a--b',from:'a',to:'b',label:'roadmap',status:'decided'},
    {id:'b--a',from:'b',to:'a',label:'stable',status:'built',maturity:'open'}
   ]
  };
  const r=draw(createVisualDocument(v,'test:norm','1.6.0'));
  wellFormed(r.svg);
  expect(r.svg).toMatch(/data-id="a"[^>]*data-maturity="beta"/);
  expect(r.svg).toMatch(/data-id="b"[^>]*data-maturity="ga"/);
  expect(r.svg).toContain('data-maturity="public-preview"');
  expect(r.svg).toMatch(/data-id="a--b"[^>]*data-maturity="planned"/);
  expect(r.svg).toMatch(/data-id="b--a"[^>]*data-maturity="open"/);
  expect(r.svg).toContain('class="uxb-node-detail"');
  expect(r.svg).toContain('>GA<');
  expect(r.omissions.some(o=>o.sourcePath.endsWith('/nodes/1/links'))).toBe(true);
 });
 it('reads a statusLabel only when it names a stage outright',()=>{
  for(const statusLabel of ['Planned GA','GA planned Q3','Targeting GA','No GA','Awaiting GA','Not yet in GA','Pre-GA','GA (planned)','GA (pre-release)','GA (not-yet)','Not planned','Open issue','Peer library'])expect(resolveArchitectureMaturity({statusLabel}),statusLabel).toBeUndefined();
  for(const [statusLabel,stage] of [['GA','ga'],['Generally available','ga'],['GA (2.1)','ga'],['Beta (0.x)','beta'],['Alpha (0.1.0a3)',undefined],['Experimental (umf-truss)','planned'],['Private preview','private-preview'],['Open','open']] as const)expect(resolveArchitectureMaturity({statusLabel}),statusLabel).toBe(stage as never);
  for(const status of ['decided','placeholder','unknown'])expect(resolveArchitectureMaturity({status,statusLabel:'GA planned Q3',role:'edge'})).toBe('planned');
 });
 it('links only the addresses the schema allows and reports the rest',()=>{
  for(const href of ['https://example.com/a','HTTP://example.com','mailto:a@example.com','docs/adr.md','./a.md','../a.md','/docs/a','#part','?q=1'])expect(architectureLinkTarget(href),href).toBe(href);
  for(const href of ['//host/x','/\\host','\\\\host','\\/host','javascript:alert(1)','JavaScript:alert(1)','data:text/html,x','file:///etc/passwd','ftp://host','/\t/host','  '])expect(architectureLinkTarget(href),href).toBeUndefined();
  const doc=createVisualDocument({
   id:'links',kind:'flow',form:'architecture',question:'q',
   groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:[{id:'a',label:'A',group:'z',maturity:'ga',parts:[{id:'p',label:'P',maturity:'beta'}],links:[{label:'Rel',href:'docs/adr.md'},{label:'Host',href:'//host/x'}]},{id:'b',label:'B',group:'z'}],
   edges:[{id:'e',from:'a',to:'b',maturity:'planned'}]
  },'test:links','1.6.0');
  const svg=draw(doc),paths=svg.omissions.map(o=>o.sourcePath.replace('/extensions/umf.visual',''));
  expect(paths).toContain('/nodes/0/parts/0/maturity');
  expect(paths).toContain('/edges/0/maturity');
  const page=renderArchitectureHtml(doc);
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  const reported=page.views[0]!.omissions.map(o=>o.sourcePath.replace('/extensions/umf.visual',''));
  for(const path of ['/nodes/0/links/1/href','/nodes/0/maturity','/nodes/0/parts/0/maturity','/edges/0/maturity'])expect(reported).toContain(path);
  expect(reported).not.toContain('/nodes/0/links/0/href');
  expect(reported).not.toContain('/nodes/0/links');
  expect(page.html).toContain('"href":"docs/adr.md"');
  expect(page.html).not.toContain('//host/x');
  expect(page.html).toContain('Maturity stages are not drawn in this PowerPoint.');
 });
 it('keeps node names clear of the maturity chip',()=>{
  const docs=['aiq-studio-internals','aiq-studio-ecosystem','telemetry-lakehouse'].map(name=>JSON.parse(readFileSync(`fixtures/visual/architecture/${name}.json`,'utf8')) as Document);
  const long=createVisualDocument({
   id:'chips',kind:'flow',form:'architecture',question:'q',
   groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:['Notification Hub','Telemetry Collector','Realtime Rooms','Event Stream Processor','Metadata Database','Query Router'].map((label,i)=>({id:'n'+i,label,group:'z',maturity:'private-preview' as const,...(i%2?{parts:[{label:'Part'}]}:{})}))
  },'test:chips','1.6.0');
  let checked=0;
  for(const doc of [...docs,long])for(const compact of [true,false])for(const width of [640,960,1280]){
   const r=renderArchitectureSvg(doc,{width,compact});
   expect(r.ok).toBe(true);if(!r.ok)throw new Error();
   for(const node of r.svg.split('<g class="uxb-node"').slice(1)){
    const chip=/<g class="uxb-maturity"[^>]*><rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/.exec(node);
    if(!chip)continue;
    const name=/<text x="[\d.]+" y="([\d.]+)" text-anchor="middle" style="[^"]*font-size:([\d.]+)px;font-weight:600/.exec(node)!;
    // cap height is under 0.8 of the font size, measured up from the baseline
    expect(Number(name[1])-0.8*Number(name[2])).toBeGreaterThanOrEqual(Number(chip[1])+Number(chip[2]));
    checked++;
   }
  }
  expect(checked).toBeGreaterThan(100);
 }, 30_000);
 it('hides an edge that ends on a part whose stage is filtered out',async()=>{
  const v:Visual={id:'part-filter',kind:'flow',form:'architecture',question:'q',groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:[{id:'a',label:'A',group:'z'},{id:'b',label:'B',group:'z',maturity:'ga',parts:[{id:'p',label:'Preview part',maturity:'beta'}]}],
   edges:[{id:'e',from:'a',to:'b#p',label:'calls'}]};
  const page=renderArchitectureHtml(createVisualDocument(v,'test:part-filter','1.6.0'),{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await browser.newPage();
   await tab.setContent(page.html,{waitUntil:'load'});
   const edge=tab.locator('.uxb-edge[data-id="e"]');
   expect(await edge.isVisible()).toBe(true);
   await tab.locator('#arch-maturity > summary').click();
   await tab.locator('#arch-maturity-panel input[data-maturity-stage="beta"]').uncheck();
   expect(await edge.isVisible()).toBe(false);
  }finally{await browser.close();}
 },30000);
 it('keeps a parent zone while a sub-zone still has a visible component',async()=>{
  const v:Visual={id:'nested-filter',kind:'flow',form:'architecture',question:'q',
   groups:[{id:'lz',label:'Landing',role:'zone',tier:1},{id:'hub',label:'Hub',role:'zone',parent:'lz'},{id:'spoke',label:'Spoke',role:'zone',parent:'lz'}],
   nodes:[{id:'a',label:'A',group:'hub',maturity:'ga'},{id:'b',label:'B',group:'spoke',maturity:'beta'}]};
  const page=renderArchitectureHtml(createVisualDocument(v,'test:nested-filter','1.6.0'),{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await browser.newPage({viewport:{width:1400,height:900},acceptDownloads:true});
   await tab.setContent(page.html,{waitUntil:'load'});
   await tab.locator('#arch-maturity > summary').click();
   const collapsed=()=>tab.locator('.uxb-group.is-collapsed').evaluateAll(els=>els.map(el=>el.getAttribute('data-id')).sort());
   const slide=async()=>{
    await tab.locator('.arch-download > summary').click();
    const [download]=await Promise.all([tab.waitForEvent('download'),tab.locator('#arch-download-pptx').click()]);
    return partText(inspectZip(new Uint8Array(readFileSync(await download.path()))),'ppt/slides/slide1.xml');
   };
   await tab.locator('#arch-maturity-panel input[data-maturity-stage="ga"]').uncheck();
   expect(await collapsed()).toEqual(['hub']);
   const partial=await slide();
   expect(partial).toContain('name="zone:lz"');
   expect(partial).toContain('name="zone:spoke"');
   expect(partial).not.toContain('name="zone:hub"');
   if(!await tab.locator('#arch-maturity-panel').isVisible())await tab.locator('#arch-maturity > summary').click();
   await tab.locator('#arch-maturity-panel input[data-maturity-stage="beta"]').uncheck();
   expect(await collapsed()).toEqual(['hub','lz','spoke']);
  }finally{
   await browser.close();
  }
 },45_000);
 it('filters maturity stages, opens source links, and compacts the canvas',async()=>{
  const ready=createVisualDocument({
   id:'maturity-links',kind:'flow',form:'architecture',title:'Maturity filter',question:'Which components are ready?',audience:'security',
   groups:[{id:'live',label:'Live',role:'zone',tier:1},{id:'next',label:'Next',role:'zone',tier:2}],
   nodes:[
    {id:'api',label:'Public API',detail:'Request router and auth',group:'live',provider:'rust',maturity:'ga',parts:[{id:'auth',label:'Auth',detail:'OIDC',maturity:'beta'}],links:[{label:'API contract',href:'https://example.com/api',kind:'doc'},{label:'Bad',href:'javascript:alert(1)',kind:'doc'}]},
    {id:'draft',label:'Draft gateway',detail:'Not shipped',summary:'Unshipped summary',group:'next',provider:'custom',maturity:'planned',links:[{label:'Gateway ADR',href:'https://example.com/adr/gateway',kind:'adr'}]}
   ],
   edges:[{id:'api--draft',from:'api',to:'draft',label:'future hop',maturity:'planned',links:[{label:'Evidence log',href:'https://example.com/evidence/hop',kind:'evidence'}]}]
  },'test:maturity','1.6.0');
  const openOnly=createVisualDocument({
   id:'open-only',kind:'flow',form:'architecture',title:'Open only',question:'What is open?',audience:'architect',
   groups:[{id:'z',label:'Shared',role:'zone',tier:1}],
   nodes:[{id:'lib',label:'Open library',detail:'Published sources',group:'z',provider:'rust',maturity:'open'}]
  },'test:open','1.6.0');
  const pageHtml=renderArchitectureHtml([ready,openOnly],{mode:'standalone'});
  expect(pageHtml.ok).toBe(true);if(!pageHtml.ok)throw new Error();
  const browser=await chromium.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1400,height:900}});
   await page.setContent(pageHtml.html,{waitUntil:'load'});
   await page.locator('#arch-maturity > summary').click();
   const panel=page.locator('#arch-maturity-panel');
   const panelText=async()=>await panel.innerText();
   expect(await panelText()).toContain('GA');
   expect(await panelText()).toContain('Beta');
   expect(await panelText()).toContain('Planned');
   expect(await panelText()).not.toContain('Public preview');
   expect(stageCount(await panel.innerHTML(),'ga')).toBe('1');
   expect(stageCount(await panel.innerHTML(),'beta')).toBe('1');
   expect(stageCount(await panel.innerHTML(),'planned')).toBe('2');
   await page.locator('.uxb-node[data-id="api"]').click();
   const contract=page.locator('#arch-inspector a.arch-link',{hasText:'API contract'});
   expect(await contract.getAttribute('href')).toBe('https://example.com/api');
   expect(await contract.getAttribute('target')).toBe('_blank');
   expect(await contract.getAttribute('rel')).toBe('noopener noreferrer');
   const evidence=page.locator('#arch-inspector a.arch-link',{hasText:'Evidence log'});
   expect(await evidence.getAttribute('target')).toBe('_blank');
   expect(await evidence.getAttribute('rel')).toBe('noopener noreferrer');
   expect(await page.locator('#arch-inspector a',{hasText:'Bad'}).count()).toBe(0);
   expect(await page.locator('#arch-inspector .arch-chip',{hasText:'Bad (not linked)'}).count()).toBe(1);
   await page.locator('#arch-toggle-compact-canvas').check();
   expect(await page.locator('.uxb-node[data-id="api"] .uxb-node-detail').first().isHidden()).toBe(true);
   expect(await page.locator('.uxb-node[data-id="api"] .uxb-maturity').isVisible()).toBe(true);
   expect(await page.locator('.uxb-node[data-id="api"]').textContent()).toContain('Public API');
   expect(await page.locator('.uxb-part[data-id="auth"]').textContent()).toContain('OIDC');
   expect(await page.locator('#arch-inspector').innerText()).toContain('Request router and auth');
   await page.locator('[data-maturity-stage="planned"]').uncheck();
   expect(await page.locator('.uxb-node[data-id="draft"]').isHidden()).toBe(true);
   expect(await page.locator('.uxb-edge[data-id="api--draft"]').isHidden()).toBe(true);
   expect(await page.locator('.uxb-group[data-id="next"]').isHidden()).toBe(true);
   expect(await page.locator('.uxb-node[data-id="api"]').isVisible()).toBe(true);
   expect(await page.locator('#arch-inspector a',{hasText:'Evidence log'}).count()).toBe(0);
   expect(await contract.isVisible()).toBe(true);
   await page.locator('[data-maturity-stage="beta"]').uncheck();
   expect(await page.locator('.uxb-part[data-id="auth"]').isHidden()).toBe(true);
   expect(await page.locator('.uxb-node[data-id="api"]').isVisible()).toBe(true);
   await page.locator('[data-view-tab="1"]').click();
   expect(await panel.innerText()).toContain('Open');
   expect(await panel.innerText()).not.toContain('GA');
   expect(stageCount(await panel.innerHTML(),'open')).toBe('1');
   const inline=renderArchitectureHtml(ready,{mode:'inline'});
   expect(inline.ok).toBe(true);if(!inline.ok)throw new Error();
   await page.setContent(inline.html,{waitUntil:'load'});
   await page.locator('.uxb-node[data-id="api"]').click();
   const stripLink=page.locator('#arch-detail-text a.arch-link',{hasText:'API contract'});
   expect(await stripLink.getAttribute('href')).toBe('https://example.com/api');
   expect(await stripLink.getAttribute('target')).toBe('_blank');
   expect(await stripLink.getAttribute('rel')).toBe('noopener noreferrer');
   // Filter state travels on a share link and applies to the SVG download.
   await page.route('https://arch.test/**',route=>route.fulfill({contentType:'text/html',body:pageHtml.html}));
   await page.goto('https://arch.test/page.html?planned=0&hide=beta&details=0');
   expect(await page.locator('.uxb-node[data-id="draft"]').isHidden()).toBe(true);
   expect(await page.locator('.uxb-part[data-id="auth"]').isHidden()).toBe(true);
   expect(await page.locator('#arch-toggle-compact-canvas').isChecked()).toBe(true);
   await page.locator('#arch-download > summary').click();
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#arch-download-svg').click()]);
   const exported=readFileSync(await download.path(),'utf8');
   expect(exported).toContain('Public API');
   for(const gone of ['Draft gateway','OIDC','Request router'])expect(exported).not.toContain(gone);
   await page.locator('#arch-download > summary').click();
   const [deck]=await Promise.all([page.waitForEvent('download'),page.locator('#arch-download-pptx').click()]);
   const slides=readFileSync(await deck.path()).toString('latin1');
   expect(slides).toContain('name="node:api"');
   expect(slides).not.toContain('name="node:draft"');
   expect(slides).not.toContain('name="zone:next"');
   expect(slides).not.toContain('name="part:auth"');
   expect(slides).toContain('Maturity stages are not drawn in this PowerPoint.');
   expect(slides).not.toContain('Unshipped summary');
  }finally{
   await browser.close();
  }
 },45_000);
 it('warns when a part anchor cannot be shown, between neighbours and over stacked parts',()=>{
  const twin=(id:string)=>({id,label:id.toUpperCase(),group:'z',parts:[{id:id+'1',label:'One',items:['x']},{id:id+'2',label:'Two',items:['y']}]});
  const side:Visual={id:'side',kind:'flow',form:'architecture',question:'Which part?',groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:[twin('a'),twin('b')],edges:[{id:'first',from:'a#a1',to:'b#b1'},{id:'second',from:'a#a2',to:'b#b2'}]};
  const beside=draw(createVisualDocument(side,'test:side','1.6.0')).layout.warnings.filter(w=>w.includes('anchor'));
  expect(beside.sort()).toEqual(['Line "first" cannot show its anchor on part "a1" of "a"','Line "second" cannot show its anchor on part "b2" of "b"']);
  const stacked:Visual={id:'stacked',kind:'flow',form:'architecture',question:'Which part?',
   groups:[{id:'top',label:'Top',role:'zone',tier:1},{id:'low',label:'Low',role:'zone',tier:2}],
   nodes:[{id:'c',label:'C',group:'top'},{id:'a',label:'A',group:'low',parts:[{id:'p1',label:'First'},{id:'p2',label:'Second'},{id:'p3',label:'Third'}]}],
   edges:[{id:'one',from:'c',to:'a#p1'},{id:'three',from:'c',to:'a#p3'}]};
  const result=draw(createVisualDocument(stacked,'test:stacked','1.6.0'),640);
  const a=result.layout.boxes.find(b=>b.id==='a')!;
  expect(a.parts[0]!.x).toBe(a.parts[2]!.x);
  expect(result.layout.warnings.filter(w=>w.includes('anchor'))).toEqual(['Line "one" cannot show its anchor on part "p1" of "a"','Line "three" cannot show its anchor on part "p3" of "a"']);
  expect(result.approximations.map(a=>a.representation)).toEqual(expect.arrayContaining(result.layout.warnings));
 });
 it('draws nested cloud zones in authored order and anchors a wire to a part',()=>{
  const node=(id:string,label:string,group:string,provider:string,extra:Record<string,unknown>={})=>({id,label,group,provider,...extra});
  const groups=[
   {id:'edge',label:'Edge',role:'zone' as const,tier:1},
   {id:'lz',label:'Landing zone',role:'zone' as const,tier:2,order:'preserve' as const},
   {id:'hub',label:'Hub',role:'zone' as const,parent:'lz'},
   {id:'spoke',label:'Spoke',role:'zone' as const,parent:'lz',order:'preserve' as const},
   {id:'ws',label:'Workspace',role:'zone' as const,tier:3,order:'preserve' as const},
   {id:'serverless',label:'Serverless',role:'zone' as const,parent:'ws'},
   {id:'classic',label:'Classic',role:'zone' as const,parent:'ws',order:'preserve' as const},
   {id:'out',label:'Consumers',role:'zone' as const,tier:4}
  ];
  const nodes=[
   node('users','Users','edge','user',{role:'actor'}),
   node('entra','Entra ID','edge','azure'),
   node('firewall','Firewall','hub','azure'),
   node('dns','DNS','hub','azure'),
   node('web','Web','spoke','azure'),
   node('app','App','spoke','azure'),
   node('data','Data','spoke','azure'),
   node('wh','Warehouse','serverless','databricks',{parts:[{id:'hot',label:'Hot cache',items:['Recent']},{id:'cold',label:'Archive',items:['History']}]}),
   node('bronze','Bronze','classic','databricks'),
   node('silver','Silver','classic','databricks'),
   node('gold','Gold','classic','databricks'),
   node('bi','BI','out','custom'),
   node('apps','Apps','out','custom')
  ];
  const link=(from:string,to:string,label:string)=>({id:from.split('#')[0]+'--'+to.split('#')[0],from,to,label});
  const edges=[
   link('users','entra','Sign-in'),link('entra','firewall','Identity'),link('firewall','web','Ingress'),link('firewall','data','Private'),
   link('web','app','Call'),link('app','data','Read'),link('data','bronze','Ingest'),link('bronze','silver','Refine'),link('silver','gold','Promote'),
   link('gold','wh#hot','Curate'),link('wh','bi','Query'),link('gold','apps','Serve')
  ];
  const v:Visual={id:'landing-zone',kind:'flow',form:'architecture',question:'How does a landing zone feed a medallion workspace?',groups,nodes,edges};
  const r=draw(createVisualDocument(v,'test:landing-zone','1.6.0'));
  wellFormed(r.svg);expectClean(r.layout,true);
  const order=(zone:string)=>r.layout.boxes.filter(b=>b.zone===zone).sort((a,b)=>a.x-b.x).map(b=>b.id);
  expect(order('spoke')).toEqual(['web','app','data']);
  expect(order('classic')).toEqual(['bronze','silver','gold']);
  const zone=(id:string)=>r.layout.zones.find(z=>z.id===id)!;
  expect(zone('hub').parent).toBe('lz');expect(zone('spoke').parent).toBe('lz');
  expect(zone('serverless').parent).toBe('ws');expect(zone('classic').parent).toBe('ws');
  expect(zone('hub').x+zone('hub').w).toBeLessThan(zone('spoke').x);
  expect(zone('serverless').x+zone('serverless').w).toBeLessThan(zone('classic').x);
  expect(zone('spoke').y).toBeGreaterThanOrEqual(zone('lz').y+8);
  expect(zone('classic').y).toBeGreaterThanOrEqual(zone('ws').y+8);
  const route=r.layout.routes.find(x=>x.id==='gold--wh')!;
  expect(route.toPart).toBe('hot');expect(route.kind).toBe('over');
  const wh=r.layout.boxes.find(b=>b.id==='wh')!,hot=wh.parts.find(p=>p.id==='hot')!,cold=wh.parts.find(p=>p.id==='cold')!;
  const end=route.points.at(-1)!;
  expect(end[1]).toBe(wh.y);
  expect(end[0]).toBeGreaterThanOrEqual(hot.x);expect(end[0]).toBeLessThanOrEqual(hot.x+hot.w);
  expect(cold.x).toBeGreaterThan(hot.x+hot.w);
  expect(end[0]).toBeLessThan(cold.x);
  expect(r.svg).toContain('data-parent="lz"');
  expect(r.svg).toContain('data-to-part="hot"');
  expect(r.svg).toContain('stroke-opacity:0.85');
  expect(r.layout.warnings).toEqual([]);
  const page=renderArchitectureHtml(createVisualDocument(v,'test:landing-zone','1.6.0'),{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  expect(page.html).toContain('"parent":"lz"');
 });
});

describe('architecture PPTX download',()=>{
 const embeddedViews=(html:string)=>{
  const marker='window.__UMF_ARCH_VIEWS__=';
  const at=html.indexOf(marker);
  expect(at).toBeGreaterThan(0);
  const start=at+marker.length;
  const end=html.indexOf(';\n',start);
  return JSON.parse(html.slice(start,end)) as {title:string;takeaway?:string;omissions:string[];pptx:Omit<ArchitecturePptxModel,'theme'>}[];
 };
 const shape=(xml:string,name:string)=>{
  const at=xml.indexOf('name="'+name+'"');
  expect(at,name).toBeGreaterThan(0);
  return xml.slice(Math.max(0,at-80),xml.indexOf('</p:sp>',at)+7);
 };
 it('writes the active view as a stored pptx with a shape for every visible zone and node',()=>{
  const page=renderArchitectureHtml(telemetry(),{mode:'standalone'});
  expect(page.ok).toBe(true);if(!page.ok)throw new Error(JSON.stringify(page.diagnostics));
  expect(page.html).toContain('>Download PPTX</button>');
  expect(page.html).toContain('id="arch-download-pptx"');
  expect(page.html).not.toContain('<script src=');
  expect(page.html.match(/<\/script>/gi)?.length).toBe(2);
const embedded=buildArchitecturePptx.toString();
  expect(page.html).toContain(embedded);
  expect(embedded.toLowerCase()).not.toContain('</script');
  const view=embeddedViews(page.html)[0]!;
  const model:ArchitecturePptxModel={...view.pptx,theme:'light'};
  const bytes=buildArchitecturePptx(model);
  const revived=new Function('return ('+embedded+');')() as typeof buildArchitecturePptx;
  expect(revived(model)).toEqual(bytes);
  expect(buildArchitecturePptx(model)).toEqual(bytes);
  const parts=inspectZip(bytes);
  expect(parts.has('ppt/slides/slide1.xml')).toBe(true);
  const slide=partText(parts,'ppt/slides/slide1.xml');
  wellFormed(slide);
  const drawn=draw(telemetry());
  for(const zone of drawn.layout.zones)expect(slide).toContain('name="zone:'+zone.id+'"');
  for(const box of drawn.layout.boxes)expect(slide).toContain('name="node:'+box.id+'"');
  expect(slide).toContain('Event Telemetry Lakehouse Architecture');
  expect(slide).toContain('Collectors write immutable raw event batches');
  const gate=shape(slide,'node:quota-gate');
  expect(gate).toContain('A3411D');
  expect(gate).toContain('FBEBE4');
  expect(gate).toContain('prstDash val="dash"');
  const meta=shape(slide,'node:meta-db');
  expect(meta).toContain('336791');
  expect(meta).toContain('E3EDF6');
  expect(slide).toContain('name="part:part-schema-reg"');
  expect(slide).toContain('Deduplicate &amp; rollup');
  const forbidden=slide.slice(slide.indexOf('name="edge:no-direct-rpc:'));
  expect(forbidden.slice(0,1500)).toContain('C62828');
  expect(forbidden.slice(0,1500)).toContain('prstDash val="dash"');
  expect(slide).toContain('Forbidden / no direct link');
  expect(slide).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/>');
  const notes=partText(parts,'ppt/notesSlides/notesSlide1.xml');
  wellFormed(notes);
  expect(notes).toContain('Rejects malformed payloads or over-quota bursts');
  expect(notes).toContain('Omissions');
  const darkSlide=partText(inspectZip(buildArchitecturePptx({...model,theme:'dark'})),'ppt/slides/slide1.xml');
  expect(shape(darkSlide,'node:quota-gate')).toContain('FB923C');
  expect(darkSlide).not.toContain('A3411D');
  expect(darkSlide).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="161B22"/>');
  for(const zone of drawn.layout.zones)expect(darkSlide).toContain('name="zone:'+zone.id+'"');
  for(const box of drawn.layout.boxes)expect(darkSlide).toContain('name="node:'+box.id+'"');

  const portalPage=renderArchitectureHtml(portal(),{mode:'standalone'});
  expect(portalPage.ok).toBe(true);if(!portalPage.ok)throw new Error();
  const portalModel:ArchitecturePptxModel={...embeddedViews(portalPage.html)[0]!.pptx,theme:'light'};
  const portalPack=inspectZip(buildArchitecturePptx(portalModel));
  const portalNotes=partText(portalPack,'ppt/notesSlides/notesSlide1.xml');
  expect(portalNotes).toContain('Backup schedules and non-production environments are documented separately.');
  expect(partText(portalPack,'ppt/slides/slide1.xml')).toContain('Commerce Portal Components and Connections');

  const inline=renderArchitectureHtml(telemetry(),{mode:'inline'});
  expect(inline.ok).toBe(true);if(!inline.ok)throw new Error();
  const inlineSlide=partText(inspectZip(buildArchitecturePptx({...embeddedViews(inline.html)[0]!.pptx,theme:'light'})),'ppt/slides/slide1.xml');
  expect(inlineSlide).not.toContain('Forbidden / no direct link');
  expect(draw(telemetry()).layout.boxes.length).toBe(embeddedViews(inline.html)[0]!.pptx.boxes.length);
 });
});
interface ArchBootEl{
 className:string;hidden:boolean;checked:boolean;innerHTML:string;
 listeners:Record<string,((...args:unknown[])=>void)[]>;
 getAttribute(name:string):string|null;
}
interface ArchBoot{
 body:ArchBootEl;views:ArchBootEl[];tabs:ArchBootEl[];themes:ArchBootEl[];
 internals:ArchBootEl;clear:ArchBootEl;flows:ArchBootEl;
 replaced:string[];location:{search:string;pathname:string;hash:string};
}
/** Run the generated page scripts against a small DOM and return the settled share state. */
function bootArchitecture(html:string,search:string,interact?:(state:ArchBoot)=>void):ArchBoot{
 const listeners=(el:Record<string,unknown>)=>{const host=el as {listeners?:Record<string,((...args:unknown[])=>void)[]>};host.listeners??={};return host.listeners;};
 class ClassList{
  owner:{className:string};
  constructor(owner:{className:string}){this.owner=owner;}
  tokens(){return new Set((this.owner.className||'').split(/\s+/).filter(Boolean));}
  write(set:Set<string>){this.owner.className=[...set].join(' ');}
  toggle(name:string,force?:boolean){const set=this.tokens();const on=force===undefined?!set.has(name):force;if(on)set.add(name);else set.delete(name);this.write(set);return on;}
  add(...names:string[]){const set=this.tokens();for(const name of names)set.add(name);this.write(set);}
  remove(...names:string[]){const set=this.tokens();for(const name of names)set.delete(name);this.write(set);}
  contains(name:string){return this.tokens().has(name);}
 }
 function makeEl(partial:{id?:string;className?:string;checked?:boolean;attributes?:Record<string,string>;parentElement?:unknown;query?:(sel:string)=>unknown}){
  const el={
   id:partial.id||'',className:partial.className||'',hidden:false,checked:partial.checked??false,innerHTML:'',textContent:'',open:false,
   attributes:{...(partial.attributes||{})},parentElement:partial.parentElement||null,children:[] as unknown[],
   setAttribute(k:string,v:string){this.attributes[k]=String(v);},
   getAttribute(k:string){return Object.prototype.hasOwnProperty.call(this.attributes,k)?this.attributes[k]??null:null;},
   addEventListener(type:string,fn:(...args:unknown[])=>void){const map=listeners(this);map[type]??=[];map[type].push(fn);},
   querySelector(sel:string){return partial.query?partial.query(sel):null;},
   querySelectorAll(){return [];},
   closest(sel:string){return sel==='label'?this.parentElement:null;},
   appendChild(child:unknown){this.children.push(child);return child;},
   remove(){},click(){},
   classList:undefined as unknown as ClassList
  };
  el.classList=new ClassList(el);
  listeners(el);
  return el as unknown as ArchBootEl;
 }
 const viewCount=(html.match(/data-view-index="/g)||[]).length;
 const views=Array.from({length:viewCount},(_,i)=>makeEl({className:i===0?'arch-view is-active':'arch-view',query:sel=>sel==='svg'?{querySelectorAll:()=>[]}:null}));
 const tabs=Array.from({length:(html.match(/data-view-tab="/g)||[]).length},(_,i)=>makeEl({className:'arch-tab'+(i===0?' is-active':''),attributes:{'data-view-tab':String(i),'aria-selected':i===0?'true':'false'}}));
 const themes=['light','dark','system'].map(mode=>makeEl({className:'arch-btn'+(mode==='system'?' is-active':''),attributes:{'data-theme':mode,'aria-pressed':mode==='system'?'true':'false'}}));
 const internals=makeEl({id:'arch-toggle-internals',checked:true});
 const clear=makeEl({id:'arch-clear'});
 const inspector=makeEl({id:'arch-inspector'});
 const flows=makeEl({id:'arch-flows'});
 const invariants=makeEl({id:'arch-invariants'});
 const body=makeEl({className:html.includes('class="arch-inline"')?'arch-inline':'arch-standalone'});
 const byId:Record<string,ReturnType<typeof makeEl>>={
  'arch-toggle-internals':internals,'arch-clear':clear,'arch-inspector':inspector,'arch-flows':flows,'arch-invariants':invariants
 };
 const previous={document:globalThis.document,location:globalThis.location,history:globalThis.history,window:globalThis.window};
 const replaced:string[]=[];
 const location={search,pathname:'/architecture.html',hash:''};
 try{
  globalThis.window=globalThis as unknown as Window & typeof globalThis;
  globalThis.document={
   body,
   getElementById:(id:string)=>byId[id]??null,
   querySelectorAll:(sel:string)=>{
    if(sel==='.arch-view')return views;
    if(sel==='[data-view-tab]')return tabs;
    if(sel==='[data-theme]')return themes;
    return [];
   },
   addEventListener(){}
  } as unknown as typeof globalThis.document;
  globalThis.location=location as unknown as Location;
  globalThis.history={replaceState(_s:unknown,_t:unknown,url?:string|URL|null){
   const text=String(url??'');
   replaced.push(text);
   const hashAt=text.indexOf('#');
   const hash=hashAt>=0?text.slice(hashAt):'';
   const q=text.indexOf('?');
   location.search=q>=0?text.slice(q,hashAt>=0?hashAt:undefined):'';
   location.hash=hash;
  }} as unknown as History;
  for(const source of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(source[1]!)();
  const state:ArchBoot={body,views,tabs,themes,internals,clear,flows,replaced,location};
  interact?.(state);
  return state;
 }finally{
  globalThis.document=previous.document;
  globalThis.location=previous.location;
  globalThis.history=previous.history;
  globalThis.window=previous.window;
 }
}


const stageCount=(html:string,stage:string)=>new RegExp(`data-maturity-stage="${stage}"[^>]*>[\\s\\S]*?<span class="arch-count">(\\d+)</span>`).exec(html)?.[1];
