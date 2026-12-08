// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Portable, deterministic SVG for a `flow`/`architecture` document: tier bands, provider-coloured boxes with a corner
 * badge, orthogonal lines with hops and label pills, and a legend generated from the providers present. It needs no
 * native runtime and no browser; the same document always yields the same bytes.
 */
import type {Document} from '@umf/core';
import {getVisual,inspectVisual,type Visual} from '../extensions/visual';
import type {PresentationApproximation,PresentationDiagnostic,PresentationElement,PresentationOmission} from './index';
import {layoutArchitecture,NAME_SIZE,DETAIL_SIZE,LABEL_SIZE,HEADER_SIZE,type ArchLayout,type ArchProvider,type ArchOptions,type ArchRoute} from './architecture-layout';

export interface ArchitectureSvgOptions extends ArchOptions {
 /** Draw the title above the first band. Default false: a figure caption normally carries it. */
 showTitle?:boolean;
}
export type ArchitectureSvgResult=
 |{ok:true;profileId:'umf.visual.presentation/1';svg:string;width:number;height:number;layout:ArchLayout;elementMap:PresentationElement[];omissions:PresentationOmission[];approximations:PresentationApproximation[]}
 |{ok:false;diagnostics:PresentationDiagnostic[]};

const BASE='/extensions/umf.visual';
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const num=(n:number)=>String(Math.round(n*100)/100);
const slug=(s:string)=>s.replace(/[^A-Za-z0-9_-]/g,'_');
// provider: outline, box fill, zone fill
const PALETTE={azure:['#0F6CBD','#E3EFFA','#EFF6FC'],databricks:['#C2570C','#FCEBDC','#FEF5EC'],custom:['#1B7A6E','#DDF1ED','#EBF7F4'],neutral:['#6F6A69','#F7F6F7','#F6F5F5']} as const;
const DARK='#312A29',EDGE='#6F6A69',MUTED='#A8A3A2',HEADER='#494F5B';
const FONT='font-family:Quicksand, &quot;Helvetica Neue&quot;, Helvetica, Arial, sans-serif';

