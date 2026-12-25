// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect, test} from 'bun:test';
import {attachMiroCapture, createMiroDocument, readMiroDocument, writeMiroDocument, type MiroCapture} from '../../src/adapters/miro/index.js';

const capture = (x: number): MiroCapture => ({boardId: 'source', coverage: 'api-visible-items', sdkMode: 'experimental-shapes', items: [
  {id: 'one', type: 'stencil', data: {id: 'one', type: 'stencil', x, y: 3}, metadata: null},
]});
const unsafe = [-0, 2 ** 53, -(2 ** 53), Number.MAX_VALUE];
const message = 'Number outside the core interoperable numeric profile';
const itemPath = '/extensions/umf.visual.miro/capture/items/0/data/x';
const label = (value: number) => Object.is(value, -0) ? '-0' : String(value);
const refusal = (run: () => unknown) => {
  try { run(); } catch (error) { return error as {code?: string; path?: string; message: string}; }
  throw new Error('Expected a refusal');
};

// CONTRACT-083
for (const value of unsafe) {
  test(`Miro native documents refuse ${label(value)} with NUMBER at its path`, () => {
    for (const run of [() => createMiroDocument(capture(value)), () => attachMiroCapture(createMiroDocument(capture(1)), capture(value))]) {
      expect(refusal(run)).toMatchObject({code: 'NUMBER', path: '/document' + itemPath, message});
    }
    const document = createMiroDocument(capture(1));
    (document.extensions!['umf.visual.miro'] as unknown as {capture: MiroCapture}).capture.items[0]!.data.x = value;
    expect(refusal(() => writeMiroDocument(document))).toMatchObject({code: 'NUMBER', path: '/document' + itemPath, message});
  }, 30_000);
}

test('Miro native document reads refuse -0 and unsafe integers with NUMBER at their path', () => {
  const text = writeMiroDocument(createMiroDocument(capture(1)));
  for (const token of ['-0', '9007199254740993']) {
    const changed = text.replace(/"x": ?1\b/, match => match.replace('1', token));
    expect(changed).not.toBe(text);
    expect(refusal(() => readMiroDocument(changed))).toMatchObject({code: 'NUMBER', path: itemPath});
  }
  expect(readMiroDocument(text.replace(/"x": ?1\b/, match => match.replace('1', '9007199254740991')))).toBeDefined();
}, 30_000);
