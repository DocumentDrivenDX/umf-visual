// SPDX-License-Identifier: MIT OR Apache-2.0
// Regressions on the architecture page: the default mark a walkthrough step shows for its moment (CONTRACT-083), and the escaped filter label in the hidden scope notice (CONTRACT-089).
import {describe,expect,it} from 'bun:test';
import {chromium,type Browser,type Page} from 'playwright';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {renderArchitectureHtml} from '../../src/presentation';

/** A page in a fresh window; `tab.errors` lists what the page threw or logged as an error. */
async function open(browser:Browser,visual:Visual,mode:'standalone'|'inline',width:number,height:number,query=''){
 const page=renderArchitectureHtml(createVisualDocument(visual,'test:step-marks','1.8.0'),{mode});
 expect(page.ok).toBe(true);if(!page.ok)throw new Error(JSON.stringify(page.diagnostics));
 const tab=await (await browser.newContext({viewport:{width,height}})).newPage() as Page&{errors:string[]};
 tab.errors=[];
 tab.on('pageerror',e=>tab.errors.push(String(e)));
 tab.on('console',m=>{if(m.type()==='error')tab.errors.push(m.text());});
 await tab.route('https://arch.test/**',route=>route.fulfill({contentType:'text/html',body:page.html}));
 await tab.goto('https://arch.test/page.html'+query);
 return tab;
}

/** A flow with one numbered step and steps for each moment, one of them naming its own tag. */
const walked:Visual={id:'walked',kind:'flow',form:'architecture',title:'Walked',question:'What runs when?',
 groups:[{id:'front',label:'Front',role:'zone',tier:1},{id:'back',label:'Back',role:'zone',tier:2}],
 nodes:[{id:'web',label:'Web shop',group:'front'},{id:'store',label:'Order store',group:'back'}],
 edges:[{id:'save',from:'web',to:'store',label:'saves order'}],
 flows:[{id:'order',title:'Order',steps:[
  {id:'s-plain',title:'Sign up',focus:['web']},
  {id:'s-optional',title:'Invite colleagues',caption:'Only in some runs.',focus:['web'],when:'optional'},
  {id:'s-background',title:'Rebuild the index',focus:['store'],when:'background'},
  {id:'s-onfailure',title:'Retry the save',focus:['save'],when:'on-failure'},
  {id:'s-scheduled',title:'Run the sweep',focus:['store'],when:'scheduled',tag:'Nightly'}]}]};

/** The step cards show the default mark for each moment and draw an authored tag in upper case, and the inspector badge says the same. */
const MARKS:[string,string][]=[['s-plain','1'],['s-optional','IF NEEDED'],['s-background','IN THE BACKGROUND'],['s-onfailure','ON FAILURE'],['s-scheduled','NIGHTLY']];

describe('architecture page: step marks',()=>{
 it('marks a step outside the numbering with the default mark of its moment, unless it names a tag',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   for(const mode of ['standalone','inline'] as const){
    // the inline page has no walkthrough buttons either: it opens a step from the address
    const tab=await open(browser,walked,mode,1440,900,mode==='inline'?'?flow=order&step=s-optional':'');
    if(mode==='standalone'){
     await tab.locator('[data-flow-pick="order"]').click();
     for(const [id,mark] of MARKS){
      expect([mode,id,await tab.locator('.arch-step[data-step-pick="'+id+'"] .arch-step-num').innerText()].join(' ')).toBe([mode,id,mark].join(' '));
     }
     // the step card and the badge never show the moment itself as the mark
     expect(await tab.locator('#arch-flows').innerText()).not.toContain('OPTIONAL');
     for(const [id,mark] of MARKS){
      await tab.locator('[data-step-pick="'+id+'"]').click();
      const badge=await tab.locator('#arch-inspector .arch-insp-head .arch-badge').innerText();
      expect([mode,id,badge].join(' ')).toBe([mode,id,'Order · '+(id==='s-plain'?'Step '+mark:mark)].join(' '));
    }
    }else{
     expect(await tab.locator('#arch-detail-text .arch-badge').innerText()).toBe('Order · IF NEEDED');
    }
    expect(tab.errors).toEqual([]);
    await tab.context().close();
   }
  }finally{await browser.close();}
 },60_000);
});

/** An evidence state whose visible label holds markup of its own. */
const labelled:Visual={id:'labelled',kind:'flow',form:'architecture',title:'Labelled',question:'What is known?',
 evidenceStates:[{id:'guess',label:'Inferred <em>from code</em>',mark:'I'}],
 groups:[{id:'front',label:'Front',role:'zone',tier:1}],
 nodes:[{id:'web',label:'Web shop',group:'front'},{id:'audit',label:'Audit log',group:'front',evidenceState:'guess'}],
 edges:[{id:'save',from:'web',to:'audit',label:'writes to'}],
 invariants:[{id:'r-audit',label:'Audit rule',scope:['audit']}]};

describe('architecture page: filter labels',()=>{
 it('shows an evidence state label with markup in the hidden scope notice as text, not as part of the page',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
   const tab=await open(browser,labelled,'standalone',1440,900);
   await tab.locator('#arch-maturity > summary').click();
   await tab.locator('[data-evidence-stage="guess"]').setChecked(false);
   await tab.locator('[data-inv="r-audit"]').click();
   const note=tab.locator('#arch-inspector .arch-hidden-note');
   expect((await note.innerText()).replace(/\s+/g,' ')).toBe('Nothing it names is shown. Hidden by the evidence filter (Inferred <em>from code</em>): Audit log. Show it');
   // the label stays text: it adds no element to the notice
   expect(await note.locator('em').count()).toBe(0);
   expect(tab.errors).toEqual([]);
   await tab.context().close();
  }finally{await browser.close();}
 },60_000);
});