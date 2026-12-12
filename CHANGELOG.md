# Changelog

Releases are tagged `vX.Y.Z` and published as a GitHub Release (tarball + `SHA256SUMS`). The package is not on npm yet.

## Unreleased
- Package version is 0.12.0. `compilePresentation`, `renderArchitectureSvg`, `renderArchitectureHtml` and `renderTimelineSvg` check with `inspectVisual`, then draw. Calls, accepted and refused documents, and drawings match 0.11.0. The wording and detail of some diagnostics differ. A check takes about 180 ms, against 0 to 3 ms in 0.11.0. A nesting limit or a value-count limit returns a located `LIMIT` diagnostic, and an indexed accessor returns `NON_JSON`, instead of throwing. A Mermaid entity reference label encodes `|` as `#124;` so a pipe cannot open a second statement, and the state, nested, and timeline compilers use that same escape. Palette, badge and provider-legend lookups use `Object.hasOwn`, so a provider id `constructor` draws instead of throwing. Since this version the drawing entry loads the umf engine in a browser (47 MB, about 6 MB compressed with brotli) plus a 7.1 MB browser glue file. This is a known step back from 0.11.0. A small document-only engine from umf is the planned way back. This is not solved.

- `@umf/core` now resolves to `@documentdrivendx/umf-core` 0.10.18 (UMF release `umf-v0.10.18`) instead of the `umf-v0.5.7` SDK tarball. Node and Bun load that package's native addon, which is built for Linux x64, Linux arm64, and Apple silicon. Every other Node or Bun platform fails at import, including Windows and Intel Macs. The 0.5.7 SDK was one JavaScript file with no operating-system list, so those computers could import it. Browser bundles use the WASM build, which must be served beside the bundle as `umf_core_wasm_bg.wasm`. That browser build initializes with a top-level await, so a module worker has to register its message listener before importing it. Vocabulary versions are unchanged. A document is checked with the registry for its own vocabulary version, so a frozen 1.0 document does not compile the later visual schemas. Full-profile readback of the complex integration sources still takes longer than it did on 0.5.7, and that test allows the extra time. A frozen 1.3 document that contains a 1.4 circular layout is still rejected and still keeps those bytes; the schema diagnostic is on the layout object (`must match exactly one schema in oneOf`). The 0.5.7 SDK already rejected an integer outside the safe range, including `Number.MAX_VALUE`. The 0.10.18 core throws that refusal while admitting the document, and `inspectVisual` normalizes the exception into the existing `NUMBER` diagnostic on the visual document pointer. YAML written by the new core can differ in formatting; the tested documents keep the same content.

## 0.11.0 - 2026-12-10
- Interactive architecture pages mark nodes that drill into another bundled view with `↗`, show the view title and takeaway in inline mode, and hide an edge whose anchored part is filtered out by maturity.
- Added `umf.visual` 1.6.0 (1.5.0 is frozen as `spec/extensions/visual/1.5.0` and `src/extensions/visual/legacy-1-5.ts`; `./schema/1.6.0` and `./manifest/1.6.0` are new exports and `./schema/1.5.0` now points at the frozen file). The architecture renderers read both. 1.6.0 adds optional `maturity` (`ga`, `public-preview`, `beta`, `private-preview`, `open`, `planned`) on architecture nodes, parts, and edges, optional `links` (`doc`, `adr`, `evidence`, `repo`) on nodes and edges, and `architect` and `security` audiences. The interactive architecture page filters by the stages present in the active view, shows those links as chips in the inspector and detail strip, and can hide node detail text on the canvas. The maturity filter replaces the `Planned / experimental` toggle; `?planned=0` links still turn the `planned` stage off (now including planned components), and `hide` and `details=0` carry the other filter state.
- `flow/architecture` draws one level of sub-zones inside a tier-bearing zone, accepts `group.order: preserve` to keep authored left-to-right order, and accepts `nodeId#partId` edge endpoints that name one part of a composite node, aiming the wire at it or reporting a layout warning where it cannot be shown (`umf.visual` 1.6.0; 1.5.0 is unchanged; other forms reject part endpoints). SVG edges carry `data-from-part`/`data-to-part`, sub-zones carry `data-parent`, and the HTML and PPTX outputs follow the nesting. In TypeScript, `edge.from` and `edge.to` are now `string`.

