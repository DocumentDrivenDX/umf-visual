// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Deterministic layout for a `flow`/`architecture` visual: horizontal tier bands from top to bottom, zones side by
 * side inside a band, boxes ordered so connected boxes overlap in x, and orthogonal lines that are straight wherever
 * two boxes overlap. Pure geometry (no rendering, no measurement of real fonts): the SVG writer draws what this returns.
 *
 * Routing rules, in the order they are tried for a line between a box in band a and a box in band b (a < b):
 *  1. one straight vertical inside the x-overlap of both boxes, clear of every box in the bands between;
 *  2. otherwise one orthogonal jog on its own lane in the gap next to one end, the rest a straight vertical;
 *  3. otherwise (no clear column between the two) two jogs and a free column in the bands between.
 * Boxes in one band join side to side; a line between non-adjacent boxes of one band runs over the band in a lane.
 */
import type {Visual,VisualNode,VisualGroup} from '../extensions/visual';

export type ArchProvider='azure'|'databricks'|'custom'|'external'|'user';
export type ArchPoint=[number,number];
export interface ArchBox {id:string;index:number;zone:string;band:number;x:number;y:number;w:number;h:number;nameLines:string[];detailLines:string[];provider?:ArchProvider;dashed:boolean;node:VisualNode}
export interface ArchZone {id:string;label:string;band:number;x:number;y:number;w:number;h:number;tint:'azure'|'databricks'|'custom'|'neutral';header:{text:string;lines:string[];x:number;y:number;w:number;h:number;haloed?:boolean}}
export interface ArchLabel {text:string;x:number;y:number;w:number;h:number}
export interface ArchRoute {id:string;index:number;from:string;to:string;kind:'straight'|'jog'|'jog2'|'side'|'over';points:ArchPoint[];hops:ArchPoint[];primary:boolean;muted:boolean;dashed:boolean;directed:boolean;label?:ArchLabel}
export interface ArchLayout {width:number;height:number;boxes:ArchBox[];zones:ArchZone[];routes:ArchRoute[];bands:{y:number;h:number}[];gaps:{y:number;h:number}[];warnings:string[];legend:{y:number;h:number;items:ArchLegendItem[]};providers:ArchProvider[];hasDashed:boolean;hasPrimary:boolean;hasUncoloured:boolean}
export interface ArchLegendItem {key:ArchProvider|'other'|'dashed'|'primary';label:string;x:number;y:number}
export interface ArchOptions {width?:number}

