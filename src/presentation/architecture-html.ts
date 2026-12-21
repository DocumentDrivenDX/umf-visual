// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Self-contained interactive HTML renderer for one or more `flow`/`architecture` documents (`umf.visual` 1.5.0 through 1.8.0).
 * Pure browser-compatible TypeScript with zero external dependencies, CDN links, or native runtimes:
 * builds directly on `renderArchitectureSvg` and its semantic `data-*` DOM contract.
 * The page deep-links the open view, walkthrough step, internals, planned edges, and theme through the
 * query string, and can download the active view as SVG or PNG.
 */
import type {Document} from '@umf/core';
import {getVisual,type Visual,type VisualFeedback,type VisualEdge,type VisualNode} from '../extensions/visual';
import type {PresentationApproximation,PresentationDiagnostic,PresentationElement,PresentationOmission} from './compile';
import {renderArchitectureSvg,type ArchitectureSvgOptions} from './architecture-svg';
import {FEEDBACK_LABEL,type ArchLayout} from './architecture-layout';
import {architecturePptxPayload,buildArchitecturePptx,type ArchitecturePptxPayload} from './architecture-pptx';
import {ARCHITECTURE_MATURITY,MATURITY_MENU_LABEL,resolveArchitectureMaturity,architectureLinkTarget,type ArchitectureMaturity} from './architecture-maturity';

export interface ArchitectureHtmlOptions {
 /** `'standalone'` (default): full page with header invariant pills, a drawing as wide as the window allows, an inspector beside it (below it in a narrow window), and flow switcher. `'inline'`: flush compact widget with top bar and bottom detail strip. */
 mode?:'inline'|'standalone';
 /** Nominal SVG canvas width (640..4000). Defaults to 920 in inline/compact mode, 1500 in standalone mode. */
 width?:number;
 /** Compact box/font scale. Defaults to `true` in inline mode, `false` in standalone mode. */
 compact?:boolean;
 /** Show edge pills always or reveal them on node hover/click. Defaults to `'on-focus'` in inline mode, `'always'` in standalone mode. */
 edgeLabels?:'always'|'on-focus';
 /** Draw the SVG title inside the canvas. Default false (HTML header carries it). */
 showTitle?:boolean;
 /** Override the document `<title>`. */
 title?:string;
}
export interface ArchitectureHtmlViewSummary {
 id:string;title:string;width:number;height:number;
 elementMap:PresentationElement[];omissions:PresentationOmission[];approximations:PresentationApproximation[];
}
export type ArchitectureHtmlResult=
 |{ok:true;profileId:'umf.visual.presentation/1';html:string;views:ArchitectureHtmlViewSummary[]}
 |{ok:false;diagnostics:PresentationDiagnostic[]};

const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const scriptJson=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');

/** `href` is absent when the authored address may not be linked. */
interface RuntimeLink {label:string;href?:string;kind?:string}
interface RuntimePart {id?:string;label:string;maturity?:ArchitectureMaturity}
interface RuntimeNode {
 id:string;label:string;detail?:string;role?:string;provider?:string;status?:string;statusLabel?:string;
 maturity?:ArchitectureMaturity;evidenceState?:string;summary?:string;attributes?:{label:string;value:string}[];artifacts?:string[];
 links?:RuntimeLink[];parts?:RuntimePart[];drilldown?:string;zone:string;group?:string;partLabels:Record<string,string>;
}
interface RuntimeEdge {
 id:string;from:string;to:string;fromPart?:string;toPart?:string;label:string;why?:string;kind?:string;status?:string;statusLabel?:string;
 maturity?:ArchitectureMaturity;summary?:string;attributes?:{label:string;value:string}[];artifacts?:string[];
 planned:boolean;forbidden:boolean;implicit:boolean;directed:boolean;bidirectional:boolean;
 links?:RuntimeLink[];
}
interface RuntimeZone {
 id:string;label:string;parent?:string;detail?:string;status?:string;statusLabel?:string;summary?:string;
 attributes?:{label:string;value:string}[];artifacts?:string[];
}
interface RuntimeFlow {
 id:string;title:string;summary?:string;goal?:string;invariant?:string;
 steps:{id:string;title:string;caption?:string;focus:string[];when?:string;tag?:string}[];
}
interface RuntimeInvariant {id:string;label:string;value?:string;detail?:string;scope?:string[]}
interface RuntimeFeedback {id:string;kind:VisualFeedback['kind'];text:string;detail?:string;scope?:string[]}
interface FilterOption {id:string;label:string;count:number;kind:'maturity'|'evidence'}
interface RuntimeView {
 /** Size of a box name in the drawing's own units; the zoom limit comes from it. */
 nameSize:number;
 id:string;docId:string;title:string;question:string;takeaway?:string;
 hasPlanned:boolean;hasForbidden:boolean;
 nodes:Record<string,RuntimeNode>;edges:RuntimeEdge[];zones:RuntimeZone[];invariants:RuntimeInvariant[];feedback:RuntimeFeedback[];flows:RuntimeFlow[];
 filters:FilterOption[];filterTitle:string;
 omissions:string[];
 pptx:ArchitecturePptxPayload;
}

/** Window width from which the standalone inspector is a column beside the drawing; below it the inspector is under the drawing. */
const SIDE_PANEL_PX=1200;
/** Size a box name reaches at the closest zoom of the standalone page, in pixels on screen. */
const MAX_NAME_PX=28;
/** Under this many pixels of drawing above the docked panel, a revealed part has no room, and the page scrolls the drawing up first. */
const MIN_SLOT_PX=160;
const MATURITY_CATALOG=ARCHITECTURE_MATURITY.map(id=>({id,label:MATURITY_MENU_LABEL[id]}));
function runtimeLinks(links:VisualNode['links']|VisualEdge['links']):RuntimeLink[]|undefined {
 if(!links?.length)return;
 return links.map(link=>{
  const href=architectureLinkTarget(link.href);
  return {label:link.label,...(href?{href}:{}),...(link.kind?{kind:link.kind}:{})};
 });
}
function runtimeParts(parts:VisualNode['parts']):RuntimePart[]|undefined {
 if(!parts?.length)return;
 return parts.map(part=>{
  const maturity=resolveArchitectureMaturity({maturity:part.maturity,status:part.status,role:'part'});
  return {...(part.id?{id:part.id}:{}),label:part.label,...(maturity?{maturity}:{})};
 });
}
function maturityFields(source:{maturity?:string;status?:string;statusLabel?:string;links?:VisualNode['links']},role:'node'|'edge'):{maturity?:ArchitectureMaturity;links?:RuntimeLink[]} {
 const maturity=resolveArchitectureMaturity({...source,role});
 const links=runtimeLinks(source.links);
 return {...(maturity?{maturity}:{}),...(links?{links}:{})};
}
function filterOptions(nodes:RuntimeNode[],edges:RuntimeEdge[],states:Visual['evidenceStates']):FilterOption[] {
 const maturity=new Map<string,number>(),evidence=new Map<string,number>();
 const add=(counts:Map<string,number>,id?:string)=>{if(id)counts.set(id,(counts.get(id)??0)+1);};
 for(const node of nodes){
  add(maturity,node.maturity);
  add(evidence,node.evidenceState);
  for(const part of node.parts??[])add(maturity,part.maturity);
 }
 for(const edge of edges)add(maturity,edge.maturity);
 const options:FilterOption[]=MATURITY_CATALOG.flatMap(stage=>{
  const count=maturity.get(stage.id);
  return count?[{...stage,count,kind:'maturity'}]:[];
 });
 const both=options.length>0;
 for(const state of states??[]){
  options.push({id:state.id,label:both?'Evidence · '+state.label:state.label,count:evidence.get(state.id)??0,kind:'evidence'});
 }
 return options;
}
function filterTitle(options:FilterOption[]):string {
 const evidence=options.some(option=>option.kind==='evidence');
 return evidence?(options[0]?.kind==='maturity'?'Maturity & evidence':'Evidence'):'Maturity';
}
function maturityMenu(view:RuntimeView):string {
 const panel=view.filters.map(option=>`<label class="arch-check"><input type="checkbox" data-${option.kind}-stage="${esc(option.id)}" checked /> ${esc(option.label)} <span class="arch-count">${option.count}</span></label>`).join('');
 return `<details class="arch-maturity" id="arch-maturity"${view.filters.length?'':' hidden'}><summary>${esc(view.filterTitle)}</summary><div id="arch-maturity-panel" class="arch-maturity-panel">${panel}</div></details>`;
}

/** What the page and its PowerPoint download leave out, in place of the static drawing's link notes. */
function htmlOmissions(visual:Visual,drawn:PresentationOmission[],mode:'inline'|'standalone'):PresentationOmission[] {
 const base='/extensions/umf.visual';
 const out=drawn.filter(o=>!o.sourcePath.endsWith('/links')&&!o.sourcePath.startsWith(base+'/feedback/'));
 const links=(list:VisualNode['links'],path:string)=>(list??[]).forEach((link,i)=>{if(!architectureLinkTarget(link.href))out.push({sourcePath:path+'/links/'+i+'/href',reason:'Not linked: the address is not an http, https, or mailto URL or a same-site path.'});});
 const stage=(maturity:string|undefined,path:string)=>{if(maturity)out.push({sourcePath:path+'/maturity',reason:'Maturity is not drawn in the PowerPoint download.'});};
 (visual.nodes??[]).forEach((n,i)=>{
  links(n.links,base+'/nodes/'+i);
  stage(n.maturity,base+'/nodes/'+i);
  if(n.evidenceState)out.push({sourcePath:base+'/nodes/'+i+'/evidenceState',reason:'Evidence states are not drawn in the PowerPoint download.'});
  (n.parts??[]).forEach((part,j)=>{if(part.maturity)out.push({sourcePath:base+'/nodes/'+i+'/parts/'+j+'/maturity',reason:'Part maturity is used by the maturity filter but not drawn, including in the PowerPoint download.'});});
 });
 (visual.edges??[]).forEach((e,i)=>{
  links(e.links,base+'/edges/'+i);
  if(e.maturity)out.push({sourcePath:base+'/edges/'+i+'/maturity',reason:'Connection maturity is used by the maturity filter but not drawn, including in the PowerPoint download.'});
 });
 const hidden=(item:object,keys:readonly string[],path:string)=>{for(const key of keys)if((item as Record<string,unknown>)[key]!==undefined)out.push({sourcePath:path+'/'+key,reason:'Not drawn and not shown in the page details.'});};
 hidden(visual,['source'],base);
 (visual.nodes??[]).forEach((n,i)=>hidden(n,['evidence','icon','ports'],base+'/nodes/'+i));
 (visual.edges??[]).forEach((e,i)=>hidden(e,['evidence','fromPort','toPort','routing'],base+'/edges/'+i));
 if(mode==='inline'){
  // The inline strip describes a zone through its boxes, and the heading shows the takeaway in place of the question.
  if(visual.takeaway&&visual.title)hidden(visual,['question'],base);
  const parents=new Map((visual.groups??[]).map(g=>[g.id,g.parent])),reached=new Set<string>();
  for(const n of visual.nodes??[])for(let id=n.group;id&&!reached.has(id);id=parents.get(id))reached.add(id);
  (visual.groups??[]).forEach((g,i)=>{if(!reached.has(g.id))hidden(g,['detail','summary','statusLabel','attributes','artifacts'],base+'/groups/'+i);});
 }
 return out;
}

function buildRuntimeView(doc:Document,visual:Visual,layout:ArchLayout,showLegend:boolean):RuntimeView {
 const nodes:Record<string,RuntimeNode>={};
 for(const b of layout.boxes){
  const n=b.node;
  const parts=runtimeParts(n.parts);
  nodes[n.id]={
   id:n.id,label:n.label,detail:n.detail,role:n.role,provider:n.provider,status:n.status,
   statusLabel:n.statusLabel,evidenceState:n.evidenceState,summary:n.summary,attributes:n.attributes,artifacts:n.artifacts,
   ...(parts?{parts}:{}),drilldown:n.drilldown,zone:b.zone,group:n.group,...maturityFields(n,'node'),
    partLabels:Object.fromEntries((n.parts??[]).flatMap(p=>p.id?[[p.id,p.label]]:[]))
  };
 }
 const edges:RuntimeEdge[]=[
  ...layout.routes.map(r=>({
   id:r.id,from:r.from,to:r.to,fromPart:r.fromPart,toPart:r.toPart,label:r.edge.label??'',why:r.edge.why,kind:r.edgeKind,status:r.status,
   statusLabel:r.edge.statusLabel,summary:r.edge.summary,attributes:r.edge.attributes,artifacts:r.edge.artifacts,planned:r.planned,forbidden:r.forbidden,
   implicit:false,directed:r.directed,bidirectional:r.bidirectional,...maturityFields(r.edge,'edge')
  })),
  ...layout.implicitEdges.map(i=>({
   id:i.id,from:i.from,to:i.to,fromPart:i.fromPart,toPart:i.toPart,label:i.label,why:i.why,kind:i.kind,status:i.status,statusLabel:i.statusLabel,
   summary:i.summary,attributes:i.edge.attributes,artifacts:i.edge.artifacts,planned:i.status==='decided'||i.status==='placeholder'||i.status==='unknown',
   forbidden:i.kind==='forbidden',implicit:true,directed:i.edge.directed!==false,bidirectional:i.edge.bidirectional===true,...maturityFields(i.edge,'edge')
  }))
 ];
 const flows:RuntimeFlow[]=[];
 if(visual.flows?.length){
  for(const f of visual.flows)flows.push({id:f.id,title:f.title,summary:f.summary,goal:f.goal,invariant:f.invariant,steps:f.steps});
 }else if(visual.steps?.length){
  flows.push({id:'walkthrough',title:'Walkthrough',goal:visual.takeaway??visual.question,steps:visual.steps});
 }
 const scopeName=(id:string)=>{const e=edges.find(item=>item.id===id);return e?(e.label?e.label+': ':'')+lineEndsText(nodes,e):nodes[id]?.label??id;};
 const filters=filterOptions(Object.values(nodes),edges,visual.evidenceStates);
 const staged=Object.values(nodes).some(n=>n.maturity||n.parts?.some(p=>p.maturity))||edges.some(e=>e.maturity);
 return {
  nameSize:layout.metrics.nameSize,id:visual.id,docId:doc.id,title:visual.title??visual.question,question:visual.question,takeaway:visual.takeaway,
  hasPlanned:layout.hasPlanned||edges.some(e=>e.planned),hasForbidden:layout.hasForbidden,
  nodes,edges,filters,filterTitle:filterTitle(filters),
  zones:(visual.groups??[]).map(g=>({id:g.id,label:g.label,parent:g.parent,detail:g.detail,status:g.status,statusLabel:g.statusLabel,summary:g.summary,attributes:g.attributes,artifacts:g.artifacts})),
  invariants:visual.invariants??[],feedback:visual.feedback??[],flows,omissions:visual.omissions??[],
  pptx:architecturePptxPayload(layout,{
   title:visual.title??visual.question,takeaway:visual.takeaway??'',showLegend,
   omissions:[...(visual.omissions??[]),...(staged?['Maturity stages are not drawn in this PowerPoint.']:[]),...(filters.some(option=>option.kind==='evidence'&&option.count>0)?['Evidence states are not drawn in this PowerPoint.']:[])],
   summaries:(visual.nodes??[]).flatMap(n=>n.summary?[{id:n.id,label:n.label,summary:n.summary}]:[]),
   feedback:(visual.feedback??[]).map(c=>({text:`${FEEDBACK_LABEL[c.kind]}: ${[c.text,c.detail].filter(Boolean).join(' ')}`,scope:(c.scope??[]).map(id=>({id,name:scopeName(id)}))}))
  })
 };
}