## 0.10.0 - 2026-12-09
- Added URL query-parameter deep-linking (`?view=&flow=&step=&internals=&planned=&theme=`), a `Light` / `Dark` / `System` theme toggle, an `Internals` toggle, and client-side `Download SVG` and `Download PNG` controls to `renderArchitectureHtml` (#32).
- Added a client-side `Download PPTX` control to architecture HTML: writes the active layout as editable PowerPoint shapes (zones, boxes, parts, orthogonal edges, arrowheads, pills, and legend) in a dependency-free `.pptx`, using the active light or dark theme (#31).
- Fixed right-edge clipping in `layoutArchitecture` when final band ordering moves side-connected boxes with `parts` adjacent, and added `#arch-breadcrumbs` drilldown navigation, double-click drilldown, and dynamic view titles in `renderArchitectureHtml` (#33).
- Updated catalog build and site tests to account for the `flow/architecture` form (#30).

## 0.9.0 - 2026-12-08
- Added an optional node `beside` (ids of other nodes) to `umf.visual` 1.5.0: a meaning-level hint that components belong next to each other. `flow/architecture` rejects a `beside` that names itself or a missing node, and the SVG layout keeps such components in one band as neighbours, trading it against line clarity. Zone headers also try a tighter clearance before falling back to a halo.
- Added `umf.visual` 1.5.0 (1.4.0 is frozen as `spec/extensions/visual/1.4.0` and `src/extensions/visual/legacy-1-4.ts`): the `flow/architecture` form (every node in a zone, every root zone has a `tier`, no fifteen-node advice below 40 nodes), open symbolic `node.provider`, `group.role: foundation`, composite `node.parts[]`, `edge.bidirectional`, `edge.kind: forbidden`, `edge.presentation: implicit`, canvas-excluded disclosure metadata (`summary`, `statusLabel`, `attributes[]`, `artifacts[]`, `drilldown`), root `invariants[]`, and named `flows[]`. Existing documents are unchanged; `./schema/1.5.0` and `./manifest/1.5.0` are the new exports and `./schema/1.4.0` now points at the frozen file.
- Added `renderArchitectureSvg`, `layoutArchitecture`, and `renderArchitectureHtml` (`inline` and `standalone` interactive modes) to the `/presentation` entry: deterministic, browser-free orthogonal SVG layout with crossing-aware ordering, provider/role palettes, CSS-variable theming (`staticColors: false`), `compact` scaling, semantic `data-*` DOM attributes, and self-contained interactive inspection, filtering, and flow walkthroughs.

## 0.8.0 - 2026-12-08
- Added `renderTimelineSvg(document, {width?})` to the `/presentation` entry: a portable, deterministic SVG for `timeline/history` and `milestones` (events in date order down one axis, exact date and label per row, 560 units wide by default). It needs no Graphviz or Lini, and discloses that spacing is categorical.
- Added `compact?: boolean` to `compilePresentation` and `renderLiniPresentation` for a narrow column (a page, not a screen): Graphviz uses smaller default node boxes, wraps edge captions at 20 characters and omits the generated `Tier N` line; Lini uses 176-unit node boxes, wrapped detail text and tighter gaps and padding. Default output is unchanged.
- Added `staticColors?: boolean` to `renderLiniPresentation`: runs the pinned runtime's `compile_static` (flat colors, no CSS variables or `light-dark()`) for consumers such as PDF/Typst SVG import.
- Documented how a flow expresses an optional step (`steps[].when: optional` focusing the skippable node and edges), with a worked fixture and tests. No schema or version change.

## 0.7.0 - 2026-11-24

- Added editable Excalidraw scene export for all 53 microsite examples across all 22 visual forms. The Evidence Library includes scene downloads, native SVG previews, and per-example layout approximations and omitted fields.
- Added the `@documentdrivendx/umf-visual/excalidraw` entry point. Its presentation compiler emits editable drawing elements. Its bounded `flow/network` adapter can adopt label and connector edits back into `umf.visual` 1.0.0 and 1.1.0 using a saved binding.
- Verified every catalog scene in Excalidraw 0.18.1 under headless Chromium. The headless example also supports local SVG export.
- Clean builds restore the existing hash-pinned Lini 1.1.0 runtime from the v0.6.0 release archive.

See the [Excalidraw guide](https://github.com/DocumentDrivenDX/umf-visual/blob/v0.7.0/docs/excalidraw.md) and [microsite examples](https://documentdrivendx.github.io/umf-visual/evidence.html).

## 0.6.1 - 2026-11-11
- Tag-driven `release.yml` (tests, build, fresh-install smoke of the packed tarball, GitHub Release with SHA256SUMS and provenance attestation).
  An npm publish step exists but is off by default; the package is still `private` and distributed as a GitHub Release tarball.
- The README quickstart is installed from the packed tarball and run in CI.
- Microsite footer shows the released version.
- Removed committed evidence, receipt gates and process docs; documentation lives in `docs/`, this changelog and `ROADMAP.md`. Small Linux-only CI.

## 0.6.0 - 2026-11-05
- Explicit visual model 1.4.0 released and frozen (process/activity role, `edge.routing`).
- Source-backed native presentation routes across the inventory and form examples.
- New Lini views: metrics, timelines, roadmaps, comparisons, state machines, nested structures, tiered zones, flat sequences.
- Reviews gallery showing each example's source and native output.

## 0.5.0 - 2026-11-02
- Presentation compiler for native Graphviz, Mermaid and Lini source.
- Public browser Lini renderer with identity maps and distributable runtime assets.
- Nine sourced showcase examples; visible, copyable YAML payloads; models 1.2.0 and 1.3.0.

## 0.4.0 - 2026-11-01
- Complete portable routes (`umf.visual.{dot,mermaid,lini}.full/1`) for all 53 catalog examples and five complex integration examples.
- Focused previews, complete downloads and explicit visual approximations.

## 0.3.0 - 2026-10-31
- Annotation profiles for DOT, Lini flow and Mermaid sequence recover registered additional meaning through visible native carriers.
- Catalog separates renderer, profile and view selection. Native Lini titles remove 23 ordinary-profile loss diagnostics.

## 0.2.0 - 2026-10-30
- Explicit DOT/Lini profiles; strict complete projections for all 53 examples across 22 forms.
- Model 1.1.0 corrections (early-year dates, exact multiplicities, stable field IDs) alongside frozen 1.0.0 defaults.

## 0.1.0 - 2026-10-29
- First release of the extracted visual library (from UMF #62): `umf.visual` 1.0.0 vocabulary, bounded native
  interchange (DOT, Mermaid, Lini) and a static comparison catalog.
