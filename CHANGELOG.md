# Changelog

Releases are tagged `vX.Y.Z` and published as a GitHub Release (tarball + `SHA256SUMS`). From 0.12.1 the same
tarball is published to npm; see [releasing](docs/releasing.md).

## Unreleased
<<<<<<< HEAD
- An architecture evidence state whose `label` or `mark` holds only invisible characters, such as U+200B ZERO WIDTH SPACE, is now refused with `VISUAL_FORM_RULE`, as a blank one already was (CONTRACT-083). Before, `trim()` kept those characters, so such a mark passed and drew nothing. This applies to vocabulary 1.7.0 and 1.8.0 documents.
=======
- `bun run fetch:lini` takes the Lini 1.1.0 runtime and its license from the immutable `lini-wasm@1.1.0` npm package (upstream tag `v1.1.0`) instead of mutable web addresses; the file hashes are unchanged. The packaged `lini-runtime/runtime-manifest.json` is now profile `umf.diagram.lini.runtime/2`: a `source` block (package URL, hash, tag and commit) and a package `path` per asset replace the per-asset `url`.
>>>>>>> origin/main
- Mermaid export refuses a flowchart or ER visual with more than 15 nodes (`MERMAID_SIZE`, no text), as DOT and Lini export and Mermaid import already did.
- `@umf/core` is updated from 0.10.19 to 0.10.24 (UMF release `umf-v0.10.24`). The visual vocabulary and public API are unchanged.
- 0.10.24's `copyJson` admits every binary64 value. umf-visual now applies its own number rule (CONTRACT-083, Error Semantics): NaN, Infinity, negative zero and integers outside the safe range are refused with `NUMBER` at the same path as before. This covers `inspectVisual`, create, read, write, edit, upgrade, `getVisual`, the interchange entries, and the Miro native-document entries (`createMiroDocument`, `attachMiroCapture`, `readMiroDocument`, `writeMiroDocument`); `exportVisual` still reports `INTERCHANGE_INPUT`, and the Miro capture copy still refuses NaN and Infinity first with `JSON`. Two differences remain: the core's message for a JSON token such as `1e400` changed, and a value that holds both such a number and a non-JSON value now reports the non-JSON value first.
- On the architecture page, a walkthrough step outside the numbering shows the default mark of its moment from CONTRACT-083 (IF NEEDED, IN THE BACKGROUND, ON FAILURE, and the rest); an authored tag still replaces it, in the step card and the inspector badge.
- The hidden scope notice escapes the evidence-state filter label before drawing it, as the maturity menu does.
- `inspectVisual` admits the document before it reads any field, so a property defined by a getter is refused without running the getter, for every vocabulary version.
- The Miro and editable Miro adapters refuse a document with a getter without running it. The editable adapter also refuses an array with a hole.

## 0.12.1 - 2026-12-20
- The first release meant for npm. The library code is the same as 0.12.0. 0.12.0 cannot go to npm: its tarball
  was packed with `"private": true`, and npm refuses such a package even when given the file directly.
- `package.json` no longer sets `private`, and a tag release now fails if it does.
- New `publish-npm.yml` publishes an existing GitHub Release to npm with npm trusted publishing (no token). It
  runs from `main` and publishes the release's own tarball after checking `SHA256SUMS` and the build
  attestation. `release.yml` dispatches it after a release when the repository variable `NPM_PUBLISH` is `true`.
  The old opt-in npm job in `release.yml` is removed. It ran the workflow from the tag, so a fix on `main`
  could not reach an existing tag. It also passed `dist/*.tgz`, which npm read as a GitHub repository.
- `docs/releasing.md` covers the release steps, the one-time first publish by hand and the trusted publisher setup.

