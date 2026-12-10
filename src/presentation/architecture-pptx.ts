// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Editable PowerPoint package for one rendered architecture layout.
 * `buildArchitecturePptx` is self-contained on purpose: its source is copied into the
 * interactive HTML page and runs there with no network fetch and no ZIP or OOXML library.
 */
import type {ArchLayout} from './architecture-layout';

export interface ArchitecturePptxPayload {
 title:string;takeaway:string;omissions:string[];summaries:{id:string;label:string;summary:string}[];
 showLegend:boolean;width:number;height:number;compact:boolean;colorMode:'provider'|'role';
 metrics:{nameSize:number;detailSize:number;labelSize:number;headerSize:number;partTitleSize:number;partDetailSize:number;partItemSize:number};
 zones:{id:string;role:string;tint:string;parent?:string;x:number;y:number;w:number;h:number;headerLines:string[];headerX:number;headerY:number;headerW:number;headerH:number}[];
 boxes:{id:string;provider?:string;role?:string;dashed:boolean;x:number;y:number;w:number;h:number;nameLines:string[];detailLines:string[];parts:ArchitecturePptxPart[]}[];
 routes:{id:string;dashed:boolean;planned:boolean;forbidden:boolean;directed:boolean;bidirectional:boolean;primary:boolean;muted:boolean;points:[number,number][];hops:[number,number][];label?:{text:string;x:number;y:number;w:number;h:number}}[];
 legend:{key:string;kind:string;label:string;x:number;y:number}[];
}
export interface ArchitecturePptxPart {
 id?:string;x:number;y:number;w:number;h:number;dashed:boolean;focus:boolean;
 labelLines:string[];detailLines:string[];itemLines:string[];
}
export interface ArchitecturePptxModel extends ArchitecturePptxPayload {theme:'light'|'dark'}

/** Geometry and copy the download action needs. Colors are applied later from the active theme. */
export function architecturePptxPayload(layout:ArchLayout,view:{title:string;takeaway?:string;omissions:string[];summaries:{id:string;label:string;summary:string}[];showLegend:boolean}):ArchitecturePptxPayload {
 const compact=layout.compact;
 const lineStep=compact?13:17;
 const height=view.showLegend?layout.height:Math.ceil(layout.legend.y+(compact?4:8));
 return {
  title:view.title,takeaway:view.takeaway??'',omissions:[...view.omissions],summaries:view.summaries.map(s=>({id:s.id,label:s.label,summary:s.summary})),
  showLegend:view.showLegend&&layout.legend.items.length>0,width:layout.width,height,compact,colorMode:layout.colorMode,
  metrics:{
   nameSize:layout.metrics.nameSize,detailSize:layout.metrics.detailSize,labelSize:layout.metrics.labelSize,headerSize:layout.metrics.headerSize,
   partTitleSize:layout.metrics.partTitleSize,partDetailSize:layout.metrics.partDetailSize,partItemSize:layout.metrics.partItemSize
  },
  zones:layout.zones.map(z=>{
   const firstBaseline=z.header.lines.length===1?z.header.y:z.y+(compact?14:18);
   return {
    id:z.id,role:z.role,tint:z.tint,...(z.parent!==undefined?{parent:z.parent}:{}),x:z.x,y:z.y,w:z.w,h:z.h,headerLines:[...z.header.lines],
    headerX:z.header.x,headerY:firstBaseline-layout.metrics.headerSize,headerW:Math.max(z.header.w,12),headerH:z.header.lines.length*lineStep+4
   };
  }),
  boxes:layout.boxes.map(b=>({
   id:b.id,...(b.provider?{provider:b.provider}:{}),...(b.node.role?{role:b.node.role}:{}),dashed:b.dashed,
   x:b.x,y:b.y,w:b.w,h:b.h,nameLines:[...b.nameLines],detailLines:[...b.detailLines],
   parts:b.parts.map(p=>({
    ...(p.id?{id:p.id}:{}),x:p.x,y:p.y,w:p.w,h:p.h,
    dashed:p.status==='decided'||p.status==='unknown'||p.status==='placeholder',focus:p.emphasis==='focus',
    labelLines:[...p.labelLines],detailLines:[...p.detailLines],itemLines:p.itemLines.flat()
   }))
  })),
  routes:layout.routes.map(r=>({
   id:r.id,dashed:r.dashed,planned:r.planned,forbidden:r.forbidden,directed:r.directed,bidirectional:r.bidirectional,
   primary:r.primary,muted:r.muted,points:r.points.map(p=>[p[0],p[1]] as [number,number]),hops:r.hops.map(p=>[p[0],p[1]] as [number,number]),
   ...(r.label?{label:{text:r.label.text,x:r.label.x,y:r.label.y,w:r.label.w,h:r.label.h}}:{})
  })),
  legend:layout.legend.items.map(i=>({key:i.key,kind:i.kind,label:i.label,x:i.x,y:i.y}))
 };
}

