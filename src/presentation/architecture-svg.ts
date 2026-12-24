// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Portable, deterministic SVG for a `flow`/`architecture` document: tier bands, provider- or role-coloured boxes
 * with optional composite parts and corner badges, orthogonal lines with hops, bidirectional/forbidden/planned
 * styling, label pills, semantic `data-*` attributes, optional CSS-variable theming, and a generated legend.
 * Needs no native runtime and no browser; the same document always yields the same bytes.
 */
import type {Document} from '@umf/core';
import {getVisual,inspectVisual,type Visual} from '../extensions/visual';
import type {PresentationApproximation,PresentationDiagnostic,PresentationElement,PresentationOmission} from './compile';
import {FEEDBACK_LABEL,layoutArchitecture,textWidth,type ArchFeedbackMark,type ArchLayout,type ArchOptions,type ArchRoute} from './architecture-layout';
import {MATURITY_INDICATOR,resolveArchitectureMaturity} from './architecture-maturity';

export interface ArchitectureSvgOptions extends ArchOptions {
 /** Draw the title above the first band. Default false: a figure caption normally carries it. */
 showTitle?:boolean;
 /** Emit flat hex colors (default true, for static print/PDF/Typst) or CSS custom properties with hex fallbacks (`false`, for light/dark themed hosts). */
 staticColors?:boolean;
 /** Omit the opaque canvas background rectangle. Default false. */
 transparentBackground?:boolean;
 /** Always show edge label pills (default `'always'`) or tag them for reveal on interactive focus (`'on-focus'`). */
 edgeLabels?:'always'|'on-focus';
 /** Hide the generated legend footer when a host renders its own interactive legend. Default true. */
 showLegend?:boolean;
 /** Node ids whose `drilldown` opens another view in the host bundle. Those nodes get a corner mark. */
 drilldownNodes?:readonly string[];
}
export type ArchitectureSvgResult=
 |{ok:true;profileId:'umf.visual.presentation/1';svg:string;width:number;height:number;layout:ArchLayout;elementMap:PresentationElement[];omissions:PresentationOmission[];approximations:PresentationApproximation[]}
 |{ok:false;diagnostics:PresentationDiagnostic[]};

const BASE='/extensions/umf.visual';
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const num=(n:number)=>String(Math.round(n*100)/100);
const slug=(s:string)=>s.replace(/[^A-Za-z0-9_-]/g,'_');

const PALETTE:Record<string,readonly [string,string,string]>={
 azure:['#0F6CBD','#E3EFFA','#EFF6FC'],
 databricks:['#C2570C','#FCEBDC','#FEF5EC'],
 custom:['#1B7A6E','#DDF1ED','#EBF7F4'],
 aws:['#C96D00','#FFF1DD','#FFF7EC'],
 gcp:['#1A73E8','#E4EFFD','#F0F6FE'],
 postgres:['#336791','#E3EDF6','#EFF5FA'],
 s3:['#1E7E45','#E2F3E9','#EEF8F2'],
 kafka:['#5B4B8A','#EEEAF8','#F6F4FB'],
 rust:['#A3411D','#FBEBE4','#FDF4F0'],
 umf:['#6B4CA3','#EFEAF8','#F6F3FB'],
 foundation:['#6B4CA3','#EFEAF8','#F6F3FB'],
 'role:own':['#1B7A6E','#DDF1ED','#EBF7F4'],
 'role:platform':['#0F6CBD','#E3EFFA','#EFF6FC'],
 'role:store':['#336791','#E3EDF6','#EFF5FA'],
 'role:document':['#6B4CA3','#EFEAF8','#F6F3FB'],
 'role:process':['#A3411D','#FBEBE4','#FDF4F0'],
 neutral:['#6F6A69','#F7F6F7','#F6F5F5']
};
const DARK='#312A29',EDGE='#6F6A69',MUTED='#A8A3A2',HEADER='#494F5B',PLANNED='#B45309',FORBIDDEN='#C62828',FORBIDDEN_FILL='#FDECEC';
const FONT='font-family:Quicksand, &quot;Helvetica Neue&quot;, Helvetica, Arial, sans-serif';

