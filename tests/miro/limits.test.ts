// SPDX-License-Identifier: MIT OR Apache-2.0
import {test, expect} from 'bun:test';
import {createVisualDocument} from '../../src/index.js';
import {captureMiroBoard, exportMiroVisual, importMiroVisual, reconcileMiroVisual, readMiroBundle,
  validateMiroBundle, MiroAdapterError, type MiroBundle} from '../../src/adapters/miro/index.js';
import {TestBoard, TestItem} from './fake-board.js';

const flow = (nodeCount: number) => createVisualDocument({id: 'limits', kind: 'flow', form: 'network', question: 'What is wired?',
  nodes: Array.from({length: nodeCount}, (_, i) => ({id: 'n' + i, label: 'Node ' + i}))});

async function code(run: () => unknown): Promise<string | undefined> {
  try {await run();} catch (error) {
    expect(error).toBeInstanceOf(MiroAdapterError);
    return (error as MiroAdapterError).code;
  }
  return undefined;
}

const filler = (count: number) => Array.from({length: count}, (_, i) => new TestItem('f' + i, 'sticky_note', {x: i}));

test('VISUAL_INVALID: 16 or 0 nodes are refused before any board access; 15 export', async () => {
  const board = new TestBoard();
  const oversized = flow(15);
  (oversized.extensions!['umf.visual'] as any).nodes.push({id: 'n15', label: 'Node 15'});
  const empty = flow(1);
  (empty.extensions!['umf.visual'] as any).nodes = [];
  expect(await code(() => exportMiroVisual(board, oversized, {exportId: 'big'}))).toBe('VISUAL_INVALID');
  expect(await code(() => exportMiroVisual(board, empty, {exportId: 'none'}))).toBe('VISUAL_INVALID');
  expect(board.calls).toBe(0); expect(board.reads).toBe(0);
  const bundle = await exportMiroVisual(board, flow(15), {exportId: 'fifteen'});
  expect(bundle.state).toBe('complete'); expect(board.calls).toBe(16);
});

test('SUBSET: groups are refused before any board access', async () => {
  const board = new TestBoard();
  const grouped = flow(2);
  (grouped.extensions!['umf.visual'] as any).groups = [{id: 'g', label: 'Zone', role: 'zone'}];
  expect(await code(() => exportMiroVisual(board, grouped, {exportId: 'grouped', mode: 'report'}))).toBe('SUBSET');
  expect(board.calls).toBe(0); expect(board.reads).toBe(0);
});

test('SUBSET: a mapped item whose native type changed is refused on import', async () => {
  const board = new TestBoard(), source = flow(2);
  const bundle = await exportMiroVisual(board, source, {exportId: 'type'});
  board.items[0]!.type = 'text';
  const writes = board.calls;
  expect(await code(() => importMiroVisual(board, bundle, source))).toBe('SUBSET');
  expect(board.calls).toBe(writes);
});

test('EXPORT_ID: 1-128 characters, refused before any board access', async () => {
  const board = new TestBoard();
  for (const exportId of ['', 'x'.repeat(129)]) {
    expect(await code(() => exportMiroVisual(board, flow(1), {exportId}))).toBe('EXPORT_ID');
  }
  expect(await code(() => exportMiroVisual(board, flow(1), {exportId: 5 as unknown as string}))).toBe('EXPORT_ID');
  expect(board.calls).toBe(0); expect(board.reads).toBe(0);
  expect((await exportMiroVisual(board, flow(1), {exportId: 'x'})).exportId).toBe('x');
  expect((await exportMiroVisual(board, flow(1), {exportId: 'y'.repeat(128)})).exportId).toHaveLength(128);
});

test('LIMIT: capture accepts 10000 items and refuses 10001', async () => {
  const board = new TestBoard();
  board.items = filler(10000);
  expect((await captureMiroBoard(board)).items).toHaveLength(10000);
  board.items = filler(10001);
  expect(await code(() => captureMiroBoard(board))).toBe('LIMIT');
});

test('LIMIT: export refuses when board items plus new items exceed 10000, before writes', async () => {
  const board = new TestBoard();
  board.items = filler(9999);
  expect(await code(() => exportMiroVisual(board, flow(1), {exportId: 'over'}))).toBe('LIMIT');
  expect(board.calls).toBe(0);
  board.items = filler(9998);
  expect((await exportMiroVisual(board, flow(1), {exportId: 'exact'})).state).toBe('complete');
  expect(board.items).toHaveLength(10000);
});

