// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Self-contained interactive HTML renderer for one or more `flow`/`architecture` documents (`umf.visual` 1.5.0 and 1.6.0).
 * Pure browser-compatible TypeScript with zero external dependencies, CDN links, or native runtimes:
 * builds directly on `renderArchitectureSvg` and its semantic `data-*` DOM contract.
 * The page deep-links the open view, walkthrough step, internals, planned edges, and theme through the
 * query string, and can download the active view as SVG or PNG.
 */
import type {Document} from '@umf/core';
import type {Visual,VisualEdge,VisualNode} from '../extensions/visual';
import {readPresentationVisual} from './read';
import type {PresentationApproximation,PresentationDiagnostic,PresentationElement,PresentationOmission} from './index';
import {renderArchitectureSvg,type ArchitectureSvgOptions} from './architecture-svg';
import type {ArchLayout} from './architecture-layout';
import {architecturePptxPayload,buildArchitecturePptx,type ArchitecturePptxPayload} from './architecture-pptx';
import {ARCHITECTURE_MATURITY,MATURITY_MENU_LABEL,resolveArchitectureMaturity,architectureLinkTarget,type ArchitectureMaturity} from './architecture-maturity';

export interface ArchitectureHtmlOptions {
 /** `'standalone'` (default): full page with header invariant pills, side inspector, and flow switcher. `'inline'`: flush compact widget with top bar and bottom detail strip. */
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
 maturity?:ArchitectureMaturity;summary?:string;attributes?:{label:string;value:string}[];artifacts?:string[];
 links?:RuntimeLink[];parts?:RuntimePart[];drilldown?:string;zone:string;partLabels:Record<string,string>;
}
interface RuntimeEdge {
 id:string;from:string;to:string;fromPart?:string;toPart?:string;label:string;why?:string;kind?:string;status?:string;statusLabel?:string;
 maturity?:ArchitectureMaturity;summary?:string;planned:boolean;forbidden:boolean;implicit:boolean;bidirectional:boolean;
 links?:RuntimeLink[];
}
interface RuntimeFlow {
 id:string;title:string;summary?:string;goal?:string;invariant?:string;
 steps:{id:string;title:string;caption?:string;focus:string[];when?:string;tag?:string}[];
}
interface RuntimeInvariant {id:string;label:string;value?:string;detail?:string;scope?:string[]}
interface RuntimeView {
 id:string;docId:string;title:string;question:string;takeaway?:string;
 hasPlanned:boolean;hasForbidden:boolean;
 nodes:Record<string,RuntimeNode>;edges:RuntimeEdge[];invariants:RuntimeInvariant[];flows:RuntimeFlow[];
 omissions:string[];
 pptx:ArchitecturePptxPayload;
}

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
function maturityCounts(view:RuntimeView):Partial<Record<ArchitectureMaturity,number>> {
 const counts:Partial<Record<ArchitectureMaturity,number>>={};
 const add=(stage?:ArchitectureMaturity)=>{if(stage)counts[stage]=(counts[stage]??0)+1;};
 for(const node of Object.values(view.nodes)){add(node.maturity);for(const part of node.parts??[])add(part.maturity);}
 for(const edge of view.edges)add(edge.maturity);
 return counts;
}
function maturityMenu(view:RuntimeView):string {
 const counts=maturityCounts(view);
 const present=MATURITY_CATALOG.filter(stage=>counts[stage.id]);
 const panel=present.map(stage=>`<label class="arch-check"><input type="checkbox" data-maturity-stage="${stage.id}" checked /> ${esc(stage.label)} <span class="arch-count">${counts[stage.id]}</span></label>`).join('');
 return `<details class="arch-maturity" id="arch-maturity"${present.length?'':' hidden'}><summary>Maturity</summary><div id="arch-maturity-panel" class="arch-maturity-panel">${panel}</div></details>`;
}

