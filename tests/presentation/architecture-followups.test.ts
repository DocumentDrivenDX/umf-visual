// SPDX-License-Identifier: MIT OR Apache-2.0
// Follow-up to #41 and #43: each test fails on `43acb3a` without the fix named in its title.
import {describe,expect,it} from 'bun:test';
import {chromium,type Browser,type Page} from 'playwright';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {renderArchitectureHtml} from '../../src/presentation';

/** A page in a fresh window; `tab.errors` lists what the page threw or logged as an error. */
async function open(browser:Browser,visual:Visual,mode:'standalone'|'inline',width:number,height:number,query=''){
 const page=renderArchitectureHtml(createVisualDocument(visual,'test:followups','1.8.0'),{mode});
 expect(page.ok).toBe(true);if(!page.ok)throw new Error(JSON.stringify(page.diagnostics));
 const tab=await (await browser.newContext({viewport:{width,height}})).newPage() as Page&{errors:string[]};
 tab.errors=[];
 tab.on('pageerror',e=>tab.errors.push(String(e)));
 tab.on('console',m=>{if(m.type()==='error')tab.errors.push(m.text());});
 await tab.route('https://arch.test/**',route=>route.fulfill({contentType:'text/html',body:page.html}));
 await tab.goto('https://arch.test/page.html'+query);
 return tab;
}

/** Two boxes in a zone and one in another, with `count` rules that each name a different box or line. */
const withRules=(count:number):Visual=>({id:'shop',kind:'flow',form:'architecture',title:'Shop',question:'Where does an order go?',
 groups:[{id:'front',label:'Front',role:'zone',tier:1},{id:'back',label:'Back',role:'zone',tier:2}],
 nodes:[{id:'web',label:'Web shop',group:'front'},{id:'cart',label:'Cart',group:'front'},{id:'store',label:'Order store',group:'back'}],
 edges:[{id:'save',from:'web',to:'store',label:'saves order'},{id:'add',from:'web',to:'cart',label:'adds item'}],
 invariants:Array.from({length:count},(_,i)=>({id:'rule-'+i,label:'Rule '+(i+1),value:'Holds '+(i+1),scope:[['web','cart','store','save','add'][i%5]!]}))});

describe('rule buttons: follow-up to #43',()=>{
 it('keeps the keyboard focus on the rule button that was pressed',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   for(const count of [1,14]){
    const tab=await open(browser,withRules(count),'standalone',900,700);
    const focused=()=>tab.evaluate(()=>{const el=document.activeElement!;return el.getAttribute('data-inv')!==null?'rule:'+el.getAttribute('data-inv'):el.tagName;});
    for(const id of new Set(['rule-0','rule-'+(count-1),'rule-0'])){
     await tab.locator('[data-inv="'+id+'"]').focus();
     await tab.keyboard.press('Enter');
     expect([count,id,await focused()].join(' ')).toBe([count,id,'rule:'+id].join(' '));
     expect(await tab.locator('[data-inv="'+id+'"]').getAttribute('class')).toContain('is-active');
     // pressing it again clears the rule, and the focus is still on it
     await tab.keyboard.press('Space');
     expect([count,id,await focused()].join(' ')).toBe([count,id,'rule:'+id].join(' '));
    }
    expect(tab.errors).toEqual([]);
    await tab.context().close();
   }
  }finally{await browser.close();}
 },60_000);
 it('keeps the focus on the rule button after a mouse press, and after Escape clears the rule',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   for(const count of [1,14]){
    const tab=await open(browser,withRules(count),'standalone',900,700);
    const focused=()=>tab.evaluate(()=>document.activeElement?.getAttribute('data-inv')??document.activeElement?.tagName);
    const id='rule-'+(count-1);
    await tab.locator('[data-inv="'+id+'"]').click();
    expect([count,await focused()].join(' ')).toBe([count,id].join(' '));
    await tab.keyboard.press('Escape');
    expect([count,await focused()].join(' ')).toBe([count,id].join(' '));
    expect(await tab.locator('.arch-inv-pill.is-active').count()).toBe(0);
    expect(tab.errors).toEqual([]);
    await tab.context().close();
   }
  }finally{await browser.close();}
 },60_000);
});