function badge(kind:ArchProvider|undefined,cx:number,cy:number,color:string):string {
 if(kind!=='azure'&&kind!=='databricks'&&kind!=='custom')return '';
 const base=`<circle cx="${num(cx)}" cy="${num(cy)}" r="10" style="fill:${color};stroke:#FFFFFF;stroke-width:2px"/>`;
 if(kind==='databricks')return base+[-2.2,1.2,4.6].map(o=>`<path d="M${num(cx)} ${num(cy+o-4)} L${num(cx+5)} ${num(cy+o-1.5)} L${num(cx)} ${num(cy+o+1)} L${num(cx-5)} ${num(cy+o-1.5)} Z" style="fill:#FFFFFF"/>`).join('');
 const[glyph,size,dy]=kind==='azure'?['A',11,4]:['&lt;/&gt;',7.5,2.6];
 return base+`<text x="${num(cx)}" y="${num(cy+(dy as number))}" text-anchor="middle" style="fill:#FFFFFF;font-size:${size}px;font-weight:700">${glyph}</text>`;
}
const arrow=(p:[number,number],q:[number,number],color:string)=>{
 const dx=q[0]-p[0],dy=q[1]-p[1],n=Math.hypot(dx,dy)||1,ux=dx/n,uy=dy/n,bx=q[0]-10*ux,by=q[1]-10*uy;
 return `<path d="M${num(q[0])} ${num(q[1])} L${num(bx-4.5*uy)} ${num(by+4.5*ux)} L${num(bx+4.5*uy)} ${num(by-4.5*ux)} Z" style="fill:${color};stroke:${color};stroke-width:1px"/>`;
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
 if(!validation.valid||!validation.complete)return {ok:false,diagnostics:validation.diagnostics.map(d=>({code:d.code,path:d.path,message:d.message,severity:'error' as const}))};
 const visual:Visual=getVisual(document);
 if(visual.kind!=='flow'||visual.form!=='architecture')return fail('PRESENTATION_ARCHITECTURE_SCOPE',BASE+'/form','The architecture SVG draws flow/architecture only.');
 const layout=layoutArchitecture(visual,{width});
 const title=visual.title??visual.question;
 const W=layout.width;
 // the visible title, when asked for, shifts nothing: it takes the top gap, which is always at least 34 units
 const out:string[]=[];
 const id=slug(visual.id);
 out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${layout.height}" width="${W}" height="${layout.height}" role="img" aria-labelledby="${id}-title" class="uxb-visual uxb-visual--flow-architecture" data-visual="${esc(visual.id)}" style="${FONT}">`);
 out.push(`<title id="${id}-title">${esc(title)}</title>`);
 if(visual.takeaway)out.push(`<desc>${esc(visual.takeaway)}</desc>`);
 out.push(`<rect x="0" y="0" width="${W}" height="${layout.height}" style="fill:#FFFFFF"/>`);
 if(options.showTitle)out.push(`<text x="${num(W/2)}" y="14" text-anchor="middle" style="fill:${DARK};font-size:12px;font-weight:700">${esc(title)}</text>`);
 const elementMap:PresentationElement[]=[];
 const nodeIndex=new Map((visual.nodes??[]).map((n,i)=>[n.id,i]));
 const groupIndex=new Map((visual.groups??[]).map((g,i)=>[g.id,i]));
 const edgeIndex=new Map((visual.edges??[]).map((e,i)=>[e.id,i]));
 for(const z of layout.zones){
  const[stroke,,fill]=PALETTE[z.tint],nid=`${id}--${slug(z.id)}`;
  out.push(`<g class="uxb-group" id="${nid}"><rect x="${num(z.x)}" y="${num(z.y)}" width="${num(z.w)}" height="${num(z.h)}" rx="6" style="fill:${fill};stroke:${stroke};stroke-width:1px;stroke-opacity:0.45"/>`
   +`<text style="fill:${z.tint==='neutral'?HEADER:stroke};font-size:${HEADER_SIZE}px;font-weight:700;letter-spacing:0.05em${z.header.haloed?';paint-order:stroke;stroke:#FFFFFF;stroke-width:4px':''}">${z.header.lines.map((line,i)=>`<tspan x="${num(z.header.x)}" y="${num(z.header.lines.length===1?z.header.y:z.y+18+17*i)}">${esc(line)}</tspan>`).join('')}</text></g>`);
  elementMap.push({logicalId:z.id,sourcePath:BASE+'/groups/'+groupIndex.get(z.id),nativeId:nid,kind:'group'});
 }
 for(const r of layout.routes){
  const color=r.primary?DARK:r.muted?MUTED:EDGE,sw=r.primary?2.2:1.5,nid=`${id}--${slug(r.from)}--${slug(r.to)}--${slug(r.id)}`;
  const last=r.points.at(-1)!,prev=r.points.at(-2)!;
  out.push(`<g class="uxb-edge" id="${nid}"><path d="${pathOf(r)}" style="fill:none;stroke:${color};stroke-width:${sw}px${r.dashed?';stroke-dasharray:6 4':''}"/>${r.directed?arrow(prev,last,color):''}</g>`);
  elementMap.push({logicalId:r.id,sourcePath:BASE+'/edges/'+edgeIndex.get(r.id),nativeId:nid,kind:'edge'});
 }
 for(const b of layout.boxes){
  const nid=`${id}--${slug(b.id)}`;
  const pal=b.provider==='azure'||b.provider==='databricks'||b.provider==='custom'?PALETTE[b.provider]:undefined;
  const stroke=pal?pal[0]:EDGE,fill=pal?pal[1]:b.provider==='user'?'#FFFFFF':PALETTE.neutral[1];
  const dash=b.dashed?';stroke-dasharray:6 4':'';
  const block=LINE_BLOCK(b.nameLines.length,b.detailLines.length),top=b.y+(b.h-block)/2,cx=b.x+b.w/2;
  const s=[`<g class="uxb-node" id="${nid}" data-provider="${b.provider??'none'}"><rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" rx="8" style="fill:${fill};stroke:${stroke};stroke-width:${pal?2:1.5}px${dash}"/>`];
  b.nameLines.forEach((line,i)=>s.push(`<text x="${num(cx)}" y="${num(top+20+25*i)}" text-anchor="middle" style="fill:${DARK};font-size:${NAME_SIZE}px;font-weight:600">${esc(line)}</text>`));
  b.detailLines.forEach((line,i)=>s.push(`<text x="${num(cx)}" y="${num(top+25*b.nameLines.length+16+20*i)}" text-anchor="middle" style="fill:${DARK};font-size:${DETAIL_SIZE}px">${esc(line)}</text>`));
  s.push(badge(b.provider,b.x+14,b.y+2,stroke));
  if(b.provider==='user')s.push(`<circle cx="${num(b.x+18)}" cy="${num(b.y+16)}" r="4" style="fill:none;stroke:${EDGE};stroke-width:1.5px"/><path d="M${num(b.x+10)} ${num(b.y+30)} C${num(b.x+10)} ${num(b.y+21)} ${num(b.x+26)} ${num(b.y+21)} ${num(b.x+26)} ${num(b.y+30)}" style="fill:none;stroke:${EDGE};stroke-width:1.5px"/>`);
  out.push(s.join('')+'</g>');
  elementMap.push({logicalId:b.id,sourcePath:BASE+'/nodes/'+nodeIndex.get(b.id),nativeId:nid,kind:'node'});
 }
 for(const r of layout.routes)if(r.label){
  const l=r.label;
  out.push(`<g class="uxb-label"><rect x="${num(l.x-l.w/2)}" y="${num(l.y-l.h/2)}" width="${num(l.w)}" height="${num(l.h)}" rx="4" style="fill:#FFFFFF;stroke:#D5D3D3;stroke-width:1px"/><text x="${num(l.x)}" y="${num(l.y+5.5)}" text-anchor="middle" style="fill:${HEADER};font-size:${LABEL_SIZE}px">${esc(l.text)}</text></g>`);
 }
 // legend: only what the drawing uses, laid out (and wrapped) by the layout
 const legendStyle=(key:string)=>key==='azure'||key==='databricks'||key==='custom'?`fill:${PALETTE[key][1]};stroke:${PALETTE[key][0]};stroke-width:2px`
  :key==='user'?`fill:#FFFFFF;stroke:${EDGE};stroke-width:1.5px`:key==='dashed'?`fill:#FFFFFF;stroke:${EDGE};stroke-width:1.5px;stroke-dasharray:3 3`:key==='primary'?`fill:${DARK};stroke:${DARK};stroke-width:1px`:`fill:${PALETTE.neutral[1]};stroke:${EDGE};stroke-width:1.5px`;
 const leg=layout.legend.items.flatMap(item=>[
  item.key==='primary'?`<rect x="${num(item.x)}" y="${num(item.y+8)}" width="30" height="4" rx="2" style="${legendStyle(item.key)}"/>`:`<rect x="${num(item.x)}" y="${num(item.y)}" width="30" height="20" rx="4" style="${legendStyle(item.key)}"/>`,
  `<text x="${num(item.x+40)}" y="${num(item.y+16)}" style="fill:${HEADER};font-size:${LABEL_SIZE}px">${esc(item.label)}</text>`]);
 out.push('<g class="uxb-legend">'+leg.join('')+'</g>','</svg>');
 const approximations:PresentationApproximation[]=layout.warnings.map(w=>({sourcePath:BASE,requested:'Architecture layout',representation:w}));
 const omissions:PresentationOmission[]=[];
 if(visual.steps?.length)omissions.push({sourcePath:BASE+'/steps',reason:'Walkthrough steps are not drawn by the architecture SVG.'});
 if(visual.annotations?.length)omissions.push({sourcePath:BASE+'/annotations',reason:'Free-text annotations are not drawn by the architecture SVG.'});
 for(const n of visual.nodes??[])if(n.shape&&n.shape!=='rectangle'&&n.shape!=='rounded-rectangle')omissions.push({sourcePath:BASE+'/nodes/'+nodeIndex.get(n.id)+'/shape',reason:'Architecture boxes are rounded rectangles; the declared shape is not drawn.'});
 return {ok:true,profileId:'umf.visual.presentation/1',svg:out.join('\n')+'\n',width:W,height:layout.height,layout,elementMap,omissions,approximations};
}
const LINE_BLOCK=(names:number,details:number)=>25*names+20*details;