const CSS=`
:root{
  --arch-bg:var(--background,#ffffff);
  --arch-fg:var(--foreground,#1f2328);
  --arch-card:var(--card,#ffffff);
  --arch-surface:var(--content,#f6f8fa);
  --arch-border:var(--border,#d0d7de);
  --arch-card-border:var(--card-border,#e2e8f0);
  --arch-muted:var(--muted-foreground,#59636e);
  --arch-primary:var(--primary,#0f6cbd);
  --arch-primary-fg:var(--primary-foreground,#ffffff);
  --arch-warning:var(--warning,#b45309);
  --arch-error:var(--error,#c62828);
  --umf-arch-bg:var(--arch-card);
  --umf-arch-ink:var(--arch-fg);
  --umf-arch-sub-ink:var(--arch-muted);
  --umf-arch-header:var(--arch-muted);
  --umf-arch-edge:var(--arch-muted);
  --umf-arch-pill-bg:var(--arch-card);
  --umf-arch-pill-stroke:var(--arch-border);
  --umf-arch-part-bg:var(--arch-surface);
  --umf-arch-part-stroke:var(--arch-border);
  --umf-arch-user-bg:var(--arch-card);
  --umf-arch-planned:var(--arch-warning);
  --umf-arch-forbidden:var(--arch-error);
  --umf-arch-neutral-fill:var(--arch-card);
  --umf-arch-neutral-zone:var(--arch-surface);
}
@media (prefers-color-scheme:dark){
  :root{
    --arch-bg:var(--background,#0f1419);
    --arch-fg:var(--foreground,#e6edf3);
    --arch-card:var(--card,#161b22);
    --arch-surface:var(--content,#1f2630);
    --arch-border:var(--border,#30363d);
    --arch-card-border:var(--card-border,#28303a);
    --arch-muted:var(--muted-foreground,#8b949e);
    --arch-primary:var(--primary,#4ea1ff);
    --arch-primary-fg:var(--primary-foreground,#0b1117);
    --arch-warning:var(--warning,#f59e0b);
    --arch-error:var(--error,#f87171);
    --umf-arch-azure-fill:#13283d;--umf-arch-azure-zone:#0e1d2c;--umf-arch-azure-stroke:#4ea1ff;
    --umf-arch-databricks-fill:#341c0d;--umf-arch-databricks-zone:#24140a;--umf-arch-databricks-stroke:#f97316;
    --umf-arch-custom-fill:#112c27;--umf-arch-custom-zone:#0d201c;--umf-arch-custom-stroke:#2dd4bf;
    --umf-arch-aws-fill:#33210b;--umf-arch-aws-zone:#231708;--umf-arch-aws-stroke:#f59e0b;
    --umf-arch-gcp-fill:#142844;--umf-arch-gcp-zone:#0f1d32;--umf-arch-gcp-stroke:#60a5fa;
    --umf-arch-postgres-fill:#152536;--umf-arch-postgres-zone:#101c29;--umf-arch-postgres-stroke:#60a5fa;
    --umf-arch-s3-fill:#112b1d;--umf-arch-s3-zone:#0c1f15;--umf-arch-s3-stroke:#34d399;
    --umf-arch-kafka-fill:#231c36;--umf-arch-kafka-zone:#191428;--umf-arch-kafka-stroke:#a78bfa;
    --umf-arch-rust-fill:#331811;--umf-arch-rust-zone:#24110c;--umf-arch-rust-stroke:#fb923c;
    --umf-arch-umf-fill:#241938;--umf-arch-umf-zone:#191228;--umf-arch-umf-stroke:#c084fc;
    --umf-arch-foundation-fill:#241938;--umf-arch-foundation-zone:#191228;--umf-arch-foundation-stroke:#c084fc;
    --umf-arch-role-own-fill:#112c27;--umf-arch-role-own-zone:#0d201c;--umf-arch-role-own-stroke:#2dd4bf;
    --umf-arch-role-platform-fill:#13283d;--umf-arch-role-platform-zone:#0e1d2c;--umf-arch-role-platform-stroke:#4ea1ff;
    --umf-arch-role-store-fill:#152536;--umf-arch-role-store-zone:#101c29;--umf-arch-role-store-stroke:#60a5fa;
    --umf-arch-role-document-fill:#241938;--umf-arch-role-document-zone:#191228;--umf-arch-role-document-stroke:#c084fc;
    --umf-arch-role-process-fill:#331811;--umf-arch-role-process-zone:#24110c;--umf-arch-role-process-stroke:#fb923c;
    --umf-arch-forbidden-fill:#351417;
  }
}
body.theme-light{
  --arch-bg:#ffffff;--arch-fg:#1f2328;--arch-card:#ffffff;--arch-surface:#f6f8fa;--arch-border:#d0d7de;--arch-card-border:#e2e8f0;--arch-muted:#59636e;--arch-primary:#0f6cbd;--arch-primary-fg:#ffffff;--arch-warning:#b45309;--arch-error:#c62828;
  --umf-arch-bg:#ffffff;--umf-arch-ink:#1f2328;--umf-arch-sub-ink:#59636e;--umf-arch-header:#59636e;--umf-arch-edge:#59636e;--umf-arch-pill-bg:#ffffff;--umf-arch-pill-stroke:#d0d7de;--umf-arch-part-bg:#f6f8fa;--umf-arch-part-stroke:#d0d7de;--umf-arch-user-bg:#ffffff;--umf-arch-planned:#b45309;--umf-arch-forbidden:#c62828;--umf-arch-forbidden-fill:#fdecec;--umf-arch-neutral-fill:#ffffff;--umf-arch-neutral-zone:#f6f8fa;
  --umf-arch-azure-fill:#e3effa;--umf-arch-azure-zone:#eff6fc;--umf-arch-azure-stroke:#0f6cbd;
  --umf-arch-databricks-fill:#fcebdc;--umf-arch-databricks-zone:#fef5ec;--umf-arch-databricks-stroke:#c2570c;
  --umf-arch-custom-fill:#ddf1ed;--umf-arch-custom-zone:#ebf7f4;--umf-arch-custom-stroke:#1b7a6e;
  --umf-arch-aws-fill:#fff1dd;--umf-arch-aws-zone:#fff7ec;--umf-arch-aws-stroke:#c96d00;
  --umf-arch-gcp-fill:#e4effd;--umf-arch-gcp-zone:#f0f6fe;--umf-arch-gcp-stroke:#1a73e8;
  --umf-arch-postgres-fill:#e3edf6;--umf-arch-postgres-zone:#eff5fa;--umf-arch-postgres-stroke:#336791;
  --umf-arch-s3-fill:#e2f3e9;--umf-arch-s3-zone:#eef8f2;--umf-arch-s3-stroke:#1e7e45;
  --umf-arch-kafka-fill:#eeeaf8;--umf-arch-kafka-zone:#f6f4fb;--umf-arch-kafka-stroke:#5b4b8a;
  --umf-arch-rust-fill:#fbebe4;--umf-arch-rust-zone:#fdf4f0;--umf-arch-rust-stroke:#a3411d;
  --umf-arch-umf-fill:#efeaf8;--umf-arch-umf-zone:#f6f3fb;--umf-arch-umf-stroke:#6b4ca3;
  --umf-arch-foundation-fill:#efeaf8;--umf-arch-foundation-zone:#f6f3fb;--umf-arch-foundation-stroke:#6b4ca3;
  --umf-arch-role-own-fill:#ddf1ed;--umf-arch-role-own-zone:#ebf7f4;--umf-arch-role-own-stroke:#1b7a6e;
  --umf-arch-role-platform-fill:#e3effa;--umf-arch-role-platform-zone:#eff6fc;--umf-arch-role-platform-stroke:#0f6cbd;
  --umf-arch-role-store-fill:#e3edf6;--umf-arch-role-store-zone:#eff5fa;--umf-arch-role-store-stroke:#336791;
  --umf-arch-role-document-fill:#efeaf8;--umf-arch-role-document-zone:#f6f3fb;--umf-arch-role-document-stroke:#6b4ca3;
  --umf-arch-role-process-fill:#fbebe4;--umf-arch-role-process-zone:#fdf4f0;--umf-arch-role-process-stroke:#a3411d;
}
body.theme-dark{
  --arch-bg:#0f1419;--arch-fg:#e6edf3;--arch-card:#161b22;--arch-surface:#1f2630;--arch-border:#30363d;--arch-card-border:#28303a;--arch-muted:#8b949e;--arch-primary:#4ea1ff;--arch-primary-fg:#0b1117;--arch-warning:#f59e0b;--arch-error:#f87171;
  --umf-arch-bg:#161b22;--umf-arch-ink:#e6edf3;--umf-arch-sub-ink:#8b949e;--umf-arch-header:#8b949e;--umf-arch-edge:#8b949e;--umf-arch-pill-bg:#161b22;--umf-arch-pill-stroke:#30363d;--umf-arch-part-bg:#1f2630;--umf-arch-part-stroke:#30363d;--umf-arch-user-bg:#161b22;--umf-arch-planned:#f59e0b;--umf-arch-forbidden:#f87171;--umf-arch-forbidden-fill:#351417;--umf-arch-neutral-fill:#161b22;--umf-arch-neutral-zone:#1f2630;
  --umf-arch-azure-fill:#13283d;--umf-arch-azure-zone:#0e1d2c;--umf-arch-azure-stroke:#4ea1ff;
  --umf-arch-databricks-fill:#341c0d;--umf-arch-databricks-zone:#24140a;--umf-arch-databricks-stroke:#f97316;
  --umf-arch-custom-fill:#112c27;--umf-arch-custom-zone:#0d201c;--umf-arch-custom-stroke:#2dd4bf;
  --umf-arch-aws-fill:#33210b;--umf-arch-aws-zone:#231708;--umf-arch-aws-stroke:#f59e0b;
  --umf-arch-gcp-fill:#142844;--umf-arch-gcp-zone:#0f1d32;--umf-arch-gcp-stroke:#60a5fa;
  --umf-arch-postgres-fill:#152536;--umf-arch-postgres-zone:#101c29;--umf-arch-postgres-stroke:#60a5fa;
  --umf-arch-s3-fill:#112b1d;--umf-arch-s3-zone:#0c1f15;--umf-arch-s3-stroke:#34d399;
  --umf-arch-kafka-fill:#231c36;--umf-arch-kafka-zone:#191428;--umf-arch-kafka-stroke:#a78bfa;
  --umf-arch-rust-fill:#331811;--umf-arch-rust-zone:#24110c;--umf-arch-rust-stroke:#fb923c;
  --umf-arch-umf-fill:#241938;--umf-arch-umf-zone:#191228;--umf-arch-umf-stroke:#c084fc;
  --umf-arch-foundation-fill:#241938;--umf-arch-foundation-zone:#191228;--umf-arch-foundation-stroke:#c084fc;
  --umf-arch-role-own-fill:#112c27;--umf-arch-role-own-zone:#0d201c;--umf-arch-role-own-stroke:#2dd4bf;
  --umf-arch-role-platform-fill:#13283d;--umf-arch-role-platform-zone:#0e1d2c;--umf-arch-role-platform-stroke:#4ea1ff;
  --umf-arch-role-store-fill:#152536;--umf-arch-role-store-zone:#101c29;--umf-arch-role-store-stroke:#60a5fa;
  --umf-arch-role-document-fill:#241938;--umf-arch-role-document-zone:#191228;--umf-arch-role-document-stroke:#c084fc;
  --umf-arch-role-process-fill:#331811;--umf-arch-role-process-zone:#24110c;--umf-arch-role-process-stroke:#fb923c;
}
*{box-sizing:border-box}
body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--arch-fg);background:var(--arch-bg);line-height:1.45;-webkit-font-smoothing:antialiased}
body.arch-inline{background:transparent}
.arch-shell{padding:18px 20px;display:flex;flex-direction:column;gap:14px}
body.arch-inline .arch-shell{padding:4px 0;gap:8px}
.arch-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--arch-border)}
.arch-header h1{margin:0;font-size:20px;font-weight:650;letter-spacing:-0.01em}
.arch-header p{margin:4px 0 0;font-size:13px;color:var(--arch-muted);max-width:740px}
.arch-invariants{display:flex;flex-wrap:wrap;gap:8px}
.arch-inv-pill{appearance:none;text-align:left;background:var(--arch-card);border:1px solid var(--arch-border);border-radius:8px;padding:6px 10px;color:var(--arch-fg);font-size:12px;cursor:default}
.arch-inv-pill[data-details="true"]{cursor:pointer}
.arch-inv-pill[data-details="true"]:hover,.arch-inv-pill.is-active{border-color:var(--arch-primary)}
.arch-inv-label{display:block;font-size:11px;color:var(--arch-muted)}
.arch-inv-val{display:block;font-weight:600;margin-top:1px}
.arch-inline-head h1{margin:0;font-size:15px;font-weight:650}
.arch-inline-head p{margin:2px 0 0;font-size:12px;color:var(--arch-muted)}
.uxb-drill{opacity:.6}
.uxb-node:hover .uxb-drill{opacity:1}
.arch-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--arch-card-border);font-size:12px}
.arch-tabs{display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;border-radius:7px;border:1px solid var(--arch-border);background:var(--arch-surface)}
.arch-tab{appearance:none;border:0;background:transparent;color:var(--arch-muted);padding:4px 10px;border-radius:5px;font-size:12px;font-weight:500;cursor:pointer}
.arch-tab:hover{color:var(--arch-fg)}
.arch-tab.is-active{background:var(--arch-primary);color:var(--arch-primary-fg)}
.arch-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px;color:var(--arch-muted)}
.arch-check{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none}
.arch-maturity{position:relative}
.arch-maturity[hidden]{display:none}
.arch-maturity > summary{list-style:none;cursor:pointer;user-select:none;background:var(--arch-card);border:1px solid var(--arch-border);color:var(--arch-muted);border-radius:6px;padding:3px 9px;font-size:12px}
.arch-maturity > summary::-webkit-details-marker{display:none}
.arch-maturity[open] > summary{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-maturity-panel{position:absolute;z-index:6;top:calc(100% + 4px);left:0;min-width:210px;width:max-content;max-width:min(320px,calc(100vw - 32px));max-height:60vh;overflow:auto;display:flex;flex-direction:column;gap:6px;background:var(--arch-card);border:1px solid var(--arch-border);border-radius:8px;padding:8px 10px;box-shadow:0 8px 24px rgba(15,20,25,.12)}
.arch-maturity-panel .arch-check{width:100%;overflow-wrap:anywhere}
.arch-count{margin-left:auto;font-variant-numeric:tabular-nums}
.arch-link{color:var(--arch-primary);text-decoration:none}
.arch-link:hover{text-decoration:underline}
.arch-btn{appearance:none;background:var(--arch-card);border:1px solid var(--arch-border);color:var(--arch-muted);border-radius:6px;padding:3px 9px;font-size:12px;cursor:pointer}
.arch-btn:hover{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-btn.is-active{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-btn[hidden]{display:none}
/* the standalone Reset button keeps its room, so selecting something does not wrap the controls and move the drawing */
body.arch-standalone #arch-clear[hidden]{display:inline-block;visibility:hidden}
.arch-theme{display:inline-flex;gap:4px}
.arch-download{position:relative}
.arch-download>summary{list-style:none;cursor:pointer}
.arch-download>summary::-webkit-details-marker{display:none}
.arch-download-menu{position:absolute;z-index:5;top:calc(100% + 4px);right:0;display:flex;flex-direction:column;gap:4px;min-width:148px;padding:6px;border:1px solid var(--arch-border);border-radius:8px;background:var(--arch-card)}
.arch-download-menu .arch-btn{width:100%;text-align:left}
.arch-main{display:flex;flex-direction:column;gap:14px}
.arch-canvas-card{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:10px;overflow-x:auto}
.arch-canvas-card.is-overview .uxb-part{display:none}
.arch-breadcrumbs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;color:var(--arch-muted);padding:4px 2px}
.arch-breadcrumbs[hidden]{display:none}
.arch-crumb{appearance:none;background:none;border:0;padding:2px 6px;border-radius:6px;color:var(--arch-primary);font-size:12px;font-weight:500;cursor:pointer}
.arch-crumb:hover{background:var(--arch-surface);text-decoration:underline}
.arch-crumb-current{color:var(--arch-fg);font-weight:600}
.arch-crumb-sep{color:var(--arch-muted)}
body.arch-inline .arch-canvas-card{background:transparent;border:0;border-radius:0;padding:0}
.arch-view{display:none}
.arch-view.is-active{display:block}
.arch-view svg{display:block;width:100%;height:auto;max-width:100%}
body.arch-inline .arch-view svg{min-width:620px}
.arch-canvas{min-width:0;display:flex;flex-direction:column;gap:8px}
.arch-zoom{position:sticky;top:8px;z-index:3;align-self:flex-end;display:flex;align-items:center;gap:4px;padding:3px;border:1px solid var(--arch-border);border-radius:8px;background:var(--arch-card)}
.arch-zoom .arch-btn{min-width:30px;min-height:28px;color:var(--arch-fg)}
.arch-zoom .arch-btn[aria-disabled="true"]{opacity:.45;cursor:default}
.arch-zoom-level{min-width:44px;text-align:center;font-size:12px;color:var(--arch-muted);font-variant-numeric:tabular-nums}
@media (pointer:coarse){.arch-zoom .arch-btn{min-width:44px;min-height:44px}}
/* one finger scrolls; two fingers are the page's own pinch handler, and the browser's zoom stays free outside the card */
body.arch-standalone .arch-canvas-card{overflow:auto;touch-action:pan-x pan-y}
body.arch-standalone .arch-view svg{width:calc(100%*var(--arch-zoom,1));max-width:none}
.uxb-node{cursor:pointer;transition:opacity 140ms ease}
.uxb-node:hover .uxb-node-frame{filter:brightness(1.04)}
.uxb-edge,.uxb-label,.uxb-group{transition:opacity 140ms ease}
.uxb-edge,.uxb-edge-hit,.uxb-label{cursor:pointer}
.uxb-edge-hit{fill:none;stroke:transparent;stroke-width:12px;vector-effect:non-scaling-stroke;pointer-events:stroke}
@media (pointer:coarse){.uxb-edge-hit{stroke-width:22px}}
.uxb-label[data-reveal="on-focus"]{opacity:0;pointer-events:none}
.uxb-label.is-hit,.uxb-label.is-focused{opacity:1!important;pointer-events:auto}
.is-dimmed{opacity:0.16!important}
.uxb-part.is-hidden-internals{display:none}
.is-hidden-maturity{display:none!important}
.uxb-group.is-collapsed{display:none}
.arch-canvas-card.is-compact-canvas .uxb-node-detail{display:none}
.uxb-node.is-selected .uxb-node-frame{stroke:var(--arch-primary)!important;stroke-width:2.6px!important}
.uxb-node.has-drilldown:hover .uxb-node-frame{stroke:var(--arch-primary)!important}
.uxb-edge.is-hit path{stroke-width:2.4px!important}
.uxb-edge.is-selected path{stroke-width:3.4px!important}
.uxb-edge:focus{outline:none;opacity:1!important}
.uxb-edge:focus path{stroke:var(--arch-primary)!important;stroke-width:3.4px!important}
.arch-inspector{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:10px;align-items:start;font-size:12.5px}
@media (max-width:${SIDE_PANEL_PX-.02}px){.arch-inspector.is-open{position:sticky;bottom:8px;z-index:4;max-height:40vh;overflow-y:auto;box-shadow:0 -6px 24px rgba(15,20,25,.16)}}
@media (min-width:${SIDE_PANEL_PX}px){
/* the column and the scrollbar keep their room, so selecting something does not resize the drawing */
html:has(body.arch-standalone){scrollbar-gutter:stable}
body.arch-standalone .arch-main{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,24vw,380px);align-items:start}
.arch-inspector{grid-template-columns:minmax(0,1fr);position:sticky;top:8px;max-height:var(--arch-panel-max,calc(100vh - 16px));overflow-y:auto}
body.arch-standalone #arch-clear{order:-1}
}
.arch-insp-head,.arch-insp-desc{grid-column:1/-1}
.arch-insp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--arch-card-border)}
.arch-badge{display:inline-block;padding:2px 7px;border-radius:5px;font-size:11px;font-weight:600;background:var(--arch-surface);border:1px solid var(--arch-border);color:var(--arch-primary)}
.arch-insp-title{margin:6px 0 0;font-size:15px;font-weight:650}
.arch-insp-desc{margin:0;color:var(--arch-muted);line-height:1.5}
.arch-facet{padding:9px 10px;border-radius:8px;background:var(--arch-surface);border:1px solid var(--arch-card-border)}
.arch-facet-label{font-weight:600;font-size:11.5px;margin-bottom:3px}
.arch-facet-val{color:var(--arch-muted);margin:0;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.arch-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.arch-chip{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;padding:2px 6px;border-radius:5px;background:var(--arch-card);border:1px solid var(--arch-border);overflow-wrap:anywhere}
.arch-line{appearance:none;background:none;border:0;padding:0;font:inherit;color:var(--arch-primary);text-align:left;cursor:pointer}
.arch-line:hover{text-decoration:underline}
.arch-feedback-list{display:flex;flex-direction:column;gap:6px;margin-top:4px}
.arch-feedback{appearance:none;background:var(--arch-card);border:1px solid var(--arch-border);border-radius:6px;padding:6px 10px;font:inherit;font-size:12.5px;color:var(--arch-fg);text-align:left;cursor:pointer;overflow-wrap:anywhere}
.arch-feedback:hover,.arch-feedback.is-active{border-color:var(--arch-primary)}
.arch-feedback-kind{font-weight:600;margin-right:4px}
.arch-feedback-sign{display:inline-block;width:16px;height:16px;margin-right:5px;border-radius:50%;background:var(--arch-fg);color:var(--arch-card);font-size:11px;line-height:16px;text-align:center;font-weight:700}
.arch-feedback-sign[data-kind="risk"]{border-radius:0;clip-path:polygon(50% 0,100% 100%,0 100%);line-height:19px}
.arch-feedback-detail{color:var(--arch-muted)}
.arch-detail-strip{padding-top:6px;border-top:1px solid var(--arch-card-border);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px;min-height:36px}
.arch-detail-text{color:var(--arch-muted);line-height:1.4}
.arch-detail-text strong{color:var(--arch-fg)}
.arch-flows{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px}
.arch-flows[hidden]{display:none}
.arch-flow-tabs{display:flex;flex-wrap:wrap;gap:6px}
.arch-flow-btn{appearance:none;text-align:left;background:var(--arch-surface);border:1px solid var(--arch-border);color:var(--arch-fg);border-radius:8px;padding:6px 10px;font-size:12px;font-weight:500;cursor:pointer}
.arch-flow-btn.is-active{border-color:var(--arch-primary);background:var(--arch-card);color:var(--arch-primary)}
.arch-flow-steps{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(220px,1fr);gap:8px;overflow-x:auto}
.arch-step-nav{grid-column:1/-1;display:flex;gap:8px}
.arch-step-nav .arch-btn{padding:8px 14px}
.arch-step-nav .arch-btn:disabled{opacity:.5;cursor:default}
.arch-step{text-align:left;appearance:none;background:var(--arch-surface);border:1px solid var(--arch-card-border);border-radius:8px;padding:8px 10px;color:var(--arch-fg);cursor:pointer;display:flex;gap:8px;align-items:flex-start}
.arch-step:hover,.arch-step.is-active{border-color:var(--arch-primary)}
.arch-step-num{min-width:22px;height:22px;padding:0 5px;border-radius:999px;background:var(--arch-primary);color:var(--arch-primary-fg);font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.arch-step-title{font-size:12px;font-weight:600}
.arch-step-cap{font-size:11.5px;color:var(--arch-muted);margin-top:2px}
.arch-flow-inv{padding:8px 10px;border-radius:8px;border:1px solid var(--arch-primary);background:var(--arch-surface);font-size:12px;color:var(--arch-muted)}
.arch-flow-inv strong{color:var(--arch-fg)}
.arch-omissions{font-size:11.5px;color:var(--arch-muted);padding-top:4px}
.arch-hidden-note{margin:8px 0;padding:8px 10px;border-radius:8px;border:1px solid var(--arch-primary);background:var(--arch-surface);font-size:12px;line-height:1.4}
.arch-hidden-note .arch-btn{margin-left:2px}
`;

