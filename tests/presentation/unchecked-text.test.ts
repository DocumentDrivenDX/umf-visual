// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {createVisualDocument,type Visual} from '../../src/extensions/visual';
import {compilePresentation,renderArchitectureHtml,renderArchitectureSvg} from '../../src/presentation';

const hostile='"><script>alert(1)</script>&';

test('the checked entry refuses a document outside the vocabulary',()=>{
 const network=createVisualDocument({id:'hostile-network',kind:'flow',form:'network',question:'What is drawn?',nodes:[{id:'n',label:hostile}]},'test:hostile-network','1.4.0');
 (network.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 expect(compilePresentation(network,{backend:'graphviz'}).ok).toBe(false);
 expect(compilePresentation(network,{backend:'mermaid'}).ok).toBe(false);
 const architecture=createVisualDocument({id:'hostile-arch',kind:'flow',form:'architecture',question:hostile,nodes:[{id:'n',label:hostile,group:'g'}],groups:[{id:'g',label:'Zone',role:'zone',tier:1}]},'test:hostile-arch','1.5.0');
 (architecture.extensions!['umf.visual'] as Visual & {notInVocabulary?:unknown}).notInVocabulary={payload:true};
 expect(renderArchitectureSvg(architecture).ok).toBe(false);
 expect(renderArchitectureHtml(architecture).ok).toBe(false);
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