interface Paint {
 bg:string;ink:string;subInk:string;edge:string;muted:string;header:string;planned:string;forbidden:string;forbiddenFill:string;
 pillBg:string;pillStroke:string;partBg:string;partStroke:string;userBg:string;
 tone:(key:string)=>readonly [string,string,string];
}
function createPaint(staticColors:boolean):Paint {
 const v=(name:string,fallback:string)=>staticColors?fallback:`var(--umf-arch-${name},${fallback})`;
 const tone=(key:string):readonly [string,string,string]=>{
  const base=Object.hasOwn(PALETTE,key)?PALETTE[key]!:PALETTE.neutral!;
  if(staticColors)return base;
  const k=slug(key.replace(/^role:/,'role-'));
  return [`var(--umf-arch-${k}-stroke,${base[0]})`,`var(--umf-arch-${k}-fill,${base[1]})`,`var(--umf-arch-${k}-zone,${base[2]})`];
 };
 return {
  bg:v('bg','#FFFFFF'),ink:v('ink',DARK),subInk:v('sub-ink',DARK),edge:v('edge',EDGE),muted:v('muted',MUTED),header:v('header',HEADER),
  planned:v('planned',PLANNED),forbidden:v('forbidden',FORBIDDEN),forbiddenFill:v('forbidden-fill',FORBIDDEN_FILL),
  pillBg:v('pill-bg','#FFFFFF'),pillStroke:v('pill-stroke','#D5D3D3'),
  partBg:v('part-bg','#FFFFFF'),partStroke:v('part-stroke','#D5D3D3'),userBg:v('user-bg','#FFFFFF'),tone
 };
}