/** What the page and its PowerPoint download leave out, in place of the static drawing's link notes. */
function htmlOmissions(visual:Visual,drawn:PresentationOmission[]):PresentationOmission[] {
 const out=drawn.filter(o=>!o.sourcePath.endsWith('/links'));
 const base='/extensions/umf.visual';
 const links=(list:VisualNode['links'],path:string)=>(list??[]).forEach((link,i)=>{if(!architectureLinkTarget(link.href))out.push({sourcePath:path+'/links/'+i+'/href',reason:'Not linked: the address is not an http, https, or mailto URL or a same-site path.'});});
 const stage=(maturity:string|undefined,path:string)=>{if(maturity)out.push({sourcePath:path+'/maturity',reason:'Maturity is not drawn in the PowerPoint download.'});};
 (visual.nodes??[]).forEach((n,i)=>{
  links(n.links,base+'/nodes/'+i);
  stage(n.maturity,base+'/nodes/'+i);
  (n.parts??[]).forEach((part,j)=>{if(part.maturity)out.push({sourcePath:base+'/nodes/'+i+'/parts/'+j+'/maturity',reason:'Part maturity is used by the maturity filter but not drawn, including in the PowerPoint download.'});});
 });
 (visual.edges??[]).forEach((e,i)=>{
  links(e.links,base+'/edges/'+i);
  if(e.maturity)out.push({sourcePath:base+'/edges/'+i+'/maturity',reason:'Connection maturity is used by the maturity filter but not drawn, including in the PowerPoint download.'});
 });
 return out;
}

