// SPDX-License-Identifier: MIT OR Apache-2.0
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {expect, test} from 'bun:test';
import {copyJson} from '@umf/core';
import {createVisualDocument, inspectVisual, type VisualVersion} from '../../src/extensions/visual';
import {admissionDiagnostic} from '../../src/extensions/visual/document-check';

const versions = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.7.0', '1.8.0'] as const satisfies readonly VisualVersion[];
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

test('a nesting limit, a value-count limit, and an indexed accessor are located diagnostics', () => {
  const document = (value: unknown) => ({
    umf: '0.10.0',
    id: 'limit',
    vocabularies: {'umf.visual': {version: '1.6.0'}},
    extensions: {'x.y': value},
  });
  let nested: unknown = [];
  for (let index = 0; index < 200; index++) nested = [nested];
  expect(inspectVisual(document(nested) as never).diagnostics).toEqual([
    {code: 'LIMIT', path: '/extensions/x.y' + '/0'.repeat(127), message: 'JSON nesting exceeds the admission limit', severity: 'error'},
  ]);
  expect(inspectVisual(document(new Array(100_001).fill(0)) as never).diagnostics).toEqual([
    {code: 'LIMIT', path: '/extensions/x.y/99992', message: 'JSON value count exceeds the admission limit', severity: 'error'},
  ]);
  let calls = 0;
  const accessor: unknown[] = [];
  Object.defineProperty(accessor, '0', {enumerable: true, get() { calls += 1; return 1; }});
  expect(inspectVisual(document(accessor) as never).diagnostics).toEqual([
    {code: 'NON_JSON', path: '/extensions/x.y/0', message: 'Sparse arrays and indexed accessors are not admitted', severity: 'error'},
  ]);
  expect(calls).toBe(0);
});

test('a getter on a field inspection reads is refused without being called for every vocabulary', () => {
  for (const version of versions) {
    for (const [container, key] of [['vocabularies', 'version'], ['extensions', 'kind']] as const) {
      const document = createVisualDocument(visual, 'visual:admission', version);
      const owner = document[container]!['umf.visual'] as Record<string, unknown>;
      const value = owner[key];
      let calls = 0;
      Object.defineProperty(owner, key, {enumerable: true, get() { calls += 1; return value; }});
      const found = inspectVisual(document);
      expect(found.valid, version).toBe(false);
      expect(found.diagnostics, version).toEqual([
        {code: 'NON_JSON', path: `/${container}/umf.visual/${key}`, message: 'Hidden fields and accessors cannot be serialized faithfully', severity: 'error'},
      ]);
      expect(calls, version).toBe(0);
    }
  }
}, 30_000);

test('an array that is not a plain array is NON_JSON at its path', () => {
  class Boxes extends Array {}
  const boxes = new Boxes();
  boxes.push(1);
  const bare: unknown[] = [];
  Object.setPrototypeOf(bare, null);
  const foreign = vm.runInNewContext('[]') as unknown[];
  foreign.push(1);
  for (const version of ['1.0.0', '1.6.0', '1.7.0', '1.8.0']) {
    for (const value of [boxes, bare, foreign]) {
      const found = inspectVisual({
        umf: '0.10.0',
        id: 'array',
        vocabularies: {'umf.visual': {version}},
        extensions: {'x.y': value},
      } as never);
      expect(found.diagnostics, version).toEqual([
        {code: 'NON_JSON', path: '/extensions/x.y', message: 'Custom object prototype', severity: 'error'},
      ]);
    }
  }
});

/** Wording 0.11.0 used for the wire admission codes that are not themselves diagnostic codes. */
const PREVIOUS_WORDING: Record<string, string> = {
  UNSUPPORTED_VALUE: 'Value is not JSON-compatible',
  UNSUPPORTED_OBJECT: 'Custom object prototype',
  UNSUPPORTED_KEY: 'Symbol keys are not JSON-compatible',
  ACCESSOR_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  NON_ENUMERABLE_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  UNSUPPORTED_ARRAY_PROTOTYPE: 'Custom object prototype',
  SPARSE_OR_EXTENDED_ARRAY: 'Sparse arrays are not JSON values',
  SPARSE_OR_ACCESSOR_ARRAY: 'Sparse arrays and indexed accessors are not admitted',
};

test('every content code from the 0.10.19 admission step has a diagnostic', () => {
  const root = new URL('../../node_modules/@umf/core/', import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {version: string};
  expect(pkg.version).toBe('0.10.24');
  const source = readFileSync(new URL('dist/runtime/node/src/wire.js', root), 'utf8');
  const start = source.indexOf('function objectKeys');
  const end = source.indexOf('export function encodeWire');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const codes = [...new Set([...source.slice(start, end).matchAll(/fail\('([A-Z][A-Z0-9_]*)'/g)].map(match => match[1]!))];
  expect(codes.length).toBeGreaterThan(0);
  let nativeNumber = '';
  try {
    copyJson(Number.NaN);
  } catch (error) {
    nativeNumber = typeof error === 'object' && error && 'code' in error && typeof error.code === 'string' ? error.code : '';
  }
  expect(nativeNumber).toBe('NUMBER');
  for (const code of [...codes, nativeNumber]) {
    const result = admissionDiagnostic({code, message: 'from the engine', path: '/extensions/x.y'});
    expect(result, code).toBeDefined();
    const diagnostic = result!.diagnostics[0];
    if (code === 'RESOURCE_LIMIT') {
      expect(diagnostic).toEqual({code: 'LIMIT', path: '/extensions/x.y', message: 'from the engine', severity: 'error'});
    } else if (code === 'CYCLE' || code === 'NUMBER' || code === 'NON_JSON') {
      expect(diagnostic).toEqual({code, path: '/extensions/x.y', message: 'from the engine', severity: 'error'});
    } else {
      expect(PREVIOUS_WORDING[code], code).toBeString();
      expect(diagnostic).toEqual({code: 'NON_JSON', path: '/extensions/x.y', message: PREVIOUS_WORDING[code], severity: 'error'});
    }
  }
});

test('an engine failure that is not about the value still throws', () => {
  expect(admissionDiagnostic(new Error('engine failed to load'))).toBeUndefined();
  expect(admissionDiagnostic({code: 'ENGINE', message: 'engine failed to load', path: ''})).toBeUndefined();
  expect(() => inspectVisual(null as never)).toThrow();
});