function badge(kind:string|undefined,cx:number,cy:number,color:string,compact:boolean,bgColor:string):string {
 if(!kind||kind==='external'||kind==='user')return '';
 const r=compact?7.5:10;
 const base=`<circle cx="${num(cx)}" cy="${num(cy)}" r="${r}" style="fill:${color};stroke:${bgColor};stroke-width:${compact?1.5:2}px"/>`;
 if(kind==='databricks'){
  const scale=compact?0.72:1;
  return base+[-2.2,1.2,4.6].map(o=>`<path d="M${num(cx)} ${num(cy+(o-4)*scale)} L${num(cx+5*scale)} ${num(cy+(o-1.5)*scale)} L${num(cx)} ${num(cy+(o+1)*scale)} L${num(cx-5*scale)} ${num(cy+(o-1.5)*scale)} Z" style="fill:#FFFFFF"/>`).join('');
 }
 const map:Record<string,[string,number,number]>={
  azure:['A',11,4],custom:['&lt;/&gt;',7.5,2.6],aws:['AWS',6.2,2.4],gcp:['G',10,3.6],
  postgres:['PG',7.8,2.8],s3:['S3',8,2.8],kafka:['K',10,3.6],rust:['RS',7.8,2.8],umf:['U',10,3.6]
 };
 const entry:[string,number,number]=Object.hasOwn(map,kind)?map[kind]!:[esc(kind.slice(0,2).toUpperCase()),8,2.8];
 const size=compact?Math.round(entry[1]*0.78*10)/10:entry[1];
 const dy=compact?Math.round(entry[2]*0.78*10)/10:entry[2];
 return base+`<text x="${num(cx)}" y="${num(cy+dy)}" text-anchor="middle" style="fill:#FFFFFF;font-size:${size}px;font-weight:700">${entry[0]}</text>`;
}
/** A risk is a triangle with "!", a question a circle with "?": the shape and the sign tell them apart without colour. */
function feedbackSign(kind:ArchFeedbackMark['kind'],x:number,y:number,r:number,paint:{ink:string;bg:string}):string {
 const style=`fill:${paint.ink};stroke:${paint.bg};stroke-width:${num(r*0.16)}px;stroke-linejoin:round`;
 const sign=(text:string,dy:number)=>`<text x="${num(x)}" y="${num(y+dy)}" text-anchor="middle" style="fill:${paint.bg};font-size:${num(r*1.3)}px;font-weight:700">${text}</text>`;
 return kind==='risk'
  ?`<polygon points="${num(x)},${num(y-r)} ${num(x+r*1.1)},${num(y+r*0.9)} ${num(x-r*1.1)},${num(y+r*0.9)}" style="${style}"/>`+sign('!',r*0.65)
  :`<circle cx="${num(x)}" cy="${num(y)}" r="${num(r*0.95)}" style="${style}"/>`+sign('?',r*0.45);
}
function nodeChip(label:string,attributes:string,right:number,top:number,compact:boolean,colors:{fill:string;ink?:string},title?:string):string {
 const size=compact?9:10,padX=compact?4:5,h=compact?12:14;
 const w=Math.ceil(textWidth(label,size,true)+padX*2),x=right-w;
 return `<g ${attributes}>${title?`<title>${esc(title)}</title>`:''}<rect x="${num(x)}" y="${num(top)}" width="${num(w)}" height="${num(h)}" rx="3" style="fill:${colors.fill}"/><text x="${num(x+w/2)}" y="${num(top+(compact?9:10.5))}" text-anchor="middle" style="fill:${colors.ink??'#FFFFFF'};font-size:${size}px;font-weight:700">${esc(label)}</text></g>`;
}
const arrow=(p:[number,number],q:[number,number],color:string,compact:boolean)=>{
 const len=compact?8:10,half=compact?3.6:4.5;
 const dx=q[0]-p[0],dy=q[1]-p[1],n=Math.hypot(dx,dy)||1,ux=dx/n,uy=dy/n,bx=q[0]-len*ux,by=q[1]-len*uy;
 return `<path d="M${num(q[0])} ${num(q[1])} L${num(bx-half*uy)} ${num(by+half*ux)} L${num(bx+half*uy)} ${num(by-half*ux)} Z" style="fill:${color};stroke:${color};stroke-width:1px"/>`;
};
function pathOf(r:ArchRoute):string {
 let d='M'+num(r.points[0]![0])+' '+num(r.points[0]![1]);
 for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1]!,b=r.points[i]!;
  if(a[1]===b[1]){
   const sgn=b[0]>a[0]?1:-1;
   const hops=r.hops.filter(h=>h[1]===a[1]&&h[0]>Math.min(a[0],b[0])&&h[0]<Math.max(a[0],b[0])).sort((p,q)=>(p[0]-q[0])*sgn);
   for(const h of hops)d+=` L${num(h[0]-7*sgn)} ${num(b[1])} A7 7 0 0 ${sgn>0?1:0} ${num(h[0]+7*sgn)} ${num(b[1])}`;
  }
  d+=` L${num(b[0])} ${num(b[1])}`;
 }
 return d;
}