// ---- metrics ----------------------------------------------------------------------------------------------------
export const NAME_SIZE=20,DETAIL_SIZE=16.5,LABEL_SIZE=16,HEADER_SIZE=15.5;
const MARGIN=40,ZONE_PAD=12,ZONE_GAP=44,BOX_GAP=44,HEADER_H=48,ZONE_FOOT=14,LINE_NAME=25,LINE_DETAIL=20,PORT_SEP=16,PORT_SIDE=14,PORT_EDGE=26,CHANNEL_PAD=12,PILL_H=24;
/** Estimated advance of `text` at `size` px in a Helvetica-like face; a budget with headroom, not a measurement. */
export function textWidth(text:string,size:number,bold=false):number {
 let sum=0;
 for(const ch of text){
  const w=/[iljtf.,;:!|'`]/.test(ch)?0.29:ch===' '?0.29:/[mwMW@%]/.test(ch)?0.86:/[A-Z]/.test(ch)?0.68:/[0-9]/.test(ch)?0.57:/[()\-/\\]/.test(ch)?0.36:ch.codePointAt(0)!>0x2e7f?1:0.55;
  sum+=w;
 }
 return sum*size*(bold?1.07:1)*1.03;
}
const nameWidth=(text:string)=>textWidth(text,NAME_SIZE,true);
const detailWidth=(text:string)=>textWidth(text,DETAIL_SIZE);
export const pillWidth=(text:string)=>Math.ceil(textWidth(text,LABEL_SIZE))+20;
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
interface ZoneModel {id:string;label:string;band:number;authored:number;boxes:BoxModel[]}
interface BoxModel {box:ArchBox;zone:ZoneModel;ideal:number;min:number;weight:number}
interface EdgeModel {id:string;index:number;from:BoxModel;to:BoxModel;label:string;pill:number;primary:boolean;muted:boolean;dashed:boolean;directed:boolean}
const rootOf=(groups:Map<string,VisualGroup>,id:string|undefined)=>{let g=id?groups.get(id):undefined;const seen=new Set<string>();while(g?.parent&&groups.has(g.parent)&&!seen.has(g.id)){seen.add(g.id);g=groups.get(g.parent)!;}return g;};
const scan=(intervals:[number,number][],pref:number,ok:(x:number)=>boolean):number|undefined=>{
 const found:number[]=[];
 for(const[lo,hi]of intervals){if(hi<lo)continue;for(let x=Math.ceil(lo);x<=hi;x+=2)found.push(x);if(Number.isInteger(hi)&&(hi-Math.ceil(lo))%2)found.push(hi);}
 found.sort((a,b)=>Math.abs(a-pref)-Math.abs(b-pref)||a-b);
 return found.find(ok);
};
const intersect=(a:[number,number][],b:[number,number][])=>{const out:[number,number][]=[];for(const[a0,a1]of a)for(const[b0,b1]of b){const lo=Math.max(a0,b0),hi=Math.min(a1,b1);if(hi>=lo)out.push([lo,hi]);}return out;};

/** Lay out an architecture visual. The visual must already have passed validation (every node in a zone, root groups tiered). */
export function layoutArchitecture(visual:Visual,options:ArchOptions={}):ArchLayout {
 const warnings:string[]=[];
 const groups=new Map((visual.groups??[]).map(g=>[g.id,g]));
 const roots=(visual.groups??[]).filter(g=>g.parent===undefined||!groups.has(g.parent));
 const tiers=[...new Set(roots.map(g=>g.tier??0))].sort((a,b)=>a-b);
 const zones:ZoneModel[]=roots.map((g,authored)=>({id:g.id,label:g.label,band:tiers.indexOf(g.tier??0),authored,boxes:[]}));
 const zoneById=new Map(zones.map(z=>[z.id,z]));
 for(const g of visual.groups??[])if(!roots.includes(g))warnings.push('Nested group '+JSON.stringify(g.id)+' is drawn as part of its zone '+JSON.stringify(rootOf(groups,g.id)?.id));
 const nodeOrderRank=new Map<string,number>();
 for(const g of roots)(g.layout?.order??[]).forEach((id,i)=>nodeOrderRank.set(id,i));
 const bandCount=tiers.length;
 const models:BoxModel[]=[];
 (visual.nodes??[]).forEach((node,index)=>{
  const zone=zoneById.get(rootOf(groups,node.group)?.id??'')!;
  const name=nameWidth(node.label),detail=node.detail?detailWidth(node.detail):0;
  const ideal=Math.round(Math.min(420,Math.max(170,name+48,detail/2+40)));
  const min=Math.round(Math.max(150,longestWord(node.label,nameWidth)+36,node.detail?Math.max(longestWord(node.detail,detailWidth)+36,detail*0.64+30):0,Math.min(ideal,name*0.62+40)));
  const box:ArchBox={id:node.id,index,zone:zone.id,band:zone.band,x:0,y:0,w:ideal,h:0,nameLines:[],detailLines:[],provider:node.provider as ArchProvider|undefined,dashed:node.status==='decided'||node.status==='unknown',node};
  const model:BoxModel={box,zone,ideal,min,weight:ideal};models.push(model);zone.boxes.push(model);
 });
 for(const z of zones)z.boxes.sort((a,b)=>(nodeOrderRank.get(a.box.id)??1e9)-(nodeOrderRank.get(b.box.id)??1e9)||a.box.index-b.box.index);
 const byId=new Map(models.map(m=>[m.box.id,m]));
 // a box with many lines is stretched wider so more of them can be straight verticals
 for(const m of models){const degree=(visual.edges??[]).filter(e=>e.from===m.box.id||e.to===m.box.id).length;const side=(dir:number)=>(visual.edges??[]).flatMap(e=>e.from===m.box.id?[e.to]:e.to===m.box.id?[e.from]:[]).map(id=>byId.get(id)!).filter(n=>Math.sign(n.box.band-m.box.band)===dir).reduce((t,n)=>t+n.ideal,0);
  m.weight=Math.max(m.ideal*(1+0.35*Math.max(0,degree-1)),0.55*Math.max(side(-1),side(1)));}
 const edges:EdgeModel[]=(visual.edges??[]).map((e,index)=>({id:e.id,index,from:byId.get(e.from)!,to:byId.get(e.to)!,label:e.label??'',pill:e.label?pillWidth(e.label):0,primary:e.emphasis==='focus',muted:e.emphasis==='muted',dashed:e.kind==='return',directed:e.directed!==false}));

 // ---- band x layout for one ordering ---------------------------------------------------------------------------
 let W=Math.max(640,Math.round(options.width??1500));
 const bandZones:ZoneModel[][]=Array.from({length:bandCount},(_,b)=>zones.filter(z=>z.band===b&&z.boxes.length));
 const seq=(zs:ZoneModel[])=>zs.flatMap(z=>z.boxes);
 /** Extra gap between two neighbouring boxes so the pill of a line joining them fits between them. */
 const sideNeed=(a:BoxModel,b:BoxModel)=>Math.max(0,...edges.filter(e=>(e.from===a&&e.to===b)||(e.from===b&&e.to===a)).map(e=>e.pill+28));
 const gapBetween=(a:BoxModel,b:BoxModel)=>{const base=a.zone===b.zone?BOX_GAP:2*ZONE_PAD+ZONE_GAP;return Math.max(base,sideNeed(a,b));};
 const zoneRect=new Map<string,{x:number;w:number}>();
 const bandNeed=(zs:ZoneModel[])=>{const bs=seq(zs);let need=2*MARGIN+zs.length*2*ZONE_PAD+(zs.length-1)*0;for(const b of bs)need+=b.min;for(let i=1;i<bs.length;i++)need+=gapBetween(bs[i-1]!,bs[i]!)-(bs[i-1]!.zone===bs[i]!.zone?0:2*ZONE_PAD);return need;};
 function placeBands():boolean {
  let fits=true;
  for(const zs of bandZones){
   const bs=seq(zs);if(!bs.length)continue;
   let fixed=2*MARGIN+zs.length*2*ZONE_PAD;for(let i=1;i<bs.length;i++)fixed+=gapBetween(bs[i-1]!,bs[i]!)-(bs[i-1]!.zone===bs[i]!.zone?0:2*ZONE_PAD);
   const avail=W-fixed;
   // share the band's width out by weight, never below a box's minimum nor above its cap; leftover becomes zone padding
   const widths:number[]=bs.map(()=>0),locked=new Set<number>();
   const cap=(b:BoxModel)=>Math.max(b.ideal*3,b.weight*1.6);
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
 for(let attempt=0;attempt<6;attempt++){const need=Math.max(0,...bandZones.map(bandNeed));if(need>W)W=Math.ceil(need/10)*10;if(placeBands())break;W+=40;}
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
 const snapshot=()=>({boxes:bandZones.map(zs=>zs.map(z=>[...z.boxes])),zs:bandZones.map(zs=>[...zs])});
 const restore=(s:ReturnType<typeof snapshot>)=>{s.zs.forEach((zs,b)=>{bandZones[b]!.splice(0,bandZones[b]!.length,...zs);zs.forEach((z,i)=>z.boxes.splice(0,z.boxes.length,...s.boxes[b]![i]!));});placeBands();};
 const bary=(b:BoxModel)=>{const ns=neighbours.get(b)!;return ns.length?ns.reduce((s,n)=>s+centre(n),0)/ns.length:centre(b);};
 const sweeps=()=>{
  for(let pass=0;pass<6;pass++){
   const order=pass%2===0?[...Array(bandCount).keys()]:[...Array(bandCount).keys()].reverse();
   for(const band of order){
    const zs=bandZones[band]!;
    for(const z of zs){const bc=new Map(z.boxes.map(b=>[b,bary(b)]));z.boxes.sort((a,b)=>bc.get(a)!-bc.get(b)!||a.box.index-b.box.index);}
    if(zs.length>1){const zc=new Map(zs.map(z=>[z,z.boxes.reduce((s,b)=>s+bary(b),0)/z.boxes.length]));zs.sort((a,b)=>zc.get(a)!-zc.get(b)!||a.authored-b.authored);}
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
    for(const z of zs)for(let i=0;i<z.boxes.length;i++)for(let j=i+1;j<z.boxes.length;j++){trySwap(z.boxes,i,j);tryMove(z.boxes,i,j);tryMove(z.boxes,j,i);}
    for(let i=0;i<zs.length;i++)for(let j=i+1;j<zs.length;j++){trySwap(zs,i,j);tryMove(zs,i,j);tryMove(zs,j,i);}
   }
   // small bands: try every order of the zones and of the boxes in each zone
   for(let band=0;band<bandCount;band++){
    const zs=bandZones[band]!,count=zs.reduce((n,z)=>n+z.boxes.length,0);
    const fact=(n:number):number=>n<2?1:n*fact(n-1);
    if(count>7||fact(zs.length)*zs.reduce((n,z)=>n*fact(z.boxes.length),1)>1500)continue;
    const perms=<T,>(list:T[]):T[][]=>list.length<2?[list]:list.flatMap((x,i)=>perms([...list.slice(0,i),...list.slice(i+1)]).map(r=>[x,...r]));
    const orig=[...zs],zoneOrders=perms(orig),boxOrders=orig.map(z=>perms([...z.boxes]));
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
 for(let r=0;r<restarts;r++){for(const zs of bandZones){shuffle(zs);for(const z of zs)shuffle(z.boxes);}placeBands();starts.push(snapshot());}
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

 // ---- heights ---------------------------------------------------------------------------------------------------
 const bandBoxH:number[]=[];
 for(let b=0;b<bandCount;b++){
  let h=78;
  for(const m of bandZones[b]!.flatMap(z=>z.boxes)){
   const w=m.box.w-28;m.box.nameLines=wrapText(m.box.node.label,w,nameWidth);m.box.detailLines=m.box.node.detail?wrapText(m.box.node.detail,w,detailWidth):[];
   h=Math.max(h,16+LINE_NAME*m.box.nameLines.length+LINE_DETAIL*m.box.detailLines.length+16);
  }
  bandBoxH[b]=h;
 }
 const boxes=models.map(m=>m.box);
 for(const m of models)m.box.h=bandBoxH[m.box.band]!;

 // ---- routing in ordinal rows: gap g is above band g, so band k spans rows 2k+1..2k+2 and gap g rows 2g..2g+1 ---
 interface VSeg {x:number;r0:number;r1:number;edge:number;label:number}
 const vsegs:VSeg[]=[];
 const bandBlocks=(band:number)=>{
  const bs=bandZones[band]!.flatMap(z=>z.boxes),out=bs.map(m=>[m.box.x-CHANNEL_PAD,m.box.x+m.box.w+CHANNEL_PAD] as [number,number]);
  // the gap between neighbours joined side to side carries a line and its pill: no column passes through it
  for(let i=1;i<bs.length;i++)if(sideNeed(bs[i-1]!,bs[i]!)>0)out.push([bs[i-1]!.box.x+bs[i-1]!.box.w,bs[i]!.box.x]);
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
 const span=(b:ArchBox,side:'top'|'bottom'):[number,number][]=>{const inset=side==='top'&&(b.provider==='azure'||b.provider==='databricks'||b.provider==='custom'||b.provider==='user')?PORT_EDGE:PORT_SIDE;return [[b.x+inset,b.x+b.w-inset]];};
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
  if(a===b){plans.push({edge:e,kind:'side',up,down,xs:0,xt:0,flip:e.from.box.x>e.to.box.x});continue;}
  const skipped=[];for(let k=a+1;k<b;k++)skipped.push(k);
  const free=skipped.reduce((acc,k)=>intersect(acc,freeIn(k)),[[14,W-14]] as [number,number][]);
  const r0=2*a+2,r1=2*b+1,label=e.pill;
  const pref=(()=>{const lo=Math.max(up.box.x,down.box.x),hi=Math.min(up.box.x+up.box.w,down.box.x+down.box.w);return hi>lo?(lo+hi)/2:centre(down);})();
  const attempt=(free:[number,number][]):boolean=>{
  // 1. straight
  const both=intersect(intersect(span(up.box,'bottom'),span(down.box,'top')),free);
  const sx=both.length?scan(both,pref,x=>vfree(x,r0,r1,e.index,label,true))??scan(both,pref,x=>vfree(x,r0,r1,e.index,label,false)):undefined;
  if(sx!==undefined){vsegs.push({x:sx,r0,r1,edge:e.index,label});plans.push({edge:e,kind:'straight',up,down,xs:sx,xt:sx,flip});return true;}
  // 2. one jog: next to the lower end (straight over the upper) or next to the upper end
  const nearest=(box:ArchBox,towards:number)=>Math.min(box.x+box.w-PORT_EDGE,Math.max(box.x+PORT_EDGE,towards));
  const options:{kind:'jog';xs:number;xt:number;lane:number;dist:number;mine:VSeg[]}[]=[];
  // jog next to the upper end: stub down from `up`, lane in gap a+1, then straight down a free column inside `down`
  {
   const iv=intersect(span(down.box,'top'),free),xt0=iv.length?scan(iv,centre(up),x=>vfree(x,2*a+2,r1,e.index,0,false)):undefined;
   if(xt0!==undefined){const xs0=pickColumn(span(up.box,'bottom'),xt0,2*a+2,2*a+3,e.index,0);if(xs0!==undefined)options.push({kind:'jog',xs:xs0,xt:xt0,lane:a+1,dist:Math.abs(xs0-xt0),mine:[{x:xs0,r0:2*a+2,r1:2*a+3,edge:e.index,label:0},{x:xt0,r0:2*a+2,r1:r1,edge:e.index,label:0}]});}
  }
  // jog next to the lower end: straight down a free column inside `up`, lane in gap b, stub into `down`
  {
   const iv=intersect(span(up.box,'bottom'),free),xs0=iv.length?scan(iv,centre(down),x=>vfree(x,r0,2*b+1,e.index,0,false)):undefined;
   if(xs0!==undefined){const xt0=pickColumn(span(down.box,'top'),xs0,2*b,2*b+1,e.index,0);if(xt0!==undefined)options.push({kind:'jog',xs:xs0,xt:xt0,lane:b,dist:Math.abs(xs0-xt0),mine:[{x:xs0,r0,r1:2*b+1,edge:e.index,label:0},{x:xt0,r0:2*b,r1:2*b+1,edge:e.index,label:0}]});}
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
  const xs1=pickColumn(span(up.box,'bottom'),xc,2*a+2,2*a+3,e.index,0)??centre(up),xt1=pickColumn(span(down.box,'top'),xc,2*b,2*b+1,e.index,0)??centre(down);
  vsegs.push({x:xs1,r0:2*a+2,r1:2*a+3,edge:e.index,label:0},{x:xc,r0:2*a+2,r1:2*b+1,edge:e.index,label:0},{x:xt1,r0:2*b,r1:2*b+1,edge:e.index,label:0});
  plans.push({edge:e,kind:'jog2',up,down,xs:xs1,xt:xt1,xc,lane1:a+1,lane2:b,flip});
 }
 // side routes: neighbours in the band join side to side; others go over the band in a lane in the gap above
 for(const p of plans.filter(p=>p.kind==='side')){
  const e=p.edge,bs=bandZones[e.from.box.band]!.flatMap(z=>z.boxes);
  const i=bs.indexOf(e.from),j=bs.indexOf(e.to);
  if(Math.abs(i-j)===1){p.y=-1;continue;}
  const band=e.from.box.band,r0=2*band,r1=2*band+1;
  const xa=pickColumn(span(e.from.box,'top'),centre(e.to),r0,r1,e.index,0)??centre(e.from);vsegs.push({x:xa,r0,r1,edge:e.index,label:0});
  const xb=pickColumn(span(e.to.box,'top'),centre(e.from),r0,r1,e.index,0)??centre(e.to);vsegs.push({x:xb,r0,r1,edge:e.index,label:0});
  p.kind='over';p.xs=xa;p.xt=xb;p.lane1=band;
 }

 // ---- lanes: order the horizontal runs in each gap to minimise crossings, then size the gaps ------------------
 interface Lane {plan:Plan;part:1|2;gap:number;x0:number;x1:number;top:number[];bottom:number[];y:number}
 const lanes:Lane[]=[];
 for(const p of plans){
  if(p.kind==='jog'){lanes.push({plan:p,part:1,gap:p.lane1!,x0:Math.min(p.xs,p.xt),x1:Math.max(p.xs,p.xt),top:p.lane1===p.up.box.band+1?[p.xs]:[p.xs],bottom:[p.xt],y:0});}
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
const LEGEND_LABEL:Record<ArchProvider|'other'|'dashed'|'primary',string>={azure:'Azure service',databricks:'Databricks service',custom:'Custom code',external:'External system',user:'Users',other:'Other',dashed:'Dashed: decided or unproven',primary:'Primary path'};
 const legendKeys:ArchLegendItem['key'][]=[...(['azure','databricks','custom','external','user'] as ArchProvider[]).filter(p=>models.some(m=>m.box.provider===p)),...(models.some(m=>m.box.provider===undefined)?['other' as const]:[]),...(models.some(m=>m.box.dashed)?['dashed' as const]:[]),...(edges.some(e=>e.primary)?['primary' as const]:[])];
 const legendItems:ArchLegendItem[]=[];let legendRows=1;
 {let lx=50;for(const key of legendKeys){const w=38+textWidth(LEGEND_LABEL[key],LABEL_SIZE)+20;if(lx+w>W-30&&lx>50){legendRows++;lx=50;}legendItems.push({key,label:LEGEND_LABEL[key],x:lx,y:legendRows-1});lx+=w;}}
 const gapH=gapLanes.map((ls,g)=>g===bandCount?0:(g===0?(ls.length?54+26*ls.length:34):84+26*ls.length));
 // ---- absolute y -----------------------------------------------------------------------------------------------
 const bands:{y:number;h:number}[]=[],gaps:{y:number;h:number}[]=[];
 let y=18;
 for(let b=0;b<=bandCount;b++){
  gaps[b]={y,h:gapH[b]!};y+=gapH[b]!;
  if(b<bandCount){bands[b]={y,h:HEADER_H+bandBoxH[b]!+ZONE_FOOT};y+=bands[b]!.h;}
 }
 const legend={y:y+16,h:30*legendRows,items:legendItems.map(i=>({...i,y:y+16+30*i.y}))};
 const height=Math.ceil(legend.y+legend.h+22);
 for(const m of models)m.box.y=bands[m.box.band]!.y+HEADER_H;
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
 for(const p of plans){
  const e=p.edge,U=p.up.box,D=p.down.box;
  let pts:ArchPoint[];
  if(p.kind==='straight')pts=[[p.xs,U.y+U.h],[p.xs,D.y]];
  else if(p.kind==='jog'){const ly=laneY(p,1);pts=[[p.xs,U.y+U.h],[p.xs,ly],[p.xt,ly],[p.xt,D.y]];}
  else if(p.kind==='jog2'){const l1=laneY(p,1),l2=laneY(p,2);pts=[[p.xs,U.y+U.h],[p.xs,l1],[p.xc!,l1],[p.xc!,l2],[p.xt,l2],[p.xt,D.y]];}
  else if(p.kind==='over'){const ly=laneY(p,1);const A=e.from.box,B=e.to.box;pts=[[p.xs,A.y],[p.xs,ly],[p.xt,ly],[p.xt,B.y]];routes.push({id:e.id,index:e.index,from:e.from.box.id,to:e.to.box.id,kind:'over',points:pts,hops:[],primary:e.primary,muted:e.muted,dashed:e.dashed,directed:e.directed});continue;}
  else{ // side to side
   const left=e.from.box.x<e.to.box.x?e.from.box:e.to.box,right=left===e.from.box?e.to.box:e.from.box;
   const yy=sidePortY(left,right);
   pts=[[left.x+left.w,yy],[right.x,yy]];
   if(e.from.box!==left)pts.reverse();
   routes.push({id:e.id,index:e.index,from:e.from.box.id,to:e.to.box.id,kind:'side',points:pts,hops:[],primary:e.primary,muted:e.muted,dashed:e.dashed,directed:e.directed});continue;
  }
  if(p.flip)pts.reverse();
  routes.push({id:e.id,index:e.index,from:e.from.box.id,to:e.to.box.id,kind:p.kind,points:pts,hops:[],primary:e.primary,muted:e.muted,dashed:e.dashed,directed:e.directed});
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

 // ---- zones, then pills, then headers -------------------------------------------------------------------------------
 const tintOf=(z:ZoneModel):ArchZone['tint']=>{const ps=new Set(z.boxes.map(b=>b.box.provider));const only=ps.size===1?[...ps][0]:undefined;return only==='azure'||only==='databricks'||only==='custom'?only:'neutral';};
 const headerWidth=(t:string)=>Math.ceil(textWidth(t,HEADER_SIZE,true)+t.length*0.05*HEADER_SIZE);
 const zoneOut:ArchZone[]=zones.filter(z=>z.boxes.length).map(z=>{
  const r=zoneRect.get(z.id)!,band=bands[z.band]!;
  const text=z.label.toUpperCase();
  return {id:z.id,label:z.label,band:z.band,x:r.x,y:band.y,w:r.w,h:band.h,tint:tintOf(z),header:{text,lines:[text],x:r.x+ZONE_PAD,y:band.y+23,w:headerWidth(text),h:HEADER_H-8}};
 });
 const rect=(x:number,y:number,w:number,h:number)=>({x0:x,y0:y,x1:x+w,y1:y+h});
 type Rect=ReturnType<typeof rect>;
 const hit=(a:Rect,b:Rect,pad=0)=>a.x0<b.x1+pad&&b.x0<a.x1+pad&&a.y0<b.y1+pad&&b.y0<a.y1+pad;
 const segHit=(r:Rect,a:ArchPoint,b:ArchPoint,pad:number)=>{const s=rect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));return hit(r,s,pad);};
 const boxRects=boxes.map(b=>rect(b.x,b.y,b.w,b.h));
 const gapAt=(yy:number)=>gaps.findIndex(g=>yy>=g.y&&yy<=g.y+g.h);
 const placed:Rect[]=[];
 const labelOrder=[...routes].sort((a,b)=>Number(b.primary)-Number(a.primary)||a.index-b.index);
 for(const r of labelOrder){
  const e=edges[r.index]!;if(!e.label)continue;
  const w=e.pill,h=PILL_H;
  const midY=r.points.reduce((s,p)=>s+p[1],0)/r.points.length;
  const cands:{x:number;y:number;score:number;seg:number}[]=[];
  segs(r).forEach(([a,b],si)=>{
   if(a[0]===b[0]){ // vertical: the pill sits in a gap, never over a box or a zone header
    const lo=Math.min(a[1],b[1]),hi=Math.max(a[1],b[1]);
    gaps.forEach(g=>{const from=Math.max(lo+14,g.y+h/2+9),to=Math.min(hi-14,g.y+g.h-h/2-9);for(let yy=Math.ceil(from);yy<=to;yy+=4)cands.push({x:a[0],y:yy,score:Math.abs(yy-midY)+Math.abs(yy-(g.y+g.h/2))*0.5,seg:si});});
   }else{ // horizontal run: a lane, or the line between two side-by-side boxes
    const lo=Math.min(a[0],b[0]),hi=Math.max(a[0],b[0]);
    for(let xx=Math.ceil(lo+w/2+8);xx<=hi-w/2-8;xx+=4)cands.push({x:xx,y:a[1],score:Math.abs(xx-(lo+hi)/2)-80,seg:si});
   }
  });
  cands.sort((p,q)=>p.score-q.score||p.y-q.y||p.x-q.x);
  const ok=(c:{x:number;y:number;seg:number})=>{
   const pr=rect(c.x-w/2,c.y-h/2,w,h);
   if(pr.x0<6||pr.x1>W-6)return false;
   if(boxRects.some(b=>hit(pr,b,5)))return false;
   if(placed.some(p=>hit(pr,p,5)))return false;
   for(const o of routes)segs(o).forEach(([a,b],si)=>{if(o===r&&si===c.seg)return;if(segHit(pr,a,b,8))throw 0;});
   return true;
  };
  let chosen:typeof cands[number]|undefined;
  for(const c of cands){try{if(ok(c)){chosen=c;break;}}catch{}}
  if(!chosen){chosen=cands[0];warnings.push('Label '+JSON.stringify(e.label)+' on line '+JSON.stringify(e.id)+' could not be placed clear of other lines');}
  if(chosen){r.label={text:e.label,x:chosen.x,y:chosen.y,w,h};placed.push(rect(chosen.x-w/2,chosen.y-h/2,w,h));}
 }
 // zone headers slide right until clear of every line that crosses the zone; failing that they take two lines
 for(const z of zoneOut){
  const clear=(x:number,w:number,rows:number)=>{const strip=rect(x-26,z.y+4,w+52,rows===1?HEADER_H-8:HEADER_H-2);return !routes.some(r=>segs(r).some(([a,b])=>segHit(strip,a,b,0)))&&!placed.some(p=>hit(strip,p,0));};
  const x0=z.x+ZONE_PAD,xMax=z.x+z.w-ZONE_PAD;
  const words=z.header.text.split(' ');
  const variants:{lines:string[];w:number}[]=[{lines:[z.header.text],w:z.header.w}];
  for(let cut=Math.ceil(words.length/2);cut>=1&&words.length>1;cut--){
   const lines=[words.slice(0,cut).join(' '),words.slice(cut).join(' ')].filter(Boolean);
   if(lines.length===2)variants.push({lines,w:Math.max(...lines.map(headerWidth))});
  }
  variants.sort((a,b)=>a.lines.length-b.lines.length||a.w-b.w);
  let done=false;
  for(const v of variants){
   for(let x=x0;x+v.w<=xMax+1;x+=4)if(clear(x,v.w,v.lines.length)){z.header={...z.header,lines:v.lines,x,w:v.w};done=true;break;}
   if(done)break;
  }
  if(!done){warnings.push('Zone header '+JSON.stringify(z.label)+' could not clear every line');z.header={...z.header,haloed:true};}
 }
 const providers=(['azure','databricks','custom','external','user'] as ArchProvider[]).filter(p=>boxes.some(b=>b.provider===p));
 return {width:W,height,boxes,zones:zoneOut,routes,bands,gaps,warnings,legend,providers,hasDashed:boxes.some(b=>b.dashed),hasPrimary:routes.some(r=>r.primary),hasUncoloured:boxes.some(b=>b.provider===undefined),
  };
}
