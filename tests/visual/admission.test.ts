// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect, test} from 'bun:test';
import {createVisualDocument, inspectVisual, type VisualVersion} from '../../src/extensions/visual';

const versions = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0'] as const satisfies readonly VisualVersion[];
const visual = {id: 'admission', kind: 'flow' as const, form: 'network' as const, question: 'What calls what?', nodes: [{id: 'n', label: 'Node'}]};

test('inadmissible JavaScript is a located NON_JSON or CYCLE diagnostic for every vocabulary', () => {
  for (const version of versions) {
    const missing = createVisualDocument(visual, 'visual:admission', version);
    (missing.extensions!['umf.visual'] as {extra?: unknown}).extra = undefined;
    expect(inspectVisual(missing).diagnostics, version).toEqual([
      {code: 'NON_JSON', path: '/extensions/umf.visual/extra', message: 'Value is not JSON-compatible', severity: 'error'},
    ]);
    const cyclic = createVisualDocument(visual, 'visual:admission', version);
    const payload = cyclic.extensions!['umf.visual'] as {unexpected?: unknown};
    payload.unexpected = payload;
    expect(inspectVisual(cyclic).diagnostics, version).toEqual([
      {code: 'CYCLE', path: '/extensions/umf.visual/unexpected', message: 'Cyclic value', severity: 'error'},
    ]);
  }
}, 30_000);
