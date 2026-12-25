import {expect, test} from 'bun:test';
import {createVisualDocument} from '../../src';
import {exportExcalidraw, importExcalidraw} from '../../src/adapters/excalidraw';

type Spec = {nodes?: number; edges?: number; label?: string; title?: string; question?: string; edgeLabel?: string};

function network({nodes = 2, edges = 1, label = 'Client', title, question = 'Where does it go?', edgeLabel}: Spec = {}) {
  return createVisualDocument({
    id: 'limits', kind: 'flow', form: 'network', question, ...(title === undefined ? {} : {title}),
    nodes: Array.from({length: nodes}, (_, index) => ({id: 'n' + index, label: index === 0 ? label : 'Node ' + index})),
    edges: Array.from({length: edges}, (_, index) => ({id: 'e' + index, from: 'n' + (index % nodes), to: 'n' + ((index + 1) % nodes),
      ...(index === 0 && edgeLabel !== undefined ? {label: edgeLabel} : {})})),
  }, undefined, '1.1.0');
}

const refused = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toMatchObject({code});

// CONTRACT-090
test('accepts 64 nodes and 256 edges and refuses one more of either', async () => {
  await exportExcalidraw(network({nodes: 64, edges: 256}));
  await refused(exportExcalidraw(network({nodes: 65, edges: 1})), 'SUBSET');
  await refused(exportExcalidraw(network({nodes: 64, edges: 257})), 'SUBSET');
});

test('refuses a network with no nodes as an invalid visual', async () => {
  const document = network() as any;
  document.extensions['umf.visual'].nodes = [];
  document.extensions['umf.visual'].edges = [];
  await refused(exportExcalidraw(document), 'VISUAL_INVALID');
});

// CONTRACT-090
test('limits mapped text to 1024 nonblank code units without CR or TAB', async () => {
  await exportExcalidraw(network({label: 'x'.repeat(1024)}));
  await refused(exportExcalidraw(network({label: 'x'.repeat(1025)})), 'SUBSET');
  await refused(exportExcalidraw(network({title: 'y'.repeat(1025)})), 'SUBSET');
  await exportExcalidraw(network({question: 'q'.repeat(1024), edgeLabel: 'l'.repeat(1024)}));
  await refused(exportExcalidraw(network({question: 'q'.repeat(1025)})), 'SUBSET');
  await refused(exportExcalidraw(network({edgeLabel: 'l'.repeat(1025)})), 'SUBSET');
  await exportExcalidraw(network({label: '\u{1F600}'.repeat(512)}));
  await refused(exportExcalidraw(network({label: '\u{1F600}'.repeat(513)})), 'SUBSET');
  await refused(exportExcalidraw(network({label: 'a\rb'})), 'SUBSET');
  await refused(exportExcalidraw(network({label: 'a\tb'})), 'SUBSET');
  await refused(exportExcalidraw(network({label: '   '})), 'SUBSET');
  await exportExcalidraw(network({label: 'a\nb'}));
});

// CONTRACT-090
test('limits an imported scene to 4096 elements and 8 MiB', async () => {
  const currentDocument = network();
  const created = await exportExcalidraw(currentDocument);
  const scene = JSON.parse(created.text);
  const options = {currentDocument, binding: created.binding, expectedRevision: 0};
  const withElements = (count: number) => {
    const extra = Array.from({length: count - scene.elements.length}, (_, index) => ({id: 'foreign-' + index, type: 'rectangle'}));
    return JSON.stringify({...scene, elements: [...scene.elements, ...extra]});
  };
  await importExcalidraw(withElements(4096), options);
  await refused(importExcalidraw(withElements(4097), options), 'SCENE');

  const limit = 8 * 1024 * 1024;
  const padded = (size: number, fill = 'p') => {
    const head = JSON.stringify({...scene, futurePadding: ''});
    return head.replace('"futurePadding":""', '"futurePadding":"' + fill.repeat(size - head.length) + '"');
  };
  const text = padded(limit);
  expect(text.length).toBe(limit);
  await refused(importExcalidraw(padded(limit + 1), options), 'LIMIT');
  await expect(importExcalidraw(text, options)).resolves.toBeDefined();
  const wide = padded(limit, '\u00e9');
  expect(wide.length).toBe(limit);
  expect(new TextEncoder().encode(wide).length).toBeGreaterThan(limit);
  await refused(importExcalidraw(wide, options), 'LIMIT');
});
