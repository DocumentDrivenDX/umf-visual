// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {checkVisual} from '../../src/check';
import {compilePresentation,renderArchitectureHtml,renderArchitectureSvg} from '../../src/presentation';
import {drawUncheckedArchitectureHtml,drawUncheckedArchitectureSvg,drawUncheckedPresentation} from '../../src/draw';

const hostile='"><script>alert(1)</script>&';
const escaped='&lt;script&gt;alert(1)&lt;/script&gt;&amp;';

test('the checked entry refuses a document outside the vocabulary',()=>{
 const network=createVisualDocument({id:'hostile-network',kind:'flow',form:'network',question:'What is drawn?',nodes:[{id:'n',label:hostile}]},'test:hostile-network','1.4.0');
 (network.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 expect(checkVisual(network).ok).toBe(false);
 expect(compilePresentation(network,{backend:'graphviz'}).ok).toBe(false);
 expect(compilePresentation(network,{backend:'mermaid'}).ok).toBe(false);
 const architecture=createVisualDocument({id:'hostile-arch',kind:'flow',form:'architecture',question:hostile,nodes:[{id:'n',label:hostile,group:'g'}],groups:[{id:'g',label:'Zone',role:'zone',tier:1}]},'test:hostile-arch','1.5.0');
 (architecture.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 expect(checkVisual(architecture).ok).toBe(false);
 expect(renderArchitectureSvg(architecture).ok).toBe(false);
 expect(renderArchitectureHtml(architecture).ok).toBe(false);
});

test('drawing without the full check still escapes hostile text',()=>{
 const network=createVisualDocument({id:'hostile-network',kind:'flow',form:'network',question:'What is drawn?',nodes:[{id:'n',label:hostile}]},'test:hostile-network','1.4.0');
 (network.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 const graphviz=drawUncheckedPresentation(network,{backend:'graphviz'});
 const mermaid=drawUncheckedPresentation(network,{backend:'mermaid'});
 expect(graphviz.ok).toBe(true);expect(mermaid.ok).toBe(true);
 if(!graphviz.ok||!mermaid.ok)return;
 expect(graphviz.source).toContain('\\"><script>alert(1)</script>&"');
 expect(graphviz.source).not.toMatch(/label=\s*<script/u);
 expect(mermaid.source).toContain('#34;#62;#60;script#62;alert#40;1#41;#60;/script#62;#38;');
 expect(mermaid.source).not.toContain('<script');

 const architecture=createVisualDocument({id:'hostile-arch',kind:'flow',form:'architecture',question:hostile,nodes:[{id:'n',label:hostile,group:'g'}],groups:[{id:'g',label:'Zone',role:'zone',tier:1}]},'test:hostile-arch','1.5.0');
 (architecture.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 const svg=drawUncheckedArchitectureSvg(architecture);
 const html=drawUncheckedArchitectureHtml(architecture);
 expect(svg.ok).toBe(true);expect(html.ok).toBe(true);
 if(!svg.ok||!html.ok)return;
 expect(svg.svg).toContain(escaped);
 expect(svg.svg).not.toContain('<script');
 expect(html.html).toContain(escaped);
 expect(html.html).not.toContain('<script>alert(1)</script>');
 expect(html.html).toContain('\\u003c');
});

test('a vocabulary-valid label is escaped by the checked compiler',()=>{
 const network=createVisualDocument({id:'hostile-valid',kind:'flow',form:'network',question:'What is drawn?',nodes:[{id:'n',label:hostile}]},'test:hostile-valid','1.4.0');
 const graphviz=compilePresentation(network,{backend:'graphviz'});
 const mermaid=compilePresentation(network,{backend:'mermaid'});
 expect(graphviz.ok).toBe(true);expect(mermaid.ok).toBe(true);
 if(!graphviz.ok||!mermaid.ok)return;
 expect(graphviz.source).toContain('\\"><script>alert(1)</script>&"');
 expect(graphviz.source).not.toMatch(/label=\s*<script/u);
 expect(mermaid.source).toContain('#34;#62;#60;script#62;alert#40;1#41;#60;/script#62;#38;');
 expect(mermaid.source).not.toContain('<script');
});
