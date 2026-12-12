// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Portable, deterministic SVG for a date history: events in date order down one axis, the date on the left and the
 * label in a box on the right. It needs no native runtime, so it is the history drawing for a narrow page. Spacing is
 * categorical (equal rows), never elapsed time; the result says so.
 */
import type {Document} from '@umf/core';
import {compilePresentation,type PresentationApproximation,type PresentationDiagnostic,type PresentationElement,type PresentationOmission} from './index';
import {readPresentationVisual} from './read';
import {planDateHistoryEvents} from './timeline-layout';

export interface TimelineSvgOptions {
 /** Drawing width in SVG units (the viewBox width). Default 560, which sets 12-unit text near 10 pt in a 16 cm column. */
 width?:number;
}
export type TimelineSvgResult=
 |{ok:true;profileId:'umf.visual.presentation/1';svg:string;width:number;height:number;elementMap:PresentationElement[];omissions:PresentationOmission[];approximations:PresentationApproximation[]}
 |{ok:false;diagnostics:PresentationDiagnostic[]};

const BASE='/extensions/umf.visual';
const FONT=12,LINE=15,PAD=7,GAP=8,AXIS_X=88,BOX_X=104,TITLE_H=38;
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const num=(n:number)=>String(Math.round(n*100)/100);
// A source-text budget, not a font measurement (Arial at 12 units); a wrapped line stays inside its box with room to spare.
const textWidth=(text:string)=>Array.from(text).reduce((sum,char)=>sum+FONT*(/[ᄀ-ᇿ⺀-鿿가-힯！-｠]/u.test(char)?1:/[ilI.,'`!|:;]/u.test(char)?0.3:/[MW@#%&]/u.test(char)?0.9:0.56),0);

function wrap(text:string,limit:number):string[] {
 const lines:string[]=[];
 for(const paragraph of text.split('\n')){
  let current='';
  for(const word of paragraph.split(/ +/)){
   const next=current?current+' '+word:word;
   if(current&&textWidth(next)>limit){lines.push(current);current=word;}else current=next;
  }
  lines.push(current);
 }
 return lines;
}

/** Draw a `timeline`/`history` (or `milestones`) document as one self-contained SVG. Unsupported documents are refused with the presentation compiler's located diagnostics. */
export function renderTimelineSvg(document:Document,options:TimelineSvgOptions={}):TimelineSvgResult {
 const width=options.width===undefined?560:options.width;
 if(!Number.isFinite(width)||width<320||width>1600)return{ok:false,diagnostics:[{code:'PRESENTATION_TIMELINE_WIDTH',path:'/',message:'Timeline width must be a number from 320 to 1600.',severity:'error'}]};
 const plan=compilePresentation(document,{backend:'graphviz'});
 if(!plan.ok)return plan;
 const read=readPresentationVisual(document);
 if(!read.ok)return read;
 const visual=read.visual;
 if(visual.kind!=='timeline'||!visual.timeline)return{ok:false,diagnostics:[{code:'PRESENTATION_TIMELINE_SCOPE',path:BASE+'/kind',message:'The timeline SVG draws timeline/history or timeline/milestones only.',severity:'error'}]};
 const placed=planDateHistoryEvents(visual.timeline.events??[]);
 if(!placed||!placed.ok)return{ok:false,diagnostics:[{code:'PRESENTATION_TIMELINE_DATE',path:BASE+'/timeline/events',message:'The timeline has no drawable exact-date events.',severity:'error'}]};
 const boxWidth=width-BOX_X-4,textLimit=boxWidth-2*PAD-6;
 const title=visual.title??visual.question,top=title?TITLE_H:10;
 const rows=placed.events.map(row=>({row,lines:wrap(row.event.label,textLimit)}));
 let y=top;const laid=rows.map(item=>{const h=item.lines.length*LINE+2*PAD,at={...item,y,h};y+=h+GAP;return at;});
 const height=y-GAP+10;
 const out=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${num(height)}" width="${width}" height="${num(height)}" role="img" font-family="Arial, Helvetica, sans-serif" aria-label="${esc(title??'Timeline')}">`,
  `<title>${esc(title??'Timeline')}</title>`];
 if(title)out.push(`<text x="${num(width/2)}" y="24" text-anchor="middle" font-size="16" font-weight="bold" fill="#203746">${esc(title)}</text>`);
 const first=laid[0]!,last=laid.at(-1)!;
 out.push(`<line id="date_axis" x1="${AXIS_X}" y1="${num(first.y+first.h/2)}" x2="${AXIS_X}" y2="${num(last.y+last.h/2)}" stroke="#748990" stroke-width="2"/>`);
 laid.forEach(({row,lines,y:top,h})=>{
  const mid=top+h/2,id='event_'+(row.sourceIndex+1);
  out.push(`<g id="${id}">`,
   `<text x="${AXIS_X-12}" y="${num(mid+4)}" text-anchor="end" font-size="11" fill="#304652">${esc(row.event.at)}</text>`,
   `<circle cx="${AXIS_X}" cy="${num(mid)}" r="5" fill="#8f8b7b"/>`,
   `<line x1="${AXIS_X+5}" y1="${num(mid)}" x2="${BOX_X}" y2="${num(mid)}" stroke="#8f8b7b" stroke-width="1.2"/>`,
   `<rect x="${BOX_X}" y="${num(top)}" width="${num(boxWidth)}" height="${num(h)}" rx="5" fill="#f7f5ef" stroke="#8f8b7b" stroke-width="1.2"/>`,
   `<text x="${BOX_X+PAD}" y="${num(top+PAD+FONT)}" font-size="${FONT}" fill="#263a43">${lines.map((line,i)=>`<tspan x="${BOX_X+PAD}" dy="${i?LINE:0}">${esc(line)}</tspan>`).join('')}</text>`,
   '</g>');
 });
 out.push('</svg>');
 const approximations:PresentationApproximation[]=[{sourcePath:BASE+'/timeline/events',requested:'Date scale and stable event identities',representation:'Events are drawn in chronological order, one per row, with equal row spacing; equal dates are adjacent in source order. Spacing is categorical and is not proportional to elapsed time. Each row carries its exact date, and no duration or causal relationship is implied.'}];
 return{ok:true,profileId:'umf.visual.presentation/1',svg:out.join('\n')+'\n',width,height:Math.round(height*100)/100,elementMap:plan.elementMap,omissions:plan.omissions,approximations};
}
