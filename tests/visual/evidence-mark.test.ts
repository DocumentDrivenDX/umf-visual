// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createVisualDocument,getVisual,inspectVisual,readVisualDocument} from '../../src/extensions/visual';
import watershed from '../../fixtures/visual/architecture/watershed-monitoring.json';

const visual=getVisual(readVisualDocument(JSON.stringify(watershed),'json'));
const versions=['1.7.0','1.8.0'] as const;
const path='/extensions/umf.visual/evidenceStates/0/mark';
const bases=new Map<string,unknown>();
const baseDocument=(version:typeof versions[number])=>{if(!bases.has(version))bases.set(version,createVisualDocument(visual,'test:mark',version));return bases.get(version)};
const inspectMark=(version:typeof versions[number],mark:string)=>{
 const document=structuredClone(baseDocument(version)) as any;
 document.extensions['umf.visual'].evidenceStates[0].mark=mark;
 return inspectVisual(document);
};
const refusal=(code:string)=>expect.arrayContaining([expect.objectContaining({code,path,severity:'error'})]);

// CONTRACT-083
for(const version of versions){
 test(`${version}: an evidence mark of eight code points is accepted and nine is refused`,()=>{
  expect(inspectMark(version,'12345678')).toMatchObject({valid:true});
  expect(inspectMark(version,'\u{1F600}'.repeat(8))).toMatchObject({valid:true});
  expect(inspectMark(version,'123456789').diagnostics).toEqual(refusal('EXTENSION_STRUCTURE'));
  expect(inspectMark(version,'\u{1F600}'.repeat(9)).diagnostics).toEqual(refusal('EXTENSION_STRUCTURE'));
 });

 test(`${version}: an empty or blank evidence mark is refused`,()=>{
  expect(inspectMark(version,'').diagnostics).toEqual(refusal('EXTENSION_STRUCTURE'));
  expect(inspectMark(version,'  ').diagnostics).toEqual(refusal('VISUAL_FORM_RULE'));
 });

 test(`${version}: an evidence mark or label of only invisible characters is refused`,()=>{
  for(const mark of ['\u200B','\u200B\u2060','\uFEFF ','\u00AD']){
   expect(inspectMark(version,mark).diagnostics).toEqual(refusal('VISUAL_FORM_RULE'));
  }
  expect(inspectMark(version,'\u200BOK')).toMatchObject({valid:true});
  const document=structuredClone(baseDocument(version)) as any;
  document.extensions['umf.visual'].evidenceStates[0].label='\u200B';
  expect(inspectVisual(document).diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'VISUAL_FORM_RULE',path:'/extensions/umf.visual/evidenceStates/0/label',severity:'error'})]));
 });
}