const PPTX_CLICK=`const pptxBtn=document.getElementById('arch-download-pptx');
  if(pptxBtn)pptxBtn.addEventListener('click',function(){
    const view=currentView();
    if(!view||!view.pptx||typeof buildArchitecturePptx!=='function')return;
    const theme=document.body.classList.contains('theme-dark')?'dark':document.body.classList.contains('theme-light')?'light':window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    const menu=document.getElementById('arch-download');if(menu)menu.open=false;
    const bytes=buildArchitecturePptx(Object.assign({theme:theme},filteredPptx(view)));
    const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    const name=String(view.title||'architecture').replace(/[^A-Za-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'')||'architecture';
    a.href=url;a.download=name+'.pptx';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},1500);
  });`;
/** The two ends of a line as one text, as the page and the PowerPoint notes both name it: `↔` for a line both ways, `→` for one way, `–` for a line that names no direction. A part is named after its box. The page script embeds this function, so it uses nothing outside itself. */
function lineEndsText(nodes:Record<string,{label:string;partLabels:Record<string,string>}>,e:Pick<RuntimeEdge,'from'|'to'|'fromPart'|'toPart'|'directed'|'bidirectional'>):string {
 const end=(id:string,part?:string)=>(nodes[id]?.label||id)+(part?' › '+(nodes[id]?.partLabels[part]||part):'');
 return end(e.from,e.fromPart)+(e.bidirectional?' ↔ ':e.directed?' → ':' – ')+end(e.to,e.toPart);
}

