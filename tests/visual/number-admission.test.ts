// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect, test} from 'bun:test';
import {createVisualDocument, editVisual, getVisual, inspectVisual, readVisualDocument, upgradeVisualDocument, writeVisualDocument, type Visual, type VisualVersion} from '../../src/extensions/visual';
import {exportVisual} from '../../src/interchange';
import {compileFullRecords} from '../../src/interchange/full/records';

const versions = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.7.0', '1.8.0'] as const satisfies readonly VisualVersion[];
const visual: Visual = {id: 'numbers', kind: 'flow', form: 'network', question: 'What calls what?', nodes: [{id: 'n', label: 'Node'}]};
const refused = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, Number.MAX_VALUE, 2 ** 53, -(2 ** 53), 1.5e300];
const admitted = [0, -1.5, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, Number.MIN_VALUE];
const message = 'Number outside the core interoperable numeric profile';
const label = (value: number) => Object.is(value, -0) ? '-0' : String(value);
const documents = new Map(versions.map(version => [version, createVisualDocument(visual, 'test:numbers', version)]));
const carrying = (version: VisualVersion, value: number) => {
  const document = structuredClone(documents.get(version)) as any;
  document.extensions['umf.visual'].extra = [1, {value}];
  return document;
};
const numberError = (path: string) => expect.objectContaining({code: 'NUMBER', path});

test('inspectVisual refuses a number outside the safe finite profile with a located NUMBER for every vocabulary', () => {
  for (const version of versions) {
    for (const value of refused) {
      expect(inspectVisual(carrying(version, value)).diagnostics, version + ' ' + label(value)).toEqual([
        {code: 'NUMBER', path: '/extensions/umf.visual/extra/1/value', message, severity: 'error'},
      ]);
    }
  }
});

test('safe integers and finite fractions are not refused as numbers', () => {
  for (const value of admitted) {
    const document = createVisualDocument(visual, 'test:numbers', '1.8.0') as any;
    document.extensions['umf.visual'].extra = value;
    expect(inspectVisual(document).diagnostics.map(item => item.code), label(value)).not.toContain('NUMBER');
  }
});

test('public visual operations throw NUMBER at the offending value', () => {
  for (const value of [Number.NaN, -0, 2 ** 53]) {
    expect(() => createVisualDocument({...visual, extra: value} as never)).toThrow(numberError('/extra'));
    expect(() => getVisual(carrying('1.1.0', value))).toThrow(numberError('/extra/1/value'));
    expect(() => upgradeVisualDocument(carrying('1.1.0', value), '1.2.0')).toThrow(numberError('/extensions/umf.visual/extra/1/value'));
    expect(() => editVisual(carrying('1.1.0', value), current => current)).toThrow(numberError('/document/extensions/umf.visual/extra/1/value'));
    expect(() => editVisual(createVisualDocument(visual), current => ({...current, extra: value}) as never)).toThrow(numberError('/extra'));
    expect(() => writeVisualDocument(carrying('1.1.0', value), 'json')).toThrow('NUMBER');
  }
});

test('reading JSON or YAML text with a number outside the profile throws NUMBER', () => {
  const json = writeVisualDocument(createVisualDocument(visual), 'json');
  const yaml = writeVisualDocument(createVisualDocument(visual), 'yaml');
  for (const token of ['-0', '1e400', '9007199254740992']) {
    const text = json.replace('"label": "Node"', '"label": "Node", "extra": ' + token);
    expect(text, token).toContain('"extra"');
    expect(() => readVisualDocument(text, 'json'), token).toThrow(numberError('/extensions/umf.visual/nodes/0/extra'));
  }
  const nan = yaml.replace('"label": "Node"\n', '"label": "Node"\n        "extra": .nan\n');
  expect(nan).toContain('.nan');
  expect(() => readVisualDocument(nan, 'yaml')).toThrow(expect.objectContaining({code: 'NUMBER'}));
});

test('interchange refuses the same numbers before it copies caller input', () => {
  for (const value of [Number.NaN, -0, 2 ** 53]) {
    const result = exportVisual(carrying('1.1.0', value), {format: 'mermaid', mode: 'allow-reported-loss'});
    expect(result.ok, label(value)).toBe(false);
    expect(result.diagnostics.map(item => item.code), label(value)).toContain('INTERCHANGE_INPUT');
    expect(() => compileFullRecords({x: value}), label(value)).toThrow(numberError('/x'));
  }
});
