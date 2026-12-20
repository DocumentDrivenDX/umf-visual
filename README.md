# umf-visual

Visual meaning as a versioned UMF extension (`umf.visual`): author a diagram once as data (nodes, edges, groups,
sequences, state machines, timelines, metrics, entities), then compile it to native Graphviz DOT, Mermaid or Lini
source, or export/import it through bounded native interchange profiles. Seven kinds and 23 forms.
Flow: `semantic producer -> umf.visual -> native targets`.

The package is `@documentdrivendx/umf-visual` 0.12.1 (see [CHANGELOG](CHANGELOG.md)). Each version is a
[GitHub release tarball](https://github.com/DocumentDrivenDX/umf-visual/releases). From 0.12.1 the same tarball
also goes to npm (see [releasing](docs/releasing.md)).
Browse the [microsite](https://documentdrivendx.github.io/umf-visual/): a catalog of examples with their `umf.visual`
payload, native source and rendered output for each target.

## Status

| Area | Status |
| --- | --- |
| Vocabulary `umf.visual` 1.0.0 to 1.8.0, validate/read/write/create/edit APIs | Released; unit-tested. Default authoring model is 1.0.0, newer models are opt-in |
| Presentation compilers and native interchange for DOT, Mermaid 12.2.0, Lini 1.1.0 | Released; nightly CI renders every catalog example with the real engines (Graphviz, Mermaid in Chromium, Lini WASM) |
| Browser Lini renderer (`/renderers/lini`) | Released; tested in Chromium |
| Excalidraw scene v2 | Editable presentations for all 22 catalog forms with reported approximations and omissions. Experimental flow/network edit adoption and exact scene replay. Tested in Excalidraw 0.18.1 under headless Chromium. |
| PowerPoint, Google Slides, Miro editable adapters | Experimental: planning and import code is unit-tested; no CI job drives a live host |

Native interchange is bounded: unsupported content produces located diagnostics instead of silent loss, and
retained native source is kept alongside the document. Core comes from the UMF SDK (`@umf/core`, which is
`@documentdrivendx/umf-core` 0.10.19 from the `umf-v0.10.19` release) through its public API only. Node and Bun
load that package's native addon. Windows and Intel Macs fail at that import. Browsers use the WASM build.

## Install

```sh
npm install @documentdrivendx/umf-visual
# or, from a downloaded release tarball:
npm install "./documentdrivendx-umf-visual-<version>.tgz"
```

That install also fetches `@umf/core` from `@documentdrivendx/umf-core` 0.10.19. Node and Bun load a native addon
built for Linux x64, Linux arm64, and Apple silicon (macOS arm64). Every other Node or Bun platform fails at
import, including Windows and Intel Macs (`darwin-x64`). The 0.5.7 SDK was one JavaScript file, `dist/umf.js`,
with no operating-system list, so those computers could import it. Browsers use the WASM build.

Download the tarball and `SHA256SUMS` from the release page. Each release is built, smoke-installed in a fresh
project and attested by `release.yml`. The npm package is that same tarball, published with npm provenance.

## Quickstart

<!-- quickstart -->
```js
import {createVisualDocument} from '@documentdrivendx/umf-visual';
import {compilePresentation} from '@documentdrivendx/umf-visual/presentation';
const doc = createVisualDocument({id: 'hello', kind: 'flow', form: 'network', question: 'What calls what?',
  nodes: [{id: 'client', label: 'Client'}, {id: 'api', label: 'API'}],
  edges: [{id: 'call', from: 'client', to: 'api'}]});
const plan = compilePresentation(doc, {backend: 'mermaid'});
if (!plan.ok) throw new Error(JSON.stringify(plan.diagnostics));
console.log(plan.source);
```
<!-- /quickstart -->

`compilePresentation` checks the document, then draws. `renderArchitectureSvg`, `renderArchitectureHtml` and `renderTimelineSvg` do the same. `renderLiniPresentation` checks once through that compiler, then draws. Calls, accepted and refused documents, and drawings match 0.11.0, except pipes in Mermaid labels and provider ids such as `constructor`. The wording and detail of some diagnostics differ. A check takes about 2 to 22 ms (by vocabulary version), against 0 to 3 ms in 0.11.0.

Since this version the drawing entry loads the umf engine in a browser (47 MB, about 6 MB compressed with brotli) plus a 7.1 MB browser glue file. This is a known step back from 0.11.0. A small document-only engine from umf is the planned way back. This is not solved.

`backend` is `'graphviz'`, `'mermaid'` or `'lini'`; the plan also carries `elementMap` (logical id to native id),
`omissions` and `approximations`. Execute the source with the named engine, or render Lini in a browser:

```ts
import {renderLiniPresentation} from '@documentdrivendx/umf-visual/renderers/lini';
const drawing = await renderLiniPresentation(doc, {runtimeBaseUrl: '/vendor/lini/'});
if (drawing.ok) console.log(drawing.svg, drawing.elementMap);
```

Copy the files exposed under `@documentdrivendx/umf-visual/renderers/lini/assets/*` to the served `runtimeBaseUrl`.
Browser execution needs a secure context, Fetch, Web Crypto and WebAssembly; the loader verifies the runtime hashes.

To list cited `artifacts[]` paths that do not exist at a git revision, call the Node-only, advisory check:

```ts
import {checkSourcePaths} from '@documentdrivendx/umf-visual/source-paths';
const report = await checkSourcePaths(doc, {repository: '.', revision: 'HEAD'});
if (report.ok) console.log(report.entries.filter(entry => entry.status === 'missing'));
```

## Native interchange

```ts
import {exportVisual, importVisual} from '@documentdrivendx/umf-visual';
const out = exportVisual(doc, {format: 'dot'});          // 'dot' | 'mermaid' | 'lini'
if (out.ok) console.log(out.text, out.diagnostics, out.identityMap);
const back = importVisual('digraph { client -> api; }', {format: 'dot', id: 'imported', question: 'What calls the API?'});
```

Strict mode is the default; `mode: 'allow-reported-loss'` permits explicitly reported projection losses. Import returns
the original source so that exact replay is possible; a changed document never replays stale source. Explicit
profiles (`umf.visual.<format>.annotated/1`, `umf.visual.<format>.full/1`) cover more of the vocabulary; the public
`interchangeCapabilities` array lists exactly which. Native input is limited to 256 KiB. See the
[editable host guide](docs/editable-integrations.md) for the experimental PowerPoint, Slides and Miro adapters.
See [Excalidraw files and headless rendering](docs/excalidraw.md) for the separate file-based adapter.

## Develop

```sh
bun install --frozen-lockfile --ignore-scripts
bunx playwright install chromium
bun run check:source && bun run typecheck
bun run test            # fetches the pinned Lini runtime, then bun test
bun run build && bun run test:package
bun run test:native     # needs Graphviz (dot) on PATH
bun run test:browser
```

Slower renderer and microsite suites (`test:native:full`, `test:native:wave2`, `build:catalog`, `build:site`,
`test:site*`) run in the nightly CI job; `.cache/` output is uploaded as a workflow artifact, not committed.
Serve `dist-site/` with any static server to browse the microsite locally.

Documentation: [architecture](docs/architecture.md), [contracts](docs/contracts/), [design notes](docs/design/),
[roadmap](ROADMAP.md), [provenance](UPSTREAM.json) (extracted from UMF PR #62).
Known limits of the frozen 1.0.0 vocabulary (15-node cap, restricted ids, four cardinalities, early-year dates) are
corrected by opting in to model 1.1.0 or later.

License: MIT OR Apache-2.0.