const RUNTIME_SCRIPT=`(function(){
  /*__PPTX__*/
  /*__LINE_ENDS__*/
  const VIEWS=window.__UMF_ARCH_VIEWS__||[];
  const MODE=window.__UMF_ARCH_MODE__||'standalone';
  const MATURITY=window.__UMF_ARCH_MATURITY__||[];
  let activeViewIndex=0,selectedId=null,selectedEdgeId=null,lineOrigin=null,hoveredId=null,showInternals=true,activeFlowId=null,activeStepId=null,activeInvariantId=null,activeFeedbackId=null,themeMode='system';
  let navStack=[];
  const viewEls=[...document.querySelectorAll('.arch-view')];
  const viewTabEls=[...document.querySelectorAll('[data-view-tab]')];
  const canvasCard=document.querySelector?document.querySelector('.arch-canvas-card'):null;
  const titleEl=document.getElementById('arch-title');
  const subtitleEl=document.getElementById('arch-subtitle');
  const breadcrumbsEl=document.getElementById('arch-breadcrumbs');
  const internalsToggle=document.getElementById('arch-toggle-internals');
  const compactToggle=document.getElementById('arch-toggle-compact-canvas');
  const enabled={};
  const hiddenEvidence=new Map(VIEWS.map(view=>[view,new Set()]));
  for(const stage of MATURITY)enabled[stage.id]=true;
  const clearBtn=document.getElementById('arch-clear');
  const inspectorEl=document.getElementById('arch-inspector');
  const detailStripEl=document.getElementById('arch-detail-text');
  const flowsContainer=document.getElementById('arch-flows');
  const invContainer=document.getElementById('arch-invariants');

  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function currentView(){return VIEWS[activeViewIndex];}
  function clearSelection(){selectedId=null;selectedEdgeId=null;hoveredId=null;}
  /** A selected line, an active feedback item, and an active step keep their highlight and details: showing one scrolls the drawing under a still pointer, and a box that passes it must not take over. */
  function hoverHeld(){return Boolean(selectedEdgeId||activeFeedbackId||activeStepId);}
  function currentSvg(){return viewEls[activeViewIndex]?.querySelector('svg');}
  function findDrillIndex(target){return target?VIEWS.findIndex(v=>v.id===target||v.docId===target):-1;}

  function renderBreadcrumbs(){
    if(!breadcrumbsEl)return;
    if(!navStack.length){breadcrumbsEl.hidden=true;breadcrumbsEl.innerHTML='';return;}
    breadcrumbsEl.hidden=false;
    const parts=navStack.map((vi,pos)=>'<button type="button" class="arch-crumb" data-crumb-pos="'+pos+'">'+(pos===0?'← ':'')+esc(VIEWS[vi].title)+'</button>');
    parts.push('<span class="arch-crumb-current">'+esc(currentView().title)+'</span>');
    breadcrumbsEl.innerHTML=parts.join('<span class="arch-crumb-sep">›</span>');
    breadcrumbsEl.querySelectorAll('[data-crumb-pos]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const pos=Number(btn.getAttribute('data-crumb-pos'));
        const target=navStack[pos];
        navStack=navStack.slice(0,pos);
        setView(target,{pushTrail:false});
      });
    });
  }

  function applyTheme(mode){
    themeMode=mode==='light'||mode==='dark'?mode:'system';
    document.body.classList.toggle('theme-light',themeMode==='light');
    document.body.classList.toggle('theme-dark',themeMode==='dark');
    document.querySelectorAll('[data-theme]').forEach(btn=>{
      const on=btn.getAttribute('data-theme')===themeMode;
      btn.classList.toggle('is-active',on);
      btn.setAttribute('aria-pressed',on?'true':'false');
    });
  }

  function syncQuery(){
    const params=new URLSearchParams(location.search);
    const view=currentView();
    if(view)params.set('view',view.id);else params.delete('view');
    if(activeFlowId)params.set('flow',activeFlowId);else params.delete('flow');
    if(activeStepId)params.set('step',activeStepId);else params.delete('step');
    params.set('internals',showInternals?'1':'0');
    params.set('planned',enabled.planned===false?'0':'1');
    const hide=MATURITY.filter(stage=>stage.id!=='planned'&&enabled[stage.id]===false).map(stage=>stage.id);
    if(hide.length)params.set('hide',hide.join(','));else params.delete('hide');
    const evidence=[...hiddenEvidence.get(view)];
    if(evidence.length)params.set('hide-evidence',evidence.join(','));else params.delete('hide-evidence');
    if(compactToggle&&compactToggle.checked)params.set('details','0');else params.delete('details');
    if(themeMode==='light'||themeMode==='dark')params.set('theme',themeMode);else params.delete('theme');
    const search=params.toString();
    const next=(search?'?'+search:'')+(location.hash||'');
    const current=(location.search||'')+(location.hash||'');
    if(current===next)return;
    try{history.replaceState(null,'',(location.pathname||'')+next);}catch(_e){}
  }

  function activeFilename(ext){
    const view=currentView();
    const stem=(view&&view.id||'architecture').replace(/[^A-Za-z0-9._-]+/g,'-');
    return stem+'.'+ext;
  }
  function downloadBlob(filename,blob){
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;a.download=filename;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},0);
  }
  function inlineThemeVars(root){
    const cs=getComputedStyle(document.body);
    const re=/var\\(\\s*(--[\\w-]+)\\s*(?:,\\s*([^)]*))?\\)/g;
    const resolve=function(value){return value.replace(re,function(_m,name,fallback){const resolved=cs.getPropertyValue(name).trim();return resolved||(fallback?fallback.trim():'');});};
    const paint=function(el){
      if(!el.getAttribute)return;
      const style=el.getAttribute('style');
      if(!style||style.indexOf('var(')<0)return;
      let next=style;
      for(let i=0;i<4&&next.indexOf('var(')>=0;i++)next=resolve(next);
      el.setAttribute('style',next);
    };
    paint(root);
    if(root.querySelectorAll)root.querySelectorAll('[style]').forEach(paint);
  }
  function exportSvgElement(){
    const live=currentSvg();
    if(!live)return null;
    const clone=live.cloneNode(true);
    clone.querySelectorAll('.uxb-part').forEach(function(el){if(el.hidden||el.classList.contains('is-hidden-internals'))el.remove();});
    clone.querySelectorAll('.is-hidden-maturity,.uxb-group.is-collapsed').forEach(function(el){el.remove();});
    clone.querySelectorAll('.uxb-edge-hits').forEach(function(el){el.remove();});
    if(compactToggle&&compactToggle.checked)clone.querySelectorAll('.uxb-node-detail').forEach(function(el){el.remove();});
    if(!clone.getAttribute('xmlns'))clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    inlineThemeVars(clone);
    return new XMLSerializer().serializeToString(clone);
  }
  function filteredPptx(view){
    const model=view.pptx;
    const compactCanvas=Boolean(compactToggle&&compactToggle.checked);
    const boxes=model.boxes.filter(b=>!nodeHidden(view,b.id)).map(b=>{
      const specs=view.nodes[b.id]?.parts||[];
      return Object.assign({},b,{parts:b.parts.filter((p,i)=>stageOn(specs[i]?.maturity))},compactCanvas?{detailLines:[]}:{});
    });
    const routeIds=new Set(view.edges.filter(e=>!edgeHidden(view,e)).map(e=>e.id));
    // A parent zone stays while any box in it or in one of its sub-zones is visible.
    const parentOf=new Map(model.zones.map(z=>[z.id,z.parent]));
    const zonesOf=b=>{const zone=view.nodes[b.id]?.zone;return [zone,parentOf.get(zone)];};
    const emptied=new Set(model.boxes.flatMap(zonesOf));
    for(const id of boxes.flatMap(zonesOf))emptied.delete(id);
    const summaries=model.summaries.filter(s=>!nodeHidden(view,s.id));
    const marks=model.feedback?.marks.filter(m=>m.on==='node'?!nodeHidden(view,m.target):routeIds.has(m.target));
    // a feedback item stays in the notes while something it is about is shown, and then names only what is shown
    const shown=item=>view.nodes[item.id]?!nodeHidden(view,item.id):routeIds.has(item.id);
    const notes=model.feedback?.notes.filter(note=>!note.scope.length||note.scope.some(shown)).map(note=>Object.assign({},note,{scope:note.scope.filter(shown)}));
    return Object.assign({},model,marks?{feedback:{marks,notes}}:{},{summaries,boxes,routes:model.routes.filter(r=>routeIds.has(r.id)),zones:model.zones.filter(z=>!emptied.has(z.id))});
  }
  function downloadSvg(){
    const text=exportSvgElement();
    if(!text)return;
    const menu=document.getElementById('arch-download');
    if(menu)menu.open=false;
    downloadBlob(activeFilename('svg'),new Blob([text],{type:'image/svg+xml;charset=utf-8'}));
  }
  function downloadPng(){
    const text=exportSvgElement();
    const live=currentSvg();
    if(!text||!live)return;
    const menu=document.getElementById('arch-download');
    if(menu)menu.open=false;
    const vb=live.viewBox&&live.viewBox.baseVal;
    const w=(vb&&vb.width)||Number(live.getAttribute('width'))||live.clientWidth||1;
    const h=(vb&&vb.height)||Number(live.getAttribute('height'))||live.clientHeight||1;
    const scale=2;
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale));
    canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');
    const img=new Image();
    const url=URL.createObjectURL(new Blob([text],{type:'image/svg+xml;charset=utf-8'}));
    img.onload=function(){
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(function(blob){if(blob)downloadBlob(activeFilename('png'),blob);},'image/png');
    };
    img.onerror=function(){URL.revokeObjectURL(url);};
    img.src=url;
  }

  function stageOn(stage){return !stage||enabled[stage]!==false;}
  function nodeHidden(view,id){const n=view.nodes[id];return Boolean(n&&(!stageOn(n.maturity)||hiddenEvidence.get(view).has(n.evidenceState)));}
  function partHidden(view,id,partId){const part=partId&&view.nodes[id]&&(view.nodes[id].parts||[]).find(p=>p.id===partId);return Boolean(part&&!stageOn(part.maturity));}
  function edgeHidden(view,e){return !stageOn(e.maturity)||nodeHidden(view,e.from)||nodeHidden(view,e.to)||partHidden(view,e.from,e.fromPart)||partHidden(view,e.to,e.toPart);}
  function linkChips(links){
    if(!links||!links.length)return '';
    return '<div class="arch-chips">'+links.map(link=>{
      const text=esc(link.label);
      if(!link.href)return '<span class="arch-chip" title="Not linked: unsupported address">'+text+' (not linked)</span>';
      return '<a class="arch-chip arch-link" href="'+esc(link.href)+'" target="_blank" rel="noopener noreferrer">'+text+'</a>';
    }).join('')+'</div>';
  }
  function sourceLinks(node,edges){
    const links=[...(node.links||[])];
    for(const edge of edges)if(edge.links&&(edge.from===node.id||edge.to===node.id))links.push(...edge.links);
    return links;
  }
  function stageLabel(stage){const found=MATURITY.find(item=>item.id===stage);return found?found.label:stage;}

  function applyHighlight(){
    const view=currentView(),svg=currentSvg();
    if(!view||!svg)return;
    if(hoveredId&&nodeHidden(view,hoveredId))hoveredId=null;
    if(selectedId&&nodeHidden(view,selectedId))selectedId=null;
    const picked=selectedEdgeId?view.edges.find(e=>e.id===selectedEdgeId):null;
    if(!picked||edgeHidden(view,picked))selectedEdgeId=null;
    const nodeEls=[...svg.querySelectorAll('.uxb-node')];
    const edgeEls=[...svg.querySelectorAll('.uxb-edge')];
    const labelEls=[...svg.querySelectorAll('.uxb-label')];
    const groupEls=[...svg.querySelectorAll('.uxb-group')];

    for(const n of nodeEls){
      const hidden=nodeHidden(view,n.dataset.id);
      n.classList.toggle('is-hidden-maturity',hidden);
      for(const part of n.querySelectorAll('.uxb-part'))part.classList.toggle('is-hidden-maturity',!stageOn(part.dataset.maturity));
    }
    for(const el of [...edgeEls,...labelEls,...svg.querySelectorAll('.uxb-edge-hit')]){
      const edge=view.edges.find(item=>item.id===(el.dataset.id||el.dataset.edge));
      el.classList.toggle('is-hidden-maturity',edge?edgeHidden(view,edge):!stageOn(el.dataset.maturity));
    }
    for(const g of groupEls){
      const zoneIds=new Set([g.dataset.id,...groupEls.filter(c=>c.dataset.parent===g.dataset.id).map(c=>c.dataset.id)]);
      const members=nodeEls.filter(n=>zoneIds.has(n.dataset.zone));
      const visible=members.some(n=>!n.classList.contains('is-hidden-maturity'));
      g.classList.toggle('is-collapsed',members.length>0&&!visible);
    }
    for(const el of svg.querySelectorAll('.uxb-part')){
      const hide=!showInternals;
      el.classList.toggle('is-hidden-internals',hide);
      el.hidden=hide;
    }

    const focusId=(hoverHeld()?null:hoveredId)||selectedId;
    let focusSet=null;
    let activeEdgeIds=new Set();
    /** Highlight a list of authored ids: a line lights its two ends, and a part lights its box. */
    const focusOn=ids=>{
      focusSet=new Set(ids);
      for(const n of Object.values(view.nodes))if(Object.keys(n.partLabels).some(part=>focusSet.has(part)))focusSet.add(n.id);
      for(const e of view.edges)if(ids.includes(e.id)&&!edgeHidden(view,e)){activeEdgeIds.add(e.id);focusSet.add(e.from);focusSet.add(e.to);}
    };

    if(focusId&&view.nodes[focusId]&&!nodeHidden(view,focusId)){
      focusSet=new Set([focusId]);
      for(const e of view.edges){
        if(edgeHidden(view,e))continue;
        if(e.from===focusId||e.to===focusId){
          focusSet.add(e.from);focusSet.add(e.to);activeEdgeIds.add(e.id);
        }
      }
    }else if(selectedEdgeId){
      focusOn([selectedEdgeId]);
    }else if(activeInvariantId){
      const inv=view.invariants.find(i=>i.id===activeInvariantId);
      if(inv?.scope?.length)focusOn(inv.scope);
    }else if(activeFeedbackId){
      const feedbackItem=view.feedback.find(c=>c.id===activeFeedbackId);
      if(feedbackItem?.scope?.length)focusOn(feedbackItem.scope);
    }else if(activeStepId&&activeFlowId){
      const fl=view.flows.find(f=>f.id===activeFlowId);
      const st=fl?.steps.find(s=>s.id===activeStepId);
      if(st)focusOn(st.focus);
    }else if(activeFlowId){
      const fl=view.flows.find(f=>f.id===activeFlowId);
      if(fl){
        focusSet=new Set();
        for(const st of fl.steps)for(const id of st.focus)focusSet.add(id);
        for(const e of view.edges)if(!edgeHidden(view,e)&&(focusSet.has(e.id)||(focusSet.has(e.from)&&focusSet.has(e.to)))){activeEdgeIds.add(e.id);focusSet.add(e.from);focusSet.add(e.to);}
      }
    }

    const parentZone=new Map(groupEls.map(g=>[g.dataset.id,g.dataset.parent]));
    for(const n of nodeEls){
      const id=n.dataset.id,zone=n.dataset.zone;
      n.classList.toggle('is-selected',selectedId===id);
      n.classList.toggle('is-dimmed',Boolean(focusSet&&!focusSet.has(id)&&!focusSet.has(zone)&&!focusSet.has(parentZone.get(zone))));
    }
    for(const g of groupEls){
      const gid=g.dataset.id;
      const within=zone=>zone===gid||parentZone.get(zone)===gid;
      const anyChild=focusSet&&(nodeEls.some(n=>within(n.dataset.zone)&&focusSet.has(n.dataset.id))||groupEls.some(c=>c.dataset.parent===gid&&focusSet.has(c.dataset.id)));
      g.classList.toggle('is-dimmed',Boolean(focusSet&&!focusSet.has(gid)&&!focusSet.has(g.dataset.parent)&&!anyChild));
    }
    for(const e of edgeEls){
      const eid=e.dataset.id,hit=activeEdgeIds.has(eid);
      e.classList.toggle('is-hit',hit);
      e.classList.toggle('is-selected',selectedEdgeId===eid);
      e.classList.toggle('is-dimmed',Boolean(focusSet&&!hit));
    }
    for(const l of labelEls){
      const eid=l.dataset.edge,hit=activeEdgeIds.has(eid);
      l.classList.toggle('is-hit',hit);
      l.classList.toggle('is-dimmed',Boolean(focusSet&&!hit));
    }
    if(clearBtn)clearBtn.hidden=!(selectedId||selectedEdgeId||activeFlowId||activeInvariantId||activeFeedbackId);
    renderDetails(view,focusId);
  }

  /** The part of the drawing a reader can see. Under the drawing the open panel is docked over the bottom of the window. */
  function visibleArea(){
    const card=canvasCard.getBoundingClientRect(),panel=inspectorEl?.getBoundingClientRect();
    const floor=!panel||panel.left>=card.right?window.innerHeight:Math.min(window.innerHeight,panel.top);
    return {left:card.left,right:card.right,top:Math.max(card.top,0),bottom:Math.min(card.bottom,floor),floor:floor};
  }
  /** The first part, and each further one that fits into a space of that size together with those before it. */
  function fitting(els,width,height){
    let box=null;
    return els.filter(el=>{
      const q=el.getBoundingClientRect(),sum=box?{left:Math.min(box.left,q.left),right:Math.max(box.right,q.right),top:Math.min(box.top,q.top),bottom:Math.max(box.bottom,q.bottom)}:q;
      if(box&&(sum.right-sum.left>width||sum.bottom-sum.top>height))return false;
      box=sum;return true;
    });
  }
  /** With the drawing low in the window the docked panel cannot rise past the zoom buttons: it covers the whole drawing, hangs below the window, and moves up as the page scrolls. Scroll by what hangs below, after which it stays at its 8 px from the bottom. */
  function settlePanel(){
    if(covered()<0)return;
    const over=inspectorEl.getBoundingClientRect().bottom-(window.innerHeight-8);
    if(over>0)window.scrollBy(0,over);
  }
  /** Bring parts into the visible area, clear of the docked panel and of the zoom buttons: inside a zoomed drawing first, and by scrolling the page only for what is left. Parts too far apart to fit with the first are left out, and a first one too large to fit shows its middle, where its name is. */
  function reveal(...els){
    if(!canvasCard)return;
    settlePanel();
    // a zoomed card scrolls inside itself and clips what is above its top: low in the window it leaves only a sliver above the docked panel, so when no part is in it the card's top comes up, to show one there
    const top=canvasCard.getBoundingClientRect().top,sliver=visibleArea();
    const inSliver=el=>{const q=el.getBoundingClientRect(),x=(q.left+q.right)/2,y=(q.top+q.bottom)/2;return x>sliver.left&&x<sliver.right&&y>sliver.top&&y<sliver.bottom;};
    if(zoom>1&&covered()>=0&&top>8&&sliver.floor-sliver.top<${MIN_SLOT_PX}&&!els.some(el=>el&&el.getClientRects().length&&inSliver(el)))window.scrollBy(0,top-8);
    const room=visibleArea(),shown=fitting(els.filter(el=>el&&el.getClientRects().length),room.right-room.left-24,room.floor-24);
    if(!shown.length)return;
    const shift=(start,end,lo,hi)=>{
      const rects=shown.map(el=>el.getBoundingClientRect()),from=Math.min(...rects.map(q=>q[start])),to=Math.max(...rects.map(q=>q[end]));
      if(to-from>hi-lo)return shown.length>1?from-lo:(from+to-lo-hi)/2;
      return from<lo?from-lo:Math.max(0,Math.min(to-hi,from-lo));
    };
    let area=visibleArea();
    canvasCard.scrollLeft+=shift('left','right',area.left+12,area.right-12);
    const bar=zoomEl?.getBoundingClientRect(),under=bar&&shown.some(el=>el.getBoundingClientRect().right>bar.left);
    canvasCard.scrollTop+=shift('top','bottom',Math.max(area.top,under?bar.bottom:0)+12,area.bottom-12);
    area=visibleArea();
    const down=shift('top','bottom',(under?bar.height+8:0)+12,area.floor-12);
    if(down)window.scrollBy(0,down);
  }
  /** The boxes and line labels the highlight leaves lit, in the order ids names them. A named line counts as its label and its two boxes: the label first, or for a walkthrough step the box it starts from. */
  function litParts(ids,boxFirst){
    const view=currentView(),svg=currentSvg(),lit=new Map();
    for(const el of svg.querySelectorAll('.uxb-node:not(.is-dimmed):not(.is-hidden-maturity),.uxb-label.is-hit:not(.is-hidden-maturity)'))lit.set((el.dataset.edge?'line ':'box ')+(el.dataset.edge||el.dataset.id),el);
    const order=ids.flatMap(id=>{
      const line=view.edges.find(e=>e.id===id);
      return !line?['box '+id]:boxFirst?['box '+line.from,'line '+id,'box '+line.to]:['line '+id,'box '+line.from,'box '+line.to];
    });
    return [...new Set([...order.map(key=>lit.get(key)),...lit.values()])].filter(Boolean);
  }
  /** What stands for a line on screen: its label, else the point of its wire nearest to the middle of the visible drawing, else (a line without a wire) its two boxes. */
  function lineParts(id){
    const label=labelElement(id),wire=edgeElement(id)?.querySelector('path');
    if(label)return [label];
    if(!wire)return litParts([]);
    const area=visibleArea(),length=wire.getTotalLength(),place=i=>wire.getPointAtLength(length*i/200).matrixTransform(wire.getScreenCTM());
    const far=i=>{const p=place(i);return Math.hypot(p.x-(area.left+area.right)/2,p.y-(area.top+area.bottom)/2);};
    let near=0;
    for(let i=1;i<=200;i++)if(far(i)<far(near))near=i;
    return [{getClientRects:()=>[wire],getBoundingClientRect:()=>{const p=place(near);return new DOMRect(p.x-16,p.y-16,32,32);}}];
  }
  /** The ids a selected rule or feedback item, or the active walkthrough step, is about. */
  function pickedScope(){
    const view=currentView();
    if(activeInvariantId)return view.invariants.find(i=>i.id===activeInvariantId)?.scope||[];
    if(activeFeedbackId)return view.feedback.find(c=>c.id===activeFeedbackId)?.scope||[];
    return view.flows.find(f=>f.id===activeFlowId)?.steps.find(s=>s.id===activeStepId)?.focus||[];
  }
  /** What the reader picked: a box, a line, or everything a scope or a step names. */
  function pickedParts(){
    if(selectedId)return [...currentSvg().querySelectorAll('.uxb-node.is-selected')];
    if(selectedEdgeId)return lineParts(selectedEdgeId);
    return pickedScope().length?litParts(pickedScope(),Boolean(activeStepId)):[];
  }
  /** The filters that hide a box, a line or a zone, as maturity stages and evidence states; none when it is drawn. A zone is hidden when all its boxes are. */
  function hiddenBy(view,id){
    const by=[],add=(kind,key)=>{if(!by.some(f=>f.kind===kind&&f.key===key))by.push({kind:kind,key:key});};
    const boxBy=(boxId,partId)=>{
      const node=view.nodes[boxId];
      if(!node)return;
      if(!stageOn(node.maturity))add('maturity',node.maturity);
      if(hiddenEvidence.get(view).has(node.evidenceState))add('evidence',node.evidenceState);
      if(partHidden(view,boxId,partId))add('maturity',node.parts.find(p=>p.id===partId).maturity);
    };
    const line=view.edges.find(e=>e.id===id);
    if(view.nodes[id])boxBy(id);
    else if(line){
      if(!stageOn(line.maturity))add('maturity',line.maturity);
      boxBy(line.from,line.fromPart);boxBy(line.to,line.toPart);
    }else if(view.zones.some(z=>z.id===id)){
      const inside=Object.values(view.nodes).filter(n=>zoneChain(view,n).some(z=>z.id===id));
      if(inside.length&&inside.every(n=>nodeHidden(view,n.id)))for(const n of inside)boxBy(n.id);
    }
    return by;
  }
  /** What a rule, a feedback item or a walkthrough step names that a filter hides, with the filters and one button that turns them back off. The other boxes are dimmed, so without this the drawing shows nothing lit and does not say why. */
  function hiddenNote(view){
    const ids=pickedScope(),gone=ids.filter(id=>hiddenBy(view,id).length);
    if(!gone.length)return '';
    const by=[];
    for(const id of gone)for(const f of hiddenBy(view,id))if(!by.some(g=>g.kind===f.kind&&g.key===f.key))by.push(f);
    const name=f=>{const word=f.kind==='maturity'?stageLabel(f.key):(view.filters.find(o=>o.kind==='evidence'&&o.id===f.key)?.label||f.key).replace(/^Evidence · /,'');return 'the '+f.kind+' filter ('+esc(word)+')';};
    return '<div class="arch-hidden-note" role="note">'+(gone.length===ids.length?'Nothing it names is shown. ':'')+'Hidden by '+by.map(name).join(' and ')+': '+gone.map(id=>esc(nameOf(view,id))).join('; ')+'. '
      +'<button type="button" class="arch-btn" data-reveal-hidden>Show '+(gone.length===1?'it':'them')+'</button></div>';
  }
  /** Turn off the filters that hide what the picked item names. The button that was pressed is gone with the rebuilt details, so the focus goes to them, as for a picked feedback item. */
  function revealHidden(){
    const view=currentView();
    for(const id of pickedScope())for(const f of hiddenBy(view,id)){
      if(f.kind==='maturity')enabled[f.key]=true;
      else hiddenEvidence.get(view).delete(f.key);
    }
    renderMaturityMenu();applyHighlight();syncQuery();
    reveal(...pickedParts());
    const host=MODE==='inline'?detailStripEl:inspectorEl;
    (host.querySelector('[data-close-details]')||host).focus({preventScroll:true});
  }

  const zoomEl=document.getElementById('arch-zoom');
  /** 1 shows the whole width of the drawing; nothing is smaller than that. */
  let zoom=1,cardHeight=0;
  function maxZoom(){
    const svg=currentSvg(),shown=svg.getBoundingClientRect().width/zoom;
    return Math.max(2,${MAX_NAME_PX}*svg.viewBox.baseVal.width/(currentView().nameSize*shown));
  }
  /** How far the open panel, docked under the drawing, reaches over the card; -1 when it is closed or beside the drawing. */
  function covered(){
    if(!inspectorEl||!inspectorEl.classList.contains('is-open')||inspectorEl.getBoundingClientRect().left>=canvasCard.getBoundingClientRect().right)return -1;
    return Math.max(0,canvasCard.getBoundingClientRect().bottom-visibleArea().floor);
  }
  /** A zoomed drawing scrolls in its card both ways. The card may grow to three quarters of the window, or stay as tall as the whole drawing was. With a height to hold it keeps that, and can scroll its end clear of the docked panel, so the page and the zoom buttons stay where they are. */
  function sizeCard(held){
    const vb=currentSvg().viewBox.baseVal,whole=currentSvg().getBoundingClientRect().width/zoom*vb.height/vb.width+22;
    cardHeight=zoom>1?held:0;
    canvasCard.style.paddingBottom='';
    canvasCard.style.maxHeight=zoom>1?Math.ceil(cardHeight||Math.max(whole,window.innerHeight*.75))+'px':'';
    if(cardHeight)canvasCard.style.paddingBottom=10+Math.max(0,covered())+'px';
  }
  /** Zoom so that the point of the drawing at from ends up at to. A button press keeps the page where it is, so the button stays under the finger. */
  function zoomTo(next,from,to,keepPage){
    if(!zoomEl||!canvasCard)return;
    const svg=currentSvg(),max=maxZoom(),before=svg.getBoundingClientRect();
    const held=keepPage&&covered()>=0?cardHeight||canvasCard.offsetHeight:0;
    zoom=Math.min(max,Math.max(1,next));
    if(zoom<1.01)zoom=1;
    canvasCard.style.setProperty('--arch-zoom',String(zoom));
    sizeCard(held);
    if(zoom===1){canvasCard.scrollLeft=0;canvasCard.scrollTop=0;}
    if(from&&to){
      const off=()=>{const at=svg.getBoundingClientRect();return {x:at.left+(from.x-before.left)/before.width*at.width-to.x,y:at.top+(from.y-before.top)/before.height*at.height-to.y};};
      const first=off();
      canvasCard.scrollLeft+=first.x;canvasCard.scrollTop+=first.y;
      const rest=off().y;
      if(!keepPage&&Math.abs(rest)>=1)window.scrollBy(0,rest);
    }
    zoomEl.querySelector('.arch-zoom-level').textContent=Math.round(zoom*100)+'%';
    zoomEl.querySelectorAll('[data-zoom]').forEach(btn=>btn.setAttribute('aria-disabled',String(btn.getAttribute('data-zoom')==='in'?zoom>=max:zoom===1)));
  }
  function bindZoom(){
    if(!zoomEl||!canvasCard)return;
    zoomEl.querySelectorAll('[data-zoom]').forEach(btn=>btn.addEventListener('click',()=>{
      const area=visibleArea(),kind=btn.getAttribute('data-zoom'),place=el=>el.getBoundingClientRect();
      // what the reader picked stays in view, a label under 4 px tall too; once they have scrolled away from it, the middle of what they see counts
      const parts=pickedParts(),seen=parts.filter(el=>{const q=place(el);return Math.min(q.right,area.right)-Math.max(q.left,area.left)>=Math.min(4,q.width/2)&&Math.min(q.bottom,area.bottom)-Math.max(q.top,area.top)>=Math.min(4,q.height/2);});
      const q=seen.length?place(seen[0]):area,at={x:(q.left+q.right)/2,y:(q.top+q.bottom)/2};
      zoomTo(kind==='fit'?1:kind==='in'?zoom*1.5:zoom/1.5,at,at,true);
      const now=visibleArea();
      if(seen.length)reveal(...fitting([...seen,...parts.filter(el=>!seen.includes(el))],now.right-now.left-24,now.bottom-now.top-24));
    }));
    canvasCard.addEventListener('wheel',ev=>{
      if(!ev.ctrlKey&&!ev.metaKey)return;
      ev.preventDefault();
      const at={x:ev.clientX,y:ev.clientY},turn=ev.deltaY*(ev.deltaMode===1?16:1);
      zoomTo(zoom*Math.exp(-Math.max(-40,Math.min(40,turn))*.01),at,at);
    },{passive:false});
    let pinch=null;
    const fingers=ev=>{const a=ev.touches[0],b=ev.touches[1];return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,gap:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};};
    canvasCard.addEventListener('touchstart',ev=>{
      if(ev.touches.length!==2){pinch=null;return;}
      ev.preventDefault();
      const at=fingers(ev);pinch={at:at,gap:at.gap,zoom:zoom};
    },{passive:false});
    canvasCard.addEventListener('touchmove',ev=>{
      if(!pinch||ev.touches.length!==2)return;
      ev.preventDefault();
      const at=fingers(ev);
      zoomTo(pinch.zoom*at.gap/pinch.gap,pinch.at,at);
      pinch.at=at;
    },{passive:false});
    for(const name of ['touchend','touchcancel'])canvasCard.addEventListener(name,()=>{pinch=null;});
    // desktop Safari reports a trackpad pinch as gesture events, with the scale since the start, and zooms the whole page if they are let through
    let gesture=null;
    canvasCard.addEventListener('gesturestart',ev=>{
      ev.preventDefault();
      if(!pinch)gesture={at:{x:ev.clientX,y:ev.clientY},zoom:zoom};
    });
    canvasCard.addEventListener('gesturechange',ev=>{
      ev.preventDefault();
      if(!gesture)return;
      const at={x:ev.clientX,y:ev.clientY};
      zoomTo(gesture.zoom*ev.scale,gesture.at,at);
      gesture.at=at;
    });
    canvasCard.addEventListener('gestureend',ev=>{ev.preventDefault();gesture=null;});
    // a turned phone or a resized window shows the whole drawing again; a browser bar that slides away changes only the height
    let width=document.documentElement.clientWidth;
    window.addEventListener('resize',()=>{const now=document.documentElement.clientWidth;if(now!==width){width=now;zoomTo(1);}});
  }
  /** Beside the drawing the panel ends at the bottom of the window, wherever the page is scrolled to, and scrolls inside itself. */
  function sizePanel(){
    if(!inspectorEl||!canvasCard)return;
    const top=Math.max(8,canvasCard.getBoundingClientRect().top);
    inspectorEl.style.setProperty('--arch-panel-max',Math.max(240,window.innerHeight-top-8)+'px');
  }
  function inspectorHead(badge,title){
    return '<div class="arch-insp-head"><div><span class="arch-badge">'+esc(badge)+'</span><h2 class="arch-insp-title">'+esc(title)+'</h2></div>'
      +(inspectorEl.classList.contains('is-open')?'<button type="button" class="arch-btn" data-close-details>Close</button>':'')+'</div>';
  }

  function facet(label,body){return '<div class="arch-facet"><div class="arch-facet-label">'+esc(label)+'</div>'+body+'</div>';}
  function facetText(text){return '<p class="arch-facet-val">'+esc(text)+'</p>';}
  function pathChips(paths){return '<div class="arch-chips">'+paths.map(a=>'<span class="arch-chip">'+esc(a)+'</span>').join('')+'</div>';}
  /** Attributes and source paths on one flowing line, for the inline strip and the zone notes. */
  function moreText(item){
    return (item.attributes||[]).map(a=>'<div><strong>'+esc(a.label)+':</strong> '+esc(a.value)+'</div>').join('')+(item.artifacts?.length?pathChips(item.artifacts):'');
  }
  function lineEnds(view,e){return lineEndsText(view.nodes,e);}
  function lineButton(e,html){return '<button type="button" class="arch-line" data-edge-pick="'+esc(e.id)+'">'+html+'</button>';}
  function edgeBadge(e){return [e.maturity?stageLabel(e.maturity):'',e.statusLabel||e.status||'',e.forbidden?'not allowed':e.kind||''].filter(Boolean).join(' · ')||'line';}
  function zoneNote(zone){
    const status=zone.statusLabel||zone.status||'';
    if(!(status||zone.summary||zone.detail||zone.attributes?.length||zone.artifacts?.length))return '';
    return [status,zone.summary,zone.detail].filter(Boolean).map(text=>'<div>'+esc(text)+'</div>').join('')+moreText(zone);
  }
  function zoneChain(view,node){
    const chain=[];
    for(let z=view.zones.find(g=>g.id===node.group);z&&!chain.includes(z);z=view.zones.find(g=>g.id===z.parent))chain.push(z);
    return chain;
  }
  function nameOf(view,id){
    const edge=view.edges.find(e=>e.id===id),owner=Object.values(view.nodes).find(n=>Object.hasOwn(n.partLabels,id));
    return Object.hasOwn(view.nodes,id)?view.nodes[id].label:edge?(edge.label?edge.label+' ('+lineEnds(view,edge)+')':lineEnds(view,edge)):owner?owner.label+' › '+owner.partLabels[id]:view.zones.find(z=>z.id===id)?.label||id;
  }

  /** The default mark for each moment a step can name (CONTRACT-083); an authored tag replaces it. */
  const WHEN_MARK={throughout:'THROUGHOUT',before:'BEFORE',after:'AFTER',background:'IN THE BACKGROUND',scheduled:'SCHEDULED','on-failure':'ON FAILURE',optional:'IF NEEDED'};
  /** The active walkthrough step, or the walkthrough itself before its first step, with the buttons that move along it. */
  function walkDetails(view){
    const fl=view.flows.find(f=>f.id===activeFlowId);
    if(!fl)return null;
    const at=fl.steps.findIndex(s=>s.id===activeStepId),st=fl.steps[at];
    const mark=st?(st.when?(st.tag||WHEN_MARK[st.when]||st.when).toUpperCase():'Step '+fl.steps.slice(0,at+1).filter(s=>!s.when).length):'Walkthrough';
    const move=(step,label,off)=>'<button type="button" class="arch-btn" data-step-move="'+step+'"'+(off?' disabled':'')+'>'+label+'</button>';
    return {badge:st?fl.title+' · '+mark:mark,title:st?st.title:fl.title,text:st?[st.caption]:[fl.goal,fl.summary],
      nav:'<div class="arch-step-nav">'+(st?move(-1,'← Previous',at===0)+move(1,'Next →',at===fl.steps.length-1):move(1,'Start →',false))+'</div>'};
  }
  function moveStep(step){
    const steps=currentView().flows.find(f=>f.id===activeFlowId)?.steps||[];
    const next=steps[steps.findIndex(s=>s.id===activeStepId)+step];
    if(!next)return;
    activeStepId=next.id;clearSelection();
    renderFlows();applyHighlight();syncQuery();reveal(...pickedParts());
    const host=MODE==='inline'?detailStripEl:inspectorEl;
    (host.querySelector('[data-step-move="'+step+'"]:not(:disabled)')||host.querySelector('[data-step-move]:not(:disabled)'))?.focus({preventScroll:true});
  }

  const FEEDBACK_LABEL=/*__FEEDBACK_LABEL__*/;
  /** Each feedback item as a button that highlights what it is about, with its detail when full is set. */
  function feedbackList(feedback,full){
    return '<div class="arch-feedback-list">'+feedback.map(c=>'<button type="button" class="arch-feedback'+(c.id===activeFeedbackId?' is-active':'')+'" data-feedback-pick="'+esc(c.id)+'" aria-pressed="'+(c.id===activeFeedbackId)+'">'
      +'<span class="arch-feedback-kind"><span aria-hidden="true" class="arch-feedback-sign" data-kind="'+c.kind+'">'+(c.kind==='risk'?'!':'?')+'</span>'+FEEDBACK_LABEL[c.kind]+'</span> '
      +esc(c.text)+(full&&c.detail?' <span class="arch-feedback-detail">'+esc(c.detail)+'</span>':'')+'</button>').join('')+'</div>';
  }
  function pickFeedback(id){
    activeFeedbackId=activeFeedbackId===id?null:id;
    clearSelection();activeInvariantId=null;activeFlowId=null;activeStepId=null;
    renderInvariants();renderFlows();applyHighlight();syncQuery();
    reveal(...pickedParts());
    // a picked item opens its details above a list that can be long, so the focus goes to them, to their Close button when there is one; closing it returns to the item in the list
    const host=MODE==='inline'?detailStripEl:inspectorEl;
    const target=activeFeedbackId?host.querySelector('[data-close-details]')||host:[...host.querySelectorAll('[data-feedback-pick]')].find(btn=>btn.getAttribute('data-feedback-pick')===id);
    if(!target)return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest',inline:'nearest'});
  }

  function renderDetails(view,focusId){
    const n=focusId?view.nodes[focusId]:null;
    const line=!n&&selectedEdgeId?view.edges.find(e=>e.id===selectedEdgeId):null;
    const rule=!n&&!line&&activeInvariantId?view.invariants.find(i=>i.id===activeInvariantId):null;
    const feedbackItem=!n&&!line&&!rule&&activeFeedbackId?view.feedback.find(c=>c.id===activeFeedbackId):null;
    const walk=!n&&!line&&!rule&&!feedbackItem?walkDetails(view):null;
    const visEdges=view.edges.filter(e=>!edgeHidden(view,e));
    const partLabel=(id,part)=>view.nodes[id]?.partLabels[part]||part;
    const endName=(id,part)=>(view.nodes[id]?.label||id)+(part?' › '+partLabel(id,part):'');
    const ownPart=(id,part)=>part?' ('+partLabel(id,part)+')':'';
    // only a line with a direction is something a box uses or is used by; the others are connections, named by both ends as the line inspector does
    const oneWay=e=>e.directed&&!e.bidirectional;
    const uses=n?visEdges.filter(e=>e.from===n.id&&!e.forbidden&&oneWay(e)).map(e=>({target:endName(e.to,e.toPart)+ownPart(e.from,e.fromPart),label:e.label,implicit:e.implicit,edge:e})):[];
    const usedBy=n?visEdges.filter(e=>e.to===n.id&&!e.forbidden&&oneWay(e)).map(e=>({source:endName(e.from,e.fromPart)+ownPart(e.to,e.toPart),label:e.label,implicit:e.implicit,edge:e})):[];
    const joined=n?visEdges.filter(e=>(e.from===n.id||e.to===n.id)&&!e.forbidden&&!oneWay(e)):[];
    const forbidden=n?visEdges.filter(e=>(e.from===n.id||e.to===n.id)&&e.forbidden):[];
    const about=n||line?view.feedback.filter(c=>c.scope?.includes((n||line).id)):[];
    const aboutHtml=about.length?feedbackList(about,true):'';
    const drillIndex=n?.drilldown?VIEWS.findIndex(v=>v.id===n.drilldown||v.docId===n.drilldown):-1;
    const linksHtml=n?linkChips(sourceLinks(n,visEdges)):'';
    const hiddenHtml=!n&&!line?hiddenNote(view):'';

    if(MODE==='inline'&&detailStripEl){
      if(line){
        const text=[line.summary,line.why].filter(Boolean).map(esc).join(' ');
        detailStripEl.innerHTML='<strong>'+esc(line.label||lineEnds(view,line))+'</strong> <span class="arch-badge">'+esc(edgeBadge(line))+'</span>'+(text?' '+text:'')
          +'<div style="margin-top:2px"><strong>Connects:</strong> '+esc(lineEnds(view,line))+'</div>'+aboutHtml+moreText(line)+linkChips(line.links);
      }else if(feedbackItem){
        detailStripEl.innerHTML='<strong>'+esc(feedbackItem.text)+'</strong> <span class="arch-badge">'+FEEDBACK_LABEL[feedbackItem.kind]+'</span>'+(feedbackItem.detail?' '+esc(feedbackItem.detail):'')
          +(feedbackItem.scope?.length?'<div style="margin-top:2px"><strong>About:</strong> '+feedbackItem.scope.map(id=>esc(nameOf(view,id))).join('; ')+'</div>':'')+hiddenHtml+feedbackList(view.feedback);
      }else if(walk){
        detailStripEl.innerHTML='<strong>'+esc(walk.title)+'</strong> <span class="arch-badge">'+esc(walk.badge)+'</span> '+walk.text.filter(Boolean).map(esc).join(' ')+hiddenHtml+walk.nav;
      }else if(!n){
        detailStripEl.textContent='Hover or click any component, or click a line, to trace its upstream and downstream relationships.';
        if(view.feedback.length)detailStripEl.innerHTML+=feedbackList(view.feedback);
      }else{
        const badge=[n.maturity?stageLabel(n.maturity):'',n.statusLabel||n.status||n.role||''].filter(Boolean).join(' · ');
        const summary=n.summary||n.detail||'';
        const relParts=[];
        if(uses.length)relParts.push('<strong>Uses:</strong> '+uses.map(u=>lineButton(u.edge,esc(u.target)+(u.implicit&&u.label?' ('+esc(u.label)+')':''))).join(', '));
        if(usedBy.length)relParts.push('<strong>Used by:</strong> '+usedBy.map(u=>lineButton(u.edge,esc(u.source))).join(', '));
        if(joined.length)relParts.push('<strong>Connected:</strong> '+joined.map(e=>lineButton(e,esc(lineEnds(view,e))+(e.implicit&&e.label?' ('+esc(e.label)+')':''))).join(', '));
        if(forbidden.length)relParts.push('<strong>Forbidden:</strong> '+forbidden.map(f=>lineButton(f,esc(f.label||'no direct link'))).join(', '));
        detailStripEl.innerHTML='<strong>'+esc(n.label)+'</strong>'
          +(badge?' <span class="arch-badge">'+esc(badge)+'</span>':'')
          +(summary?' '+esc(summary):'')
          +(relParts.length?'<div style="margin-top:2px">'+relParts.join(' · ')+'</div>':'')
          +aboutHtml+moreText(n)
          +zoneChain(view,n).map(z=>{const note=zoneNote(z);return note?'<div style="margin-top:2px"><strong>Zone '+esc(z.label)+':</strong>'+note+'</div>':'';}).join('')
          +(linksHtml?'<div style="margin-top:4px">'+linksHtml+'</div>':'')
          +(drillIndex>=0?' <button class="arch-btn" style="margin-left:6px" data-jump-view="'+drillIndex+'">Open '+esc(VIEWS[drillIndex].title)+' →</button>':'');
      }
    }
    if(MODE==='standalone'&&inspectorEl){
      const shown=inspectorEl.querySelector('.arch-insp-title')?.textContent,tall=inspectorEl.offsetHeight;
      inspectorEl.classList.toggle('is-open',Boolean(selectedId||selectedEdgeId||activeInvariantId||activeFeedbackId||activeFlowId));
      if(line){
        let html=inspectorHead(edgeBadge(line),line.label||lineEnds(view,line));
        for(const text of [line.summary,line.why])if(text)html+='<p class="arch-insp-desc">'+esc(text)+'</p>';
        if(aboutHtml)html+=facet('Feedback',aboutHtml);
        html+=facet('Connects',facetText(lineEnds(view,line)));
        if(line.links?.length)html+=facet('Sources',linkChips(line.links));
        for(const attr of line.attributes||[])html+=facet(attr.label,facetText(attr.value));
        if(line.artifacts?.length)html+=facet('Owning Artifacts',pathChips(line.artifacts));
        inspectorEl.innerHTML=html;
      }else if(rule){
        inspectorEl.innerHTML=inspectorHead('Rule',rule.label)
          +(rule.value?'<p class="arch-insp-desc"><strong>'+esc(rule.value)+'</strong></p>':'')
          +(rule.detail?'<p class="arch-insp-desc">'+esc(rule.detail)+'</p>':'')
          +(rule.scope?.length?facet('Applies to',facetText(rule.scope.map(id=>nameOf(view,id)).join('; '))):'')+hiddenHtml;
      }else if(feedbackItem){
        inspectorEl.innerHTML=inspectorHead(FEEDBACK_LABEL[feedbackItem.kind],feedbackItem.text)
          +(feedbackItem.detail?'<p class="arch-insp-desc">'+esc(feedbackItem.detail)+'</p>':'')
          +(feedbackItem.scope?.length?facet('About',facetText(feedbackItem.scope.map(id=>nameOf(view,id)).join('; '))):'')+hiddenHtml
          +(view.feedback.length>1?facet('All feedback',feedbackList(view.feedback)):'');
      }else if(walk){
        inspectorEl.innerHTML=inspectorHead(walk.badge,walk.title)+walk.text.filter(Boolean).map(text=>'<p class="arch-insp-desc">'+esc(text)+'</p>').join('')+hiddenHtml+walk.nav;
      }else if(!n){
        inspectorEl.innerHTML=inspectorHead('Overview',view.title)
          +'<p class="arch-insp-desc">'+esc(view.takeaway||view.question)+'</p>'
          +(view.feedback.length?facet('Feedback',feedbackList(view.feedback)):'')
          +'<div class="arch-facet"><div class="arch-facet-label">How to explore</div><p class="arch-facet-val">Click any component to inspect its role, dependencies, attributes, and owning artifacts. Click a line to read what it carries. Hover to trace 1-hop connections. Zoom with the buttons above the drawing, by pinching it, or with Ctrl or Cmd and the wheel. With the keyboard, Tab to a component, use the arrow keys to move along its lines, and press Enter to select.</p></div>'
          +(view.question!==view.title&&view.takeaway?facet('Question',facetText(view.question)):'')
          +view.zones.map(z=>{const note=zoneNote(z);return note?facet('Zone: '+z.label,'<div class="arch-facet-val">'+note+'</div>'):'';}).join('')
          +(view.omissions.length?'<div class="arch-omissions"><strong>Omissions:</strong> '+view.omissions.map(esc).join(' ')+'</div>':'');
      }else{
        const badge=[n.maturity?stageLabel(n.maturity):'',n.statusLabel||[n.provider,n.role,n.status].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')||'Component';
        let html=inspectorHead(badge,n.label);
        if(n.summary||n.detail)html+='<p class="arch-insp-desc">'+esc(n.summary||n.detail)+'</p>';
        if(aboutHtml)html+=facet('Feedback',aboutHtml);
        if(linksHtml)html+='<div class="arch-facet"><div class="arch-facet-label">Sources</div>'+linksHtml+'</div>';
        for(const attr of (n.attributes||[])){
          html+='<div class="arch-facet"><div class="arch-facet-label">'+esc(attr.label)+'</div><p class="arch-facet-val">'+esc(attr.value)+'</p></div>';
        }
        if(uses.length||usedBy.length||joined.length||forbidden.length){
          const lines=[];
          if(uses.length)lines.push('<strong>Uses:</strong> '+uses.map(u=>lineButton(u.edge,esc(u.target)+(u.label?' — '+esc(u.label):''))).join('; '));
          if(usedBy.length)lines.push('<strong>Used by:</strong> '+usedBy.map(u=>lineButton(u.edge,esc(u.source)+(u.label?' — '+esc(u.label):''))).join('; '));
          if(joined.length)lines.push('<strong>Connected:</strong> '+joined.map(e=>lineButton(e,esc(lineEnds(view,e))+(e.label?' — '+esc(e.label):''))).join('; '));
          if(forbidden.length)lines.push('<strong>Prohibited:</strong> '+forbidden.map(f=>lineButton(f,esc(f.label||'no direct link'))).join('; '));
          html+='<div class="arch-facet"><div class="arch-facet-label">Connections</div><p class="arch-facet-val">'+lines.join('<br/>')+'</p></div>';
        }
        if(n.artifacts?.length)html+=facet('Owning Artifacts',pathChips(n.artifacts));
        for(const z of zoneChain(view,n)){const note=zoneNote(z);if(note)html+=facet('Zone: '+z.label,'<div class="arch-facet-val">'+note+'</div>');}
        if(drillIndex>=0){
          html+='<div><button class="arch-btn" data-jump-view="'+drillIndex+'">Drill down into '+esc(VIEWS[drillIndex].title)+' →</button></div>';
        }
        inspectorEl.innerHTML=html;
      }
      // shorter details under a pointer must not shorten the page and move the drawing; the scroll reset below lays the page out, so this comes first
      if(canvasCard)inspectorEl.style.minHeight=n&&!inspectorEl.classList.contains('is-open')?tall+'px':'';
      if(inspectorEl.querySelector('.arch-insp-title')?.textContent!==shown)inspectorEl.scrollTop=0;
      sizePanel();
      if(cardHeight&&!inspectorEl.classList.contains('is-open'))sizeCard(0);
      inspectorEl.querySelectorAll('[data-close-details]').forEach(btn=>btn.addEventListener('click',()=>{
        // closing a box or line opened during a walkthrough returns to its step
        if(selectedId||selectedEdgeId)clearSelection();
        else{activeInvariantId=null;activeFeedbackId=null;activeFlowId=null;activeStepId=null;}
        renderInvariants();renderFlows();applyHighlight();syncQuery();
      }));
    }
    for(const host of [inspectorEl,detailStripEl])if(host)host.querySelectorAll('[data-edge-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{selectedEdgeId=null;pickEdge(btn.getAttribute('data-edge-pick'),true);});
    });
    for(const host of [inspectorEl,detailStripEl])if(host)host.querySelectorAll('[data-feedback-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>pickFeedback(btn.getAttribute('data-feedback-pick')));
    });
    for(const host of [inspectorEl,detailStripEl])if(host)host.querySelectorAll('[data-reveal-hidden]').forEach(btn=>btn.addEventListener('click',revealHidden));
    for(const host of [inspectorEl,detailStripEl])if(host)host.querySelectorAll('[data-step-move]').forEach(btn=>{
      btn.addEventListener('click',()=>moveStep(Number(btn.getAttribute('data-step-move'))));
    });
    document.querySelectorAll('[data-jump-view]').forEach(btn=>{
      btn.addEventListener('click',()=>setView(Number(btn.getAttribute('data-jump-view')),{pushTrail:true}));
    });
  }

  /** The button the reader is on in a list that is about to be rebuilt, as an attribute name and value to find it again by. */
  function heldIn(container,names){
    const on=document.activeElement;
    return on&&container.contains(on)?names.map(name=>[name,on.getAttribute(name)]).find(pair=>pair[1]!==null)||null:null;
  }
  function holdAgain(container,held){
    if(held)[...container.querySelectorAll('['+held[0]+']')].find(btn=>btn.getAttribute(held[0])===held[1])?.focus({preventScroll:true});
  }

  function renderInvariants(){
    if(!invContainer)return;
    const view=currentView();
    if(!view.invariants.length){invContainer.innerHTML='';return;}
    const held=heldIn(invContainer,['data-inv']);
    invContainer.innerHTML=view.invariants.map(inv=>{
      const scoped=Boolean(inv.scope?.length),details=scoped||Boolean(inv.detail);
      return '<button type="button" class="arch-inv-pill'+(activeInvariantId===inv.id?' is-active':'')+'" data-inv="'+esc(inv.id)+'" data-scoped="'+scoped+'" data-details="'+details+'">'
        +'<span class="arch-inv-label">'+esc(inv.label)+'</span>'
        +(inv.value?'<span class="arch-inv-val">'+esc(inv.value)+'</span>':'')
        +'</button>';
    }).join('');
    holdAgain(invContainer,held);
    invContainer.querySelectorAll('[data-inv]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        if(btn.getAttribute('data-details')!=='true')return;
        const id=btn.getAttribute('data-inv');
        activeInvariantId=activeInvariantId===id?null:id;
        clearSelection();activeFlowId=null;activeStepId=null;activeFeedbackId=null;
        renderInvariants();renderFlows();applyHighlight();syncQuery();
        if(activeInvariantId)reveal(...pickedParts());
      });
    });
  }

  function renderFlows(){
    if(!flowsContainer)return;
    const view=currentView();
    if(!view.flows.length){flowsContainer.hidden=true;flowsContainer.innerHTML='';return;}
    flowsContainer.hidden=false;
    // the buttons are rebuilt below, so the one the reader is on is found again by its attribute and value
    const held=heldIn(flowsContainer,['data-flow-pick','data-step-pick']);
    const fl=view.flows.find(f=>f.id===activeFlowId)||null;
    let html='<div class="arch-flow-tabs"><span style="font-size:12px;font-weight:600;align-self:center;margin-right:4px">Flows:</span>';
    html+='<button type="button" class="arch-flow-btn'+(!fl?' is-active':'')+'" data-flow-pick="">All components</button>';
    for(const f of view.flows){
      html+='<button type="button" class="arch-flow-btn'+(fl?.id===f.id?' is-active':'')+'" data-flow-pick="'+esc(f.id)+'">'+esc(f.title)+'</button>';
    }
    html+='</div>';
    if(fl){
      for(const text of [fl.goal,fl.summary])if(text)html+='<div style="font-size:12.5px;color:var(--arch-muted)">'+esc(text)+'</div>';
      let num=0;
      html+='<div class="arch-flow-steps">'+fl.steps.map(st=>{
        const mark=st.when?(st.tag||WHEN_MARK[st.when]||st.when).toUpperCase():String(++num);
        return '<button type="button" class="arch-step'+(activeStepId===st.id?' is-active':'')+'" data-step-pick="'+esc(st.id)+'">'
          +'<span class="arch-step-num">'+esc(mark)+'</span>'
          +'<div><div class="arch-step-title">'+esc(st.title)+'</div>'+(st.caption?'<div class="arch-step-cap">'+esc(st.caption)+'</div>':'')+'</div>'
          +'</button>';
      }).join('')+'</div>';
      if(fl.invariant)html+='<div class="arch-flow-inv"><strong>Key invariant:</strong> '+esc(fl.invariant)+'</div>';
    }
    flowsContainer.innerHTML=html;
    holdAgain(flowsContainer,held);
    flowsContainer.querySelectorAll('[data-flow-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const id=btn.getAttribute('data-flow-pick')||null;
        activeFlowId=id;activeStepId=null;clearSelection();activeInvariantId=null;activeFeedbackId=null;
        renderFlows();renderInvariants();applyHighlight();syncQuery();
      });
    });
    flowsContainer.querySelectorAll('[data-step-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const sid=btn.getAttribute('data-step-pick');
        activeStepId=activeStepId===sid?null:sid;clearSelection();
        renderFlows();applyHighlight();syncQuery();reveal(...pickedParts());
      });
    });
    // keep the active card in sight when the row of steps is wider than the window
    const card=activeStepId&&flowsContainer.querySelector('.arch-step.is-active');
    if(card)card.parentElement.scrollLeft=card.offsetLeft-card.parentElement.offsetLeft;
  }

  function pickNode(el,id){
    selectedId=selectedId===id?null:id;selectedEdgeId=null;activeInvariantId=null;activeFeedbackId=null;
    renderInvariants();applyHighlight();
    if(selectedId)reveal(el);
  }
  function edgeElement(id){return [...(currentSvg()?.querySelectorAll('.uxb-edge')||[])].find(el=>el.dataset.id===id);}
  function labelElement(id){return [...(currentSvg()?.querySelectorAll('.uxb-label')||[])].find(el=>el.dataset.edge===id);}
  /** Select a line. It may be off screen when picked from the details, and the panel it opens can cover it, so the drawing scrolls to it. */
  function pickEdge(id,fromDetails){
    selectedEdgeId=selectedEdgeId===id?null:id;selectedId=null;activeInvariantId=null;activeFeedbackId=null;
    if(fromDetails)hoveredId=null;
    renderInvariants();applyHighlight();
    if(!selectedEdgeId)return;
    settlePanel();
    if(fromDetails){
      lineOrigin=null;
      const el=edgeElement(id);
      if(el)el.focus({preventScroll:true});
      else if(inspectorEl)inspectorEl.focus({preventScroll:true});
    }
    reveal(...lineParts(id));
  }
  /** Arrow keys walk the visible lines of one component and come back to it. Returns false when it has none. */
  function stepLine(svg,nodeId,edgeId,step){
    const view=currentView();
    const lines=view.edges.filter(e=>!e.implicit&&!edgeHidden(view,e)&&(e.from===nodeId||e.to===nodeId));
    if(!lines.length)return false;
    const stops=[null,...lines.map(e=>e.id)],next=stops[(stops.indexOf(edgeId)+step+stops.length)%stops.length];
    lineOrigin=nodeId;
    const target=next?edgeElement(next):[...svg.querySelectorAll('.uxb-node')].find(el=>el.dataset.id===nodeId);
    target.focus({preventScroll:true});
    reveal(next?labelElement(next)||target:target);
    return true;
  }
  /** Where the wide hit paths of several lines overlap, the line closest to the click. */
  function nearestEdge(at){
    const near=document.elementsFromPoint(at.clientX,at.clientY).filter(el=>el.classList.contains('uxb-edge-hit'));
    if(near.length<2)return null;
    const far=path=>{
      const length=path.getTotalLength(),scale=path.getScreenCTM(),steps=Math.min(800,Math.ceil(length*scale.a/2));
      let best=Infinity;
      for(let i=0;i<=steps;i++){const p=path.getPointAtLength(length*i/steps).matrixTransform(scale);best=Math.min(best,Math.hypot(p.x-at.clientX,p.y-at.clientY));}
      return best;
    };
    return near.map(el=>[far(el),el.dataset.id]).sort((a,b)=>a[0]-b[0])[0][1];
  }
  /** A browser may move a tap beside a line to the larger box next to it, so a tap that began on a line picks the line. */
  function bindTaps(){
    if(!canvasCard)return;
    let finger=null;
    canvasCard.addEventListener('pointerdown',ev=>{finger=ev.pointerType==='touch'?{clientX:ev.clientX,clientY:ev.clientY}:null;});
    canvasCard.addEventListener('click',ev=>{
      const at=finger;finger=null;
      if(!at||!ev.target.closest('.uxb-node'))return;
      const line=document.elementFromPoint(at.clientX,at.clientY)?.closest('.uxb-edge,.uxb-edge-hit');
      if(line){ev.stopPropagation();pickEdge(nearestEdge(at)||line.dataset.id);}
    },true);
  }
  /** What a screen reader adds for the feedback item marks on a box or line. */
  function raisedOn(view,id){return [...new Set((view?.feedback||[]).filter(c=>c.scope?.includes(id)).map(c=>', '+FEEDBACK_LABEL[c.kind].toLowerCase()))].join('');}
  const ARROWS={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1};
  function bindEdges(svg,view){
    const edgeEls=[...svg.querySelectorAll('.uxb-edge')];
    if(!edgeEls.length||!view)return;
    // Wide invisible copies sit under the lines, so a click near a line finds it and a click on one finds that one.
    const hits=document.createElementNS('http://www.w3.org/2000/svg','g');
    hits.setAttribute('class','uxb-edge-hits');
    for(const el of edgeEls){
      const id=el.dataset.id,edge=view.edges.find(e=>e.id===id),hit=document.createElementNS('http://www.w3.org/2000/svg','path');
      hit.setAttribute('class','uxb-edge-hit');hit.setAttribute('d',el.querySelector('path').getAttribute('d'));hit.dataset.id=id;
      hits.appendChild(hit);
      for(const target of [el,hit])target.addEventListener('click',ev=>pickEdge(nearestEdge(ev)||id));
      el.setAttribute('tabindex','-1');
      el.setAttribute('role','button');
      el.setAttribute('aria-label','Line'+(edge.label?' '+edge.label:'')+': '+lineEnds(view,edge)+raisedOn(view,id));
      el.addEventListener('focus',()=>labelElement(id)?.classList.add('is-focused'));
      el.addEventListener('blur',()=>labelElement(id)?.classList.remove('is-focused'));
      el.addEventListener('keydown',ev=>{
        const origin=lineOrigin||edge.from;
        if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pickEdge(id);}
        else if(ARROWS[ev.key]){if(stepLine(svg,origin,id,ARROWS[ev.key]))ev.preventDefault();}
        // Lines are not tab stops: Tab goes on from the component they were reached from.
        else if(ev.key==='Tab')[...svg.querySelectorAll('.uxb-node')].find(n=>n.dataset.id===origin)?.focus({preventScroll:true});
      });
    }
    edgeEls[0].before(hits);
    svg.querySelectorAll('.uxb-label').forEach(label=>label.addEventListener('click',()=>pickEdge(label.dataset.edge)));
  }

  function bindSvg(svg,viewIndex){
    const view=VIEWS[viewIndex];
    bindEdges(svg,view);
    svg.querySelectorAll('.uxb-node').forEach(node=>{
      const id=node.dataset.id;
      const meta=view?.nodes?.[id];
      const drillIndex=findDrillIndex(meta?.drilldown);
      if(drillIndex>=0){
        node.classList.add('has-drilldown');
        node.dataset.drilldown=String(drillIndex);
        node.addEventListener('dblclick',ev=>{ev.preventDefault();setView(drillIndex,{pushTrail:true});});
      }
      node.setAttribute('tabindex','0');
      node.setAttribute('role','button');
      const raised=raisedOn(view,id);
      if(raised&&meta)node.setAttribute('aria-label',[meta.label,meta.detail].filter(Boolean).join(', ')+raised);
      node.addEventListener('pointerenter',ev=>{if(ev.pointerType==='touch')return;hoveredId=id;if(!hoverHeld())applyHighlight();});
      node.addEventListener('pointerleave',ev=>{if(ev.pointerType==='touch')return;hoveredId=null;if(!hoverHeld())applyHighlight();});
      node.addEventListener('click',()=>pickNode(node,id));
      node.addEventListener('keydown',ev=>{
        if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pickNode(node,id);}
        else if(ARROWS[ev.key]&&stepLine(svg,id,null,ARROWS[ev.key]))ev.preventDefault();
      });
    });
  }

  function renderMaturityMenu(){
    const root=document.getElementById('arch-maturity');
    const panel=document.getElementById('arch-maturity-panel');
    const view=currentView();
    if(!root||!panel||!view)return;
    root.hidden=view.filters.length===0;
    root.querySelector("summary").textContent=view.filterTitle;
    const hidden=hiddenEvidence.get(view);
    panel.innerHTML=view.filters.map(option=>{
      const on=option.kind==="maturity"?stageOn(option.id):!hidden.has(option.id);
      return '<label class="arch-check"><input type="checkbox" data-'+option.kind+'-stage="'+esc(option.id)+'"'+(on?' checked':'')+' /> '+esc(option.label)+' <span class="arch-count">'+option.count+'</span></label>';
    }).join("");
    panel.querySelectorAll("input").forEach(input=>{
      input.addEventListener("change",()=>{
        const {maturityStage,evidenceStage}=input.dataset;
        if(maturityStage)enabled[maturityStage]=input.checked;
        else if(input.checked)hidden.delete(evidenceStage);
        else hidden.add(evidenceStage);
        applyHighlight();syncQuery();
      });
    });
  }

  function setView(idx,opts){
    const preserve=typeof opts==='boolean'?opts:Boolean(opts&&opts.preserve);
    const pushTrail=typeof opts==='object'&&opts?opts.pushTrail:undefined;
    if(pushTrail&&idx!==activeViewIndex)navStack=[...navStack,activeViewIndex];
    else if(pushTrail===undefined&&!preserve)navStack=[];
    activeViewIndex=idx;
    if(!preserve){clearSelection();activeFlowId=null;activeStepId=null;activeInvariantId=null;activeFeedbackId=null;}
    viewEls.forEach((el,i)=>el.classList.toggle('is-active',i===idx));
    viewTabEls.forEach((el,i)=>{el.classList.toggle('is-active',i===idx);el.setAttribute('aria-selected',String(i===idx));});
    const view=currentView();
    zoomTo(1);
    if(titleEl)titleEl.textContent=view.title;
    if(subtitleEl)subtitleEl.textContent=view.takeaway||view.question;
    if(canvasCard)canvasCard.classList.toggle('is-overview',!showInternals);
    renderBreadcrumbs();renderInvariants();renderFlows();renderMaturityMenu();applyHighlight();syncQuery();
  }

  const params=new URLSearchParams(location.search);
  const viewParam=params.get('view');
  const flowParam=params.get('flow');
  const stepParam=params.get('step');
  const internalsParam=params.get('internals');
  const plannedParam=params.get('planned');
  const hideParam=params.get('hide');
  const detailsParam=params.get('details');
  const themeParam=params.get('theme');
  if(internalsParam==='0'||internalsParam==='1')showInternals=internalsParam==='1';
  if(hideParam)for(const id of hideParam.split(','))if(MATURITY.some(stage=>stage.id===id))enabled[id]=false;
  if(plannedParam==='0'||plannedParam==='1')enabled.planned=plannedParam==='1';
  if(detailsParam==='0'&&compactToggle){compactToggle.checked=true;if(canvasCard)canvasCard.classList.toggle('is-compact-canvas',true);}
  if(themeParam==='light'||themeParam==='dark')themeMode=themeParam;
  if(internalsToggle)internalsToggle.checked=showInternals;
  applyTheme(themeMode);
  let initialIndex=0;
  if(viewParam){
    const found=VIEWS.findIndex(function(v){return v.id===viewParam||v.docId===viewParam;});
    if(found>=0)initialIndex=found;
  }
  const initialView=VIEWS[initialIndex];
  const evidenceParam=params.get('hide-evidence')?.split(',')??[];
  for(const option of initialView.filters)if(option.kind==='evidence'&&evidenceParam.includes(option.id))hiddenEvidence.get(initialView).add(option.id);
  if(initialView&&flowParam&&initialView.flows.some(function(f){return f.id===flowParam;})){
    activeFlowId=flowParam;
    const flow=initialView.flows.find(function(f){return f.id===flowParam;});
    if(flow&&stepParam&&flow.steps.some(function(s){return s.id===stepParam;}))activeStepId=stepParam;
  }

  viewEls.forEach((v,i)=>{const s=v.querySelector('svg');if(s)bindSvg(s,i);});
  viewTabEls.forEach(btn=>btn.addEventListener('click',()=>setView(Number(btn.getAttribute('data-view-tab')))));
  if(compactToggle)compactToggle.addEventListener('change',e=>{if(canvasCard)canvasCard.classList.toggle('is-compact-canvas',e.target.checked);syncQuery();});
  if(internalsToggle)internalsToggle.addEventListener('change',e=>{showInternals=e.target.checked;if(canvasCard)canvasCard.classList.toggle('is-overview',!showInternals);applyHighlight();syncQuery();});
  document.querySelectorAll('[data-theme]').forEach(btn=>btn.addEventListener('click',()=>{applyTheme(btn.getAttribute('data-theme'));syncQuery();}));
  const downloadSvgBtn=document.getElementById('arch-download-svg');
  const downloadPngBtn=document.getElementById('arch-download-png');
  if(downloadSvgBtn)downloadSvgBtn.addEventListener('click',downloadSvg);
  if(downloadPngBtn)downloadPngBtn.addEventListener('click',downloadPng);
  if(clearBtn)clearBtn.addEventListener('click',()=>{clearSelection();activeFlowId=null;activeStepId=null;activeInvariantId=null;activeFeedbackId=null;renderInvariants();renderFlows();applyHighlight();syncQuery();});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){clearSelection();activeFlowId=null;activeStepId=null;activeInvariantId=null;activeFeedbackId=null;renderInvariants();renderFlows();applyHighlight();syncQuery();}});
  /*__PPTX_CLICK__*/
  bindZoom();bindTaps();
  window.addEventListener('scroll',sizePanel,{passive:true});
  window.addEventListener('resize',sizePanel);
  setView(initialIndex,true);
  reveal(...pickedParts());
})();`;

