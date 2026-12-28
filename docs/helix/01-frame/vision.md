# Product vision: umf-visual

## What it is for

A diagram's meaning should be written once, as data, and drawn by many tools
without silently losing anything. umf-visual is that data: the versioned UMF
extension `umf.visual`, with seven kinds and 23 forms covering nodes, edges,
groups, sequences, state machines, timelines, metrics and entities. The library
validates a visual, compiles it to Graphviz DOT, Mermaid or Lini source, and
imports and exports those formats through bounded profiles (`README.md`). The flow
is `semantic producer -> umf.visual -> native targets`.

## Who uses it

- **Producers**: documentation and design tools that turn UMF schemas and metadata
  into a visual with a reader question, identity and provenance
  (`docs/architecture.md`, Level 1 System Context and Data Flow).
- **Renderer and editor consumers**: Graphviz, Mermaid and Lini drawings, the
  browser Lini renderer, Excalidraw scenes, and experimental PowerPoint, Google
  Slides and Miro adapters (`README.md`, Status).
- **Developers** who embed the package in a browser, Bun or Node application; the
  library runs inside its consumer (`docs/architecture.md`, Level 2).
- **Readers** who browse the microsite catalog of examples, their payloads, native
  source and rendered output (`docs/contracts/CONTRACT-085-visual-catalog.md`).

## What it deliberately does not do

- It does not run a service or keep a database (`docs/architecture.md`, Level 2).
- It does not run native engines in its portable source; engines run only in build
  scripts and tests (`docs/architecture.md`, Module Boundaries).
- It does not claim full support for any native language; each profile names its
  subset (`docs/contracts/CONTRACT-086-native-interchange.md`).
- It does not drop unsupported content silently; it reports it and keeps native
  source (`README.md`, Native interchange).
- It does not change a released vocabulary version; fixes ship as opt-in versions
  ([ADR-004](../02-design/adr/ADR-004-retain-1-0-0-baseline.md)).
- It does not own the UMF envelope, registry or generic validation, and reaches core
  only through the public `@umf/core` API
  ([ADR-001](../02-design/adr/ADR-001-independent-repository-and-package.md)).
- It offers no Python or Go API for now
  ([ADR-008](../02-design/adr/ADR-008-typescript-only-vocabulary.md)).

## How success is judged

- Every catalog example renders with the real engines in the nightly CI job
  (`README.md`, Status).
- Unsupported meaning always produces a located diagnostic, and imported native
  source replays exactly while the document is unchanged (`README.md`).
- Released vocabulary versions keep their exact interpretation
  ([ADR-004](../02-design/adr/ADR-004-retain-1-0-0-baseline.md)).
- The source boundary check passes: no private or sibling core imports
  (`bun run check:source`).
- Each release is built, smoke-installed in a fresh project and attested
  (`README.md`, Install).
- Open gaps stay visible in `ROADMAP.md`: editable hosts are not yet driven by any
  CI job, and the browser drawing entry is larger than in 0.11.0 (`README.md`).
