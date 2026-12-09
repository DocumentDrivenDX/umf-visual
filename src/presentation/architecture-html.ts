// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Self-contained interactive HTML renderer for one or more `flow`/`architecture` documents (`umf.visual` 1.5.0).
 * Pure browser-compatible TypeScript with zero external dependencies, CDN links, or native runtimes:
 * builds directly on `renderArchitectureSvg` and its semantic `data-*` DOM contract.
 */
import type {Document} from '@umf/core';
import {getVisual,type Visual} from '../extensions/visual';
import type {PresentationApproximation,PresentationDiagnostic,PresentationElement,PresentationOmission} from './index';
import {renderArchitectureSvg,type ArchitectureSvgOptions} from './architecture-svg';
import type {ArchLayout} from './architecture-layout';
import {architecturePptxPayload,buildArchitecturePptx,type ArchitecturePptxPayload} from './architecture-pptx';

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

interface RuntimeNode {
 id:string;label:string;detail?:string;role?:string;provider?:string;status?:string;statusLabel?:string;
 summary?:string;attributes?:{label:string;value:string}[];artifacts?:string[];drilldown?:string;zone:string;
}
interface RuntimeEdge {
 id:string;from:string;to:string;label:string;why?:string;kind?:string;status?:string;statusLabel?:string;
 summary?:string;planned:boolean;forbidden:boolean;implicit:boolean;bidirectional:boolean;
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

function buildRuntimeView(doc:Document,visual:Visual,layout:ArchLayout,showLegend:boolean):RuntimeView {
 const nodes:Record<string,RuntimeNode>={};
 for(const b of layout.boxes){
  const n=b.node;
  nodes[n.id]={
   id:n.id,label:n.label,detail:n.detail,role:n.role,provider:n.provider,status:n.status,
   statusLabel:n.statusLabel,summary:n.summary,attributes:n.attributes,artifacts:n.artifacts,
   drilldown:n.drilldown,zone:b.zone
  };
 }
 const edges:RuntimeEdge[]=[
  ...layout.routes.map(r=>({
   id:r.id,from:r.from,to:r.to,label:r.edge.label??'',why:r.edge.why,kind:r.edgeKind,status:r.status,
   statusLabel:r.edge.statusLabel,summary:r.edge.summary,planned:r.planned,forbidden:r.forbidden,
   implicit:false,bidirectional:r.bidirectional
  })),
  ...layout.implicitEdges.map(i=>({
   id:i.id,from:i.from,to:i.to,label:i.label,why:i.why,kind:i.kind,status:i.status,statusLabel:i.statusLabel,
   summary:i.summary,planned:i.status==='decided'||i.status==='placeholder'||i.status==='unknown',
   forbidden:i.kind==='forbidden',implicit:true,bidirectional:i.edge.bidirectional===true
  }))
 ];
 const flows:RuntimeFlow[]=[];
 if(visual.flows?.length){
  for(const f of visual.flows)flows.push({id:f.id,title:f.title,summary:f.summary,goal:f.goal,invariant:f.invariant,steps:f.steps});
 }else if(visual.steps?.length){
  flows.push({id:'walkthrough',title:'Walkthrough',goal:visual.takeaway??visual.question,steps:visual.steps});
 }
 return {
  id:visual.id,docId:doc.id,title:visual.title??visual.question,question:visual.question,takeaway:visual.takeaway,
  hasPlanned:layout.hasPlanned||edges.some(e=>e.planned),hasForbidden:layout.hasForbidden,
  nodes,edges,invariants:visual.invariants??[],flows,omissions:visual.omissions??[],
  pptx:architecturePptxPayload(layout,{
   title:visual.title??visual.question,takeaway:visual.takeaway??'',omissions:visual.omissions??[],showLegend,
   summaries:(visual.nodes??[]).flatMap(n=>n.summary?[{label:n.label,summary:n.summary}]:[])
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
.arch-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--arch-card-border);font-size:12px}
.arch-tabs{display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;border-radius:7px;border:1px solid var(--arch-border);background:var(--arch-surface)}
.arch-tab{appearance:none;border:0;background:transparent;color:var(--arch-muted);padding:4px 10px;border-radius:5px;font-size:12px;font-weight:500;cursor:pointer}
.arch-tab:hover{color:var(--arch-fg)}
.arch-tab.is-active{background:var(--arch-primary);color:var(--arch-primary-fg)}
.arch-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px;color:var(--arch-muted)}
.arch-check{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none}
.arch-btn{appearance:none;background:var(--arch-card);border:1px solid var(--arch-border);color:var(--arch-muted);border-radius:6px;padding:3px 9px;font-size:12px;cursor:pointer}
.arch-btn:hover{color:var(--arch-fg);border-color:var(--arch-primary)}
.arch-btn[hidden]{display:none}
.arch-main{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
@media (min-width:960px){.arch-main.has-inspector{grid-template-columns:minmax(0,2fr) minmax(270px,1fr)}}
.arch-canvas-card{background:var(--arch-card);border:1px solid var(--arch-border);border-radius:12px;padding:10px;overflow-x:auto}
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
.uxb-edge.is-hidden-planned,.uxb-label.is-hidden-planned{display:none}
.uxb-node.is-selected .uxb-node-frame{stroke:var(--arch-primary)!important;stroke-width:2.6px!important}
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
    const theme=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    const bytes=buildArchitecturePptx(Object.assign({theme:theme},view.pptx));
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
  let activeViewIndex=0,selectedId=null,hoveredId=null,showPlanned=true,activeFlowId=null,activeStepId=null,activeInvariantId=null;
  const viewEls=[...document.querySelectorAll('.arch-view')];
  const viewTabEls=[...document.querySelectorAll('[data-view-tab]')];
  const plannedToggle=document.getElementById('arch-toggle-planned');
  const clearBtn=document.getElementById('arch-clear');
  const inspectorEl=document.getElementById('arch-inspector');
  const detailStripEl=document.getElementById('arch-detail-text');
  const flowsContainer=document.getElementById('arch-flows');
  const invContainer=document.getElementById('arch-invariants');

  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function currentView(){return VIEWS[activeViewIndex];}
  function currentSvg(){return viewEls[activeViewIndex]?.querySelector('svg');}

  function applyHighlight(){
    const view=currentView(),svg=currentSvg();
    if(!view||!svg)return;
    const nodeEls=[...svg.querySelectorAll('.uxb-node')];
    const edgeEls=[...svg.querySelectorAll('.uxb-edge')];
    const labelEls=[...svg.querySelectorAll('.uxb-label')];
    const groupEls=[...svg.querySelectorAll('.uxb-group')];

    for(const el of [...edgeEls,...labelEls]){
      el.classList.toggle('is-hidden-planned',!showPlanned&&el.dataset.planned==='true');
    }

    const focusId=hoveredId||selectedId;
    let focusSet=null;
    let activeEdgeIds=new Set();

    if(focusId&&view.nodes[focusId]){
      focusSet=new Set([focusId]);
      for(const e of view.edges){
        if(!showPlanned&&e.planned)continue;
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
        for(const e of view.edges)if(focusSet.has(e.id)){activeEdgeIds.add(e.id);focusSet.add(e.from);focusSet.add(e.to);}
      }
    }else if(activeFlowId){
      const fl=view.flows.find(f=>f.id===activeFlowId);
      if(fl){
        focusSet=new Set();
        for(const st of fl.steps)for(const id of st.focus)focusSet.add(id);
        for(const e of view.edges)if(focusSet.has(e.id)||(focusSet.has(e.from)&&focusSet.has(e.to))){activeEdgeIds.add(e.id);focusSet.add(e.from);focusSet.add(e.to);}
      }
    }

    for(const n of nodeEls){
      const id=n.dataset.id;
      n.classList.toggle('is-selected',selectedId===id);
      n.classList.toggle('is-dimmed',Boolean(focusSet&&!focusSet.has(id)&&!focusSet.has(n.dataset.zone)));
    }
    for(const g of groupEls){
      const gid=g.dataset.id;
      const anyChild=focusSet&&nodeEls.some(n=>n.dataset.zone===gid&&focusSet.has(n.dataset.id));
      g.classList.toggle('is-dimmed',Boolean(focusSet&&!focusSet.has(gid)&&!anyChild));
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
    const visEdges=view.edges.filter(e=>showPlanned||!e.planned);
    const uses=n?visEdges.filter(e=>e.from===n.id&&!e.forbidden).map(e=>({target:view.nodes[e.to]?.label||e.to,label:e.label,implicit:e.implicit})):[];
    const usedBy=n?visEdges.filter(e=>e.to===n.id&&!e.forbidden).map(e=>({source:view.nodes[e.from]?.label||e.from,label:e.label,implicit:e.implicit})):[];
    const forbidden=n?visEdges.filter(e=>(e.from===n.id||e.to===n.id)&&e.forbidden):[];
    const drillIndex=n?.drilldown?VIEWS.findIndex(v=>v.id===n.drilldown||v.docId===n.drilldown):-1;

    if(MODE==='inline'&&detailStripEl){
      if(!n){
        detailStripEl.textContent='Hover or click any component to trace its upstream and downstream relationships.';
      }else{
        const badge=n.statusLabel||n.status||n.role||'';
        const summary=n.summary||n.detail||'';
        const relParts=[];
        if(uses.length)relParts.push('<strong>Uses:</strong> '+uses.map(u=>esc(u.target)+(u.implicit&&u.label?' ('+esc(u.label)+')':'')).join(', '));
        if(usedBy.length)relParts.push('<strong>Used by:</strong> '+usedBy.map(u=>esc(u.source)).join(', '));
        if(forbidden.length)relParts.push('<strong>Forbidden:</strong> '+forbidden.map(f=>esc(f.label||'no direct link')).join(', '));
        detailStripEl.innerHTML='<strong>'+esc(n.label)+'</strong>'
          +(badge?' <span class="arch-badge">'+esc(badge)+'</span>':'')
          +(summary?' '+esc(summary):'')
          +(relParts.length?'<div style="margin-top:2px">'+relParts.join(' · ')+'</div>':'')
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
        const badge=n.statusLabel||[n.provider,n.role,n.status].filter(Boolean).join(' · ')||'Component';
        let html='<div class="arch-insp-head"><span class="arch-badge">'+esc(badge)+'</span><h2 class="arch-insp-title">'+esc(n.label)+'</h2></div>';
        if(n.summary||n.detail)html+='<p class="arch-insp-desc">'+esc(n.summary||n.detail)+'</p>';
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
      btn.addEventListener('click',()=>setView(Number(btn.getAttribute('data-jump-view'))));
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
        renderFlows();renderInvariants();applyHighlight();
      });
    });
    flowsContainer.querySelectorAll('[data-step-pick]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const sid=btn.getAttribute('data-step-pick');
        activeStepId=activeStepId===sid?null:sid;selectedId=null;
        renderFlows();applyHighlight();
      });
    });
  }

  function bindSvg(svg){
    svg.querySelectorAll('.uxb-node').forEach(node=>{
      const id=node.dataset.id;
      node.setAttribute('tabindex','0');
      node.setAttribute('role','button');
      node.addEventListener('mouseenter',()=>{hoveredId=id;applyHighlight();});
      node.addEventListener('mouseleave',()=>{hoveredId=null;applyHighlight();});
      node.addEventListener('click',()=>{selectedId=selectedId===id?null:id;activeInvariantId=null;applyHighlight();});
      node.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();selectedId=selectedId===id?null:id;applyHighlight();}});
    });
  }

  function setView(idx){
    activeViewIndex=idx;selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;
    viewEls.forEach((el,i)=>el.classList.toggle('is-active',i===idx));
    viewTabEls.forEach((el,i)=>{el.classList.toggle('is-active',i===idx);el.setAttribute('aria-selected',String(i===idx));});
    const view=currentView();
    if(plannedToggle){
      const wrap=plannedToggle.closest('label');
      if(wrap)wrap.hidden=!view.hasPlanned;
    }
    renderInvariants();renderFlows();applyHighlight();
  }

  viewEls.forEach(v=>{const s=v.querySelector('svg');if(s)bindSvg(s);});
  viewTabEls.forEach(btn=>btn.addEventListener('click',()=>setView(Number(btn.getAttribute('data-view-tab')))));
  if(plannedToggle)plannedToggle.addEventListener('change',e=>{showPlanned=e.target.checked;applyHighlight();});
  if(clearBtn)clearBtn.addEventListener('click',()=>{selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;renderInvariants();renderFlows();applyHighlight();});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){selectedId=null;hoveredId=null;activeFlowId=null;activeStepId=null;activeInvariantId=null;renderInvariants();renderFlows();applyHighlight();}});
  /*__PPTX_CLICK__*/
  setView(0);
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
 for(const doc of docs){
  const res=renderArchitectureSvg(doc,svgOptions);
  if(!res.ok)return res;
  const visual=getVisual(doc);
  rendered.push({
   doc,visual,svg:res.svg,
   summary:{id:visual.id,title:visual.title??visual.question,width:res.width,height:res.height,elementMap:res.elementMap,omissions:res.omissions,approximations:res.approximations},
   runtime:buildRuntimeView(doc,visual,res.layout,mode==='standalone')
  });
 }
 const primary=rendered[0]!;
 const pageTitle=options.title??primary.summary.title;
 const anyPlanned=rendered.some(r=>r.runtime.hasPlanned);
 const viewTabs=rendered.length>1
  ?`<div class="arch-tabs" role="tablist">${rendered.map((r,i)=>`<button type="button" role="tab" aria-selected="${i===0}" class="arch-tab${i===0?' is-active':''}" data-view-tab="${i}">${esc(r.summary.title)}</button>`).join('')}</div>`
  :`<div style="font-weight:600;color:var(--arch-muted)">${esc(mode==='inline'?primary.summary.title:'Click any component to inspect · Hover to trace connections')}</div>`;

 const header=mode==='standalone'
  ?`<header class="arch-header"><div><h1>${esc(pageTitle)}</h1><p>${esc(primary.visual.takeaway??primary.visual.question)}</p></div><div id="arch-invariants" class="arch-invariants"></div></header>`
  :'';
 const controls=`<div class="arch-bar">${viewTabs}<div class="arch-controls">${anyPlanned?'<label class="arch-check"><input id="arch-toggle-planned" type="checkbox" checked /> Planned / experimental</label>':''}<button type="button" id="arch-download-pptx" class="arch-btn">Download PPTX</button><button type="button" id="arch-clear" class="arch-btn" hidden>Reset</button></div></div>`;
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
<div class="arch-shell">
${header}
${controls}
${main}
</div>
<script>
window.__UMF_ARCH_MODE__=${scriptJson(mode)};
window.__UMF_ARCH_VIEWS__=${scriptJson(rendered.map(r=>r.runtime))};
${script}
</script>
</body>
</html>
`;
 return {ok:true,profileId:'umf.visual.presentation/1',html,views:rendered.map(r=>r.summary)};
}