/** Render one or more `flow`/`architecture` documents into a self-contained, theme-aware interactive HTML page or inline widget. */
export function renderArchitectureHtml(input:Document|Document[],options:ArchitectureHtmlOptions={}):ArchitectureHtmlResult {
 const docs=Array.isArray(input)?input:[input];
 if(!docs.length)return {ok:false,diagnostics:[{code:'PRESENTATION_DOCUMENT',path:'/',message:'Expected at least one UMF document.',severity:'error'}]};
 const mode=options.mode??'standalone';
 const compact=options.compact??(mode==='inline');
 const edgeLabels=options.edgeLabels??(mode==='inline'?'on-focus':'always');
 const svgOptions:ArchitectureSvgOptions={
  width:options.width,
  compact,
  staticColors:false,
  transparentBackground:mode==='inline',
  edgeLabels,
  showTitle:options.showTitle??false,
  showLegend:mode==='standalone'
 };
 const rendered:{doc:Document;visual:Visual;svg:string;summary:ArchitectureHtmlViewSummary;runtime:RuntimeView}[]=[];
 // ids a drilldown can open; an unreadable document is left for the renderer to report
 const peek=(doc:Document)=>{try{return getVisual(doc);}catch{return undefined;}};
 const bundleIds=new Set(docs.flatMap(doc=>{const v=peek(doc);return v?[v.id,doc.id]:[];}));
 for(const doc of docs){
  const own=peek(doc);
  const drilldownNodes=(own?.nodes??[]).filter(n=>n.drilldown&&n.drilldown!==own!.id&&n.drilldown!==doc.id&&bundleIds.has(n.drilldown)).map(n=>n.id);
  const res=renderArchitectureSvg(doc,{...svgOptions,drilldownNodes});
  if(!res.ok)return res;
  const visual=getVisual(doc);
  rendered.push({
   doc,visual,svg:res.svg,
   summary:{id:visual.id,title:visual.title??visual.question,width:res.width,height:res.height,elementMap:res.elementMap,omissions:htmlOmissions(visual,res.omissions,mode),approximations:res.approximations},
   runtime:buildRuntimeView(doc,visual,res.layout,mode==='standalone')
  });
 }
 const primary=rendered[0]!;
 const pageTitle=options.title??primary.summary.title;
 const viewTabs=rendered.length>1
  ?`<div class="arch-tabs" role="tablist">${rendered.map((r,i)=>`<button type="button" role="tab" aria-selected="${i===0}" class="arch-tab${i===0?' is-active':''}" data-view-tab="${i}">${esc(r.summary.title)}</button>`).join('')}</div>`
  :mode==='standalone'
   ?`<div style="font-weight:600;color:var(--arch-muted)">Click any component or line to inspect · Hover to trace connections</div>`
   :'';

 const header=mode==='standalone'
  ?`<header class="arch-header"><div><h1 id="arch-title">${esc(pageTitle)}</h1><p id="arch-subtitle">${esc(primary.visual.takeaway??primary.visual.question)}</p></div><div id="arch-invariants" class="arch-invariants"></div></header>`
  :`<div class="arch-inline-head"><h1 id="arch-title">${esc(pageTitle)}</h1><p id="arch-subtitle">${esc(primary.visual.takeaway??primary.visual.question)}</p></div>`;
 const controls=`<div class="arch-bar">${viewTabs}<div class="arch-controls">${maturityMenu(primary.runtime)}<label class="arch-check"><input id="arch-toggle-internals" type="checkbox" checked /> Internals</label><label class="arch-check"><input id="arch-toggle-compact-canvas" type="checkbox" /> Compact canvas</label><div class="arch-theme" role="group" aria-label="Theme"><button type="button" class="arch-btn" data-theme="light" aria-pressed="false">Light</button><button type="button" class="arch-btn" data-theme="dark" aria-pressed="false">Dark</button><button type="button" class="arch-btn is-active" data-theme="system" aria-pressed="true">System</button></div><details class="arch-download" id="arch-download"><summary class="arch-btn">Download</summary><div class="arch-download-menu" role="menu"><button type="button" class="arch-btn" id="arch-download-svg" role="menuitem">Download SVG</button><button type="button" class="arch-btn" id="arch-download-png" role="menuitem">Download PNG</button><button type="button" class="arch-btn" id="arch-download-pptx" role="menuitem">Download PPTX</button></div></details><button type="button" id="arch-clear" class="arch-btn" hidden>Reset</button></div></div><nav id="arch-breadcrumbs" class="arch-breadcrumbs" aria-label="Drilldown path" hidden></nav>`;
 const canvas=`<div class="arch-canvas-card">${rendered.map((r,i)=>`<div class="arch-view${i===0?' is-active':''}" data-view-index="${i}">${r.svg.trim()}</div>`).join('')}</div>`;
 const main=mode==='standalone'
  ?`<section id="arch-flows" class="arch-flows" hidden></section><div class="arch-main"><div class="arch-canvas"><div id="arch-zoom" class="arch-zoom" role="group" aria-label="Zoom the drawing"><button type="button" class="arch-btn" data-zoom="out" aria-label="Zoom out">−</button><span class="arch-zoom-level" role="status">100%</span><button type="button" class="arch-btn" data-zoom="in" aria-label="Zoom in">+</button><button type="button" class="arch-btn" data-zoom="fit" aria-label="Fit the whole drawing">Fit</button></div>${canvas}</div><aside id="arch-inspector" class="arch-inspector" tabindex="-1" aria-live="polite"></aside></div>`
  :`${canvas}<div class="arch-detail-strip"><div id="arch-detail-text" class="arch-detail-text" tabindex="-1"></div></div>`;

 const script=RUNTIME_SCRIPT
  .replace('/*__PPTX__*/','const buildArchitecturePptx=('+buildArchitecturePptx.toString()+');')
  .replace('/*__FEEDBACK_LABEL__*/',JSON.stringify(FEEDBACK_LABEL))
  .replace('/*__LINE_ENDS__*/','const lineEndsText=('+lineEndsText.toString()+');')
  .replace('/*__PPTX_CLICK__*/',PPTX_CLICK);
 const html=`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(pageTitle)}</title>
<style>${CSS}</style>
</head>
<body class="${mode==='inline'?'arch-inline':'arch-standalone'}">
<script>(function(){var theme=new URLSearchParams(location.search).get('theme');if(theme==='light')document.body.classList.add('theme-light');else if(theme==='dark')document.body.classList.add('theme-dark');})();</script>
<div class="arch-shell">
${header}
${controls}
${main}
</div>
<script>
window.__UMF_ARCH_MODE__=${scriptJson(mode)};
window.__UMF_ARCH_MATURITY__=${scriptJson(MATURITY_CATALOG)};
window.__UMF_ARCH_VIEWS__=${scriptJson(rendered.map(r=>r.runtime))};
${script}
</script>
</body>
</html>
`;
 return {ok:true,profileId:'umf.visual.presentation/1',html,views:rendered.map(r=>r.summary)};
}
