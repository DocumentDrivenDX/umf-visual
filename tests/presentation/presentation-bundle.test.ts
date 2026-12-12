// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'umf-presentation-bundle-'));
const built=await Bun.build({entrypoints:['src/presentation/index.ts'],outdir:directory,naming:'presentation.js',target:'browser',format:'esm',external:['@umf/core']});
if(!built.success)throw new Error(built.logs.join('\n'));
const bundle=join(directory,'presentation.js');

test('a fresh checkout can build the presentation bundle, and that bundle imports @umf/core',async()=>{
 const source=await Bun.file(bundle).text();
 expect(source.length).toBeGreaterThan(0);
 expect(source).toContain('@umf/core');
});