/** Build a stored `.pptx` whose slide shapes follow `model` (a rendered architecture view). */
export function buildArchitecturePptx(model:ArchitecturePptxModel):Uint8Array {
 const esc=(s:unknown)=>String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const theme=model.theme==='dark'?'dark':'light';
 const dark=theme==='dark';
 const hex=(v:string)=>v.replace('#','').toUpperCase();
 const toneRow=(stroke:string,fill:string,zone:string):[string,string,string]=>[hex(stroke),hex(fill),hex(zone)];
 const tones:Record<string,[string,string,string]>={
  azure:toneRow('#0F6CBD','#E3EFFA','#EFF6FC'),databricks:toneRow('#C2570C','#FCEBDC','#FEF5EC'),custom:toneRow('#1B7A6E','#DDF1ED','#EBF7F4'),
  aws:toneRow('#C96D00','#FFF1DD','#FFF7EC'),gcp:toneRow('#1A73E8','#E4EFFD','#F0F6FE'),postgres:toneRow('#336791','#E3EDF6','#EFF5FA'),
  s3:toneRow('#1E7E45','#E2F3E9','#EEF8F2'),kafka:toneRow('#5B4B8A','#EEEAF8','#F6F4FB'),rust:toneRow('#A3411D','#FBEBE4','#FDF4F0'),
  umf:toneRow('#6B4CA3','#EFEAF8','#F6F3FB'),foundation:toneRow('#6B4CA3','#EFEAF8','#F6F3FB'),
  'role-own':toneRow('#1B7A6E','#DDF1ED','#EBF7F4'),'role-platform':toneRow('#0F6CBD','#E3EFFA','#EFF6FC'),'role-store':toneRow('#336791','#E3EDF6','#EFF5FA'),
  'role-document':toneRow('#6B4CA3','#EFEAF8','#F6F3FB'),'role-process':toneRow('#A3411D','#FBEBE4','#FDF4F0'),
  neutral:toneRow('#6F6A69',dark?'#161B22':'#FFFFFF',dark?'#1F2630':'#F6F8FA')
 };
 if(dark){
  const put=(key:string,stroke:string,fill:string,zone:string)=>{tones[key]=toneRow(stroke,fill,zone);};
  put('azure','#4EA1FF','#13283D','#0E1D2C');put('databricks','#F97316','#341C0D','#24140A');put('custom','#2DD4BF','#112C27','#0D201C');
  put('aws','#F59E0B','#33210B','#231708');put('gcp','#60A5FA','#142844','#0F1D32');put('postgres','#60A5FA','#152536','#101C29');
  put('s3','#34D399','#112B1D','#0C1F15');put('kafka','#A78BFA','#231C36','#191428');put('rust','#FB923C','#331811','#24110C');
  put('umf','#C084FC','#241938','#191228');put('foundation','#C084FC','#241938','#191228');
  put('role-own','#2DD4BF','#112C27','#0D201C');put('role-platform','#4EA1FF','#13283D','#0E1D2C');put('role-store','#60A5FA','#152536','#101C29');
  put('role-document','#C084FC','#241938','#191228');put('role-process','#FB923C','#331811','#24110C');
 }
 const paint={
  bg:dark?'161B22':'FFFFFF',ink:dark?'E6EDF3':'1F2328',sub:dark?'8B949E':'59636E',header:dark?'8B949E':'59636E',
  edge:dark?'8B949E':'59636E',muted:'A8A3A2',planned:dark?'F59E0B':'B45309',forbidden:dark?'F87171':'C62828',
  forbiddenFill:dark?'351417':'FDECEC',pillBg:dark?'161B22':'FFFFFF',pillStroke:dark?'30363D':'D0D7DE',
  partBg:dark?'1F2630':'F6F8FA',partStroke:dark?'30363D':'D0D7DE',userBg:dark?'161B22':'FFFFFF'
 };
 const toneOf=(key:string):[string,string,string]=>{
  const slug=String(key).replace(/^role:/,'role-').replace(/[^A-Za-z0-9_-]/g,'_');
  return tones[slug]??tones.neutral!;
 };
 const boxTone=(box:ArchitecturePptxPayload['boxes'][number])=>{
  const key=model.colorMode==='provider'
   ?(box.provider&&box.provider!=='external'&&box.provider!=='user'?box.provider:undefined)
   :(box.role&&box.role!=='external'&&box.role!=='actor'?'role:'+box.role:undefined);
  return key?toneOf(key):undefined;
 };

 const SLIDE_W=12192000,SLIDE_H=6858000;
 const margin=160000,titleH=400000,subH=model.takeaway?820000:0;
 const headerBottom=120000+titleH+(subH?80000+subH:0)+60000;
 const availW=SLIDE_W-2*margin,availH=Math.max(1,SLIDE_H-headerBottom-margin);
 const scale=Math.min(availW/Math.max(1,model.width),availH/Math.max(1,model.height));
 const originX=margin+(availW-model.width*scale)/2,originY=headerBottom;
 const X=(n:number)=>Math.round(originX+n*scale),Y=(n:number)=>Math.round(originY+n*scale);
 const D=(n:number)=>Math.max(1,Math.round(Math.abs(n)*scale));
 const fontSz=(px:number)=>Math.max(700,Math.min(7200,Math.round(px*scale/914400*72*100)));
 const lnW=(px:number)=>Math.max(3175,Math.round(px*scale));
 let nextId=2;
 const shapes:string[]=[];
 const rectGeom='<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
 const roundGeom=(cx:number,cy:number,rxPx:number)=>{
  const shorter=Math.max(1,Math.min(cx,cy));
  const adj=Math.max(0,Math.min(50000,Math.round(rxPx*scale/shorter*100000)));
  return '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val '+adj+'"/></a:avLst></a:prstGeom>';
 };
 const tx=(lines:{text:string;size:number;bold?:boolean;color:string;spc?:number}[],align:'l'|'ctr',anchor:'t'|'ctr')=>{
  const paras=lines.length?lines.map(line=>'<a:p><a:pPr algn="'+align+'"/><a:r><a:rPr lang="en-US" sz="'+fontSz(line.size)+'" b="'+(line.bold?1:0)+'"'+(line.spc?' spc="'+line.spc+'"':'')+' dirty="0"><a:solidFill><a:srgbClr val="'+line.color+'"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t xml:space="preserve">'+esc(line.text)+'</a:t></a:r></a:p>').join(''):'<a:p><a:endParaRPr lang="en-US"/></a:p>';
  const ins=Math.round(Math.min(91440,Math.max(2540,3.5*scale)));
  return '<p:txBody><a:bodyPr wrap="square" anchor="'+anchor+'" lIns="'+ins+'" tIns="'+Math.round(ins*0.55)+'" rIns="'+ins+'" bIns="'+Math.round(ins*0.4)+'"/><a:lstStyle/>'+paras+'</p:txBody>';
 };
 const sp=(name:string,x:number,y:number,cx:number,cy:number,geom:string,fill:string|null,line:{color:string;w:number;dash?:boolean;alpha?:number}|null,text:string)=>{
  const id=nextId++;
  const boxW=Math.max(1,Math.round(cx)),boxH=Math.max(1,Math.round(cy));
  const fillXml=fill===null?'<a:noFill/>':'<a:solidFill><a:srgbClr val="'+fill+'"/></a:solidFill>';
  let stroke='<a:ln><a:noFill/></a:ln>';
  if(line){
   const alpha=line.alpha!==undefined&&line.alpha<0.999?'<a:alpha val="'+Math.round(line.alpha*100000)+'"/>':'';
   stroke='<a:ln w="'+Math.max(1,Math.round(line.w))+'" cap="flat" cmpd="sng"><a:solidFill><a:srgbClr val="'+line.color+'">'+alpha+'</a:srgbClr></a:solidFill><a:prstDash val="'+(line.dash?'dash':'solid')+'"/></a:ln>';
  }
  shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="'+esc(name)+'"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="'+Math.round(x)+'" y="'+Math.round(y)+'"/><a:ext cx="'+boxW+'" cy="'+boxH+'"/></a:xfrm>'+geom+fillXml+stroke+'</p:spPr>'+text+'</p:sp>');
 };
 const lineSp=(name:string,x1:number,y1:number,x2:number,y2:number,color:string,widthPx:number,dash:boolean,head:boolean,tail:boolean)=>{
  const dx=x2-x1,dy=y2-y1;
  if(dx===0&&dy===0)return;
  const id=nextId++;
  const flipH=x1>x2?' flipH="1"':'',flipV=y1>y2?' flipV="1"':'';
  const cx=Math.max(1,Math.abs(Math.round(dx))),cy=Math.max(1,Math.abs(Math.round(dy)));
  shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="'+esc(name)+'"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm'+flipH+flipV+'><a:off x="'+Math.round(Math.min(x1,x2))+'" y="'+Math.round(Math.min(y1,y2))+'"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="'+lnW(widthPx)+'" cap="flat" cmpd="sng"><a:solidFill><a:srgbClr val="'+color+'"/></a:solidFill><a:prstDash val="'+(dash?'dash':'solid')+'"/><a:headEnd type="'+(head?'triangle':'none')+'" w="med" len="med"/><a:tailEnd type="'+(tail?'triangle':'none')+'" w="med" len="med"/></a:ln></p:spPr></p:sp>');
 };
 const fixedText=(name:string,x:number,y:number,cx:number,cy:number,lines:{text:string;size:number;bold?:boolean;color:string}[],align:'l'|'ctr')=>{
  const paras=lines.map(line=>'<a:p><a:pPr algn="'+align+'"/><a:r><a:rPr lang="en-US" sz="'+line.size+'" b="'+(line.bold?1:0)+'" dirty="0"><a:solidFill><a:srgbClr val="'+line.color+'"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t xml:space="preserve">'+esc(line.text)+'</a:t></a:r></a:p>').join('');
  sp(name,x,y,cx,cy,rectGeom,null,null,'<p:txBody><a:bodyPr wrap="square" anchor="t" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>'+paras+'</p:txBody>');
 };

 fixedText('title',margin,100000,SLIDE_W-2*margin,titleH,[{text:model.title||'Architecture',size:2200,bold:true,color:paint.ink}],'l');
 if(model.takeaway)fixedText('subtitle',margin,100000+titleH+40000,SLIDE_W-2*margin,subH,[{text:model.takeaway,size:1400,color:paint.sub}],'l');

 for(const zone of model.zones??[]){
  const pal=toneOf(zone.tint||'neutral');
  const foundation=zone.role==='foundation';
  const dashed=foundation||zone.role==='boundary';
  sp('zone:'+zone.id,X(zone.x),Y(zone.y),D(zone.w),D(zone.h),roundGeom(D(zone.w),D(zone.h),6),zone.parent?paint.bg:pal[2],{color:pal[0],w:lnW(foundation?1.4:1),dash:dashed,alpha:zone.parent?0.85:foundation?0.6:0.45},tx([],'l','t'));
  const headerColor=(zone.tint||'neutral')==='neutral'?paint.header:pal[0];
  if(zone.headerLines?.length){
   sp('zone-label:'+zone.id,X(zone.headerX),Y(zone.headerY),D(zone.headerW),D(zone.headerH),rectGeom,null,null,tx(zone.headerLines.map(text=>({text,size:model.metrics.headerSize,bold:true,color:headerColor,spc:60})),'l','t'));
  }
 }
 const compact=model.compact===true;
 for(const route of model.routes??[]){
  const color=route.forbidden?paint.forbidden:route.planned?paint.planned:route.primary?paint.ink:route.muted?paint.muted:paint.edge;
  const width=route.primary?(compact?2:2.2):(compact?1.4:1.5);
  const pts=route.points??[];
  const segs:[number,number][][]=[];
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1]!,b=pts[i]!;
   if(a[1]===b[1]&&a[0]!==b[0]){
    const sgn=b[0]>a[0]?1:-1;
    const hops=(route.hops??[]).filter(h=>h[1]===a[1]&&(h[0]-a[0])*sgn>0&&(b[0]-h[0])*sgn>0).sort((p,q)=>(p[0]-q[0])*sgn);
    let cur=a;
    for(const h of hops){
     const x0=h[0]-7*sgn,x1=h[0]+7*sgn,y=a[1],bump:[number,number]=[x0,y+8],across:[number,number]=[x1,y+8],down:[number,number]=[x1,y],up:[number,number]=[x0,y];
     segs.push([cur,up],[up,bump],[bump,across],[across,down]);
     cur=down;
    }
    segs.push([cur,b]);
   }else if(a[0]!==b[0]||a[1]!==b[1])segs.push([a,b]);
  }
  segs.forEach((seg,i)=>{
   lineSp('edge:'+route.id+':'+i,X(seg[0]![0]),Y(seg[0]![1]),X(seg[1]![0]),Y(seg[1]![1]),color,width,route.dashed===true,i===0&&route.bidirectional===true,i===segs.length-1&&(route.directed===true||route.bidirectional===true));
  });
 }
 for(const box of model.boxes??[]){
  const pal=boxTone(box);
  const actor=box.provider==='user'||(model.colorMode==='role'&&box.role==='actor');
  const stroke=pal?pal[0]:paint.edge;
  const fill=pal?pal[1]:actor?paint.userBg:toneOf('neutral')[1];
  const lines=[
   ...box.nameLines.map(text=>({text,size:model.metrics.nameSize,bold:true,color:paint.ink})),
   ...box.detailLines.map(text=>({text,size:model.metrics.detailSize,color:paint.sub}))
  ];
  sp('node:'+box.id,X(box.x),Y(box.y),D(box.w),D(box.h),roundGeom(D(box.w),D(box.h),8),fill,{color:stroke,w:lnW(pal?2:1.5),dash:box.dashed===true},tx(lines,'ctr',box.parts?.length?'t':'ctr'));
  box.parts?.forEach((part,index)=>{
   const partLines=[
    ...part.labelLines.map(text=>({text,size:model.metrics.partTitleSize,bold:true,color:paint.ink})),
    ...part.detailLines.map(text=>({text,size:model.metrics.partDetailSize,color:paint.header})),
    ...part.itemLines.map(text=>({text,size:model.metrics.partItemSize,color:paint.header}))
   ];
   sp('part:'+(part.id??box.id+':'+index),X(part.x),Y(part.y),D(part.w),D(part.h),roundGeom(D(part.w),D(part.h),6),paint.partBg,{color:part.focus?stroke:paint.partStroke,w:lnW(part.focus?1.4:1),dash:part.dashed===true},tx(partLines,'l','t'));
  });
 }
 for(const route of model.routes??[])if(route.label){
  const l=route.label;
  const fill=route.forbidden?paint.forbiddenFill:paint.pillBg;
  const stroke=route.forbidden?paint.forbidden:route.planned?paint.planned:paint.pillStroke;
  const color=route.forbidden?paint.forbidden:paint.header;
  sp('pill:'+route.id,X(l.x-l.w/2),Y(l.y-l.h/2),D(l.w),D(l.h),roundGeom(D(l.w),D(l.h),4),fill,{color:stroke,w:lnW(1),dash:route.forbidden===true},tx([{text:l.text,size:model.metrics.labelSize,bold:route.forbidden===true,color}],'ctr','ctr'));
 }
 if(model.showLegend){
  const swW=compact?22:30,swH=compact?14:20;
  model.legend?.forEach((item,index)=>{
   const name='legend:'+item.kind+':'+item.key+':'+index;
   if(item.kind==='primary'){
    sp(name,X(item.x),Y(item.y+(compact?5:8)),D(swW),D(compact?3:4),roundGeom(D(swW),D(compact?3:4),2),paint.ink,{color:paint.ink,w:lnW(1)},tx([],'l','t'));
   }else if(item.kind==='planned'){
    lineSp(name,X(item.x),Y(item.y+swH/2),X(item.x+swW),Y(item.y+swH/2),paint.planned,2,true,false,false);
   }else{
    let fill=toneOf('neutral')[1],stroke=paint.edge,sw=1.5,dash=false;
    if(item.kind==='provider'){
     if(item.key==='user'){fill=paint.userBg;stroke=paint.edge;}
     else if(item.key==='external'){fill=toneOf('neutral')[1];stroke=paint.edge;}
     else{const pal=toneOf(item.key);fill=pal[1];stroke=pal[0];sw=2;}
    }else if(item.kind==='role'){
     if(item.key==='actor'){fill=paint.userBg;stroke=paint.edge;}
     else if(item.key==='external'){fill=toneOf('neutral')[1];stroke=paint.edge;}
     else{const pal=toneOf('role:'+item.key);fill=pal[1];stroke=pal[0];sw=2;}
    }else if(item.kind==='dashed'){fill=paint.userBg;stroke=paint.edge;dash=true;}
    else if(item.kind==='forbidden'){fill=paint.forbiddenFill;stroke=paint.forbidden;sw=1.5;dash=true;}
    sp(name,X(item.x),Y(item.y),D(swW),D(swH),roundGeom(D(swW),D(swH),4),fill,{color:stroke,w:lnW(sw),dash},tx([],'l','t'));
   }
   const labelW=Math.max(48,item.label.length*model.metrics.labelSize*0.62);
   sp('legend-label:'+index,X(item.x+swW+8),Y(item.y+(compact?11.5:16)-model.metrics.labelSize),D(labelW),D(model.metrics.labelSize+6),rectGeom,null,null,tx([{text:item.label,size:model.metrics.labelSize,color:paint.header}],'l','t'));
  });
 }

 const slide='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  +'<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
  +'<p:cSld name="'+esc(model.title||'Architecture')+'"><p:bg><p:bgPr><a:solidFill><a:srgbClr val="'+paint.bg+'"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>'
  +'<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
  +'<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
  +shapes.join('')+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
 const noteLines=['Omissions',...(model.omissions?.length?model.omissions:['None']),'','Node summaries',...(model.summaries?.length?model.summaries.map(s=>s.label+': '+s.summary):['None'])];
 const noteBody=noteLines.map(line=>'<a:p><a:pPr/><a:r><a:rPr lang="en-US" sz="1200" dirty="0"><a:latin typeface="Arial"/><a:solidFill><a:srgbClr val="1F2328"/></a:solidFill></a:rPr><a:t xml:space="preserve">'+esc(line)+'</a:t></a:r></a:p>').join('');
 const notes='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  +'<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>'
  +'<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
  +'<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
  +'<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>'+noteBody+'</p:txBody></p:sp>'
  +'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';
 const rel=(rows:string[])=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.join('')+'</Relationships>';
 const R=(id:string,type:string,target:string)=>'<Relationship Id="'+id+'" Type="'+type+'" Target="'+target+'"/>';
 const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
 const files:[string,string][]=[
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
   +'<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
   +'<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'
   +'<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'
   +'<Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
   +'<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>'
   +'<Override PartName="/ppt/notesSlides/notesSlide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>'
   +'<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
   +'<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>'
   +'<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>'
   +'<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>'
   +'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
   +'<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'],
  ['_rels/.rels',rel([R('rId1',office+'officeDocument','ppt/presentation.xml'),R('rId2','http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties','docProps/core.xml'),R('rId3',office+'extended-properties','docProps/app.xml')])],
  ['docProps/core.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>'+esc(model.title||'Architecture')+'</dc:title><dc:creator>UMF Visual</dc:creator><cp:lastModifiedBy>UMF Visual</cp:lastModifiedBy></cp:coreProperties>'],
  ['docProps/app.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>UMF Visual</Application><Slides>1</Slides><Notes>1</Notes></Properties>'],
  ['ppt/presentation.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId3"/></p:sldIdLst><p:sldSz cx="'+SLIDE_W+'" cy="'+SLIDE_H+'"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'],
  ['ppt/_rels/presentation.xml.rels',rel([R('rId1',office+'slideMaster','slideMasters/slideMaster1.xml'),R('rId2',office+'notesMaster','notesMasters/notesMaster1.xml'),R('rId3',office+'slide','slides/slide1.xml'),R('rId4',office+'theme','theme/theme1.xml'),R('rId5',office+'presProps','presProps.xml'),R('rId6',office+'viewProps','viewProps.xml'),R('rId7',office+'tableStyles','tableStyles.xml')])],
  ['ppt/slides/slide1.xml',slide],
  ['ppt/slides/_rels/slide1.xml.rels',rel([R('rId1',office+'slideLayout','../slideLayouts/slideLayout1.xml'),R('rId2',office+'notesSlide','../notesSlides/notesSlide1.xml')])],
  ['ppt/notesSlides/notesSlide1.xml',notes],
  ['ppt/notesSlides/_rels/notesSlide1.xml.rels',rel([R('rId1',office+'notesMaster','../notesMasters/notesMaster1.xml'),R('rId2',office+'slide','../slides/slide1.xml')])],
  ['ppt/notesMasters/notesMaster1.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld name="Notes"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4343400"/><a:ext cx="5486400" cy="4114800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"><a:latin typeface="Arial"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>'],
  ['ppt/notesMasters/_rels/notesMaster1.xml.rels',rel([R('rId1',office+'theme','../theme/theme1.xml')])],
  ['ppt/slideMasters/slideMaster1.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>'],
  ['ppt/slideMasters/_rels/slideMaster1.xml.rels',rel([R('rId1',office+'slideLayout','../slideLayouts/slideLayout1.xml'),R('rId2',office+'theme','../theme/theme1.xml')])],
  ['ppt/slideLayouts/slideLayout1.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'],
  ['ppt/slideLayouts/_rels/slideLayout1.xml.rels',rel([R('rId1',office+'slideMaster','../slideMasters/slideMaster1.xml')])],
  ['ppt/theme/theme1.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="UMF Architecture"><a:themeElements><a:clrScheme name="UMF"><a:dk1><a:srgbClr val="1F2328"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="59636E"/></a:dk2><a:lt2><a:srgbClr val="F6F8FA"/></a:lt2><a:accent1><a:srgbClr val="0F6CBD"/></a:accent1><a:accent2><a:srgbClr val="C2570C"/></a:accent2><a:accent3><a:srgbClr val="1B7A6E"/></a:accent3><a:accent4><a:srgbClr val="1A73E8"/></a:accent4><a:accent5><a:srgbClr val="5B4B8A"/></a:accent5><a:accent6><a:srgbClr val="1E7E45"/></a:accent6><a:hlink><a:srgbClr val="0F6CBD"/></a:hlink><a:folHlink><a:srgbClr val="6B4CA3"/></a:folHlink></a:clrScheme><a:fontScheme name="UMF"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="UMF"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>'],
  ['ppt/presProps.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentationPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'],
  ['ppt/viewProps.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>'],
  ['ppt/tableStyles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>']
 ];
 return writeStoredZip(files.map(([path,text])=>[path,new TextEncoder().encode(text)] as [string,Uint8Array]));

 function writeStoredZip(parts:[string,Uint8Array][]):Uint8Array {
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);table[n]=c>>>0;}
  const crc32=(data:Uint8Array)=>{let c=0xffffffff;for(let i=0;i<data.length;i++)c=table[(c^data[i]!)&255]!^(c>>>8);return (c^0xffffffff)>>>0;};
  const u16=(n:number)=>Uint8Array.of(n&255,(n>>>8)&255);
  const u32=(n:number)=>Uint8Array.of(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255);
  const chunks:Uint8Array[]=[];
  const central:Uint8Array[]=[];
  let offset=0;
  const enc=new TextEncoder();
  for(const[path,data]of parts){
   const name=enc.encode(path);
   const crc=crc32(data);
   const local=[u32(0x04034b50),u16(20),u16(0),u16(0),u16(0),u16(0x21),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name,data];
   const localBytes=concat(local);
   const cd=[u32(0x02014b50),u16(20),u16(20),u16(0),u16(0),u16(0),u16(0x21),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name];
   chunks.push(localBytes);central.push(concat(cd));offset+=localBytes.length;
  }
  const centralBytes=concat(central);
  const eocd=concat([u32(0x06054b50),u16(0),u16(0),u16(parts.length),u16(parts.length),u32(centralBytes.length),u32(offset),u16(0)]);
  return concat([...chunks,centralBytes,eocd]);
 }
 function concat(parts:Uint8Array[]):Uint8Array {
  let n=0;for(const p of parts)n+=p.length;
  const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
 }
}