/** A box in the planned stage, a zone whose only boxes are one in that stage and one in an evidence state, and a rule, a feedback item and a walkthrough step for each. */
const filtered:Visual={id:'filtered',kind:'flow',form:'architecture',title:'Filtered',question:'Where does an order go?',
 evidenceStates:[{id:'guess',label:'Guessed',mark:'Guess'}],
 groups:[{id:'front',label:'Front',role:'zone',tier:1},{id:'back',label:'Back',role:'zone',tier:2}],
 nodes:[{id:'web',label:'Web shop',group:'front'},{id:'cart',label:'Cart',group:'front',maturity:'planned'},
  {id:'store',label:'Order store',group:'back',maturity:'planned'},{id:'audit',label:'Audit log',group:'back',evidenceState:'guess'}],
 edges:[{id:'save',from:'web',to:'store',label:'saves order'},{id:'add',from:'web',to:'cart',label:'adds item'}],
 invariants:[{id:'r-web',label:'Web rule',scope:['web']},{id:'r-cart',label:'Cart rule',scope:['cart']},{id:'r-audit',label:'Audit rule',scope:['audit']},
  {id:'r-save',label:'Save rule',scope:['save']},{id:'r-back',label:'Back rule',scope:['back']},{id:'r-two',label:'Mixed rule',scope:['web','cart']}],
 feedback:[{id:'f-cart',kind:'risk',text:'Cart is slow',scope:['cart']}],
 flows:[{id:'order',title:'Order',steps:[{id:'s-cart',title:'Add to cart',caption:'The shop adds an item.',focus:['web','add','cart']}]}]};