/** Draw a `flow`/`architecture` document as one self-contained SVG. Anything else is refused with located diagnostics. */
export function renderArchitectureSvg(document:Document,options:ArchitectureSvgOptions={}):ArchitectureSvgResult {
 const fail=(code:string,path:string,message:string):ArchitectureSvgResult=>({ok:false,diagnostics:[{code,path,message,severity:'error'}]});
 const width=options.width;
 if(width!==undefined&&(!Number.isFinite(width)||width<640||width>4000))return fail('PRESENTATION_ARCHITECTURE_WIDTH','/','Architecture width must be a number from 640 to 4000.');
 let validation;
 try{validation=inspectVisual(document);}catch{return fail('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.');}
 if(!validation.valid||!validation.complete)return {ok:false,diagnostics:validation.diagnostics.map(item=>({code:item.code,path:item.path,message:item.message,severity:'error' as const}))};
 const visual:Visual=getVisual(document);
 if(visual.kind!=='flow'||visual.form!=='architecture')return fail('PRESENTATION_ARCHITECTURE_SCOPE',BASE+'/form','The architecture SVG draws flow/architecture only.');
 const compact=options.compact===true;
 const staticColors=options.staticColors!==false;
 const transparentBackground=options.transparentBackground===true;
 const edgeLabels=options.edgeLabels??'always';
 const showLegend=options.showLegend!==false;
 const paint=createPaint(staticColors);
 const evidenceStates=new Map(visual.evidenceStates?.map(state=>[state.id,state]));
 const layout=layoutArchitecture(visual,{width,compact});
 const M=layout.metrics;
 const title=visual.title??visual.question;
 const W=layout.width;
 const H=showLegend?layout.height:Math.ceil(layout.legend.y+(compact?4:8));
 const out:string[]=[];
 const id=slug(visual.id);
 out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="${id}-title" class="uxb-visual uxb-visual--flow-architecture${compact?' uxb-visual--compact':''}" data-visual="${esc(visual.id)}" style="${FONT}">`);
 out.push(`<title id="${id}-title">${esc(title)}</title>`);
 if(visual.takeaway)out.push(`<desc>${esc(visual.takeaway)}</desc>`);
 if(!transparentBackground)out.push(`<rect x="0" y="0" width="${W}" height="${H}" style="fill:${paint.bg}"/>`);
 if(options.showTitle)out.push(`<text x="${num(W/2)}" y="14" text-anchor="middle" style="fill:${paint.ink};font-size:12px;font-weight:700">${esc(title)}</text>`);
 const elementMap:PresentationElement[]=[];
 const feedbackMarks=(on:ArchFeedbackMark['on'],target:string)=>layout.feedbackMarks.filter(m=>m.on===on&&m.target===target).map(m=>`<g class="uxb-feedback" data-kind="${m.kind}" data-feedback="${esc(m.feedback.map(c=>c.id).join(' '))}"><title>${esc(m.feedback.map(c=>FEEDBACK_LABEL[m.kind]+': '+c.text).join('\n'))}</title>${feedbackSign(m.kind,m.x,m.y,m.r,paint)}</g>`).join('');
 const nodeIndex=new Map((visual.nodes??[]).map((n,i)=>[n.id,i]));
 const groupIndex=new Map((visual.groups??[]).map((g,i)=>[g.id,i]));
 const edgeIndex=new Map((visual.edges??[]).map((e,i)=>[e.id,i]));

 for(const z of layout.zones){
  const[stroke,,toneFill]=paint.tone(z.tint),nid=`${id}--${slug(z.id)}`;
  const nested=z.parent!==undefined;
  const fill=nested?paint.bg:toneFill;
  const isFoundation=z.role==='foundation';
  const isDashedZone=isFoundation||z.role==='boundary';
  const headerColor=z.tint==='neutral'?paint.header:stroke;
  const opacity=nested?0.85:isFoundation?0.6:0.45;
  out.push(`<g class="uxb-group" id="${nid}" data-id="${esc(z.id)}" data-role="${esc(z.role)}" data-tier="${esc(String(z.tier))}"${nested?` data-parent="${esc(z.parent!)}"`:''}>`
   +`<rect x="${num(z.x)}" y="${num(z.y)}" width="${num(z.w)}" height="${num(z.h)}" rx="6" style="fill:${fill};stroke:${stroke};stroke-width:${isFoundation?1.4:1}px;stroke-opacity:${opacity}${isDashedZone?';stroke-dasharray:5 4':''}"/>`
   +`<text style="fill:${headerColor};font-size:${M.headerSize}px;font-weight:700;letter-spacing:0.05em${z.header.haloed?`;paint-order:stroke;stroke:${paint.bg};stroke-width:4px`:''}">${z.header.lines.map((line,i)=>`<tspan x="${num(z.header.x)}" y="${num(z.header.lines.length===1?z.header.y:z.y+(compact?14:18)+(compact?13:17)*i)}">${esc(line)}</tspan>`).join('')}</text></g>`);
  elementMap.push({logicalId:z.id,sourcePath:BASE+'/groups/'+groupIndex.get(z.id),nativeId:nid,kind:'group'});
 }
 for(const r of layout.routes){
  const color=r.forbidden?paint.forbidden:r.planned?paint.planned:r.primary?paint.ink:r.muted?paint.muted:paint.edge;
  const sw=r.primary?(compact?2:2.2):(compact?1.4:1.5);
  const nid=`${id}--${slug(r.from)}--${slug(r.to)}--${slug(r.id)}`;
  const first=r.points[0]!,second=r.points[1]!,last=r.points.at(-1)!,prev=r.points.at(-2)!;
  const startArrow=r.bidirectional?arrow(second,first,color,compact):'';
  const endArrow=r.directed||r.bidirectional?arrow(prev,last,color,compact):'';
  const partAttr=(name:string,value?:string)=>value?` data-${name}="${esc(value)}"`:'';
  const edgeMaturity=resolveArchitectureMaturity({maturity:r.edge.maturity,status:r.status,statusLabel:r.edge.statusLabel,role:'edge'});
  out.push(`<g class="uxb-edge" id="${nid}" data-id="${esc(r.id)}" data-from="${esc(r.from)}" data-to="${esc(r.to)}"${partAttr('from-part',r.fromPart)}${partAttr('to-part',r.toPart)} data-kind="${esc(r.edgeKind??'action')}" data-status="${esc(r.status??'built')}" data-primary="${r.primary}" data-planned="${r.planned}" data-forbidden="${r.forbidden}" data-bidirectional="${r.bidirectional}"${edgeMaturity?` data-maturity="${esc(edgeMaturity)}"`:''}>`
   +`<path d="${pathOf(r)}" style="fill:none;stroke:${color};stroke-width:${sw}px${r.dashed?';stroke-dasharray:6 4':''}"/>${startArrow}${endArrow}${feedbackMarks('edge',r.id)}</g>`);
  elementMap.push({logicalId:r.id,sourcePath:BASE+'/edges/'+edgeIndex.get(r.id),nativeId:nid,kind:'edge'});
 }
 const drillSet=new Set(options.drilldownNodes??[]);
 for(const b of layout.boxes){
  const nid=`${id}--${slug(b.id)}`;
  const toneKey=layout.colorMode==='provider'
   ?(b.provider&&b.provider!=='external'&&b.provider!=='user'?b.provider:undefined)
   :(b.node.role&&b.node.role!=='external'&&b.node.role!=='actor'?'role:'+b.node.role:undefined);
  const pal=toneKey?paint.tone(toneKey):undefined;
  const stroke=pal?pal[0]:paint.edge;
  const fill=pal?pal[1]:(b.provider==='user'||(layout.colorMode==='role'&&b.node.role==='actor'))?paint.userBg:paint.tone('neutral')[1];
  const dash=b.dashed?';stroke-dasharray:6 4':'';
  const nodeMaturity=resolveArchitectureMaturity({maturity:b.node.maturity,status:b.node.status,statusLabel:b.node.statusLabel,role:'node'});
  const s=[`<g class="uxb-node" id="${nid}" data-provider="${esc(b.provider??'none')}" data-id="${esc(b.id)}" data-role="${esc(b.node.role??'own')}" data-status="${esc(b.node.status??'built')}" data-zone="${esc(b.zone)}"${nodeMaturity?` data-maturity="${esc(nodeMaturity)}"`:''}><rect class="uxb-node-frame" x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" rx="8" style="fill:${fill};stroke:${stroke};stroke-width:${pal?2:1.5}px${dash}"/>`];
  const cx=b.x+b.w/2;
  if(b.parts.length){
   const headerTop=b.y+(compact?10:16)+b.inset;
   b.nameLines.forEach((line,i)=>s.push(`<text x="${num(cx)}" y="${num(headerTop+M.nameSize+M.lineName*i)}" text-anchor="middle" style="fill:${paint.ink};font-size:${M.nameSize}px;font-weight:600">${esc(line)}</text>`));
   b.detailLines.forEach((line,i)=>s.push(`<text class="uxb-node-detail" x="${num(cx)}" y="${num(headerTop+M.lineName*b.nameLines.length+M.detailSize+M.lineDetail*i)}" text-anchor="middle" style="fill:${paint.subInk};font-size:${M.detailSize}px">${esc(line)}</text>`));
   b.parts.forEach((part,pi)=>{
    const source=b.node.parts?.[pi];
    const partMaturity=resolveArchitectureMaturity({maturity:source?.maturity,status:source?.status??part.status,role:'part'});
    const pDash=part.status==='decided'||part.status==='unknown'||part.status==='placeholder'?';stroke-dasharray:4 3':'';
    const pStroke=part.emphasis==='focus'?stroke:paint.partStroke;
    s.push(`<g class="uxb-part"${part.id?` id="${id}--${slug(part.id)}" data-id="${esc(part.id)}"`:''}${partMaturity?` data-maturity="${esc(partMaturity)}"`:''}><rect x="${num(part.x)}" y="${num(part.y)}" width="${num(part.w)}" height="${num(part.h)}" rx="6" style="fill:${paint.partBg};stroke:${pStroke};stroke-width:${part.emphasis==='focus'?1.4:1}px${pDash}"/>`);
    let py=part.y+M.partPad;
    const px=part.x+M.partPad;
    part.labelLines.forEach((line,i)=>s.push(`<text x="${num(px)}" y="${num(py+M.partTitleSize+M.partLineTitle*i)}" style="fill:${paint.ink};font-size:${M.partTitleSize}px;font-weight:600">${esc(line)}</text>`));
    py+=part.labelLines.length*M.partLineTitle;
    if(part.detailLines.length){
     py+=2;
     part.detailLines.forEach((line,i)=>s.push(`<text x="${num(px)}" y="${num(py+M.partDetailSize+M.partLineDetail*i)}" style="fill:${paint.header};font-size:${M.partDetailSize}px">${esc(line)}</text>`));
     py+=part.detailLines.length*M.partLineDetail;
    }
    if(part.itemLines.length){
     py+=3;
     for(const itemLineGroup of part.itemLines){
      for(const line of itemLineGroup){
       s.push(`<text x="${num(px)}" y="${num(py+M.partItemSize)}" style="fill:${paint.header};font-size:${M.partItemSize}px">${esc(line)}</text>`);
       py+=M.partLineItem;
      }
     }
    }
    s.push('</g>');
   });
  }else{
   const block=M.lineName*b.nameLines.length+M.lineDetail*b.detailLines.length;
   const top=b.y+(b.h-block)/2;
   b.nameLines.forEach((line,i)=>s.push(`<text x="${num(cx)}" y="${num(top+M.nameSize+M.lineName*i)}" text-anchor="middle" style="fill:${paint.ink};font-size:${M.nameSize}px;font-weight:600">${esc(line)}</text>`));
   b.detailLines.forEach((line,i)=>s.push(`<text class="uxb-node-detail" x="${num(cx)}" y="${num(top+M.lineName*b.nameLines.length+M.detailSize+M.lineDetail*i)}" text-anchor="middle" style="fill:${paint.subInk};font-size:${M.detailSize}px">${esc(line)}</text>`));
  }
  s.push(badge(b.provider,b.x+(compact?11:14),b.y+2,stroke,compact,paint.bg));
  const chipRight=b.x+b.w-(compact?6:8),chipTop=b.y+(compact?3:5);
  if(nodeMaturity)s.push(nodeChip(MATURITY_INDICATOR[nodeMaturity],`class="uxb-maturity" data-maturity="${esc(nodeMaturity)}"`,chipRight,chipTop,compact,{fill:paint.header}));
  const evidence=b.node.evidenceState?evidenceStates.get(b.node.evidenceState):undefined;
  if(evidence)s.push(nodeChip(evidence.mark,`class="uxb-evidence-state" data-evidence-state="${esc(evidence.id)}"`,chipRight,chipTop+(nodeMaturity?(compact?14:16):0),compact,{fill:paint.ink,ink:paint.bg},evidence.label));
  if(drillSet.has(b.id))s.push(`<text class="uxb-drill" x="${num(b.x+b.w-4)}" y="${num(b.y+b.h-4)}" text-anchor="end" aria-hidden="true" style="fill:${stroke};font-size:${compact?10:12}px;font-weight:650">↗</text>`);
  if(b.provider==='user'||(layout.colorMode==='role'&&b.node.role==='actor')){
   const sc=compact?0.75:1;
   s.push(`<circle cx="${num(b.x+18*sc)}" cy="${num(b.y+16*sc)}" r="${num(4*sc)}" style="fill:none;stroke:${paint.edge};stroke-width:1.5px"/><path d="M${num(b.x+10*sc)} ${num(b.y+30*sc)} C${num(b.x+10*sc)} ${num(b.y+21*sc)} ${num(b.x+26*sc)} ${num(b.y+21*sc)} ${num(b.x+26*sc)} ${num(b.y+30*sc)}" style="fill:none;stroke:${paint.edge};stroke-width:1.5px"/>`);
  }
  s.push(feedbackMarks('node',b.id));
  out.push(s.join('')+'</g>');
  elementMap.push({logicalId:b.id,sourcePath:BASE+'/nodes/'+nodeIndex.get(b.id),nativeId:nid,kind:'node'});
 }
 for(const r of layout.routes)if(r.label){
  const l=r.label;
  const pillFill=r.forbidden?paint.forbiddenFill:paint.pillBg;
  const pillStroke=r.forbidden?paint.forbidden:r.planned?paint.planned:paint.pillStroke;
  const pillText=r.forbidden?paint.forbidden:paint.header;
  const labelMaturity=resolveArchitectureMaturity({maturity:r.edge.maturity,status:r.status,statusLabel:r.edge.statusLabel,role:'edge'});
  out.push(`<g class="uxb-label" id="${id}--label--${slug(r.id)}" data-edge="${esc(r.id)}" data-from="${esc(r.from)}" data-to="${esc(r.to)}" data-planned="${r.planned}" data-forbidden="${r.forbidden}"${labelMaturity?` data-maturity="${esc(labelMaturity)}"`:''}${edgeLabels==='on-focus'?' data-reveal="on-focus"':''}><rect x="${num(l.x-l.w/2)}" y="${num(l.y-l.h/2)}" width="${num(l.w)}" height="${num(l.h)}" rx="4" style="fill:${pillFill};stroke:${pillStroke};stroke-width:1px${r.forbidden?';stroke-dasharray:3 2':''}"/><text x="${num(l.x)}" y="${num(l.y+(compact?4:5.5))}" text-anchor="middle" style="fill:${pillText};font-size:${M.labelSize}px${r.forbidden?';font-weight:600':''}">${esc(l.text)}</text></g>`);
 }
 if(showLegend&&layout.legend.items.length){
  const swatchW=compact?22:30,swatchH=compact?14:20;
  const legendStyle=(item:ArchLayout['legend']['items'][number]):string=>{
   if(item.kind==='provider'){
    if(item.key==='user')return `fill:${paint.userBg};stroke:${paint.edge};stroke-width:1.5px`;
    if(item.key==='external')return `fill:${paint.tone('neutral')[1]};stroke:${paint.edge};stroke-width:1.5px`;
    const [st,fl]=paint.tone(item.key);return `fill:${fl};stroke:${st};stroke-width:2px`;
   }
   if(item.kind==='role'){
    if(item.key==='actor')return `fill:${paint.userBg};stroke:${paint.edge};stroke-width:1.5px`;
    if(item.key==='external')return `fill:${paint.tone('neutral')[1]};stroke:${paint.edge};stroke-width:1.5px`;
    const [st,fl]=paint.tone('role:'+item.key);return `fill:${fl};stroke:${st};stroke-width:2px`;
   }
   if(item.kind==='dashed')return `fill:${paint.userBg};stroke:${paint.edge};stroke-width:1.5px;stroke-dasharray:3 3`;
   if(item.kind==='planned')return `fill:none;stroke:${paint.planned};stroke-width:2px;stroke-dasharray:5 3`;
   if(item.kind==='forbidden')return `fill:${paint.forbiddenFill};stroke:${paint.forbidden};stroke-width:1.5px;stroke-dasharray:3 2`;
   if(item.kind==='primary')return `fill:${paint.ink};stroke:${paint.ink};stroke-width:1px`;
   return `fill:${paint.tone('neutral')[1]};stroke:${paint.edge};stroke-width:1.5px`;
  };
  const leg=layout.legend.items.flatMap(item=>[
   item.kind==='feedback'
    ?feedbackSign(item.key as ArchFeedbackMark['kind'],item.x+swatchW/2,item.y+swatchH/2,compact?7.5:10,paint)
    :item.kind==='primary'
    ?`<rect x="${num(item.x)}" y="${num(item.y+(compact?5:8))}" width="${swatchW}" height="${compact?3:4}" rx="2" style="${legendStyle(item)}"/>`
    :item.kind==='planned'
    ?`<line x1="${num(item.x)}" y1="${num(item.y+swatchH/2)}" x2="${num(item.x+swatchW)}" y2="${num(item.y+swatchH/2)}" style="${legendStyle(item)}"/>`
    :`<rect x="${num(item.x)}" y="${num(item.y)}" width="${swatchW}" height="${swatchH}" rx="4" style="${legendStyle(item)}"/>`,
   `<text x="${num(item.x+swatchW+8)}" y="${num(item.y+(compact?11.5:16))}" style="fill:${paint.header};font-size:${M.labelSize}px">${esc(item.label)}</text>`
  ]);
  out.push('<g class="uxb-legend">'+leg.join('')+'</g>');
 }
 out.push('</svg>');

 const approximations:PresentationApproximation[]=layout.warnings.map(w=>({sourcePath:BASE,requested:'Architecture layout',representation:w}));
 const omissions:PresentationOmission[]=[];
 if(visual.steps?.length)omissions.push({sourcePath:BASE+'/steps',reason:'Walkthrough steps are not drawn by the static architecture SVG.'});
 if(visual.flows?.length)omissions.push({sourcePath:BASE+'/flows',reason:'Named flows are not drawn by the static architecture SVG.'});
 if(visual.invariants?.length)omissions.push({sourcePath:BASE+'/invariants',reason:'Top-level invariants are not drawn by the static architecture SVG.'});
 (visual.feedback??[]).forEach((c,i)=>{
  if(!layout.feedbackMarks.some(m=>m.feedback.includes(c))){omissions.push({sourcePath:BASE+'/feedback/'+i,reason:'The feedback item names no drawn box or line, so the static architecture SVG has nothing to mark.'});return;}
  omissions.push({sourcePath:BASE+'/feedback/'+i+'/text',reason:'The static architecture SVG marks the boxes and lines in scope; the text is a tooltip on the mark.'});
  if(c.detail)omissions.push({sourcePath:BASE+'/feedback/'+i+'/detail',reason:'The static architecture SVG does not draw the detail of a feedback item, and the tooltip on the mark leaves it out.'});
 });
 if(visual.annotations?.length)omissions.push({sourcePath:BASE+'/annotations',reason:'Free-text annotations are not drawn by the architecture SVG.'});
 for(const imp of layout.implicitEdges)omissions.push({sourcePath:BASE+'/edges/'+imp.index,reason:'Implicit edge is omitted from static wires and surfaced in interactive focus and text equivalents.'});
 for(const n of visual.nodes??[])if(n.shape&&n.shape!=='rectangle'&&n.shape!=='rounded-rectangle')omissions.push({sourcePath:BASE+'/nodes/'+nodeIndex.get(n.id)+'/shape',reason:'Architecture boxes are rounded rectangles; the declared shape is not drawn.'});
 for(const n of visual.nodes??[])if(n.links?.length)omissions.push({sourcePath:BASE+'/nodes/'+nodeIndex.get(n.id)+'/links',reason:'Source links are omitted from the static architecture drawing and shown as chips in the interactive viewer.'});
 for(const e of visual.edges??[])if(e.links?.length)omissions.push({sourcePath:BASE+'/edges/'+edgeIndex.get(e.id)+'/links',reason:'Source links are omitted from the static architecture drawing and shown as chips in the interactive viewer.'});
 (visual.nodes??[]).forEach((n,i)=>(n.parts??[]).forEach((part,j)=>{if(part.maturity)omissions.push({sourcePath:BASE+'/nodes/'+i+'/parts/'+j+'/maturity',reason:'Part maturity is not drawn by the static architecture SVG.'});}));
 (visual.edges??[]).forEach((e,i)=>{if(e.maturity)omissions.push({sourcePath:BASE+'/edges/'+i+'/maturity',reason:'Connection maturity is not drawn by the static architecture SVG.'});});
 return {ok:true,profileId:'umf.visual.presentation/1',svg:out.join('\n')+'\n',width:W,height:H,layout,elementMap,omissions,approximations};
}
