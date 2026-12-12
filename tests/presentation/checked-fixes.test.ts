// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {createVisualDocument} from '../../src/extensions/visual';
import {renderArchitectureSvg} from '../../src/presentation';

test('a provider id constructor draws, and the tier attribute is escaped where it is written',()=>{
 const source=readFileSync('src/presentation/architecture-svg.ts','utf8');
 expect(source).toContain('data-tier="${esc(String(z.tier))}"');
 const doc=createVisualDocument({id:'ctor',kind:'flow',form:'architecture',question:'What runs?',groups:[{id:'g',label:'Zone',role:'zone',tier:1}],nodes:[{id:'n',label:'Service',group:'g',provider:'constructor'}]},'test:ctor','1.6.0');
 const drawn=renderArchitectureSvg(doc);
 expect(drawn.ok).toBe(true);if(!drawn.ok)return;
 expect(drawn.svg).toContain('Constructor');
 expect(drawn.svg).toContain('data-tier="1"');
});