function buildRuntimeView(doc:Document,visual:Visual,layout:ArchLayout,showLegend:boolean):RuntimeView {
 const nodes:Record<string,RuntimeNode>={};
 for(const b of layout.boxes){
  const n=b.node;
  const parts=runtimeParts(n.parts);
  nodes[n.id]={
   id:n.id,label:n.label,detail:n.detail,role:n.role,provider:n.provider,status:n.status,
   statusLabel:n.statusLabel,summary:n.summary,attributes:n.attributes,artifacts:n.artifacts,
   ...(parts?{parts}:{}),drilldown:n.drilldown,zone:b.zone,...maturityFields(n,'node'),
    partLabels:Object.fromEntries((n.parts??[]).flatMap(p=>p.id?[[p.id,p.label]]:[]))
  };
 }
 const edges:RuntimeEdge[]=[
  ...layout.routes.map(r=>({
   id:r.id,from:r.from,to:r.to,fromPart:r.fromPart,toPart:r.toPart,label:r.edge.label??'',why:r.edge.why,kind:r.edgeKind,status:r.status,
   statusLabel:r.edge.statusLabel,summary:r.edge.summary,planned:r.planned,forbidden:r.forbidden,
   implicit:false,bidirectional:r.bidirectional,...maturityFields(r.edge,'edge')
  })),
  ...layout.implicitEdges.map(i=>({
   id:i.id,from:i.from,to:i.to,fromPart:i.fromPart,toPart:i.toPart,label:i.label,why:i.why,kind:i.kind,status:i.status,statusLabel:i.statusLabel,
   summary:i.summary,planned:i.status==='decided'||i.status==='placeholder'||i.status==='unknown',
   forbidden:i.kind==='forbidden',implicit:true,bidirectional:i.edge.bidirectional===true,...maturityFields(i.edge,'edge')
  }))
 ];
 const flows:RuntimeFlow[]=[];
 if(visual.flows?.length){
  for(const f of visual.flows)flows.push({id:f.id,title:f.title,summary:f.summary,goal:f.goal,invariant:f.invariant,steps:f.steps});
 }else if(visual.steps?.length){
  flows.push({id:'walkthrough',title:'Walkthrough',goal:visual.takeaway??visual.question,steps:visual.steps});
 }
 const staged=Object.values(nodes).some(n=>n.maturity||n.parts?.some(p=>p.maturity))||edges.some(e=>e.maturity);
 return {
  id:visual.id,docId:doc.id,title:visual.title??visual.question,question:visual.question,takeaway:visual.takeaway,
  hasPlanned:layout.hasPlanned||edges.some(e=>e.planned),hasForbidden:layout.hasForbidden,
  nodes,edges,invariants:visual.invariants??[],flows,omissions:visual.omissions??[],
  pptx:architecturePptxPayload(layout,{
   title:visual.title??visual.question,takeaway:visual.takeaway??'',showLegend,
   omissions:[...(visual.omissions??[]),...(staged?['Maturity stages are not drawn in this PowerPoint.']:[])],
   summaries:(visual.nodes??[]).flatMap(n=>n.summary?[{id:n.id,label:n.label,summary:n.summary}]:[])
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
.arch-shell{max-width:1360px;margin:0 auto;padding:18px 20px;display:flex;flex-direction:column;gap:14px}
body.arch-inline .arch-shell{max-width:none;padding:4px 0;gap:8px}
.arch-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--arch-border)}
.arch-header h1{margin:0;font-size:20px;font-weight:650;letter-spacing:-0.01em}
.arch-header p{margin:4px 0 0;font-size:13px;color:var(--arch-muted);max-width:740px}
.arch-invariants{display:flex;flex-wrap:wrap;gap:8px}
.arch-inv-pill{appearance:none;text-align:left;background:var(--arch-card);border:1px solid var(--arch-border);border-radius:8px;padding:6px 10px;color:var(--arch-fg);font-size:12px;cursor:default}
.arch-inv-pill[data-scoped="true"]{cursor:pointer}
.arch-inv-pill[data-scoped="true"]:hover,.arch-inv-pill.is-active{border-color:var(--arch-primary)}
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
.arch-maturity-panel{position:absolute;z-index:6;top:calc(100% + 4px);right:0;min-width:210px;display:flex;flex-direction:column;gap:6px;background:var(--arch-card);border:1px solid var(--arch-border);border-radius:8px;padding:8px 10px;box-shadow:0 8px 24px rgba(15,20,25,.12)}
.arch-maturity-panel .arch-check{width:100%}
.arch-count{margin-left:auto;font-variant-numeric:tabular-nums}
.arch-link{color:var(--arch-primary);text-decoration:none}
.arch-link:hover{text-decoration:underline}
.arch-btn{appearance:none;background:var(--arch-card);border:1px solid var(--arch-border);color:var(--arch-muted);border-radius:6px;padding:3px 9px;font-size:12px;cursor:pointer}
.arch-btn:hover{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-btn.is-active{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-btn[hidden]{display:none}
.arch-theme{display:inline-flex;gap:4px}
.arch-download{position:relative}
.arch-download>summary{list-style:none;cursor:pointer}
.arch-download>summary::-webkit-details-marker{display:none}
.arch-download-menu{position:absolute;z-index:5;top:calc(100% + 4px);right:0;display:flex;flex-direction:column;gap:4px;min-width:148px;padding:6px;border:1px solid var(--arch-border);border-radius:8px;background:var(--arch-card)}
.arch-download-menu .arch-btn{width:100%;text-align:left}
.arch-main{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
@media (min-width:960px){.arch-main.has-inspector{grid-template-columns:minmax(0,2fr) minmax(270px,1fr)}}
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
.uxb-node{cursor:pointer;transition:opacity 140ms ease}
.uxb-node:hover .uxb-node-frame{filter:brightness(1.04)}
.uxb-edge,.uxb-label,.uxb-group{transition:opacity 140ms ease}
.uxb-label{pointer-events:none}
.uxb-label[data-reveal="on-focus"]{opacity:0}
.uxb-label.is-hit{opacity:1!important}
.is-dimmed{opacity:0.16!important}
.uxb-part.is-hidden-internals{display:none}
.is-hidden-maturity{display:none!important}
.uxb-group.is-collapsed{display:none}
.arch-canvas-card.is-compact-canvas .uxb-node-detail{display:none}
.uxb-node.is-selected .uxb-node-frame{stroke:var(--arch-primary)!important;stroke-width:2.6px!important}
.uxb-node.has-drilldown:hover .uxb-node-frame{stroke:var(--arch-primary)!important}
.uxb-edge.is-hit path{stroke-width:2.4px!important}
.arch-inspector{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;font-size:12.5px}
.arch-insp-head{padding-bottom:8px;border-bottom:1px solid var(--arch-card-border)}
.arch-badge{display:inline-block;padding:2px 7px;border-radius:5px;font-size:11px;font-weight:600;background:var(--arch-surface);border:1px solid var(--arch-border);color:var(--arch-primary)}
.arch-insp-title{margin:6px 0 0;font-size:15px;font-weight:650}
.arch-insp-desc{margin:0;color:var(--arch-muted);line-height:1.5}
.arch-facet{padding:9px 10px;border-radius:8px;background:var(--arch-surface);border:1px solid var(--arch-card-border)}
.arch-facet-label{font-weight:600;font-size:11.5px;margin-bottom:3px}
.arch-facet-val{color:var(--arch-muted);margin:0;font-size:12px;line-height:1.45}
.arch-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.arch-chip{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;padding:2px 6px;border-radius:5px;background:var(--arch-card);border:1px solid var(--arch-border)}
.arch-detail-strip{padding-top:6px;border-top:1px solid var(--arch-card-border);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px;min-height:36px}
.arch-detail-text{color:var(--arch-muted);line-height:1.4}
.arch-detail-text strong{color:var(--arch-fg)}
.arch-flows{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px}
.arch-flow-tabs{display:flex;flex-wrap:wrap;gap:6px}
.arch-flow-btn{appearance:none;text-align:left;background:var(--arch-surface);border:1px solid var(--arch-border);color:var(--arch-fg);border-radius:8px;padding:6px 10px;font-size:12px;font-weight:500;cursor:pointer}
.arch-flow-btn.is-active{border-color:var(--arch-primary);background:var(--arch-card);color:var(--arch-primary)}
.arch-flow-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.arch-step{text-align:left;appearance:none;background:var(--arch-surface);border:1px solid var(--arch-card-border);border-radius:8px;padding:8px 10px;color:var(--arch-fg);cursor:pointer;display:flex;gap:8px;align-items:flex-start}
.arch-step:hover,.arch-step.is-active{border-color:var(--arch-primary)}
.arch-step-num{min-width:22px;height:22px;padding:0 5px;border-radius:999px;background:var(--arch-primary);color:var(--arch-primary-fg);font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.arch-step-title{font-size:12px;font-weight:600}
.arch-step-cap{font-size:11.5px;color:var(--arch-muted);margin-top:2px}
.arch-flow-inv{padding:8px 10px;border-radius:8px;border:1px solid var(--arch-primary);background:var(--arch-surface);font-size:12px;color:var(--arch-muted)}
.arch-flow-inv strong{color:var(--arch-fg)}
.arch-omissions{font-size:11.5px;color:var(--arch-muted);padding-top:4px}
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
const RUNTIME_SCRIPT=`(function(){
  /*__PPTX__*/
  const VIEWS=window.__UMF_ARCH_VIEWS__||[];
  const MODE=window.__UMF_ARCH_MODE__||'standalone';
  const MATURITY=window.__UMF_ARCH_MATURITY__||[];
  let activeViewIndex=0,selectedId=null,hoveredId=null,showInternals=true,activeFlowId=null,activeStepId=null,activeInvariantId=null,themeMode='system';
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
  for(const stage of MATURITY)enabled[stage.id]=true;
  const clearBtn=document.getElementById('arch-clear');
  const inspectorEl=document.getElementById('arch-inspector');
  const detailStripEl=document.getElementById('arch-detail-text');
  const flowsContainer=document.getElementById('arch-flows');
  const invContainer=document.getElementById('arch-invariants');

  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function currentView(){return VIEWS[activeViewIndex];}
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
    return Object.assign({},model,{summaries,boxes,routes:model.routes.filter(r=>routeIds.has(r.id)),zones:model.zones.filter(z=>!emptied.has(z.id))});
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
  function nodeHidden(view,id){const n=view.nodes[id];return Boolean(n&&!stageOn(n.maturity));}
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
    const nodeEls=[...svg.querySelectorAll('.uxb-node')];
    const edgeEls=[...svg.querySelectorAll('.uxb-edge')];
    const labelEls=[...svg.querySelectorAll('.uxb-label')];
    const groupEls=[...svg.querySelectorAll('.uxb-group')];

    for(const n of nodeEls){
      const hidden=nodeHidden(view,n.dataset.id);
      n.classList.toggle('is-hidden-maturity',hidden);
      for(const part of n.querySelectorAll('.uxb-part'))part.classList.toggle('is-hidden-maturity',!stageOn(part.dataset.maturity));
    }
    for(const el of [...edgeEls,...labelEls]){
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

    const focusId=hoveredId||selectedId;
    let focusSet=null;
    let activeEdgeIds=new Set();

    if(focusId&&view.nodes[focusId]&&!nodeHidden(view,focusId)){
      focusSet=new Set([focusId]);
      for(const e of view.edges){
        if(edgeHidden(view,e))continue;
        if(e.from===focusId||e.to===focusId){
          focusSet.add(e.from);focusSet.add(e.to);activeEdgeIds.add(e.id);
        }
      }
    }else if(activeInvariantId){
      const inv=view.invariants.find(i=>i.id===activeInvariantId);
      if(inv?.scope?.length)focusSet=new Set(inv.scope);
    }else if(activeStepId&&activeFlowId){
      const fl=view.flows.find(f=>f.id===activeFlowId);
      const st=fl?.steps.find(s=>s.id===activeStepId);
      if(st){
        focusSet=new Set(st.focus);
        for(const e of view.edges)if(!edgeHidden(view,e)&&focusSet.has(e.id)){activeEdgeIds.add(e.id);focusSet.add(e.from);focusSet.add(e.to);}
      }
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
      e.classList.toggle('is-dimmed',Boolean(focusSet&&!hit));
    }
    for(const l of labelEls){
      const eid=l.dataset.edge,hit=activeEdgeIds.has(eid);
      l.classList.toggle('is-hit',hit);
      l.classList.toggle('is-dimmed',Boolean(focusSet&&!hit));
    }
    if(clearBtn)clearBtn.hidden=!(selectedId||activeFlowId||activeInvariantId);
    renderDetails(view,focusId);
  }

  function renderDetails(view,focusId){
    const n=focusId?view.nodes[focusId]:null;
    const visEdges=view.edges.filter(e=>!edgeHidden(view,e));
    const partLabel=(id,part)=>view.nodes[id]?.partLabels[part]||part;
    const endName=(id,part)=>(view.nodes[id]?.label||id)+(part?' › '+partLabel(id,part):'');
    const ownPart=(id,part)=>part?' ('+partLabel(id,part)+')':'';
    const uses=n?visEdges.filter(e=>e.from===n.id&&!e.forbidden).map(e=>({target:endName(e.to,e.toPart)+ownPart(e.from,e.fromPart),label:e.label,implicit:e.implicit})):[];
    const usedBy=n?visEdges.filter(e=>e.to===n.id&&!e.forbidden).map(e=>({source:endName(e.from,e.fromPart)+ownPart(e.to,e.toPart),label:e.label,implicit:e.implicit})):[];
    const forbidden=n?visEdges.filter(e=>(e.from===n.id||e.to===n.id)&&e.forbidden):[];
    const drillIndex=n?.drilldown?VIEWS.findIndex(v=>v.id===n.drilldown||v.docId===n.drilldown):-1;
    const linksHtml=n?linkChips(sourceLinks(n,visEdges)):'';

    if(MODE==='inline'&&detailStripEl){
      if(!n){
        detailStripEl.textContent='Hover or click any component to trace its upstream and downstream relationships.';
      }else{
        const badge=[n.maturity?stageLabel(n.maturity):'',n.statusLabel||n.status||n.role||''].filter(Boolean).join(' · ');
        const summary=n.summary||n.detail||'';
        const relParts=[];
        if(uses.length)relParts.push('<strong>Uses:</strong> '+uses.map(u=>esc(u.target)+(u.implicit&&u.label?' ('+esc(u.label)+')':'')).join(', '));
        if(usedBy.length)relParts.push('<strong>Used by:</strong> '+usedBy.map(u=>esc(u.source)).join(', '));
        if(forbidden.length)relParts.push('<strong>Forbidden:</strong> '+forbidden.map(f=>esc(f.label||'no direct link')).join(', '));
        detailStripEl.innerHTML='<strong>'+esc(n.label)+'</strong>'
          +(badge?' <span class="arch-badge">'+esc(badge)+'</span>':'')
          +(summary?' '+esc(summary):'')
          +(relParts.length?'<div style="margin-top:2px">'+relParts.join(' · ')+'</div>':'')
          +(linksHtml?'<div style="margin-top:4px">'+linksHtml+'</div>':'')
          +(drillIndex>=0?' <button class="arch-btn" style="margin-left:6px" data-jump-view="'+drillIndex+'">Open '+esc(VIEWS[drillIndex].title)+' →</button>':'');
      }
    }
    if(MODE==='standalone'&&inspectorEl){
      if(!n){
        inspectorEl.innerHTML='<div class="arch-insp-head"><span class="arch-badge">Overview</span><h2 class="arch-insp-title">'+esc(view.title)+'</h2></div>'
          +'<p class="arch-insp-desc">'+esc(view.takeaway||view.question)+'</p>'
          +'<div class="arch-facet"><div class="arch-facet-label">How to explore</div><p class="arch-facet-val">Click any component to inspect its role, dependencies, attributes, and owning artifacts. Hover to trace 1-hop connections.</p></div>'
          +(view.omissions.length?'<div class="arch-omissions"><strong>Omissions:</strong> '+view.omissions.map(esc).join(' ')+'</div>':'');
      }else{
        const badge=[n.maturity?stageLabel(n.maturity):'',n.statusLabel||[n.provider,n.role,n.status].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')||'Component';
        let html='<div class="arch-insp-head"><span class="arch-badge">'+esc(badge)+'</span><h2 class="arch-insp-title">'+esc(n.label)+'</h2></div>';
        if(n.summary||n.detail)html+='<p class="arch-insp-desc">'+esc(n.summary||n.detail)+'</p>';
        if(linksHtml)html+='<div class="arch-facet"><div class="arch-facet-label">Sources</div>'+linksHtml+'</div>';
        for(const attr of (n.attributes||[])){
          html+='<div class="arch-facet"><div class="arch-facet-label">'+esc(attr.label)+'</div><p class="arch-facet-val">'+esc(attr.value)+'</p></div>';
        }
        if(uses.length||usedBy.length||forbidden.length){
          const lines=[];
          if(uses.length)lines.push('<strong>Uses:</strong> '+uses.map(u=>esc(u.target)+(u.label?' — '+esc(u.label):'')).join('; '));
          if(usedBy.length)lines.push('<strong>Used by:</strong> '+usedBy.map(u=>esc(u.source)+(u.label?' — '+esc(u.label):'')).join('; '));
          if(forbidden.length)lines.push('<strong>Prohibited:</strong> '+forbidden.map(f=>esc(f.label||'no direct link')).join('; '));
          html+='<div class="arch-facet"><div class="arch-facet-label">Connections</div><p class="arch-facet-val">'+lines.join('<br/>')+'</p></div>';
        }
        if(n.artifacts?.length){
          html+='<div class="arch-facet"><div class="arch-facet-label">Owning Artifacts</div><div class="arch-chips">'+n.artifacts.map(a=>'<span class="arch-chip">'+esc(a)+'</span>').join('')+'</div></div>';
        }
        if(drillIndex>=0){
          html+='<div><button class="arch-btn" data-jump-view="'+drillIndex+'">Drill down into '+esc(VIEWS[drillIndex].title)+' →</button></div>';
        }
        inspectorEl.innerHTML=html;
      }
    }
    document.querySelectorAll('[data-jump-view]').forEach(btn=>{
      btn.addEventListener('click',()=>setView(Number(btn.getAttribute('data-jump-view')),{pushTrail:true}));
    });
  }

  function renderInvariants(){
    if(!invContainer)return;
    const view=currentView();
    if(!view.invariants.length){invContainer.innerHTML='';return;}
    invContainer.innerHTML=view.invariants.map(inv=>{
      const scoped=Boolean(inv.scope?.length);
      return '<button type="button" class="arch-inv-pill'+(activeInvariantId===inv.id?' is-active':'')+'" data-inv="'+esc(inv.id)+'" data-scoped="'+scoped+'">'
        +'<span class="arch-inv-label">'+esc(inv.label)+'</span>'
        +(inv.value?'<span class="arch-inv-val">'+esc(inv.value)+'</span>':'')
        +'</button>';
    }).join('');
    invContainer.querySelectorAll('[data-inv]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        if(btn.getAttribute('data-scoped')!=='true')return;
        const id=btn.getAttribute('data-inv');
        activeInvariantId=activeInvariantId===id?null:id;
        selectedId=null;activeFlowId=null;activeStepId=null;
        renderInvariants();renderFlows();applyHighlight();
      });
    });
  }

  function renderFlows(){
    if(!flowsContainer)return;
    const view=currentView();
    if(!view.flows.length){flowsContainer.hidden=true;flowsContainer.innerHTML='';return;}
    flowsContainer.hidden=false;
    const fl=view.flows.find(f=>f.id===activeFlowId)||null;
    let html='<div class="arch-flow-tabs"><span style="font-size:12px;font-weight:600;align-self:center;margin-right:4px">Flows:</span>';
    html+='<button type="button" class="arch-flow-btn'+(!fl?' is-active':'')+'" data-flow-pick="">All components</button>';
    for(const f of view.flows){
      html+='<button type="button" class="arch-flow-btn'+(fl?.id===f.id?' is-active':'')+'" data-flow-pick="'+esc(f.id)+'">'+esc(f.title)+'</button>';
    }
    html+='</div>';
    if(fl){
      if(fl.goal||fl.summary)html+='<div style="font-size:12.5px;color:var(--arch-muted)">'+esc(fl.goal||fl.summary)+'</div>';
      let num=0;
      html+='<div class="arch-flow-steps">'+fl.steps.map(st=>{
        const mark=st.when?(st.tag||st.when).toUpperCase():String(++num);
        return '<button type="button" class="arch-step'+(activeStepId===st.id?' is-active':'')+'" data-step-pick="'+esc(st.id)+'">'
          +'<span class="arch-step-num">'+esc(mark)+'</span>'
          +'<div><div class="arch-step-title">'+esc(st.title)+'</div>'+(st.caption?'<div class="arch-step-cap">'+esc(st.caption)+'</div>':'')+'</div>'
          +'</button>';
      }).join('')+'</div>';
      if(fl.invariant)html+='<div class="arch-flow-inv"><strong>Key invariant:</strong> '+esc(fl.invariant)+'</div>';
    }
    flowsContainer.innerHTML=html;
    flowsContainer.querySelectorAll('[data-flow-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const id=btn.getAttribute('data-flow-pick')||null;
        activeFlowId=id;activeStepId=null;selectedId=null;activeInvariantId=null;
        renderFlows();renderInvariants();applyHighlight();syncQuery();
      });
    });
    flowsContainer.querySelectorAll('[data-step-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const sid=btn.getAttribute('data-step-pick');
        activeStepId=activeStepId===sid?null:sid;selectedId=null;
        renderFlows();applyHighlight();syncQuery();
      });
    });
  }

  function bindSvg(svg,viewIndex){
    const view=VIEWS[viewIndex];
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
      node.addEventListener('mouseenter',()=>{hoveredId=id;applyHighlight();});
      node.addEventListener('mouseleave',()=>{hoveredId=null;applyHighlight();});
      node.addEventListener('click',()=>{selectedId=selectedId===id?null:id;activeInvariantId=null;applyHighlight();});
      node.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();selectedId=selectedId===id?null:id;applyHighlight();}});
    });
  }

  function renderMaturityMenu(){
    const root=document.getElementById('arch-maturity');
    const panel=document.getElementById('arch-maturity-panel');
    const view=currentView();
    if(!root||!panel||!view)return;
    const counts={};
    const add=stage=>{if(stage)counts[stage]=(counts[stage]||0)+1;};
    for(const node of Object.values(view.nodes)){add(node.maturity);for(const part of node.parts||[])add(part.maturity);}
    for(const edge of view.edges)add(edge.maturity);
    const present=MATURITY.filter(stage=>counts[stage.id]);
    root.hidden=present.length===0;
    panel.innerHTML=present.map(stage=>'<label class="arch-check"><input type="checkbox" data-maturity-stage="'+stage.id+'"'+(enabled[stage.id]!==false?' checked':'')+' /> '+esc(stage.label)+' <span class="arch-count">'+counts[stage.id]+'</span></label>').join('');
    panel.querySelectorAll('[data-maturity-stage]').forEach(input=>{
      input.addEventListener('change',()=>{enabled[input.getAttribute('data-maturity-stage')]=input.checked;applyHighlight();syncQuery();});
    });
  }

  function setView(idx,opts){
    const preserve=typeof opts==='boolean'?opts:Boolean(opts&&opts.preserve);
    const pushTrail=typeof opts==='object'&&opts?opts.pushTrail:undefined;
    if(pushTrail&&idx!==activeViewIndex)navStack=[...navStack,activeViewIndex];
    else if(pushTrail===undefined&&!preserve)navStack=[];
    activeViewIndex=idx;
    if(!preserve){selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;}
    viewEls.forEach((el,i)=>el.classList.toggle('is-active',i===idx));
    viewTabEls.forEach((el,i)=>{el.classList.toggle('is-active',i===idx);el.setAttribute('aria-selected',String(i===idx));});
    const view=currentView();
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
  if(clearBtn)clearBtn.addEventListener('click',()=>{selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;renderInvariants();renderFlows();applyHighlight();syncQuery();});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;renderInvariants();renderFlows();applyHighlight();syncQuery();}});
  /*__PPTX_CLICK__*/
  setView(initialIndex,true);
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
 const peek=(doc:Document)=>{const read=readPresentationVisual(doc);return read.ok?read.visual:undefined;};
 const bundleIds=new Set(docs.flatMap(doc=>{const v=peek(doc);return v?[v.id,doc.id]:[];}));
 for(const doc of docs){
  const own=peek(doc);
  const drilldownNodes=(own?.nodes??[]).filter(n=>n.drilldown&&n.drilldown!==own!.id&&n.drilldown!==doc.id&&bundleIds.has(n.drilldown)).map(n=>n.id);
  const res=renderArchitectureSvg(doc,{...svgOptions,drilldownNodes});
  if(!res.ok)return res;
  const visual=own;
  if(!visual)return {ok:false,diagnostics:[{code:'PRESENTATION_VISUAL',path:'/extensions/umf.visual',message:'The document has no valid umf.visual payload.',severity:'error'}]};
  rendered.push({
   doc,visual,svg:res.svg,
   summary:{id:visual.id,title:visual.title??visual.question,width:res.width,height:res.height,elementMap:res.elementMap,omissions:htmlOmissions(visual,res.omissions),approximations:res.approximations},
   runtime:buildRuntimeView(doc,visual,res.layout,mode==='standalone')
  });
 }
 const primary=rendered[0]!;
 const pageTitle=options.title??primary.summary.title;
 const viewTabs=rendered.length>1
  ?`<div class="arch-tabs" role="tablist">${rendered.map((r,i)=>`<button type="button" role="tab" aria-selected="${i===0}" class="arch-tab${i===0?' is-active':''}" data-view-tab="${i}">${esc(r.summary.title)}</button>`).join('')}</div>`
  :mode==='standalone'
   ?`<div style="font-weight:600;color:var(--arch-muted)">Click any component to inspect · Hover to trace connections</div>`
   :'';

 const header=mode==='standalone'
  ?`<header class="arch-header"><div><h1 id="arch-title">${esc(pageTitle)}</h1><p id="arch-subtitle">${esc(primary.visual.takeaway??primary.visual.question)}</p></div><div id="arch-invariants" class="arch-invariants"></div></header>`
  :`<div class="arch-inline-head"><h1 id="arch-title">${esc(pageTitle)}</h1><p id="arch-subtitle">${esc(primary.visual.takeaway??primary.visual.question)}</p></div>`;
 const controls=`<div class="arch-bar">${viewTabs}<div class="arch-controls">${maturityMenu(primary.runtime)}<label class="arch-check"><input id="arch-toggle-internals" type="checkbox" checked /> Internals</label><label class="arch-check"><input id="arch-toggle-compact-canvas" type="checkbox" /> Compact canvas</label><div class="arch-theme" role="group" aria-label="Theme"><button type="button" class="arch-btn" data-theme="light" aria-pressed="false">Light</button><button type="button" class="arch-btn" data-theme="dark" aria-pressed="false">Dark</button><button type="button" class="arch-btn is-active" data-theme="system" aria-pressed="true">System</button></div><details class="arch-download" id="arch-download"><summary class="arch-btn">Download</summary><div class="arch-download-menu" role="menu"><button type="button" class="arch-btn" id="arch-download-svg" role="menuitem">Download SVG</button><button type="button" class="arch-btn" id="arch-download-png" role="menuitem">Download PNG</button><button type="button" class="arch-btn" id="arch-download-pptx" role="menuitem">Download PPTX</button></div></details><button type="button" id="arch-clear" class="arch-btn" hidden>Reset</button></div></div><nav id="arch-breadcrumbs" class="arch-breadcrumbs" aria-label="Drilldown path" hidden></nav>`;
 const canvas=`<div class="arch-canvas-card">${rendered.map((r,i)=>`<div class="arch-view${i===0?' is-active':''}" data-view-index="${i}">${r.svg.trim()}</div>`).join('')}</div>`;
 const main=mode==='standalone'
  ?`<div class="arch-main has-inspector">${canvas}<aside id="arch-inspector" class="arch-inspector" aria-live="polite"></aside></div><section id="arch-flows" class="arch-flows" hidden></section>`
  :`${canvas}<div class="arch-detail-strip"><div id="arch-detail-text" class="arch-detail-text"></div></div>`;

 const script=RUNTIME_SCRIPT
  .replace('/*__PPTX__*/','const buildArchitecturePptx=('+buildArchitecturePptx.toString()+');')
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
