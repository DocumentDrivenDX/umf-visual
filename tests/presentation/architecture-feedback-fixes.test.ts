// SPDX-License-Identifier: MIT OR Apache-2.0
import {describe,expect,it} from 'bun:test';
import {chromium} from 'playwright';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {buildArchitecturePptx,renderArchitectureHtml,renderArchitectureSvg,type ArchLayout,type ArchitecturePptxModel} from '../../src/presentation';
import {inspectZip,partText} from '../../src/adapters/powerpoint/zip.js';

const draw=(visual:Visual)=>{const r=renderArchitectureSvg(createVisualDocument(visual,'test:marks','1.8.0'),{});expect(r.ok).toBe(true);if(!r.ok)throw new Error(JSON.stringify(r.diagnostics));return r;};
const embeddedViews=(html:string)=>{
 const marker='window.__UMF_ARCH_VIEWS__=',start=html.indexOf(marker)+marker.length;
 return JSON.parse(html.slice(start,html.indexOf(';\n',start))) as {pptx:Omit<ArchitecturePptxModel,'theme'>}[];
};
const slideOf=(visual:Visual)=>{
 const page=renderArchitectureHtml(createVisualDocument(visual,'test:marks','1.8.0'),{mode:'standalone'});expect(page.ok).toBe(true);if(!page.ok)throw new Error();
 const model:ArchitecturePptxModel={...embeddedViews(page.html)[0]!.pptx,theme:'light'};
 return {model,slide:partText(inspectZip(buildArchitecturePptx(model)),'ppt/slides/slide1.xml')};
};

/** A risk and a question about one line, which has no label. */
const both=(line:string):Visual['feedback']=>[{id:'slow',kind:'risk',text:'Slow',scope:[line]},{id:'owner',kind:'question',text:'Who owns it?',scope:[line]}];
/** Two boxes in one zone, joined by one line. */
const two:Visual={id:'two',kind:'flow',form:'architecture',question:'Does the cart call the shop?',
 groups:[{id:'z',label:'Zone',role:'zone',tier:1}],nodes:[{id:'web',label:'Web shop',group:'z'},{id:'cart',label:'Cart',group:'z'}],
 edges:[{id:'wc',from:'web',to:'cart'}],feedback:both('wc')};
/** The shop of the feedback tests, with an unlabeled line from `web` to `cart` inside the front zone. */
const shop:Visual={id:'shop',kind:'flow',form:'architecture',question:'Where does an order go?',
 groups:[{id:'front',label:'Front',role:'zone',tier:1},{id:'back',label:'Back',role:'zone',tier:2}],
 nodes:[{id:'web',label:'Web shop',group:'front'},{id:'cart',label:'Cart',group:'front'},{id:'store',label:'Order store',group:'back'},{id:'audit',label:'Audit log',group:'back'}],
 edges:[{id:'save',from:'web',to:'store',label:'saves order'},{id:'wc',from:'web',to:'cart'},{id:'bare',from:'cart',to:'audit'}],
 feedback:[...both('wc')!,{id:'slow-save',kind:'risk',text:'Slow writes',scope:['save']},{id:'who',kind:'question',text:'Who reads it?',scope:['bare']}]};

type Square={x0:number;y0:number;x1:number;y1:number};
const meets=(a:Square,b:Square)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
const square=(x:number,y:number,r:number):Square=>({x0:x-r+1,y0:y-r+1,x1:x+r-1,y1:y+r-1});
/** No mark lies on another, none lies on a box, and none touches the last 12 px of the line it is about, where its arrowhead is. */
function expectApart(layout:ArchLayout){
 const marks=layout.feedbackMarks;
 for(const [i,m] of marks.entries()){
  const at=square(m.x,m.y,m.r);
  for(const other of marks.slice(i+1))expect(meets(at,square(other.x,other.y,other.r)),m.kind+' on '+m.target+' meets '+other.kind+' on '+other.target).toBe(false);
  for(const b of layout.boxes)if(b.id!==m.target)expect(meets(at,{x0:b.x,y0:b.y,x1:b.x+b.w,y1:b.y+b.h}),m.kind+' on '+m.target+' meets box '+b.id).toBe(false);
  const route=layout.routes.find(o=>o.id===m.target);
  if(route&&route.directed){
   const a=route.points.at(-2)!,b=route.points.at(-1)!,across=a[1]===b[1]?[0.5,5.5]:[5.5,0.5],tail=a[1]===b[1]?[b[0]-Math.sign(b[0]-a[0])*11,b[1]]:[b[0],b[1]-Math.sign(b[1]-a[1])*11];
   expect(meets(at,{x0:Math.min(tail[0]!,b[0])-across[0]!,y0:Math.min(tail[1]!,b[1])-across[1]!,x1:Math.max(tail[0]!,b[0])+across[0]!,y1:Math.max(tail[1]!,b[1])+across[1]!}),m.kind+' on '+m.target+' covers the arrowhead').toBe(false);
  }
 }
}

