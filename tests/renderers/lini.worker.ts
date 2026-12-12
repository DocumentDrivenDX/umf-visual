// SPDX-License-Identifier: MIT OR Apache-2.0
// `@umf/core` 0.10 initializes WASM with a top-level await. A module worker
// delivers queued messages during that await, so listen before importing it.
const cspViolations:string[]=[];
const queued:MessageEvent[]=[];
let deliver:((event:MessageEvent)=>void)|undefined;
self.addEventListener('securitypolicyviolation',event=>{
 cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
});
self.addEventListener('message',event=>{
 if(deliver)void deliver(event);else queued.push(event);
});
const {createVisualDocument}=await import('../../src/index.js');
const {renderLiniPresentation}=await import('../../src/renderers/lini.js');
deliver=async()=>{
 const document=createVisualDocument({
  id:'worker-render',kind:'flow',form:'network',question:'Can a Dedicated Worker render a native visual?',
  nodes:[{id:'producer',label:'Producer'},{id:'consumer',label:'Consumer'}],
  edges:[{id:'writes',from:'producer',to:'consumer',label:'writes'}],
 });
 const result=await renderLiniPresentation(document);
 self.postMessage({result,domParserAvailable:typeof DOMParser!=='undefined',cspViolations});
};
for(const event of queued.splice(0))void deliver(event);
export {};