test('LIMIT: companion text over 16 million characters is refused before parsing', () => {
  expect(() => readMiroBundle(' '.repeat(16_000_001))).toThrow(expect.objectContaining({code: 'LIMIT'}));
  expect(() => readMiroBundle(' '.repeat(16_000_000))).toThrow(expect.objectContaining({code: 'BUNDLE'}));
});

test('LIMIT: a companion baseline over 10000 items is refused', async () => {
  const board = new TestBoard(), source = flow(1);
  const bundle = await exportMiroVisual(board, source, {exportId: 'lim'});
  const bloated: MiroBundle = {...bundle, baseline: Array.from({length: 10001}, () => bundle.baseline[0]!)};
  expect(await code(() => validateMiroBundle(bloated))).toBe('LIMIT');
});

test('JSON: depth below 128 is accepted and 128 is refused', async () => {
  const board = new TestBoard();
  const bundle = await exportMiroVisual(board, flow(1), {exportId: 'deep'});
  const nested = (levels: number) => {let v: unknown = []; for (let i = 1; i < levels; i++) v = [v]; return v;};
  expect(() => validateMiroBundle({...bundle, extra: nested(127)} as MiroBundle)).not.toThrow();
  expect(await code(() => validateMiroBundle({...bundle, extra: nested(128)} as MiroBundle))).toBe('JSON');
  expect(await code(() => importMiroVisual(board, {...bundle, extra: nested(128)} as MiroBundle, flow(1)))).toBe('JSON');
  expect(board.reads).toBe(1);
});

test('BUNDLE: malformed companions are rejected without touching the board', async () => {
  const board = new TestBoard(), source = flow(2);
  const bundle = await exportMiroVisual(board, source, {exportId: 'ok'});
  const reads = board.reads, writes = board.calls;
  expect(await code(() => readMiroBundle('{not json'))).toBe('BUNDLE');
  const broken: Record<string, MiroBundle> = {
    profile: {...bundle, profile: 'other'} as unknown as MiroBundle,
    exportId: {...bundle, exportId: 'x'.repeat(129)},
    state: {...bundle, state: 'done'} as unknown as MiroBundle,
    losses: {...bundle, losses: [{path: '/x', code: 'RETAINED_ONLY', message: 'm'}]},
    baseline: {...bundle, baseline: 'none'} as unknown as MiroBundle,
  };
  for (const [name, input] of Object.entries(broken)) {
    expect([name, await code(() => importMiroVisual(board, input, source))]).toEqual([name, 'BUNDLE']);
  }
  expect(board.reads).toBe(reads); expect(board.calls).toBe(writes);
});

test('CAPTURE: invalid captures are rejected', async () => {
  const board = new TestBoard(), source = flow(1);
  const bundle = await exportMiroVisual(board, source, {exportId: 'cap'});
  board.items.push(new TestItem(board.items[0]!.id, 'shape', {}));
  expect(await code(() => captureMiroBoard(board))).toBe('CAPTURE');
  board.items.pop();
  const capture = await captureMiroBoard(board);
  for (const bad of [{...capture, coverage: 'everything'}, {...capture, boardId: ''}, {...capture, items: 'none'}]) {
    expect(await code(() => reconcileMiroVisual(bundle, source, bad as never))).toBe('CAPTURE');
  }
  const dup = {...capture, items: [capture.items[0]!, capture.items[0]!]};
  expect(await code(() => reconcileMiroVisual(bundle, source, dup))).toBe('CAPTURE');
  const noMetadata = {...capture, items: [(({metadata, ...rest}) => rest)(capture.items[0]!)]};
  expect(await code(() => reconcileMiroVisual(bundle, source, noMetadata as never))).toBe('CAPTURE');
});

test('INCOMPLETE: an interrupted receipt is refused on import without board writes', async () => {
  const board = new TestBoard(), source = flow(2);
  board.failAt = 2;
  const receipt = await exportMiroVisual(board, source, {exportId: 'cut'}).catch(error => (error as MiroAdapterError).receipt!);
  expect(receipt.state).toBe('interrupted');
  const writes = board.calls;
  expect(await code(() => importMiroVisual(board, receipt, source))).toBe('INCOMPLETE');
  expect(await code(() => reconcileMiroVisual(receipt, source, {boardId: board.id, coverage: 'api-visible-items', items: []}))).toBe('INCOMPLETE');
  expect(board.calls).toBe(writes);
  const writing: MiroBundle = {...receipt, state: 'writing'};
  expect(await code(() => importMiroVisual(board, writing, source))).toBe('INCOMPLETE');
});
