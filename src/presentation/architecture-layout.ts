// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Deterministic layout for a `flow`/`architecture` visual: horizontal tier bands from top to bottom, zones side by
 * side inside a band, and one level of sub-zones drawn inside a tier-bearing parent. Boxes are ordered so connected
 * boxes overlap in x, unless a group sets `order: 'preserve'`. Orthogonal lines are straight wherever two boxes
 * overlap. Pure geometry (no rendering, no measurement of real fonts): the SVG writer draws what this returns.
 *
 * Routing rules, in the order they are tried for a line between a box in band a and a box in band b (a < b):
 *  1. one straight vertical inside the x-overlap of both boxes, clear of every box in the bands between;
 *  2. otherwise one orthogonal jog on its own lane in the gap next to one end, the rest a straight vertical;
 *  3. otherwise (no clear column between the two) two jogs and a free column in the bands between.
 * Boxes in one band join side to side; a line between non-adjacent boxes of one band runs over the band in a lane.
 */
import {resolveArchitectureMaturity} from './architecture-maturity';
import type {Visual,VisualNode,VisualGroup,VisualEdge,VisualPart,VisualStatus} from '../extensions/visual';

export type ArchProvider=string;
export type KnownArchProvider='azure'|'databricks'|'custom'|'aws'|'gcp'|'postgres'|'s3'|'kafka'|'rust'|'umf'|'external'|'user';
export type ArchPoint=[number,number];
export interface ArchPartLayout {
 id?:string;label:string;detail?:string;items?:string[];status?:VisualStatus;emphasis?:'focus'|'muted';
 x:number;y:number;w:number;h:number;labelLines:string[];detailLines:string[];itemLines:string[][];
}
export interface ArchBox {
 id:string;index:number;zone:string;band:number;x:number;y:number;w:number;h:number;
 nameLines:string[];detailLines:string[];parts:ArchPartLayout[];
 /** Extra space above the text, kept clear for the maturity chip. */
 inset:number;
 provider?:ArchProvider;dashed:boolean;node:VisualNode;
}
export interface ArchZone {
 id:string;label:string;role:VisualGroup['role'];tier:number;band:number;x:number;y:number;w:number;h:number;
 parent?:string;
 tint:string;header:{text:string;lines:string[];x:number;y:number;w:number;h:number;haloed?:boolean};
}
export interface ArchLabel {text:string;x:number;y:number;w:number;h:number}
export interface ArchRoute {
 id:string;index:number;from:string;to:string;fromPart?:string;toPart?:string;kind:'straight'|'jog'|'jog2'|'side'|'over';
 points:ArchPoint[];hops:ArchPoint[];
 primary:boolean;muted:boolean;dashed:boolean;planned:boolean;forbidden:boolean;
 directed:boolean;bidirectional:boolean;status?:VisualStatus;edgeKind?:VisualEdge['kind'];
 label?:ArchLabel;edge:VisualEdge;
}
export interface ArchImplicitEdge {
 id:string;index:number;from:string;to:string;fromPart?:string;toPart?:string;label:string;why?:string;
 kind?:VisualEdge['kind'];status?:VisualStatus;summary?:string;statusLabel?:string;edge:VisualEdge;
}
export interface ArchMetrics {
 nameSize:number;detailSize:number;labelSize:number;headerSize:number;
 lineName:number;lineDetail:number;pillH:number;headerH:number;
 partTitleSize:number;partDetailSize:number;partItemSize:number;partLineTitle:number;partLineDetail:number;partLineItem:number;partPad:number;partGap:number;
}
export interface ArchLayout {
 width:number;height:number;compact:boolean;metrics:ArchMetrics;
 boxes:ArchBox[];zones:ArchZone[];routes:ArchRoute[];implicitEdges:ArchImplicitEdge[];
 bands:{y:number;h:number}[];gaps:{y:number;h:number}[];warnings:string[];
 legend:{y:number;h:number;items:ArchLegendItem[]};
 providers:ArchProvider[];colorMode:'provider'|'role';
 hasDashed:boolean;hasPlanned:boolean;hasForbidden:boolean;hasPrimary:boolean;hasUncoloured:boolean;
}
export interface ArchLegendItem {key:string;kind:'provider'|'role'|'other'|'dashed'|'planned'|'forbidden'|'primary';label:string;x:number;y:number}
export interface ArchOptions {width?:number;compact?:boolean}