describe('feedback marks: owner review of #41',()=>{
 it('draws a risk and a question about one short unlabeled line apart, in the SVG',()=>{
  for(const visual of [two,shop]){
   const {svg,layout}=draw(visual);
   const on=layout.feedbackMarks.filter(m=>m.target==='wc');
   expect(on.map(m=>m.kind)).toEqual(['risk','question']);
   expect(new Set(on.map(m=>m.x+','+m.y)).size).toBe(2);
   expectApart(layout);
   expect(layout.warnings).toEqual([]);
   const groups=svg.match(/<g class="uxb-feedback" data-kind="(?:risk|question)".*?<\/g>/g)!;
   expect(groups.length).toBe(layout.feedbackMarks.length);
   const centres=groups.map(g=>{const q=/<circle cx="([\d.]+)" cy="([\d.]+)"/.exec(g),t=/<polygon points="([\d.]+),([\d.]+) /.exec(g);return q?[g.match(/data-kind="(\w+)"/)![1],+q[1]!,+q[2]!]:[g.match(/data-kind="(\w+)"/)![1],+t![1]!,+t![2]!+10];});
   for(const m of on)expect(centres).toContainEqual([m.kind,m.x,m.y]);
  }
 });
 it('puts a risk and a question about one short unlabeled line apart in the PowerPoint',()=>{
  for(const visual of [two,shop]){
   const {model,slide}=slideOf(visual);
   const shapes=['risk','question'].map(kind=>{
    const block=slide.match(new RegExp('<p:sp>(?:(?!</p:sp>).)*?name="feedback:'+kind+':wc"(?:(?!</p:sp>).)*</p:sp>'))![0];
    const [x,y]=/<a:off x="(-?\d+)" y="(-?\d+)"/.exec(block)!.slice(1).map(Number) as [number,number],[w,h]=/<a:ext cx="(\d+)" cy="(\d+)"/.exec(block)!.slice(1).map(Number) as [number,number];
    return {x0:x,y0:y,x1:x+w,y1:y+h};
   });
   expect(meets(shapes[0]!,shapes[1]!)).toBe(false);
   const marks=model.feedback!.marks.filter(m=>m.target==='wc');
   expect(new Set(marks.map(m=>m.x+','+m.y)).size).toBe(2);
  }
 });
 it('reports the detail of a marked feedback item as not drawn in the static SVG, and only when there is one',()=>{
  const visual:Visual={...two,feedback:[
   {id:'slow',kind:'risk',text:'Slow',detail:'Every call waits for the cart to answer.',scope:['wc']},
   {id:'owner',kind:'question',text:'Who owns it?',scope:['wc']},
   {id:'orphan',kind:'question',text:'Who pays?',detail:'It is about the whole design.'}]};
  const {omissions,svg}=draw(visual);
  const feedback=omissions.filter(o=>o.sourcePath.includes('/feedback/')).map(o=>o.sourcePath.split('/feedback/')[1]);
  expect(feedback).toEqual(['0/text','0/detail','1/text','2']);
  expect(omissions.find(o=>o.sourcePath.endsWith('/feedback/0/detail'))!.reason).toContain('does not draw the detail');
  expect(svg).not.toContain('Every call waits');
 });
 it('names a line in the PowerPoint notes as the page does: its direction, and the parts it joins',async()=>{
  const lines:Visual={id:'lines',kind:'flow',form:'architecture',question:'Who talks to whom?',
   groups:[{id:'z',label:'Zone',role:'zone',tier:1}],
   nodes:[{id:'web',label:'Web shop',group:'z'},{id:'cart',label:'Cart',group:'z'},{id:'store',label:'Order store',group:'z',parts:[{id:'table',label:'Orders table'}]},{id:'audit',label:'Audit log',group:'z'}],
   edges:[{id:'fill',from:'web',to:'cart',label:'adds item'},{id:'tie',from:'cart',to:'store',directed:false},{id:'sync',from:'store',to:'audit',bidirectional:true,label:'copies'},{id:'save',from:'web',to:'store#table'}],
   feedback:[{id:'a',kind:'risk',text:'One',scope:['fill']},{id:'b',kind:'risk',text:'Two',scope:['tie']},{id:'c',kind:'risk',text:'Three',scope:['sync']},{id:'d',kind:'question',text:'Four',scope:['save']},{id:'e',kind:'question',text:'Five',scope:['store','cart']}]};
  const {model}=slideOf(lines);
  expect(model.feedback!.notes.map(n=>n.scope.map(s=>s.name))).toEqual([
   ['adds item: Web shop → Cart'],['Cart – Order store'],['copies: Order store ↔ Audit log'],['Web shop → Order store › Orders table'],['Order store','Cart']]);
  const page=renderArchitectureHtml(createVisualDocument(lines,'test:lines','1.8.0'),{mode:'standalone'});expect(page.ok).toBe(true);if(!page.ok)throw new Error();
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await browser.newPage();
   await tab.setContent(page.html,{waitUntil:'load'});
   for(const [id,ends] of [['fill','Web shop → Cart'],['tie','Cart – Order store'],['sync','Order store ↔ Audit log'],['save','Web shop → Order store › Orders table']] as const){
    await tab.locator('.arch-view.is-active .uxb-edge-hit[data-id="'+id+'"]').dispatchEvent('click');
    expect(await tab.locator('#arch-inspector').innerText()).toContain(ends);
    expect(model.feedback!.notes.some(n=>n.scope.some(s=>s.name.endsWith(ends)))).toBe(true);
   }
  }finally{await browser.close();}
 },30_000);
 it('moves the focus to the details of the feedback item that was picked and shows them, with one item and with thirty',async()=>{
  const items=(n:number):Visual=>({...two,feedback:Array.from({length:n},(_,i)=>({id:'f'+i,kind:i%2?'question' as const:'risk' as const,text:'Item '+i+' about the line',detail:'Detail '+i+' says more.',scope:['wc']}))});
  const browser=await chromium.launch({headless:true});
  try{
   for(const mode of ['standalone','inline'] as const){
    for(const n of [1,30]){
     const page=renderArchitectureHtml(createVisualDocument(items(n),'test:focus','1.8.0'),{mode});expect(page.ok).toBe(true);if(!page.ok)throw new Error();
     const tab=await browser.newPage({viewport:{width:900,height:700}});
     await tab.setContent(page.html,{waitUntil:'load'});
     const panel=mode==='standalone'?'#arch-inspector':'#arch-detail-text',last='f'+(n-1);
     /** Where the focus is, and whether it is on screen and the title of the picked item is shown in full inside the details. */
     const state=()=>tab.evaluate(([panel,title])=>{
      const host=document.querySelector(panel!)!,on=document.activeElement!,rect=(el:Element)=>el.getBoundingClientRect();
      const shown=(el:Element)=>{const q=rect(el),h=rect(host);return q.top>=0&&q.bottom<=innerHeight&&q.top>=h.top-1&&q.bottom<=h.bottom+1;};
      const heading=[...host.querySelectorAll('strong,.arch-insp-title')].find(el=>el.textContent===title);
      return {inside:host.contains(on),pick:on.hasAttribute('data-feedback-pick'),focusShown:rect(on).top<innerHeight&&rect(on).bottom>0&&rect(on).right>0&&rect(on).left<innerWidth,titleShown:Boolean(heading)&&shown(heading!)};
     },[panel,'Item '+(n-1)+' about the line']);
     await tab.locator(panel+' [data-feedback-pick="'+last+'"]').focus();
     await tab.keyboard.press('Enter');
     expect([mode,n,JSON.stringify(await state())].join(' ')).toBe([mode,n,JSON.stringify({inside:true,pick:false,focusShown:true,titleShown:true})].join(' '));
     if(mode==='standalone'&&n===1){expect(await tab.locator(panel+' [data-feedback-pick]').count()).toBe(0);await tab.close();continue;}
     await tab.locator(panel+' [data-feedback-pick="'+last+'"]').focus();
     await tab.keyboard.press('Enter');
     const back=await tab.evaluate(panel=>{const on=document.activeElement!,q=on.getBoundingClientRect(),h=document.querySelector(panel)!.getBoundingClientRect();return [on.getAttribute('data-feedback-pick'),q.top>=0&&q.bottom<=innerHeight&&q.top>=h.top-1&&q.bottom<=h.bottom+1];},panel);
     expect([mode,n,JSON.stringify(back)].join(' ')).toBe([mode,n,JSON.stringify([last,true])].join(' '));
     await tab.close();
    }
   }
  }finally{await browser.close();}
 },60_000);
});