describe('hidden scope notice: follow-up to #41',()=>{
 const host=(mode:'standalone'|'inline')=>mode==='standalone'?'#arch-inspector':'#arch-detail-text';
 const filter=async(tab:Page,kind:'maturity'|'evidence',id:string,on:boolean)=>{
  if(!await tab.locator('#arch-maturity').evaluate(el=>(el as HTMLDetailsElement).open))await tab.locator('#arch-maturity > summary').click();
  await tab.locator('[data-'+kind+'-stage="'+id+'"]').setChecked(on);
 };
 const lit=(tab:Page)=>tab.locator('.arch-view.is-active .uxb-node:not(.is-dimmed):not(.is-hidden-maturity)').count();
 const pick=async(tab:Page,what:'rule'|'feedback'|'step',id:string)=>{
  if(what==='rule')await tab.locator('[data-inv="'+id+'"]').click();
  else if(what==='feedback')await tab.locator('[data-feedback-pick="'+id+'"]').first().click();
  else{await tab.locator('[data-flow-pick="order"]').click();await tab.locator('[data-step-pick="'+id+'"]').click();}
 };
 it('says which filter hides what a rule, a feedback item or a step names, and shows it again on one press',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   for(const mode of ['standalone','inline'] as const){
    // a step names Web shop too, which stays drawn and lit, so its note lists only the line and the box that are hidden
    for(const [what,id,left,text] of [['rule','r-cart',0,'Nothing it names is shown. Hidden by the maturity filter (Planned): Cart. Show it'],['feedback','f-cart',0,'Nothing it names is shown. Hidden by the maturity filter (Planned): Cart. Show it'],['step','s-cart',1,'Hidden by the maturity filter (Planned): adds item (Web shop → Cart); Cart. Show them']] as const){
     // the inline page has no rule buttons, so a rule can only be picked on the standalone page
     if(mode==='inline'&&what==='rule')continue;
     // the inline page has no walkthrough buttons either: it opens a step from the address
     const tab=await open(browser,filtered,mode,1440,900,mode==='inline'&&what==='step'?'?flow=order&step='+id:'');
     const note=tab.locator(host(mode)+' .arch-hidden-note');
     await filter(tab,'maturity','planned',false);
     if(mode==='standalone'||what!=='step')await pick(tab,what,id);
     const label=[mode,what].join(' ');
     // what it names is hidden, so every other box is dimmed and the page has to say why
     expect([label,await lit(tab)].join(' ')).toBe([label,left].join(' '));
     expect([label,await note.count()].join(' ')).toBe([label,1].join(' '));
     expect([label,(await note.innerText()).replace(/\s+/g,' ')].join(' ')).toBe([label,text].join(' '));
     await note.locator('[data-reveal-hidden]').click();
     expect([label,await tab.locator('[data-maturity-stage="planned"]').isChecked()].join(' ')).toBe([label,true].join(' '));
     expect([label,await tab.locator('.uxb-node[data-id="cart"]').evaluate(el=>[el.classList.contains('is-hidden-maturity'),el.classList.contains('is-dimmed')])].join(' ')).toBe([label,[false,false]].join(' '));
     expect([label,await tab.locator(host(mode)+' .arch-hidden-note').count()].join(' ')).toBe([label,0].join(' '));
     // the button is gone with the rebuilt details, so the focus is in them, not on the page
     expect([label,await tab.evaluate(sel=>document.querySelector(sel)!.contains(document.activeElement),host(mode))].join(' ')).toBe([label,true].join(' '));
     expect(tab.errors).toEqual([]);
     await tab.context().close();
    }
   }
  }finally{await browser.close();}
 },120_000);
 it('names the evidence filter, and both filters when two hide a zone, and turns both off',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await open(browser,filtered,'standalone',1440,900);
   const note=tab.locator('#arch-inspector .arch-hidden-note');
   await filter(tab,'evidence','guess',false);
   await tab.locator('[data-inv="r-audit"]').click();
   expect((await note.innerText()).replace(/\s+/g,' ')).toBe('Nothing it names is shown. Hidden by the evidence filter (Guessed): Audit log. Show it');
   // a zone is hidden when all its boxes are: here one is in the planned stage and the other has the evidence state
   await tab.locator('[data-inv="r-back"]').click();
   expect(await note.count()).toBe(0);
   await filter(tab,'maturity','planned',false);
   expect(await tab.locator('.uxb-group[data-id="back"]').evaluate(el=>el.classList.contains('is-collapsed'))).toBe(true);
   expect((await note.innerText()).replace(/\s+/g,' ')).toBe('Nothing it names is shown. Hidden by the maturity filter (Planned) and the evidence filter (Guessed): Back. Show it');
   await note.locator('[data-reveal-hidden]').click();
   expect(await tab.locator('[data-maturity-stage="planned"]').isChecked()).toBe(true);
   expect(await tab.locator('[data-evidence-stage="guess"]').isChecked()).toBe(true);
   expect(await tab.locator('.uxb-group[data-id="back"]').evaluate(el=>[el.classList.contains('is-collapsed'),el.classList.contains('is-dimmed')])).toEqual([false,false]);
   expect(await tab.evaluate(()=>document.getElementById('arch-inspector')!.contains(document.activeElement))).toBe(true);
   expect(new URL(tab.url()).searchParams.get('hide-evidence')).toBeNull();
   expect(tab.errors).toEqual([]);
  }finally{await browser.close();}
 },60_000);
 it('names a line that a hidden box takes with it, and only what the picked item names',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await open(browser,filtered,'standalone',1440,900);
   const note=tab.locator('#arch-inspector .arch-hidden-note');
   await filter(tab,'maturity','planned',false);
   await tab.locator('[data-inv="r-save"]').click();
   expect((await note.innerText()).replace(/\s+/g,' ')).toBe('Nothing it names is shown. Hidden by the maturity filter (Planned): saves order (Web shop → Order store). Show it');
   // one thing it names is drawn and one is not: the drawn one stays lit, and the note names only the other
   await tab.locator('[data-inv="r-two"]').click();
   expect(await lit(tab)).toBe(1);
   expect((await note.innerText()).replace(/\s+/g,' ')).toBe('Hidden by the maturity filter (Planned): Cart. Show it');
   // nothing hidden is named: no note
   await tab.locator('[data-inv="r-web"]').click();
   expect(await note.count()).toBe(0);
   // the filter was already off when the page opened from a shared link
   const linked=await open(browser,filtered,'standalone',1440,900,'?planned=0');
   await linked.locator('[data-inv="r-cart"]').click();
   expect(await linked.locator('#arch-inspector .arch-hidden-note').count()).toBe(1);
   await linked.locator('[data-reveal-hidden]').click();
   expect(new URL(linked.url()).searchParams.get('planned')).not.toBe('0');
   expect(tab.errors).toEqual([]);expect(linked.errors).toEqual([]);
  }finally{await browser.close();}
 },60_000);
});