// ---- metrics ----------------------------------------------------------------------------------------------------
export const NAME_SIZE=20,DETAIL_SIZE=16.5,LABEL_SIZE=16,HEADER_SIZE=15.5;
const FULL_METRICS:ArchMetrics={
 nameSize:NAME_SIZE,detailSize:DETAIL_SIZE,labelSize:LABEL_SIZE,headerSize:HEADER_SIZE,
 lineName:25,lineDetail:20,pillH:24,headerH:48,
 partTitleSize:14,partDetailSize:12.5,partItemSize:12,partLineTitle:18,partLineDetail:16,partLineItem:16,partPad:8,partGap:8
};
const COMPACT_METRICS:ArchMetrics={
 nameSize:14,detailSize:12,labelSize:12,headerSize:11.5,
 lineName:18,lineDetail:15,pillH:20,headerH:30,
 partTitleSize:12,partDetailSize:11,partItemSize:10.5,partLineTitle:15,partLineDetail:14,partLineItem:13.5,partPad:6,partGap:6
};
const KNOWN_PROVIDERS:readonly KnownArchProvider[]=['azure','databricks','custom','aws','gcp','postgres','s3','kafka','rust','umf','external','user'];
const BADGED_PROVIDERS=new Set<string>(['azure','databricks','custom','aws','gcp','postgres','s3','kafka','rust','umf','user']);
const PROVIDER_LABELS:Record<string,string>={
 azure:'Azure service',databricks:'Databricks service',custom:'Custom code',aws:'AWS service',gcp:'Google Cloud',
 postgres:'PostgreSQL',s3:'Object storage',kafka:'Kafka / stream',rust:'Rust runtime',umf:'UMF core',
 external:'External system',user:'Users'
};
const ROLE_LABELS:Record<string,string>={
 own:'Owned service',platform:'Platform',store:'Data store',external:'External',actor:'User / actor',document:'Document',process:'Process'
};
export function providerLabel(provider:string):string {
 const known=Object.hasOwn(PROVIDER_LABELS,provider)?PROVIDER_LABELS[provider]:undefined;
 return known??provider.split(/[_-]+/).filter(Boolean).map(w=>w[0]!.toUpperCase()+w.slice(1)).join(' ');
}
/** Estimated advance of `text` at `size` px in a Helvetica-like face; a budget with headroom, not a measurement. */
export function textWidth(text:string,size:number,bold=false):number {
 let sum=0;
 for(const ch of text){
  const w=/[iljtf.,;:!|'`]/.test(ch)?0.29:ch===' '?0.29:/[mwMW@%]/.test(ch)?0.86:/[A-Z]/.test(ch)?0.68:/[0-9]/.test(ch)?0.57:/[()\-/\\]/.test(ch)?0.36:ch.codePointAt(0)!>0x2e7f?1:0.55;
  sum+=w;
 }
 return sum*size*(bold?1.07:1)*1.03;
}
export const pillWidth=(text:string,labelSize=LABEL_SIZE)=>Math.ceil(textWidth(text,labelSize))+(labelSize<=12?14:20);
export function wrapText(text:string,limit:number,width:(text:string)=>number):string[] {
 const lines:string[]=[];
 for(const paragraph of text.split('\n')){
  let current='';
  for(const word of paragraph.split(/ +/).filter(Boolean)){
   const next=current?current+' '+word:word;
   if(current&&width(next)>limit){lines.push(current);current=word;}else current=next;
  }
  lines.push(current);
 }
 return lines;
}
const longestWord=(text:string,width:(text:string)=>number)=>Math.max(0,...text.split(/\s+/).map(width));

// ---- model ------------------------------------------------------------------------------------------------------
interface ZoneModel {
 id:string;label:string;role:VisualGroup['role'];tier:number;band:number;authored:number;boxes:BoxModel[];
 parent?:ZoneModel;children:ZoneModel[];order:'auto'|'preserve';gutter:number;
}
interface BoxModel {box:ArchBox;zone:ZoneModel;ideal:number;min:number;weight:number}
interface EdgeModel {
 id:string;index:number;from:BoxModel;to:BoxModel;fromPart?:string;toPart?:string;label:string;displayLabel:string;pill:number;
 primary:boolean;muted:boolean;dashed:boolean;planned:boolean;forbidden:boolean;
 directed:boolean;bidirectional:boolean;status?:VisualStatus;edgeKind?:VisualEdge['kind'];edge:VisualEdge;
}
const nodeRef=(ref:string)=>{const hash=ref.indexOf('#');return hash<0?{node:ref,part:undefined as string|undefined}:{node:ref.slice(0,hash),part:ref.slice(hash+1)};};
const scan=(intervals:[number,number][],pref:number,ok:(x:number)=>boolean):number|undefined=>{
 const found:number[]=[];
 for(const[lo,hi]of intervals){if(hi<lo)continue;for(let x=Math.ceil(lo);x<=hi;x+=2)found.push(x);if(Number.isInteger(hi)&&(hi-Math.ceil(lo))%2)found.push(hi);}
 found.sort((a,b)=>Math.abs(a-pref)-Math.abs(b-pref)||a-b);
 return found.find(ok);
};
const intersect=(a:[number,number][],b:[number,number][])=>{const out:[number,number][]=[];for(const[a0,a1]of a)for(const[b0,b1]of b){const lo=Math.max(a0,b0),hi=Math.min(a1,b1);if(hi>=lo)out.push([lo,hi]);}return out;};

/** Lay out an architecture visual. The visual must already have passed validation (every node in a zone, root groups tiered). */
export function layoutArchitecture(visual:Visual,options:ArchOptions={}):ArchLayout {
 const compact=options.compact===true;
 const M=compact?COMPACT_METRICS:FULL_METRICS;
 const MARGIN=compact?20:40,ZONE_PAD=compact?10:12,ZONE_GAP=compact?24:44,BOX_GAP=compact?24:44;
 const HEADER_H=M.headerH,ZONE_FOOT=compact?10:14,PORT_SEP=16,PORT_SIDE=compact?10:14,PORT_EDGE=compact?18:26,CHANNEL_PAD=compact?10:12,PILL_H=M.pillH;
 const INNER_PAD=compact?8:10,INNER_H=compact?28:40,SUB_FOOT=compact?6:8,HEADER_CLEAR=compact?16:28;
 const headerWidth=(t:string)=>Math.ceil(textWidth(t,M.headerSize,true)+t.length*0.05*M.headerSize);
 const slidePad=compact?14:26;
 // The gutter holds the sub-zone header and is the clear window the parent header slides into. It stays left of the channel beside the first box, where upward stubs run.
 const gutterSlack=CHANNEL_PAD+8;
 const gutterFor=(label:string,parentLabel?:string)=>{
  const own=headerWidth(label.toUpperCase())+HEADER_CLEAR*2+gutterSlack;
  const parentNeed=parentLabel===undefined?0:headerWidth(parentLabel.toUpperCase())+slidePad*2+gutterSlack;
  return Math.max(own,parentNeed);
 };
 const nameWidth=(text:string)=>textWidth(text,M.nameSize,true);
 const detailWidth=(text:string)=>textWidth(text,M.detailSize);
 const partTitleWidth=(text:string)=>textWidth(text,M.partTitleSize,true);
 const partDetailWidth=(text:string)=>textWidth(text,M.partDetailSize);
 const partItemWidth=(text:string)=>textWidth(text,M.partItemSize);

 const warnings:string[]=[];
 const groups=new Map((visual.groups??[]).map(g=>[g.id,g]));
 const rootGroups=(visual.groups??[]).filter(g=>g.parent===undefined||!groups.has(g.parent));
 const tiers=[...new Set(rootGroups.map(g=>g.tier??0))].sort((a,b)=>a-b);
 const groupOrder=(g:VisualGroup):'auto'|'preserve'=>g.order==='preserve'?'preserve':'auto';
 const zones:ZoneModel[]=rootGroups.map((g,authored)=>({id:g.id,label:g.label,role:g.role,tier:g.tier??0,band:tiers.indexOf(g.tier??0),authored,boxes:[],children:[],order:groupOrder(g),gutter:0}));
 const zoneById=new Map(zones.map(z=>[z.id,z]));
 for(const g of visual.groups??[]){
  if(zoneById.has(g.id))continue;
  const parentZone=g.parent?zoneById.get(g.parent):undefined;
  if(!parentZone||parentZone.parent)continue;
  const child:ZoneModel={id:g.id,label:g.label,role:g.role,tier:g.tier??parentZone.tier,band:parentZone.band,authored:parentZone.children.length,boxes:[],parent:parentZone,children:[],order:groupOrder(g),gutter:gutterFor(g.label,parentZone.label)};
  parentZone.children.push(child);zoneById.set(g.id,child);
 }
 for(const g of visual.groups??[])if(!zoneById.has(g.id)){
  const seen=new Set<string>();let home:ZoneModel|undefined;
  for(let p=g.parent?groups.get(g.parent):undefined;p&&!seen.has(p.id);p=p.parent?groups.get(p.parent):undefined){seen.add(p.id);const z=zoneById.get(p.id);if(z){home=z;break;}}
  warnings.push('Nested group '+JSON.stringify(g.id)+' is drawn inside '+JSON.stringify(home?.id));
 }
 const containerOf=(groupId:string|undefined)=>{
  const seen=new Set<string>();
  for(let g=groupId?groups.get(groupId):undefined;g&&!seen.has(g.id);g=g.parent?groups.get(g.parent):undefined){seen.add(g.id);const z=zoneById.get(g.id);if(z)return z;}
  return zones[0];
 };
 const nodeOrderRank=new Map<string,number>();
 for(const g of rootGroups)(g.layout?.order??[]).forEach((id,i)=>nodeOrderRank.set(id,i));
 for(const z of zones)for(const c of z.children)(groups.get(c.id)?.layout?.order??[]).forEach((id,i)=>{if(!nodeOrderRank.has(id))nodeOrderRank.set(id,i);});
 const bandCount=tiers.length;
 const models:BoxModel[]=[];
 const modelById=new Map<string,BoxModel>();
 (visual.nodes??[]).forEach((node,index)=>{
  const zone=containerOf(node.group)!;
  const name=nameWidth(node.label),detail=node.detail?detailWidth(node.detail):0;
  const parts=node.parts??[];
  const hasBulletedParts=parts.some(p=>(p.items?.length??0)>0);
  let partIdeal=0,partMin=0;
  if(parts.length){
   const widestPart=Math.max(...parts.map(p=>Math.max(partTitleWidth(p.label),p.detail?partDetailWidth(p.detail):0,...(p.items??[]).map(i=>partItemWidth('• '+i)))));
   const widestWord=Math.max(...parts.map(p=>Math.max(longestWord(p.label,partTitleWidth),p.detail?longestWord(p.detail,partDetailWidth):0)));
   if(hasBulletedParts&&parts.length>=2){
    partIdeal=Math.min(compact?540:760,parts.length*Math.max(compact?130:185,Math.min(compact?180:250,widestPart+2*M.partPad+12))+(parts.length-1)*M.partGap+24);
    partMin=Math.max(compact?240:320,parts.length*Math.max(compact?105:140,widestWord+2*M.partPad+10)+(parts.length-1)*M.partGap+20);
   }else{
    partIdeal=Math.min(compact?300:420,Math.max(compact?190:260,widestPart+2*M.partPad+28));
    partMin=Math.max(compact?160:210,widestWord+2*M.partPad+28);
   }
  }
  const baseIdeal=Math.round(Math.min(compact?320:420,Math.max(compact?135:170,name+(compact?32:48),detail/2+(compact?28:40))));
  const baseMin=Math.round(Math.max(compact?120:150,longestWord(node.label,nameWidth)+(compact?24:36),node.detail?Math.max(longestWord(node.detail,detailWidth)+(compact?24:36),detail*0.64+(compact?20:30)):0,Math.min(baseIdeal,name*0.62+(compact?28:40))));
  const ideal=Math.max(baseIdeal,Math.round(partIdeal));
  const min=Math.max(baseMin,Math.round(partMin));
  const dashed=node.status==='decided'||node.status==='unknown'||node.status==='placeholder';
  const box:ArchBox={id:node.id,index,zone:zone.id,band:zone.band,x:0,y:0,w:ideal,h:0,nameLines:[],detailLines:[],inset:0,parts:[],provider:node.provider,dashed,node};
  const model:BoxModel={box,zone,ideal,min,weight:ideal};models.push(model);modelById.set(box.id,model);zone.boxes.push(model);
 });
 const byAuthored=(a:BoxModel,b:BoxModel)=>(nodeOrderRank.get(a.box.id)??1e9)-(nodeOrderRank.get(b.box.id)??1e9)||a.box.index-b.box.index;
 for(const z of zones){
  z.boxes.sort(byAuthored);z.children=z.children.filter(c=>c.boxes.length);for(const c of z.children)c.boxes.sort(byAuthored);
  const rank=new Map((groups.get(z.id)?.layout?.order??[]).map((id,i)=>[id,i]));
  if(rank.size)z.children.sort((a,b)=>(rank.get(a.id)??1e9)-(rank.get(b.id)??1e9)||a.authored-b.authored);
 }
 const byId=new Map(models.map(m=>[m.box.id,m]));

 // Partition implicit (cross-cutting / foundation) edges from routed wires.
 const implicitEdges:ArchImplicitEdge[]=[];
 const wireSource:{edge:VisualEdge;index:number}[]=[];
 (visual.edges??[]).forEach((edge,index)=>{
  if(edge.presentation==='implicit'){
   const from=nodeRef(edge.from),to=nodeRef(edge.to);
   implicitEdges.push({id:edge.id,index,from:from.node,to:to.node,fromPart:from.part,toPart:to.part,label:edge.label??'',why:edge.why,kind:edge.kind,status:edge.status,summary:edge.summary,statusLabel:edge.statusLabel,edge});
  }else{
   wireSource.push({edge,index});
  }
 });

 // a box with many lines is stretched wider so more of them can be straight verticals
 for(const m of models){
  const degree=wireSource.filter(({edge:e})=>nodeRef(e.from).node===m.box.id||nodeRef(e.to).node===m.box.id).length;
  const side=(dir:number)=>wireSource.flatMap(({edge:e})=>{const from=nodeRef(e.from).node,to=nodeRef(e.to).node;return from===m.box.id?[to]:to===m.box.id?[from]:[];}).map(id=>byId.get(id)!).filter(n=>n&&Math.sign(n.box.band-m.box.band)===dir).reduce((t,n)=>t+n.ideal,0);
  m.weight=Math.max(m.ideal*(1+0.35*Math.max(0,degree-1)),0.55*Math.max(side(-1),side(1)));
 }
 const edges:EdgeModel[]=wireSource.map(({edge:e,index})=>{
  const planned=e.status==='decided'||e.status==='placeholder'||e.status==='unknown';
  const forbidden=e.kind==='forbidden';
  const bidirectional=e.bidirectional===true;
  const directed=forbidden?e.directed===true:e.directed!==false;
  const rawLabel=e.label??'';
  const displayLabel=forbidden&&rawLabel&&!rawLabel.startsWith('✕')?'✕ '+rawLabel:rawLabel;
  const from=nodeRef(e.from),to=nodeRef(e.to);
  return {
   id:e.id,index,from:byId.get(from.node)!,to:byId.get(to.node)!,fromPart:from.part,toPart:to.part,
   label:rawLabel,displayLabel,pill:displayLabel?pillWidth(displayLabel,M.labelSize):0,
   primary:e.emphasis==='focus',muted:e.emphasis==='muted',
   dashed:e.kind==='return'||planned||forbidden,planned,forbidden,directed,bidirectional,
   status:e.status,edgeKind:e.kind,edge:e
  };
 });

 // ---- band x layout for one ordering ---------------------------------------------------------------------------
 let W=Math.max(640,Math.round(options.width??(compact?920:1500)));
 const occupied=(z:ZoneModel)=>z.boxes.length>0||z.children.some(c=>c.boxes.length>0);
 const bandZones:ZoneModel[][]=Array.from({length:bandCount},(_,b)=>zones.filter(z=>z.band===b&&occupied(z)));
 const boxesOf=(z:ZoneModel)=>[...z.children.flatMap(c=>c.boxes),...z.boxes];
 const seq=(zs:ZoneModel[])=>zs.flatMap(boxesOf);
 /** Extra gap between two neighbouring boxes so the pill of a line joining them fits between them. */
 const sideNeed=(a:BoxModel,b:BoxModel)=>Math.max(0,...edges.filter(e=>(e.from===a&&e.to===b)||(e.from===b&&e.to===a)).map(e=>e.pill+(compact?18:28)));
 const gapBetween=(a:BoxModel,b:BoxModel)=>{const base=a.zone===b.zone?BOX_GAP:2*ZONE_PAD+ZONE_GAP;return Math.max(base,sideNeed(a,b));};
 const zoneRect=new Map<string,{x:number;w:number}>();
 const flatNeed=(zs:ZoneModel[])=>{const bs=seq(zs);let need=2*MARGIN+zs.length*2*ZONE_PAD;for(const b of bs)need+=b.min;for(let i=1;i<bs.length;i++)need+=gapBetween(bs[i-1]!,bs[i]!)-(bs[i-1]!.zone===bs[i]!.zone?0:2*ZONE_PAD);return need;};
 const subGap=(a:ZoneModel,b:ZoneModel)=>Math.max(compact?16:22,sideNeed(a.boxes.at(-1)!,b.boxes[0]!)-INNER_PAD-b.gutter);
 const rootGap=(a:ZoneModel,b:ZoneModel)=>Math.max(ZONE_GAP,gapBetween(seq([a]).at(-1)!,seq([b])[0]!)-2*ZONE_PAD);
 const directGap=(sub:ZoneModel,box:BoxModel)=>Math.max(compact?16:22,sideNeed(sub.boxes.at(-1)!,box)-INNER_PAD);
 const nestedFixed=(zs:ZoneModel[])=>{
  let fixed=2*MARGIN;
  zs.forEach((root,ri)=>{
   fixed+=2*ZONE_PAD;
   const subs=root.children;
   for(const sub of subs){fixed+=sub.gutter+INNER_PAD;for(let i=1;i<sub.boxes.length;i++)fixed+=gapBetween(sub.boxes[i-1]!,sub.boxes[i]!);}
   for(let i=1;i<subs.length;i++)fixed+=subGap(subs[i-1]!,subs[i]!);
   for(let i=1;i<root.boxes.length;i++)fixed+=gapBetween(root.boxes[i-1]!,root.boxes[i]!);
   if(subs.length&&root.boxes.length)fixed+=directGap(subs.at(-1)!,root.boxes[0]!);
   if(ri>0)fixed+=rootGap(zs[ri-1]!,root);
  });
  return fixed;
 };
 const bandNeed=(zs:ZoneModel[])=>zs.some(z=>z.children.length)?nestedFixed(zs)+seq(zs).reduce((t,b)=>t+b.min,0):flatNeed(zs);
 function placeFlat(zs:ZoneModel[]):boolean {
  let fits=true;
  {
   const bs=seq(zs);if(!bs.length)return true;
   let fixed=2*MARGIN+zs.length*2*ZONE_PAD;for(let i=1;i<bs.length;i++)fixed+=gapBetween(bs[i-1]!,bs[i]!)-(bs[i-1]!.zone===bs[i]!.zone?0:2*ZONE_PAD);
   const avail=W-fixed;
   // share the band's width out by weight, never below a box's minimum nor above its cap; foundation singletons fill full band width
   const widths:number[]=bs.map(()=>0),locked=new Set<number>();
   const cap=(b:BoxModel)=>b.zone.role==='foundation'&&bs.length===1?Math.max(avail,b.min):Math.max(b.ideal*3,b.weight*1.6);
   for(let round=0;round<=bs.length;round++){
    const free=bs.map((_,i)=>i).filter(i=>!locked.has(i));
    const rest=avail-[...locked].reduce((t,i)=>t+widths[i]!,0),sum=free.reduce((t,i)=>t+bs[i]!.weight,0);
    let changed=false;
    for(const i of free){
     const share=rest*bs[i]!.weight/sum;widths[i]=share;
     if(share<bs[i]!.min){widths[i]=bs[i]!.min;locked.add(i);changed=true;}
     else if(share>cap(bs[i]!)){widths[i]=cap(bs[i]!);locked.add(i);changed=true;}
    }
    if(!changed)break;
   }
   if(widths.reduce((t,w)=>t+w,0)>avail+0.5)fits=false;
   for(let i=0;i<widths.length;i++)widths[i]=Math.floor(widths[i]!);
   const total=widths.reduce((s,w)=>s+w,0),leftover=Math.max(0,Math.floor(avail-total));
   // distribute leftover across zones in proportion to their box widths, split left/right inside each zone
   const zoneBoxW=zs.map(z=>z.boxes.reduce((s,b)=>s+widths[bs.indexOf(b)]!,0)),zoneSum=zoneBoxW.reduce((s,w)=>s+w,0)||1;
   let cursor=MARGIN,spent=0;
   zs.forEach((z,zi)=>{
    const share=zi===zs.length-1?leftover-spent:Math.floor(leftover*zoneBoxW[zi]!/zoneSum);spent+=share;
    const left=ZONE_PAD+Math.floor(share/2);
    let x=cursor+left;
    z.boxes.forEach((b,bi)=>{b.box.x=x;b.box.w=widths[bs.indexOf(b)]!;x+=b.box.w;if(bi<z.boxes.length-1)x+=gapBetween(b,z.boxes[bi+1]!);});
    const zw=(x-cursor)+ZONE_PAD+(share-Math.floor(share/2));
    zoneRect.set(z.id,{x:cursor,w:zw});
    cursor+=zw;const next=zs[zi+1];if(next)cursor+=gapBetween(z.boxes.at(-1)!,next.boxes[0]!)-2*ZONE_PAD;
   });
  }
  return fits;
 }
 function placeNested(zs:ZoneModel[]):boolean {
  const bs=seq(zs);if(!bs.length)return true;
  const fixed=nestedFixed(zs),avail=W-fixed;
  const widths=new Map<BoxModel,number>(),locked=new Set<BoxModel>();
  const cap=(b:BoxModel)=>Math.max(b.ideal*3,b.weight*1.6);
  for(let round=0;round<=bs.length;round++){
   const free=bs.filter(b=>!locked.has(b));
   const rest=avail-[...locked].reduce((t,b)=>t+(widths.get(b)??0),0),sum=free.reduce((t,b)=>t+b.weight,0)||1;
   let changed=false;
   for(const b of free){
    const share=rest*b.weight/sum;
    if(share<b.min){widths.set(b,b.min);locked.add(b);changed=true;}
    else if(share>cap(b)){widths.set(b,cap(b));locked.add(b);changed=true;}
    else widths.set(b,share);
   }
   if(!changed)break;
  }
  let fits=[...widths.values()].reduce((t,w)=>t+w,0)<=avail+0.5;
  for(const b of bs)widths.set(b,Math.floor(widths.get(b)??b.min));
  let cursor=MARGIN;
  zs.forEach((root,ri)=>{
   const rootX=cursor;cursor+=ZONE_PAD;
   const subs=root.children;
   subs.forEach((sub,si)=>{
    const subX=cursor;let x=cursor+sub.gutter;
    sub.boxes.forEach((b,bi)=>{b.box.x=x;b.box.w=widths.get(b)!;x+=b.box.w;if(bi<sub.boxes.length-1)x+=gapBetween(b,sub.boxes[bi+1]!);});
    x+=INNER_PAD;zoneRect.set(sub.id,{x:subX,w:x-subX});cursor=x;
    if(si<subs.length-1)cursor+=subGap(sub,subs[si+1]!);
   });
   if(subs.length&&root.boxes.length)cursor+=directGap(subs.at(-1)!,root.boxes[0]!);
   root.boxes.forEach((b,bi)=>{b.box.x=cursor;b.box.w=widths.get(b)!;cursor+=b.box.w;if(bi<root.boxes.length-1)cursor+=gapBetween(b,root.boxes[bi+1]!);});
   cursor+=ZONE_PAD;zoneRect.set(root.id,{x:rootX,w:cursor-rootX});
   if(ri<zs.length-1)cursor+=rootGap(root,zs[ri+1]!);
  });
  if(cursor>W-MARGIN+0.5)fits=false;
  return fits;
 }
 function placeBands():boolean {
  let fits=true;
  for(const zs of bandZones){
   if(!seq(zs).length)continue;
   if(!(zs.some(z=>z.children.length)?placeNested(zs):placeFlat(zs)))fits=false;
  }
  return fits;
 }
 for(let attempt=0;attempt<12;attempt++){const need=Math.max(0,...bandZones.map(bandNeed));if(need>W)W=Math.ceil(need/10)*10;if(placeBands())break;W+=40;}
 placeBands();

 // ---- ordering: barycentre sweeps, then swaps, so connected boxes overlap in x and lines do not cross ------------
 const centre=(b:BoxModel)=>b.box.x+b.box.w/2;
 const neighbours=new Map<BoxModel,BoxModel[]>(models.map(m=>[m,[]]));
 for(const e of edges){neighbours.get(e.from)!.push(e.to);neighbours.get(e.to)!.push(e.from);}
 /** What a bad order costs: a line that cannot be a straight vertical, lines that cross, boxes joined side to side that are not neighbours. */
 const cost=()=>{
  let total=0;
  const rankOf=new Map<BoxModel,number>();
  for(const zs of bandZones)seq(zs).forEach((m,i)=>rankOf.set(m,i));
  // components declared `beside` one another want to be neighbours in one band
  for(const m of models)for(const id of m.box.node.beside??[]){
   const o=modelById.get(id);if(!o||o.box.id<m.box.id&&(o.box.node.beside??[]).includes(m.box.id))continue;
   if(o.box.band!==m.box.band){total+=2500;continue;}
   const apart=Math.abs(rankOf.get(m)!-rankOf.get(o)!);total+=apart===1?0:1500+800*(apart-1);
  }
  for(const e of edges){
   const a=e.from.box,b=e.to.box,dist=Math.abs(centre(e.from)-centre(e.to)),weight=e.primary?2:1;
   let c:number;
   if(a.band===b.band){const apart=Math.abs(rankOf.get(e.from)!-rankOf.get(e.to)!);c=apart===1?dist*0.02:400+100*apart;}
   else{
    const overlap=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
    c=(overlap>=2*PORT_EDGE+4?dist*0.02:300+(2*PORT_EDGE-overlap)*0.5+dist*0.05)+40*(Math.abs(a.band-b.band)-1);
   }
   if(a.band!==b.band&&Math.abs(a.band-b.band)>1){
    // a line that skips a band should run between zones, not through one
    const lo=Math.max(a.x,b.x),hi=Math.min(a.x+a.w,b.x+b.w),mid=hi>lo?(lo+hi)/2:(centre(e.from)+centre(e.to))/2;
    for(let k=Math.min(a.band,b.band)+1;k<Math.max(a.band,b.band);k++)for(const z of bandZones[k]!){const r=zoneRect.get(z.id);if(r&&mid>r.x-6&&mid<r.x+r.w+6)c+=80;}
   }
   total+=c*weight;
  }
  // crossings in every gap, for lines of any length (a line is taken straight between its end boxes' centres)
  const cross=edges.filter(e=>e.from.box.band!==e.to.box.band).map(e=>{const up=e.from.box.band<e.to.box.band?e.from:e.to,down=up===e.from?e.to:e.from;return {a:up.box.band,b:down.box.band,xu:centre(up),xd:centre(down),up,down};});
  for(let i=0;i<cross.length;i++)for(let j=i+1;j<cross.length;j++){
   const p=cross[i]!,q=cross[j]!;
   if(p.up===q.up||p.down===q.down)continue;
   const at=(l:typeof p,k:number)=>l.xu+(l.xd-l.xu)*(k-l.a)/(l.b-l.a);
   for(let g=Math.max(p.a,q.a)+1;g<=Math.min(p.b,q.b);g++)if((at(p,g-1)-at(q,g-1))*(at(p,g)-at(q,g))<-1)total+=120;
  }
  return total;
 };
 const snapshot=()=>({boxes:bandZones.map(zs=>zs.map(z=>[...z.boxes])),kids:bandZones.map(zs=>zs.map(z=>z.children.map(c=>({zone:c,boxes:[...c.boxes]})))),zs:bandZones.map(zs=>[...zs])});
 const restore=(s:ReturnType<typeof snapshot>)=>{s.zs.forEach((zs,b)=>{bandZones[b]!.splice(0,bandZones[b]!.length,...zs);zs.forEach((z,i)=>{z.boxes.splice(0,z.boxes.length,...s.boxes[b]![i]!);const saved=s.kids[b]![i]!;z.children.splice(0,z.children.length,...saved.map(k=>k.zone));saved.forEach(k=>k.zone.boxes.splice(0,k.zone.boxes.length,...k.boxes));});});placeBands();};
 const bary=(b:BoxModel)=>{const ns=neighbours.get(b)!;return ns.length?ns.reduce((s,n)=>s+centre(n),0)/ns.length:centre(b);};
 const zoneBary=(z:ZoneModel)=>{const bs=boxesOf(z);return bs.reduce((s,b)=>s+bary(b),0)/Math.max(1,bs.length);};
 const sortBoxes=(z:ZoneModel)=>{if(z.order==='preserve'||z.boxes.length<2)return;const bc=new Map(z.boxes.map(b=>[b,bary(b)]));z.boxes.sort((a,b)=>bc.get(a)!-bc.get(b)!||a.box.index-b.box.index);};
 const sweeps=()=>{
  for(let pass=0;pass<6;pass++){
   const order=pass%2===0?[...Array(bandCount).keys()]:[...Array(bandCount).keys()].reverse();
   for(const band of order){
    const zs=bandZones[band]!;
    for(const z of zs){
     if(z.order!=='preserve'){sortBoxes(z);if(z.children.length>1){const zc=new Map(z.children.map(c=>[c,zoneBary(c)]));z.children.sort((a,b)=>zc.get(a)!-zc.get(b)!||a.authored-b.authored);}}
     for(const c of z.children)sortBoxes(c);
    }
    if(zs.length>1){const zc=new Map(zs.map(z=>[z,zoneBary(z)]));zs.sort((a,b)=>zc.get(a)!-zc.get(b)!||a.authored-b.authored);}
    placeBands();
   }
  }
 };
 const climb=()=>{
  let current=cost();
  for(let round=0;round<16;round++){
   let improved=false;
   const trySwap=(list:unknown[],i:number,j:number)=>{
    [list[i],list[j]]=[list[j],list[i]];placeBands();
    const c=cost();if(c<current-1e-6){current=c;improved=true;return;}
    [list[i],list[j]]=[list[j],list[i]];placeBands();
   };
   const tryMove=(list:unknown[],from:number,to:number)=>{
    const before=[...list],[item]=list.splice(from,1);list.splice(to,0,item);placeBands();
    const c=cost();if(c<current-1e-6){current=c;improved=true;return;}
    list.splice(0,list.length,...before);placeBands();
   };
   for(let band=0;band<bandCount;band++){
    const zs=bandZones[band]!;
    for(const z of zs){
     if(z.order!=='preserve'){
      for(let i=0;i<z.boxes.length;i++)for(let j=i+1;j<z.boxes.length;j++){trySwap(z.boxes,i,j);tryMove(z.boxes,i,j);tryMove(z.boxes,j,i);}
      for(let i=0;i<z.children.length;i++)for(let j=i+1;j<z.children.length;j++){trySwap(z.children,i,j);tryMove(z.children,i,j);tryMove(z.children,j,i);}
     }
     for(const c of z.children)if(c.order!=='preserve')for(let i=0;i<c.boxes.length;i++)for(let j=i+1;j<c.boxes.length;j++){trySwap(c.boxes,i,j);tryMove(c.boxes,i,j);tryMove(c.boxes,j,i);}
    }
    for(let i=0;i<zs.length;i++)for(let j=i+1;j<zs.length;j++){trySwap(zs,i,j);tryMove(zs,i,j);tryMove(zs,j,i);}
   }
   // small bands: try every order of the zones and of the boxes in each zone
   for(let band=0;band<bandCount;band++){
    const zs=bandZones[band]!,count=zs.reduce((n,z)=>n+boxesOf(z).length,0);
    const fact=(n:number):number=>n<2?1:n*fact(n-1);
    if(count>7||fact(zs.length)*zs.reduce((n,z)=>n*fact(z.order==='preserve'?1:z.boxes.length),1)>1500)continue;
    const perms=<T,>(list:T[]):T[][]=>list.length<2?[list]:list.flatMap((x,i)=>perms([...list.slice(0,i),...list.slice(i+1)]).map(r=>[x,...r]));
    const orig=[...zs],zoneOrders=perms(orig),boxOrders=orig.map(z=>z.order==='preserve'?[[...z.boxes]]:perms([...z.boxes]));
    const startZones=[...zs],startBoxes=zs.map(z=>[...z.boxes]);
    let bestZ=startZones,bestB=startBoxes,bestC=current;
    const walk=(zi:number,chosen:BoxModel[][])=>{
     if(zi===orig.length){
      for(const zo of zoneOrders){
       const order=zo.map(z=>chosen[orig.indexOf(z)]!);
       zo.forEach((z,i)=>z.boxes.splice(0,z.boxes.length,...order[i]!));zs.splice(0,zs.length,...zo);placeBands();
       const c=cost();if(c<bestC-1e-6){bestC=c;bestZ=[...zo];bestB=zo.map(z=>[...z.boxes]);}
      }
      return;
     }
     for(const o of boxOrders[zi]!)walk(zi+1,[...chosen,o]);
    };
    walk(0,[]);
    bestZ.forEach((z,i)=>z.boxes.splice(0,z.boxes.length,...bestB[i]!));zs.splice(0,zs.length,...bestZ);placeBands();
    if(bestC<current-1e-6){current=bestC;improved=true;}
   }
   if(!improved)break;
  }
  return current;
 };
 // deterministic pseudo-random restarts (mulberry32 with a fixed seed): the same document always gets the same order
 let seed=0x9e3779b9;
 const random=()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
 const shuffle=<T,>(list:T[])=>{for(let i=list.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[list[i],list[j]]=[list[j]!,list[i]!];}};
 const starts:ReturnType<typeof snapshot>[]=[snapshot()];
 sweeps();starts.push(snapshot());
 const restarts=Math.max(3,Math.min(14,Math.floor(2400/(models.length+1))));
 for(let r=0;r<restarts;r++){for(const zs of bandZones){shuffle(zs);for(const z of zs){if(z.order!=='preserve'){shuffle(z.boxes);shuffle(z.children);}for(const c of z.children)if(c.order!=='preserve')shuffle(c.boxes);}}placeBands();starts.push(snapshot());}
 // size boxes so that connected ones overlap: try a wider share of the band for each box, keep what straightens lines
 const refine=()=>{
  let current=cost();
  for(let round=0;round<2;round++){
   let improved=false;
   for(const m of models){
    const original=m.weight;let bestWeight=original;
    for(const factor of [1.6,2.6,4]){
     m.weight=original*factor;placeBands();const c=cost();
     if(c<current-1e-6){current=c;bestWeight=m.weight;improved=true;}
    }
    m.weight=bestWeight;placeBands();
   }
   if(!improved)break;
  }
  return current;
 };
 const baseWeight=new Map(models.map(m=>[m,m.weight]));
 let best=starts[0]!,bestWeights=new Map(baseWeight),bestCost=Infinity;
 for(const st of starts){
  for(const[m,w]of baseWeight)m.weight=w;
  restore(st);climb();refine();const c=climb();
  if(c<bestCost-1e-6){bestCost=c;best=snapshot();bestWeights=new Map(models.map(m=>[m,m.weight]));}
 }
 for(const[m,w]of bestWeights)m.weight=w;
 restore(best);
 // Re-check canvas width after final ordering: moving side-connected boxes adjacent can widen their inter-box pill gaps.
 for(let attempt=0;attempt<6;attempt++){const need=Math.max(0,...bandZones.map(bandNeed));if(need>W)W=Math.ceil(need/10)*10;if(placeBands())break;W+=40;}
 placeBands();

 // ---- heights & internal parts ----------------------------------------------------------------------------------
 const layoutParts=(box:ArchBox,parts:VisualPart[],headerBlockH:number):{parts:ArchPartLayout[];totalH:number}=>{
  const padX=compact?10:14,innerW=Math.max(80,box.w-2*padX);
  const horizontal=parts.length>=2&&(parts.some(p=>(p.items?.length??0)>0)||innerW>=parts.length*(compact?145:195));
  const out:ArchPartLayout[]=[];
  if(horizontal){
   const colW=Math.floor((innerW-(parts.length-1)*M.partGap)/parts.length);
   const textLim=Math.max(40,colW-2*M.partPad);
   const measured=parts.map(p=>{
    const labelLines=wrapText(p.label,textLim,partTitleWidth);
    const detailLines=p.detail?wrapText(p.detail,textLim,partDetailWidth):[];
    const itemLines=(p.items??[]).map(item=>wrapText('• '+item,textLim,partItemWidth));
    const itemLineCount=itemLines.reduce((s,ls)=>s+ls.length,0);
    const h=M.partPad*2+labelLines.length*M.partLineTitle+(detailLines.length?2+detailLines.length*M.partLineDetail:0)+(itemLineCount?3+itemLineCount*M.partLineItem:0);
    return {p,labelLines,detailLines,itemLines,h};
   });
   const rowH=Math.max(...measured.map(m=>m.h));
   measured.forEach((m,i)=>{
    out.push({
     id:m.p.id,label:m.p.label,detail:m.p.detail,items:m.p.items,status:m.p.status,emphasis:m.p.emphasis,
     x:box.x+padX+i*(colW+M.partGap),y:headerBlockH,w:colW,h:rowH,
     labelLines:m.labelLines,detailLines:m.detailLines,itemLines:m.itemLines
    });
   });
   return {parts:out,totalH:headerBlockH+rowH+(compact?10:14)};
  }
  const textLim=Math.max(40,innerW-2*M.partPad);
  let cy=headerBlockH;
  for(const p of parts){
   const labelLines=wrapText(p.label,textLim,partTitleWidth);
   const detailLines=p.detail?wrapText(p.detail,textLim,partDetailWidth):[];
   const itemLines=(p.items??[]).map(item=>wrapText('• '+item,textLim,partItemWidth));
   const itemLineCount=itemLines.reduce((s,ls)=>s+ls.length,0);
   const h=M.partPad*2+labelLines.length*M.partLineTitle+(detailLines.length?2+detailLines.length*M.partLineDetail:0)+(itemLineCount?3+itemLineCount*M.partLineItem:0);
   out.push({
    id:p.id,label:p.label,detail:p.detail,items:p.items,status:p.status,emphasis:p.emphasis,
    x:box.x+padX,y:cy,w:innerW,h,labelLines,detailLines,itemLines
   });
   cy+=h+M.partGap;
  }
  return {parts:out,totalH:cy-M.partGap+(compact?10:14)};
 };

 const bandBoxH:number[]=[];
 for(let b=0;b<bandCount;b++){
  let h=compact?46:78;
  for(const m of seq(bandZones[b]!)){
   const w=m.box.w-(compact?20:28);
   m.box.nameLines=wrapText(m.box.node.label,w,nameWidth);
   m.box.detailLines=m.box.node.detail?wrapText(m.box.node.detail,w,detailWidth):[];
   // the maturity chip sits in the top right corner, so a staged box starts its text below it
   const staged=resolveArchitectureMaturity({maturity:m.box.node.maturity,status:m.box.node.status,statusLabel:m.box.node.statusLabel,role:'node'});
   m.box.inset=staged?(compact?7:5):0;
   const headerPad=(compact?10:16)+m.box.inset;
   const headerBlock=headerPad+M.lineName*m.box.nameLines.length+M.lineDetail*m.box.detailLines.length+(compact?6:10);
   if(m.box.node.parts?.length){
    const laid=layoutParts(m.box,m.box.node.parts,headerBlock);
    m.box.parts=laid.parts;
    h=Math.max(h,laid.totalH);
   }else{
    h=Math.max(h,headerPad+M.lineName*m.box.nameLines.length+M.lineDetail*m.box.detailLines.length+headerPad);
   }
  }
  bandBoxH[b]=h;
 }
 const boxes=models.map(m=>m.box);
 for(const m of models)m.box.h=bandBoxH[m.box.band]!;

 // ---- routing in ordinal rows: gap g is above band g, so band k spans rows 2k+1..2k+2 and gap g rows 2g..2g+1 ---
 interface VSeg {x:number;r0:number;r1:number;edge:number;label:number}
 const vsegs:VSeg[]=[];
 const bandBlocks=(band:number)=>{
  const bs=seq(bandZones[band]!),out=bs.map(m=>[m.box.x-CHANNEL_PAD,m.box.x+m.box.w+CHANNEL_PAD] as [number,number]);
  // the gap between neighbours joined side to side carries a line and its pill: no column passes through it
  for(let i=1;i<bs.length;i++)if(sideNeed(bs[i-1]!,bs[i]!)>0)out.push([bs[i-1]!.box.x+bs[i-1]!.box.w,bs[i]!.box.x]);
  // sub-zone header gutters stay free of vertical columns so inner and outer headers can sit there
  for(const z of bandZones[band]!)for(const c of z.children){const r=zoneRect.get(c.id);if(r)out.push([r.x-2,r.x+c.gutter+2]);}
  return out;
 };
 const freeIn=(band:number):[number,number][]=>{
  let free:[number,number][]=[[14,W-14]];
  for(const[lo,hi]of bandBlocks(band))free=free.flatMap(([a,b])=>hi<a||lo>b?[[a,b]] as [number,number][]:[[a,Math.min(b,lo)],[Math.max(a,hi),b]] as [number,number][]).filter(([a,b])=>b>a);
  return free;
 };
 // ports keep clear of the corner badge on a box's top edge; a bottom edge has none
 /** x ranges of a band not covered by any zone (the gaps between zones and the margins) */
 const zoneFree=(band:number):[number,number][]=>{
  let free:[number,number][]=[[14,W-14]];
  for(const z of bandZones[band]!){const r=zoneRect.get(z.id)!,lo=r.x-6,hi=r.x+r.w+6;free=free.flatMap(([x0,x1])=>hi<x0||lo>x1?[[x0,x1]] as [number,number][]:[[x0,Math.min(x1,lo)],[Math.max(x0,hi),x1]] as [number,number][]).filter(([x0,x1])=>x1>x0);}
  return free;
 };
 const hasTopBadge=(b:ArchBox)=>b.provider!==undefined&&(BADGED_PROVIDERS.has(b.provider)||b.provider!=='external');
 const span=(b:ArchBox,side:'top'|'bottom',partId?:string):[number,number][]=>{
  const inset=side==='top'&&hasTopBadge(b)?PORT_EDGE:PORT_SIDE;const base:[number,number][]=[[b.x+inset,b.x+b.w-inset]];
  if(!partId)return base;const part=b.parts.find(p=>p.id===partId);if(!part)return base;
  const clipped=intersect(base,[[part.x+4,part.x+part.w-4]]);return clipped.length?clipped:base;
 };
 const vfree=(x:number,r0:number,r1:number,edge:number,label:number,strict:boolean)=>vsegs.every(s=>s.edge===edge||!(s.r0<r1&&r0<s.r1)||Math.abs(s.x-x)>=Math.max(PORT_SEP,strict?Math.max(label,s.label)/2+8:0));
 const pickColumn=(intervals:[number,number][],pref:number,r0:number,r1:number,edge:number,label:number)=>
  scan(intervals,pref,x=>vfree(x,r0,r1,edge,label,true))??scan(intervals,pref,x=>vfree(x,r0,r1,edge,label,false))??scan(intervals,pref,()=>true);
 interface Plan {edge:EdgeModel;kind:ArchRoute['kind'];up:BoxModel;down:BoxModel;xs:number;xt:number;xc?:number;lane1?:number;lane2?:number;y?:number;flip:boolean}
 const plans:Plan[]=[];
 const idx=(e:EdgeModel)=>e.index;
 const order=[...edges].sort((a,b)=>{
  const sa=Math.abs(a.from.box.band-a.to.box.band),sb=Math.abs(b.from.box.band-b.to.box.band);
  const ca=sa>1?0:sa===1?1:2,cb=sb>1?0:sb===1?1:2;
  return ca-cb||Number(b.primary)-Number(a.primary)||idx(a)-idx(b);
 });
 for(const e of order){
  const flip=e.from.box.band>e.to.box.band;
  const up=flip?e.to:e.from,down=flip?e.from:e.to,a=up.box.band,b=down.box.band;
  const upPart=up===e.from?e.fromPart:e.toPart,downPart=down===e.from?e.fromPart:e.toPart;
  if(a===b){plans.push({edge:e,kind:'side',up,down,xs:0,xt:0,flip:e.from.box.x>e.to.box.x});continue;}
  const skipped=[];for(let k=a+1;k<b;k++)skipped.push(k);
  const free=skipped.reduce((acc,k)=>intersect(acc,freeIn(k)),[[14,W-14]] as [number,number][]);
  const r0=2*a+2,r1=2*b+1,label=e.pill;
  const pref=(()=>{const lo=Math.max(up.box.x,down.box.x),hi=Math.min(up.box.x+up.box.w,down.box.x+down.box.w);return hi>lo?(lo+hi)/2:centre(down);})();
  const attempt=(free:[number,number][]):boolean=>{
  // 1. straight
  const both=intersect(intersect(span(up.box,'bottom',upPart),span(down.box,'top',downPart)),free);
  const sx=both.length?scan(both,pref,x=>vfree(x,r0,r1,e.index,label,true))??scan(both,pref,x=>vfree(x,r0,r1,e.index,label,false)):undefined;
  if(sx!==undefined){vsegs.push({x:sx,r0,r1,edge:e.index,label});plans.push({edge:e,kind:'straight',up,down,xs:sx,xt:sx,flip});return true;}
  // 2. one jog: next to the lower end (straight over the upper) or next to the upper end
  const options:{kind:'jog';xs:number;xt:number;lane:number;dist:number;mine:VSeg[]}[]=[];
  // jog next to the upper end: stub down from `up`, lane in gap a+1, then straight down a free column inside `down`
  {
   const iv=intersect(span(down.box,'top',downPart),free),xt0=iv.length?scan(iv,centre(up),x=>vfree(x,2*a+2,r1,e.index,0,false)):undefined;
   if(xt0!==undefined){const xs0=pickColumn(span(up.box,'bottom',upPart),xt0,2*a+2,2*a+3,e.index,0);if(xs0!==undefined)options.push({kind:'jog',xs:xs0,xt:xt0,lane:a+1,dist:Math.abs(xs0-xt0),mine:[{x:xs0,r0:2*a+2,r1:2*a+3,edge:e.index,label:0},{x:xt0,r0:2*a+2,r1:r1,edge:e.index,label:0}]});}
  }
  // jog next to the lower end: straight down a free column inside `up`, lane in gap b, stub into `down`
  {
   const iv=intersect(span(up.box,'bottom',upPart),free),xs0=iv.length?scan(iv,centre(down),x=>vfree(x,r0,2*b+1,e.index,0,false)):undefined;
   if(xs0!==undefined){const xt0=pickColumn(span(down.box,'top',downPart),xs0,2*b,2*b+1,e.index,0);if(xt0!==undefined)options.push({kind:'jog',xs:xs0,xt:xt0,lane:b,dist:Math.abs(xs0-xt0),mine:[{x:xs0,r0,r1:2*b+1,edge:e.index,label:0},{x:xt0,r0:2*b,r1:2*b+1,edge:e.index,label:0}]});}
  }
  options.sort((p,q)=>p.dist-q.dist||p.lane-q.lane);
  const pick=options[0];
  if(pick){vsegs.push(...pick.mine);plans.push({edge:e,kind:'jog',up,down,xs:pick.xs,xt:pick.xt,lane1:pick.lane,flip});return true;}
  return false;
  };
  // a line that skips bands keeps to the gaps between zones where it can, and only then crosses a zone
  const outside=skipped.reduce((acc,k)=>intersect(acc,zoneFree(k)),free);
  if(skipped.length&&(attempt(outside)))continue;
  if(attempt(free))continue;
  // 3. two jogs around a free column through the bands between
  const xc=scan(outside,(centre(up)+centre(down))/2,x=>vfree(x,2*a+2,2*b+1,e.index,0,false))??scan(free,(centre(up)+centre(down))/2,x=>vfree(x,2*a+2,2*b+1,e.index,0,false))??scan(free,(centre(up)+centre(down))/2,()=>true)??W-22;
  const xs1=pickColumn(span(up.box,'bottom',upPart),xc,2*a+2,2*a+3,e.index,0)??centre(up),xt1=pickColumn(span(down.box,'top',downPart),xc,2*b,2*b+1,e.index,0)??centre(down);
  vsegs.push({x:xs1,r0:2*a+2,r1:2*a+3,edge:e.index,label:0},{x:xc,r0:2*a+2,r1:2*b+1,edge:e.index,label:0},{x:xt1,r0:2*b,r1:2*b+1,edge:e.index,label:0});
  plans.push({edge:e,kind:'jog2',up,down,xs:xs1,xt:xt1,xc,lane1:a+1,lane2:b,flip});
 }
 // side routes: neighbours in the band join side to side; others go over the band in a lane in the gap above
 for(const p of plans.filter(p=>p.kind==='side')){
  const e=p.edge,bs=seq(bandZones[e.from.box.band]!);
  const i=bs.indexOf(e.from),j=bs.indexOf(e.to);
  if(Math.abs(i-j)===1){p.y=-1;continue;}
  const band=e.from.box.band,r0=2*band,r1=2*band+1;
  const xa=pickColumn(span(e.from.box,'top',e.fromPart),centre(e.to),r0,r1,e.index,0)??centre(e.from);vsegs.push({x:xa,r0,r1,edge:e.index,label:0});
  const xb=pickColumn(span(e.to.box,'top',e.toPart),centre(e.from),r0,r1,e.index,0)??centre(e.to);vsegs.push({x:xb,r0,r1,edge:e.index,label:0});
  p.kind='over';p.xs=xa;p.xt=xb;p.lane1=band;
 }

 // ---- lanes: order the horizontal runs in each gap to minimise crossings, then size the gaps ------------------
 interface Lane {plan:Plan;part:1|2;gap:number;x0:number;x1:number;top:number[];bottom:number[];y:number}
 const lanes:Lane[]=[];
 for(const p of plans){
  if(p.kind==='jog'){lanes.push({plan:p,part:1,gap:p.lane1!,x0:Math.min(p.xs,p.xt),x1:Math.max(p.xs,p.xt),top:[p.xs],bottom:[p.xt],y:0});}
  else if(p.kind==='jog2'){
   lanes.push({plan:p,part:1,gap:p.lane1!,x0:Math.min(p.xs,p.xc!),x1:Math.max(p.xs,p.xc!),top:[p.xs],bottom:[p.xc!],y:0});
   lanes.push({plan:p,part:2,gap:p.lane2!,x0:Math.min(p.xc!,p.xt),x1:Math.max(p.xc!,p.xt),top:[p.xc!],bottom:[p.xt],y:0});
  }
  else if(p.kind==='over')lanes.push({plan:p,part:1,gap:p.lane1!,x0:Math.min(p.xs,p.xt),x1:Math.max(p.xs,p.xt),top:[],bottom:[p.xs,p.xt],y:0});
 }
 const gapLanes:Lane[][]=Array.from({length:bandCount+1},(_,g)=>lanes.filter(l=>l.gap===g));
 const inside=(x:number,l:Lane)=>x>l.x0+1&&x<l.x1-1;
 const crossings=(upper:Lane,lower:Lane)=>upper.bottom.filter(x=>inside(x,lower)).length+lower.top.filter(x=>inside(x,upper)).length;
 gapLanes.forEach((ls,g)=>{
  const sorted:Lane[]=[];
  for(const l of ls.sort((a,b)=>a.plan.edge.index-b.plan.edge.index||a.part-b.part)){
   let bestAt=sorted.length,bestCost=Infinity;
   for(let at=0;at<=sorted.length;at++){const c=sorted.slice(0,at).reduce((s,u)=>s+crossings(u,l),0)+sorted.slice(at).reduce((s,u)=>s+crossings(l,u),0);if(c<bestCost){bestCost=c;bestAt=at;}}
   sorted.splice(bestAt,0,l);
  }
  gapLanes[g]=sorted;
 });

 // ---- legend items ---------------------------------------------------------------------------------------------
 const rawProviders=models.map(m=>m.box.provider).filter((p):p is string=>p!==undefined);
 const colorMode:'provider'|'role'=rawProviders.length>0?'provider':'role';
 const seenProviders=[...new Set([...KNOWN_PROVIDERS.filter(p=>rawProviders.includes(p)),...rawProviders])];
 const seenRoles=(['own','platform','store','external','actor','document','process'] as const).filter(r=>models.some(m=>m.box.node.role===r));
 const hasDashed=models.some(m=>m.box.dashed);
 const hasPlanned=edges.some(e=>e.planned);
 const hasForbidden=edges.some(e=>e.forbidden);
 const hasPrimary=edges.some(e=>e.primary);
 const hasUncoloured=colorMode==='provider'?models.some(m=>m.box.provider===undefined):models.some(m=>m.box.node.role===undefined);

 const legendEntries:{key:string;kind:ArchLegendItem['kind'];label:string}[]=[
  ...(colorMode==='provider'
   ?seenProviders.map(p=>({key:p,kind:'provider' as const,label:providerLabel(p)}))
   :seenRoles.map(r=>({key:r,kind:'role' as const,label:ROLE_LABELS[r]??r}))),
  ...(hasUncoloured?[{key:'other',kind:'other' as const,label:'Other'}]:[]),
  ...(hasDashed?[{key:'dashed',kind:'dashed' as const,label:'Dashed: decided or unproven'}]:[]),
  ...(hasPlanned?[{key:'planned',kind:'planned' as const,label:'Planned / experimental link'}]:[]),
  ...(hasForbidden?[{key:'forbidden',kind:'forbidden' as const,label:'Forbidden / no direct link'}]:[]),
  ...(hasPrimary?[{key:'primary',kind:'primary' as const,label:'Primary path'}]:[])
 ];
 const legendItems:ArchLegendItem[]=[];let legendRows=1;
 {
  const legStart=compact?24:50;
  let lx=legStart;
  for(const entry of legendEntries){
   const w=(compact?28:38)+textWidth(entry.label,M.labelSize)+(compact?16:20);
   if(lx+w>W-(compact?20:30)&&lx>legStart){legendRows++;lx=legStart;}
   legendItems.push({...entry,x:lx,y:legendRows-1});lx+=w;
  }
 }
 const gapStep=compact?20:26;
 const gapH=gapLanes.map((ls,g)=>g===bandCount?0:(g===0?(ls.length?(compact?34:54)+gapStep*ls.length:(compact?18:34)):(compact?46:84)+gapStep*ls.length));

 // ---- absolute y -----------------------------------------------------------------------------------------------
 const bands:{y:number;h:number}[]=[],gaps:{y:number;h:number}[]=[];
 let y=compact?10:18;
 for(let b=0;b<=bandCount;b++){
  gaps[b]={y,h:gapH[b]!};y+=gapH[b]!;
  if(b<bandCount){const nest=bandZones[b]!.some(z=>z.children.length)?INNER_H:0;bands[b]={y,h:HEADER_H+nest+bandBoxH[b]!+ZONE_FOOT};y+=bands[b]!.h;}
 }
 const legRowH=compact?24:30;
 const legend={y:y+(compact?10:16),h:legendEntries.length?legRowH*legendRows:0,items:legendItems.map(i=>({...i,y:y+(compact?10:16)+legRowH*i.y}))};
 const height=Math.ceil(legend.y+legend.h+(compact?12:22));
 const nestTop=(band:number)=>bandZones[band]!.some(z=>z.children.length)?INNER_H:0;
 for(const m of models){
  m.box.y=bands[m.box.band]!.y+HEADER_H+nestTop(m.box.band);
  for(const part of m.box.parts)part.y+=m.box.y;
 }
 gapLanes.forEach((ls,g)=>ls.forEach((l,k)=>{l.y=gaps[g]!.y+(k+1)*gaps[g]!.h/(ls.length+1);}));
 const laneY=(p:Plan,part:1|2)=>lanes.find(l=>l.plan===p&&l.part===part)!.y;

 // ---- polylines ---------------------------------------------------------------------------------------------------
 const routes:ArchRoute[]=[];
 const sideAt=new Map<string,number[]>();
 const sidePortY=(left:ArchBox,right:ArchBox)=>{
  const lk=left.id+':R',rk=right.id+':L',lu=sideAt.get(lk)??[],ru=sideAt.get(rk)??[];
  const y=scan([[left.y+PORT_SIDE+4,left.y+left.h-PORT_SIDE-4]],left.y+left.h/2,c=>[...lu,...ru].every(u=>Math.abs(u-c)>=PORT_SEP))??left.y+left.h/2;
  lu.push(y);ru.push(y);sideAt.set(lk,lu);sideAt.set(rk,ru);return y;
 };
 const pushRoute=(e:EdgeModel,kind:ArchRoute['kind'],pts:ArchPoint[])=>routes.push({
  id:e.id,index:e.index,from:e.from.box.id,to:e.to.box.id,fromPart:e.fromPart,toPart:e.toPart,kind,points:pts,hops:[],
  primary:e.primary,muted:e.muted,dashed:e.dashed,planned:e.planned,forbidden:e.forbidden,
  directed:e.directed,bidirectional:e.bidirectional,status:e.status,edgeKind:e.edgeKind,edge:e.edge
 });
 for(const p of plans){
  const e=p.edge,U=p.up.box,D=p.down.box;
  let pts:ArchPoint[];
  if(p.kind==='straight')pts=[[p.xs,U.y+U.h],[p.xs,D.y]];
  else if(p.kind==='jog'){const ly=laneY(p,1);pts=[[p.xs,U.y+U.h],[p.xs,ly],[p.xt,ly],[p.xt,D.y]];}
  else if(p.kind==='jog2'){const l1=laneY(p,1),l2=laneY(p,2);pts=[[p.xs,U.y+U.h],[p.xs,l1],[p.xc!,l1],[p.xc!,l2],[p.xt,l2],[p.xt,D.y]];}
  else if(p.kind==='over'){const ly=laneY(p,1);const A=e.from.box,B=e.to.box;pts=[[p.xs,A.y],[p.xs,ly],[p.xt,ly],[p.xt,B.y]];pushRoute(e,'over',pts);continue;}
  else{ // side to side
   const left=e.from.box.x<e.to.box.x?e.from.box:e.to.box,right=left===e.from.box?e.to.box:e.from.box;
   const yy=sidePortY(left,right);
   pts=[[left.x+left.w,yy],[right.x,yy]];
   if(e.from.box!==left)pts.reverse();
   pushRoute(e,'side',pts);continue;
  }
  if(p.flip)pts.reverse();
  pushRoute(e,p.kind,pts);
 }
 routes.sort((a,b)=>a.index-b.index);

 // ---- hops: a horizontal run steps over any other line it crosses ---------------------------------------------
 const segs=(r:ArchRoute)=>r.points.slice(1).map((q,i)=>[r.points[i]!,q] as [ArchPoint,ArchPoint]);
 for(const r of routes){
  for(const[a,b]of segs(r)){
   if(a[1]!==b[1])continue;
   const lo=Math.min(a[0],b[0]),hi=Math.max(a[0],b[0]),found:number[]=[];
   for(const o of routes){if(o===r)continue;for(const[c,d]of segs(o)){if(c[0]!==d[0])continue;const top=Math.min(c[1],d[1]),bottom=Math.max(c[1],d[1]);if(c[0]>lo+12&&c[0]<hi-12&&a[1]>top+6&&a[1]<bottom-6)found.push(c[0]);}}
   found.sort((p,q)=>p-q).forEach((x,i)=>{if(i===0||x-found[i-1]!>=18)r.hops.push([x,a[1]]);});
  }
 }

 // ---- part anchors: say so when the drawn end does not single out the part the edge names ---------------------
 for(const r of routes){
  for(const[nodeId,partId,end]of [[r.from,r.fromPart,r.points[0]!],[r.to,r.toPart,r.points.at(-1)!]] as const){
   if(partId===undefined)continue;
   const box=modelById.get(nodeId)!.box,part=box.parts.find(p=>p.id===partId)!,[x,y]=end;
   const over=(p:ArchPartLayout)=>x>=p.x&&x<=p.x+p.w,level=(p:ArchPartLayout)=>y>=p.y&&y<=p.y+p.h;
   // On a top or bottom edge only this part may lie under the end; on a side edge it must be the part nearest that edge at the line's height.
   const shown=y===box.y||y===box.y+box.h
    ?over(part)&&!box.parts.some(p=>p!==part&&over(p))
    :level(part)&&!box.parts.some(p=>p!==part&&level(p)&&(x===box.x?p.x<part.x:p.x>part.x));
   if(!shown)warnings.push('Line '+JSON.stringify(r.id)+' cannot show its anchor on part '+JSON.stringify(partId)+' of '+JSON.stringify(nodeId));
  }
 }

 // ---- zones, then pills, then headers -------------------------------------------------------------------------------
 const tintBoxes=(z:ZoneModel)=>z.boxes.length?z.boxes:z.children.flatMap(c=>c.boxes);
 const tintOf=(z:ZoneModel):string=>{
  if(z.role==='foundation')return 'foundation';
  const members=tintBoxes(z);
  if(colorMode==='provider'){
   const ps=new Set(members.map(b=>b.box.provider));
   const only=ps.size===1?[...ps][0]:undefined;
   return only&&only!=='external'&&only!=='user'?only:'neutral';
  }
  const rs=new Set(members.map(b=>b.box.node.role));
  const only=rs.size===1?[...rs][0]:undefined;
  return only&&only!=='external'&&only!=='actor'?'role:'+only:'neutral';
 };
 const zoneOut:ArchZone[]=[];
 const emitZone=(z:ZoneModel,nested:boolean)=>{
  const r=zoneRect.get(z.id);if(!r)return;
  const band=bands[z.band]!;
  const text=z.label.toUpperCase();
  const y=nested?band.y+HEADER_H:band.y;
  const h=nested?band.h-HEADER_H-(ZONE_FOOT-SUB_FOOT):band.h;
  const zone:ArchZone={
   id:z.id,label:z.label,role:z.role,tier:z.tier,band:z.band,x:r.x,y,w:r.w,h,tint:tintOf(z),
   header:{text,lines:[text],x:nested?r.x+HEADER_CLEAR:r.x+ZONE_PAD,y:nested?y+(compact?16:20):band.y+(compact?18:23),w:headerWidth(text),h:(nested?INNER_H:HEADER_H)-8}
  };
  if(z.parent)zone.parent=z.parent.id;
  zoneOut.push(zone);
 };
 for(const z of zones){
  if(!occupied(z)||!zoneRect.has(z.id))continue;
  emitZone(z,false);
  for(const c of z.children)emitZone(c,true);
 }
 const rect=(x:number,y:number,w:number,h:number)=>({x0:x,y0:y,x1:x+w,y1:y+h});
 type Rect=ReturnType<typeof rect>;
 const hit=(a:Rect,b:Rect,pad=0)=>a.x0<b.x1+pad&&b.x0<a.x1+pad&&a.y0<b.y1+pad&&b.y0<a.y1+pad;
 const segHit=(r:Rect,a:ArchPoint,b:ArchPoint,pad:number)=>{const s=rect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));return hit(r,s,pad);};
 const boxRects=boxes.map(b=>rect(b.x,b.y,b.w,b.h));
 const placed:Rect[]=[];
 const edgeById=new Map(edges.map(e=>[e.id,e]));
 const labelOrder=[...routes].sort((a,b)=>Number(b.primary)-Number(a.primary)||a.index-b.index);
 for(const r of labelOrder){
  const e=edgeById.get(r.id)!;if(!e.displayLabel)continue;
  const w=e.pill,h=PILL_H;
  const midY=r.points.reduce((s,p)=>s+p[1],0)/r.points.length;
  const cands:{x:number;y:number;score:number;seg:number}[]=[];
  segs(r).forEach(([a,b],si)=>{
   if(a[0]===b[0]){ // vertical: the pill sits in a gap, never over a box or a zone header
    const lo=Math.min(a[1],b[1]),hi=Math.max(a[1],b[1]);
    gaps.forEach(g=>{const from=Math.max(lo+(compact?10:14),g.y+h/2+(compact?5:9)),to=Math.min(hi-(compact?10:14),g.y+g.h-h/2-(compact?5:9));for(let yy=Math.ceil(from);yy<=to;yy+=4)cands.push({x:a[0],y:yy,score:Math.abs(yy-midY)+Math.abs(yy-(g.y+g.h/2))*0.5,seg:si});});
   }else{ // horizontal run: a lane, or the line between two side-by-side boxes
    const lo=Math.min(a[0],b[0]),hi=Math.max(a[0],b[0]);
    for(let xx=Math.ceil(lo+w/2+(compact?4:8));xx<=hi-w/2-(compact?4:8);xx+=4)cands.push({x:xx,y:a[1],score:Math.abs(xx-(lo+hi)/2)-80,seg:si});
   }
  });
  cands.sort((p,q)=>p.score-q.score||p.y-q.y||p.x-q.x);
  const ok=(c:{x:number;y:number;seg:number})=>{
   const pr=rect(c.x-w/2,c.y-h/2,w,h);
   if(pr.x0<6||pr.x1>W-6)return false;
   if(boxRects.some(b=>hit(pr,b,compact?3:5)))return false;
   if(placed.some(p=>hit(pr,p,compact?3:5)))return false;
   for(const o of routes)segs(o).forEach(([a,b],si)=>{if(o===r&&si===c.seg)return;if(segHit(pr,a,b,compact?5:8))throw 0;});
   return true;
  };
  let chosen:typeof cands[number]|undefined;
  for(const c of cands){try{if(ok(c)){chosen=c;break;}}catch{}}
  if(!chosen){
   const inBounds=(c:{x:number;y:number})=>c.x-w/2>=6&&c.x+w/2<=W-6;
   const clearOfBoxes=(c:{x:number;y:number})=>!boxRects.some(b=>hit(rect(c.x-w/2,c.y-h/2,w,h),b,compact?2:4));
   const clearOfPills=(c:{x:number;y:number})=>!placed.some(p=>hit(rect(c.x-w/2,c.y-h/2,w,h),p,compact?2:4));
   const fallback=cands.find(c=>inBounds(c)&&clearOfBoxes(c)&&clearOfPills(c))
    ??cands.find(c=>inBounds(c)&&clearOfBoxes(c))
    ??cands.find(inBounds)
    ??cands[0];
   if(fallback){
    const cx=Math.max(w/2+6,Math.min(W-w/2-6,fallback.x));
    chosen={...fallback,x:cx};
   }
   warnings.push('Label '+JSON.stringify(e.displayLabel)+' on line '+JSON.stringify(e.id)+' could not be placed clear of other lines');
  }
  if(chosen){r.label={text:e.displayLabel,x:chosen.x,y:chosen.y,w,h};placed.push(rect(chosen.x-w/2,chosen.y-h/2,w,h));}
 }
 // zone headers slide right until clear of every line that crosses the zone; failing that they take two lines
 for(const z of zoneOut){
  const nested=z.parent!==undefined;
  const clear=(x:number,w:number,rows:number,pad=compact?14:26)=>{
   const stripH=nested?(rows===1?INNER_H-8:INNER_H-2):(rows===1?HEADER_H-8:HEADER_H-2);
   const strip=rect(x-pad,z.y+4,w+2*pad,stripH);
   return !routes.some(r=>segs(r).some(([a,b])=>segHit(strip,a,b,0)))&&!placed.some(p=>hit(strip,p,0));
  };
  const x0=nested?z.x+HEADER_CLEAR:z.x+ZONE_PAD;
  const xMax=nested?z.x+Math.max(HEADER_CLEAR,(zoneById.get(z.id)?.gutter??0)-HEADER_CLEAR):z.x+z.w-ZONE_PAD;
  const words=z.header.text.split(' ');
  const variants:{lines:string[];w:number}[]=[{lines:[z.header.text],w:z.header.w}];
  for(let cut=Math.ceil(words.length/2);cut>=1&&words.length>1;cut--){
   const lines=[words.slice(0,cut).join(' '),words.slice(cut).join(' ')].filter(Boolean);
   if(lines.length===2)variants.push({lines,w:Math.max(...lines.map(headerWidth))});
  }
  variants.sort((a,b)=>a.lines.length-b.lines.length||a.w-b.w);
  let done=false;
  // a generous clearance first; a tighter one (still never touching) before the header is haloed
  for(const pad of [compact?14:26,compact?9:16,compact?6:9]){
   for(const v of variants){
    for(let x=x0;x+v.w<=xMax+1;x+=4)if(clear(x,v.w,v.lines.length,pad)){z.header={...z.header,lines:v.lines,x,w:v.w};done=true;break;}
    if(done)break;
   }
   if(done)break;
  }
  if(!done){warnings.push('Zone header '+JSON.stringify(z.label)+' could not clear every line');z.header={...z.header,haloed:true};}
 }
 return {
  width:W,height,compact,metrics:M,boxes,zones:zoneOut,routes,implicitEdges,bands,gaps,warnings,legend,
  providers:seenProviders,colorMode,hasDashed,hasPlanned,hasForbidden,hasPrimary,hasUncoloured
 };
}
