// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect, test} from 'bun:test';
import {createVisualDocument, editVisual, inspectVisual, readVisualDocument, writeVisualDocument, type Visual, type VisualVersion} from '../../src/extensions/visual';

const versions = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.7.0', '1.8.0'] as const satisfies readonly VisualVersion[];
const visual: Visual = {id: 'numbers', kind: 'flow', form: 'network', question: 'What calls what?', nodes: [{id: 'n', label: 'Node'}]};
const refused = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, Number.MAX_VALUE, 2 ** 53, -(2 ** 53), 1.5e300];
const admitted = [0, -1.5, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, Number.MIN_VALUE];
const label = (value: number) => Object.is(value, -0) ? '-0' : String(value);

test('a document number outside the safe finite profile is a located NUMBER refusal for every vocabulary', () => {
  for (const version of versions) {
    for (const value of refused) {
      const document = createVisualDocument(visual, 'test:numbers', version) as any;
      document.extensions['umf.visual'].extra = [1, {value}];
      const inspection = inspectVisual(document);
      expect(inspection.valid, version + ' ' + label(value)).toBe(false);
      expect(inspection.diagnostics, version + ' ' + label(value)).toEqual([{
        code: 'NUMBER', path: '/extensions/umf.visual/extra/1/value',
        message: 'Number outside the core interoperable numeric profile', severity: 'error',
      }]);
    }
  }
});

test('safe integers and finite fractions are not refused as numbers', () => {
  for (const version of ['1.0.0', '1.8.0'] as const) {
    for (const value of admitted) {
      const document = createVisualDocument(visual, 'test:numbers', version) as any;
      document.extensions['umf.visual'].extra = value;
      expect(inspectVisual(document).diagnostics.map(item => item.code), version + ' ' + label(value)).not.toContain('NUMBER');
    }
  }
});

test('create, read, write and edit refuse the same numbers', () => {
  expect(() => createVisualDocument({...visual, nodes: [{id: 'n', label: 'Node', extra: Number.NaN} as never]})).toThrow('NUMBER');
  expect(() => readVisualDocument(writeVisualDocument(createVisualDocument(visual), 'json').replace('"label": "Node"', '"label": "Node", "extra": -0'), 'json')).toThrow();
  const document = createVisualDocument(visual) as any;
  document.extensions['umf.visual'].extra = Number.POSITIVE_INFINITY;
  expect(() => writeVisualDocument(document, 'json')).toThrow('NUMBER');
  expect(() => editVisual(createVisualDocument(visual), current => ({...current, extra: Number.NaN}) as never)).toThrow('NUMBER');
});
