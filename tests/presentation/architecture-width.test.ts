// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import type {Document} from '@umf/core';
import {renderArchitectureSvg} from '../../src/presentation';

const portal=()=>JSON.parse(readFileSync('fixtures/visual/architecture/portal-platform.json','utf8')) as Document;

// CONTRACT-089
test('accepts widths from 640 to 4000 and refuses anything outside or non-finite',()=>{
 for(const width of [640,4000]){expect(renderArchitectureSvg(portal(),{width}).ok).toBe(true);}
 for(const width of [639,4001,Number.NaN,Number.POSITIVE_INFINITY,Number.NEGATIVE_INFINITY]){
  const result=renderArchitectureSvg(portal(),{width});
  expect(result.ok).toBe(false);
  if(!result.ok)expect(result.diagnostics.map(item=>item.code)).toEqual(['PRESENTATION_ARCHITECTURE_WIDTH']);
 }
});
