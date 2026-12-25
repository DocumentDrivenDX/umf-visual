// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createVisualDocument,getVisual,readVisualDocument} from '../../src/extensions/visual';
import watershed from '../../fixtures/visual/architecture/watershed-monitoring.json';

const visual=getVisual(readVisualDocument(JSON.stringify(watershed),'json'));
const withMark=(mark:string)=>({...visual,evidenceStates:visual.evidenceStates!.map((state,i)=>i===0?{...state,mark}:state)});

// CONTRACT-083: an evidence state's mark is visible text of at most eight characters.
test('an evidence mark of eight characters is accepted and nine is refused',()=>{
 expect(()=>createVisualDocument(withMark('12345678'),'test:mark-8','1.7.0')).not.toThrow();
 expect(()=>createVisualDocument(withMark('123456789'),'test:mark-9','1.7.0')).toThrow('/evidenceStates/0/mark');
});

test('an empty or blank evidence mark is refused',()=>{
 expect(()=>createVisualDocument(withMark(''),'test:mark-empty','1.7.0')).toThrow('/evidenceStates/0/mark');
 expect(()=>createVisualDocument(withMark('  '),'test:mark-blank','1.7.0')).toThrow('An evidence state needs a visible mark');
});