## 0.12.0 - 2026-12-20
- Follow-ups to #41 and #43 on the architecture page. When a maturity or evidence filter hides a box, a line or a whole zone that the picked rule, feedback item or walkthrough step names, the details name what is hidden and which filter hides it, with one button that turns those filters off; before, the rest of the drawing was dimmed with no reason given. Keyboard focus stays on the rule button that was pressed, also after a click or Escape.
- Fixes from the owner review of #40 on the architecture page. Selecting a rule brings the boxes it names into view on a phone, clear of the docked panel, and keeps one in view while the buttons zoom. Selecting a rule also clears the walkthrough from the address, so a shared link opens the rule. Keyboard focus stays on the flow or step button that was pressed. A drawing without flows no longer shows an empty box above it. A box's details list a line with no direction, or one both ways, under Connected with the line inspector's `–` and `↔`, instead of under Uses and Used by. `checkSourcePaths` reads `src/./index.ts` as `src/index.ts`, no longer finds `src/index.ts/`, and reports a pattern such as `src/[ab].ts` as not checked instead of missing.
- Fixes from the owner review of #41 on feedback. A risk and a question about one short line with no label are drawn apart, beside the line and clear of its arrowhead, in the SVG, the page and the PowerPoint; a mark that has no clear spot is placed off the other marks and the layout warns. The static SVG lists `/feedback/i/detail` as not drawn when an item has a detail. The PowerPoint notes name a line as the page does, with `–`, `→` or `↔` and the parts it joins. Picking a feedback item moves focus to its details, or their Close button, and scrolls them into view.
- `flow/architecture` draws feedback: a small triangle (risk) or circle (open question) on each box and line in scope, with legend entries. The interactive page lists every feedback item, highlights the scope of the one picked, and shows a box's or line's feedback with its details. The PowerPoint download carries the marks, and the text in its speaker notes, without the feedback about boxes and lines that a maturity or evidence filter hides.
- Started `umf.visual` 1.8.0 (1.7.0 is frozen as `spec/extensions/visual/1.7.0`; `./schema/1.8.0` and `./manifest/1.8.0` are exported).
- Added an optional root `feedback[]` to `umf.visual` 1.8.0: risks and open questions with an id, a kind, a text, an optional detail, and an optional scope of boxes and lines. Presentations that do not draw it list `/feedback` in their omissions. Under 1.7.0 and earlier the field is kept as unknown content, as before.
- Added opt-in `umf.visual` 1.7.0 with document-declared architecture `evidenceStates` and per-node `evidenceState`. Marks appear on the SVG and HTML canvas and in SVG and PNG downloads. The maturity menu counts and filters evidence states, and the PowerPoint download reports the marks as omitted. The 1.6.0 schema and manifest are frozen.
- Package version is 0.12.0. `compilePresentation`, `renderArchitectureSvg`, `renderArchitectureHtml` and `renderTimelineSvg` check with `inspectVisual`, then draw. Calls, accepted and refused documents, and drawings match 0.11.0. The wording and detail of some diagnostics differ. A check takes about 2 to 22 ms (by vocabulary version), against 0 to 3 ms in 0.11.0. A Mermaid entity reference label encodes `|` as `#124;` so a pipe cannot open a second statement, and the state, nested, and timeline compilers use that same escape. Palette, badge and provider-legend lookups use `Object.hasOwn`, so a provider id `constructor` draws instead of throwing. Since this version the drawing entry loads the umf engine in a browser (47 MB, about 6 MB compressed with brotli) plus a 7.1 MB browser glue file. This is a known step back from 0.11.0. A small document-only engine from umf is the planned way back. This is not solved.
- Added `checkSourcePaths(document, {repository, revision})` in a new Node-only entry, `@documentdrivendx/umf-visual/source-paths`: an opt-in, advisory list of the `artifacts[]` paths that do not exist at a git revision. Text that does not read as a repository path is reported as not checked. The browser bundles are unchanged.
- The architecture layout warns when a zone's `layout.order` was not followed and points to `order: preserve`. The drawing is unchanged.
- While a walkthrough step is active, the architecture page shows its title and caption with Previous and Next buttons in the inspector (the detail strip in inline mode) and scrolls the drawing to the parts in focus. A passing pointer no longer replaces the step's highlight. The flow switcher is now above the drawing. Share links are unchanged.
- A line on an interactive architecture page can be selected by click, tap, or keyboard, in both page modes. The details then show its label, ends, summary, reason, status label, attributes, source paths, and links, most of which were never displayed. Zone summaries and details and invariant details are shown too, an invariant whose scope names a line or a part highlights it, and authored fields the page still does not show are listed in the view's omissions. From a focused component the arrow keys move along its lines, so lines add no tab stops.
- The standalone architecture page opens with the whole width of the drawing in view at every window size, a phone included, and can be zoomed: buttons for out, in, and fit, a pinch, or Ctrl or Cmd with the wheel. The buttons keep the selected part in view. A zoomed drawing scrolls inside its card. Share links and downloads do not carry the zoom, and the browser's own page zoom still works outside the drawing. The inline widget is unchanged.
- The standalone architecture page has no 1360 px cap: the drawing takes all the width the window leaves it. In a window of 1200 px or more the inspector is a column beside the drawing that stays in view while the page scrolls and scrolls inside itself. In a narrower window it is below the drawing and docks to the bottom of the window while something is selected. In both places selecting something leaves the drawing's size and position alone.
- The inspector of an interactive architecture page wraps a long source path or attribute value instead of letting it run past the panel edge.

- `@umf/core` now resolves to `@documentdrivendx/umf-core` 0.10.19 (UMF release `umf-v0.10.19`) instead of the `umf-v0.5.7` SDK tarball. Node and Bun load that package's native addon, which is built for Linux x64, Linux arm64, and Apple silicon. Every other Node or Bun platform fails at import, including Windows and Intel Macs. The 0.5.7 SDK was one JavaScript file with no operating-system list, so those computers could import it. Browser bundles use the WASM build, which must be served beside the bundle as `umf_core_wasm_bg.wasm`. That browser build initializes with a top-level await, so a module worker has to register its message listener before importing it. Vocabulary versions are unchanged. A document is checked with the registry for its own vocabulary version, so a frozen 1.0 document does not compile the later visual schemas. Full-profile readback of the complex integration sources still takes longer than it did on 0.5.7, and that test allows the extra time. A frozen 1.3 document that contains a 1.4 circular layout is still rejected and still keeps those bytes; the schema diagnostic is on the layout object (`must match exactly one schema in oneOf`). The 0.5.7 SDK already rejected an integer outside the safe range, including `Number.MAX_VALUE`. The 0.10.19 core throws that refusal while admitting the document, and `inspectVisual` normalizes the exception into the existing `NUMBER` diagnostic on the visual document pointer. YAML written by the new core can differ in formatting; the tested documents keep the same content.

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
