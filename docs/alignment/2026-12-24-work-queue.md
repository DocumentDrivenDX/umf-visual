# Alignment and work queue, 2026-12-24

Baseline: `main` at 2584c50. Mode: HELIX `align`, desired state against implementation.

## Governing artifacts

The repository has no HELIX marker (`.helix.yml`) and no `docs/helix/` tree. Desired state was read from what
exists: README, ROADMAP, CHANGELOG, `docs/architecture.md`, CONTRACT-083 to CONTRACT-090, SD-094, SD-095,
TD-093 to TD-096, `docs/releasing.md`, `docs/editable-integrations.md`, `docs/excalidraw.md`, UPSTREAM.json.

Missing governing artifacts: a product vision, a PRD, feature specifications (FEAT-035 is cited by
`docs/architecture.md` but lives in the UMF repository, not here), ADRs (decisions live as a table in
`docs/architecture.md`), a test plan, and a technical design for the presentation renderer (`src/presentation`;
CONTRACT-089 is its only document) and for the 1.8.0 `feedback` field.

In flight at the time of writing: PR #53 (refuse getters in visual and Miro input; touches
`src/extensions/visual/document-check.ts`, `src/adapters/miro/{json,editable/json}.ts`, `tests/miro/roundtrip.test.ts`,
`tests/miro-editable/adapter.test.ts`, `tests/visual/admission.test.ts`). The queue avoids those files.

## Summary

1. CI is green on `main` and nightly. Two nightly failures in the last 15 runs: an image apt source returned 403
   (2026-12-13), and a since-fixed form count (2026-12-10).
2. The contracts are behind the code, not the reverse. Version facts (latest vocabulary 1.1.0 vs 1.8.0, 22 vs 23
   forms, core SDK 0.5.7 vs 0.10.19) and the "full profiles not implemented" status are stale.
3. Several specified limits and error codes have no test: the Miro capture bounds, the Excalidraw profile limits,
   architecture width, `LINI_STATIC`, the Slides error codes and the host resource ceilings.
4. Pins are stale: `@umf/core` 0.10.19 against 0.10.24, plus Mermaid 13 (major), Playwright, bun 1.5 and the
   GitHub Actions on deprecated Node 20.
5. The stack decision that TypeScript reaches the Rust core through WebAssembly does not hold on Node and Bun
   here: `@umf/core` loads a native addon there, and the visual vocabulary itself is TypeScript, not Rust.

## Findings

Classes: INCOMPLETE (spec ahead of code), DIVERGENT (they disagree), STALE (document behind code),
UNTESTED (specified, implemented, no test), BROKEN (CI or tooling), TENSION (conflicts with a stack decision).

### Specs behind the code

| ID | Finding | Class | Evidence |
| --- | --- | --- | --- |
| F1 | CONTRACT-083 says latest is 1.1.0 and read/create accept 1.0.0–1.4.0; code is 1.8.0 | STALE | CONTRACT-083:259-284; `src/extensions/visual/index.ts:17` |
| F2 | CONTRACT-083 says fixtures cover 22 forms; the language has 23 | STALE | CONTRACT-083:313; `tests/visual/vocabulary.test.ts:37` |
| F3 | CONTRACT-084, 086, 088 cite core SDK 0.5.7 | STALE | CONTRACT-084:13, 086:270, 088:241; `package.json` |
| F4 | CONTRACT-086 calls the `.full/1` profiles "not implemented"; they ship with tests and a nightly native check | DIVERGENT | CONTRACT-086:31-35; `src/interchange/index.ts:22`; `tests/interchange/*full*` |
| F5 | CONTRACT-086 says Lini adapter 0.2.0; code is 0.3.0 | STALE | CONTRACT-086:138; `src/interchange/lini/index.ts:8` |
| F6 | CONTRACT-085 and 088 point the latest schema at 1.1.0 | STALE | CONTRACT-085:3,36-39; 088:241-244 |
| F7 | CONTRACT-089 scope says only three forms have views and others "MUST refuse"; later sections and code qualify many more | DIVERGENT | CONTRACT-089:24-27 vs 430-830; `src/presentation/compile.ts:132` |
| F8 | CONTRACT-087 declares `emitAnnotations`, `readAnnotations`, `verifyCoverage` seams that do not exist, says two profiles (three exist), cites TD-094 for the wrong subject | DIVERGENT | CONTRACT-087:15,126-133,341 |
| F9 | CONTRACT-084 error table omits `EXPORT_EXISTS` and `MODE` | STALE | `src/adapters/miro/web-sdk.ts:62`, `plan.ts:8` |
| F10 | CONTRACT-089 omits the public `buildArchitecturePptx` and `architecturePptxPayload` exports | STALE | `src/presentation/index.ts:7` |
| F11 | ROADMAP says npm publishing "needs a decision"; 0.12.1 publishes through `publish-npm.yml` | STALE | ROADMAP.md:3; `docs/releasing.md` |
| F12 | TD-093 cites `test:schemas` and `scripts/acceptance-traceability.ts`, neither exists | STALE | TD-093:79 |
| F13 | `docs/architecture.md` cites a `docs/helix/00-discover/` path not in the tree | STALE | `docs/architecture.md:168` |
| F14 | Person and agent names in governed docs instead of roles | STALE | `docs/architecture.md:193`; CONTRACT-087:88,393; 088:27 |
| F15 | UPSTREAM.json `vocabularyVersion` 1.0.0 and `knownIssues` predate 1.1.0–1.8.0; it ships in the tarball | STALE | UPSTREAM.json |
| F16 | README carries release-note prose ("since this version", "step back from 0.11.0", 47 MB engine) as current state | STALE | README.md:60-63 |
| F17 | `docs/editable-integrations.md` says the host adapters accept 1.0.0 and 1.1.0 only; not reconfirmed against 1.8.0 | STALE (unverified) | `docs/editable-integrations.md:9-26` |
| F18 | TD-096 has no files or tests section; 1.8.0 `feedback` has no design at all | INCOMPLETE | TD-096; CONTRACT-083:467 |

### Specified and untested

| ID | Finding | Evidence |
| --- | --- | --- |
| U1 | Miro capture and companion bounds and codes `SUBSET`, `INCOMPLETE`, `BUNDLE`, `CAPTURE`, `LIMIT`, `EXPORT_ID` | CONTRACT-084:79-108; `src/adapters/miro/{web-sdk,bundle,json,reconcile}.ts` |
| U2 | Excalidraw limits: 1,024-unit text, CR/TAB, 64 nodes/256 edges, 4,096 elements, 8 MiB | CONTRACT-090:7-10,40-41; `src/adapters/excalidraw/profile.ts` |
| U3 | `PRESENTATION_ARCHITECTURE_WIDTH` and `LINI_STATIC` | CONTRACT-089:844-869; `architecture-svg.ts:133`; `renderers/lini.ts:163` |
| U4 | Slides refusals assert messages, not codes; `INPUT` never asserted | CONTRACT-088:184-193; `tests/google-slides/adapter.test.ts:89-143` |
| U5 | Host resource ceilings tested for PowerPoint only | CONTRACT-088:19-24; `src/adapters/{google-slides,miro/editable}/plan.ts` |
| U6 | Evidence-state `mark` length 8 has no negative test | CONTRACT-083:217-224; schema `maxLength: 8` |
| U7 | 15-node cap tested for DOT only, not Mermaid or Lini | CONTRACT-086:108,247; `tests/interchange/dot.test.ts:147` |
| U8 | Architecture `hide`, `details`, `internals` URL parameters untested | CONTRACT-089:954-956; `architecture-html.ts:537-544` |
| U9 | Catalog "Qualified annotation profile" label untested | CONTRACT-085:119,367 |
| U10 | README quickstart runs only at release time; other README snippets never run | `.github/run_quickstart.mjs`; `release.yml` |

### Broken, stale or drifted tooling

| ID | Finding | Evidence |
| --- | --- | --- |
| B1 | `apt-get update` fails when the runner image's Microsoft apt source returns 403 | nightly run 49148329996; `ci.yml:31,62`, `pages.yml:21`, `release.yml:34` |
| B2 | `check:comments` is a stated contract in AGENTS.md but no workflow runs it, and `uv` is not installed in CI | `.github/workflows/*`; `package.json` |
| B3 | Default 5 s test timeout: slow tests time out under load; per-test overrides scattered | PR #53 notes; `bunfig.toml`; local run on `main`: 941 pass, 36 fail, all Playwright closures or timeouts |
| B4 | `@umf/core` 0.10.19, upstream 0.10.24 | `package.json`; UMF releases |
| B5 | Mermaid 12.2.0 vs 13.0.0 (major; changes native evidence) | `package.json` |
| B6 | Playwright 1.63 vs 1.66, fflate 0.8.2 vs 0.8.4, TypeScript 7.0.2 vs 7.1.2, bun 1.4.3 vs 1.5.0 (4 places) | `package.json`, workflows |
| B7 | Actions on Node 20 majors (checkout, setup-node, upload-artifact v4) emit deprecation warnings | run logs |
| B8 | Lini runtime fetched from mutable URLs (`lini.rs/assets`, `raw.githubusercontent.com/.../main/LICENSE`); hash-checked, so an upstream edit breaks CI loudly | `spec/interchange/lini-runtime.json` |
| B9 | Many checks run only nightly (`test:native:*`, `test:site*`, `build:catalog`, `build:site`, five cohort scripts) | `ci.yml` |
| B10 | `publish-npm.yml` has never run; first publish and trusted-publisher setup are owner steps | `docs/releasing.md` |
| B11 | 30 remote branches merged or abandoned (codex spikes, old release branches) | `git branch -r` |

### Tensions with stack decisions

| ID | Finding | Evidence |
| --- | --- | --- |
| T1 | Node and Bun load a native addon of `@umf/core`, not WebAssembly; Windows and Intel Macs fail at import. Upstream also ships `@umf/core/runtime/wasm` with a Node entry, unused here | `node_modules/@umf/core/package.json`; README.md:26-40 |
| T2 | The visual vocabulary (validation, interchange, presentation) is TypeScript. If visual semantics belong in the shared Rust core, this library is a parallel code base for anything Python or Go would need | `src/extensions/visual`, `src/interchange` |
| T3 | `src/renderers/lini` executes a WASM runtime inside the library. It is opt-in and browser-only, which fits "execution belongs to the host" loosely; no document states the rule | `src/renderers/lini.ts`; `docs/architecture.md:46` |
| T4 | Browser bundle loads the full 47 MB core engine; README names a document-only engine as the planned fix | README.md:62 |

## Queue

Ranked. Size S under a day, M one to two days. "Ready" means it closes a gap against an accepted document, fixes
CI, updates a stale pin, or adds tests for specified behaviour, and needs no owner decision.

| # | Slice | Closes | Proof | Size | Model | Depends | Files | Ready |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Sync contract version facts | F1–F3, F6, F9 | docs only; `check:source`, typecheck, CI | S | Sonnet | – | `docs/contracts/CONTRACT-08{3,4,5,6,8}*.md` | building |
| 2 | Stale roadmap and design refs; roles not names | F11–F14 | grep shows no names; CI | S | Sonnet | – | `ROADMAP.md`, `docs/architecture.md`, TD-093, CONTRACT-087, CONTRACT-088 | building |
| 3 | Update `@umf/core` to 0.10.24 | B4 | full suite, `test:native`, `test:package`, CI | S | Sonnet | – | `package.json`, `bun.lock`, README, `docs/architecture.md`, UPSTREAM.json `sdk`, CHANGELOG | building |
| 4 | Excalidraw limits, architecture width, `LINI_STATIC` tests | U2, U3 | each test fails with its check removed | S | Sonnet | – | `tests/excalidraw/*`, `tests/presentation/*`, `tests/renderers/*` | building |
| 5 | Miro capture and companion limit tests | U1 | each test fails with its check removed | M | Sonnet | – (new file, avoids PR #53) | `tests/miro/limits.test.ts` | building |
| 6 | Harden apt in CI: drop the unused Microsoft source or retry | B1 | green nightly; a step that survives a 403 source | S | Sonnet | – | `.github/workflows/{ci,pages,release}.yml` | ready |
| 7 | Slides code assertions and Slides/editable-Miro resource ceilings | U4, U5 | tests assert `.code` | M | Sonnet | after PR #53 for `tests/miro-editable` | `tests/google-slides/*`, `tests/miro-editable/limits.test.ts` | ready |
| 8 | Small vocabulary and interchange gaps: mark length, 15-node cap for Mermaid and Lini | U6, U7 | new tests | S | Sonnet | – | `tests/visual/*`, `tests/interchange/{mermaid,lini}*.test.ts` | ready |
| 9 | Contract clean-up that needs judgment: 089 scope paragraph, 087 seam names, 089 PPTX exports, Lini 0.3.0 | F5, F7, F8, F10 | docs; each claim cited to code | S | Opus | 1 | CONTRACT-087, CONTRACT-089, CONTRACT-086:138 | ready |
| 10 | Bump GitHub Actions to Node 24 majors | B7 | CI green, no deprecation warning | S | Sonnet | 6 (same files) | `.github/workflows/*` | ready |
| 11 | Safe dependency bumps: Playwright, fflate, TypeScript 7.1 | B6 | full suite, site tests, CI | S | Sonnet | 3 (lockfile) | `package.json`, `bun.lock` | ready |
| 12 | One test timeout in `bunfig.toml`; remove redundant per-test overrides | B3 | full suite on a loaded host | S | Sonnet | – | `bunfig.toml`, a few tests | ready |
| 13 | Run the README quickstart in the `fast` job | U10 | CI step | S | Sonnet | 6 | `.github/workflows/ci.yml` | ready |
| 14 | Architecture URL parameter browser test; catalog label assertion | U8, U9 | browser tests | M | Sonnet | – | `tests/presentation/architecture-followups.test.ts`, `tests/catalog/profile-ui.test.ts` | ready |
| 15 | UPSTREAM.json as extraction provenance; README release prose into CHANGELOG | F15, F16 | docs | S | Sonnet | 3 | UPSTREAM.json, README, CHANGELOG | ready |
| 16 | Re-check editable adapters' accepted versions and fix the doc | F17 | test or doc | S | Sonnet | – | `docs/editable-integrations.md` | ready |
| 17 | TD for presentation; TD-096 files and tests; TD for `feedback` | F18 | docs | M | Opus | 1 | `docs/design/*` | ready |
| 18 | Run `check:comments` in CI | B2 | PR step | S | Sonnet | Q3 (answered) | `.github/workflows/ci.yml` | PR #73 |
| 19 | CONTRACT-086 full-profile status | F4 | doc reflects nightly evidence | S | Opus | Q2 (answered) | CONTRACT-086 | PR #66 |
| 20 | Move cheap nightly checks to the PR job | B9 | CI time | M | Sonnet | Q4 (answered) | `ci.yml` | PR #74 |
| 21 | Mermaid 13 | B5 | native evidence and catalog rebuilt | M | Opus | Q5 (answered), Q14 | `package.json`, catalog | needs decision: 13.0.0 is a rewrite (see N8) |
| 22 | Pin Lini runtime to a tagged release or commit; do not vendor | B8 | `fetch:lini` | S | Sonnet | Q6 (answered) | `spec/interchange/lini-runtime.json` | PR #70 |
| 23 | Node on the WebAssembly core: keep the README platform line until a UMF release makes WebAssembly the Node default, then drop it and add a Windows and Intel Mac import test | T1 | import test | S | Sonnet | UMF ADR-011 | README, tests | waits on DocumentDrivenDX/umf |
| 24 | (TD-093 part: PR #68; the fixture part is 24b, see Q13) Remove personal home-directory paths: `docs/design/TD-093-visual-vocabulary.md:74` (a home-directory build script) and `fixtures/visual/sources/helix/ADR-002-tracker-write-safety-model.md:91-92` (absolute home paths). The fixture's recorded source digest must be updated with the repo's own command, never by hand | F14 | `grep` finds no home paths; fixture digests and `check:source` pass | S | Sonnet | – | TD-093, the ADR-002 fixture and its digest record | ready |
| 25 | Miro profile model versions: CONTRACT-084:12 targets 1.0.0, but `planMiroExport` accepts any registered version. Either name the accepted versions in the contract or call `requireQualifiedInterchangeModel` in the plan | new | test for an unqualified version | S | Opus | – | `src/adapters/miro/plan.ts`, CONTRACT-084 | ready |
| 26 | (PR #69) CONTRACT-084 error table: add `SDK_MODE` (`web-sdk.ts:40`), `METADATA` (`web-sdk.ts:102`) and `RECOVERY` (`recovery.ts`) | F9 | each row cited to code | S | Sonnet | PR #56 | CONTRACT-084 | ready |
| 27 | (#61 merged) After #61: remove the redundant 30 s overrides, the three 20 s overrides now shorter than the default (`tests/visual/vocabulary.test.ts:40,125`, `tests/catalog/full-integration-profiles.test.ts:44`), and add the SPDX header to `tests/default-timeout.ts` | B3 | suite green | S | Sonnet | #61, #58 | about 50 test files | after #61 |
| 28 | (PR #71) A zero-width space passes the evidence-mark blank check (`trim()` keeps U+200B) | U6 | test | S | Sonnet | – | `src/extensions/visual/index.ts:142` | needs check against CONTRACT-083 |
| 29 | The Miro capture cap is checked twice (`web-sdk.ts:46`, `bundle.ts:17`); keep one | U1 | Miro suites | S | Sonnet | #57 | `src/adapters/miro/*` | ready |
| 30 | State in `docs/architecture.md` that the vocabulary is TypeScript-only for now | T2 | docs | S | Opus | Q7 (answered) | `docs/architecture.md` | PR #67 |
| 31 | HELIX decision records from the architecture decision table, and a one-page vision | missing artifacts | docs | M | Opus | Q9 (answered) | `docs/helix/*`, `docs/architecture.md` decision table | PR #72 |
| 32 | Delete the 8 fully merged remote branches; list the rest | B11 | – | S | – | Q8 (answered) | – | deletion blocked by the session permission layer; command handed to the coordinator |
| 33 | State the rule that the Lini renderer runs its WebAssembly only on opt-in, in the browser | T3 | docs | S | Opus | – | `docs/architecture.md` | ready |
| 34 | Playwright test for `LINI_STATIC` | N4, U3 | browser test | S | Sonnet | – | `tests/renderers/*` | ready |
| 35 | Adopt a document-only core engine for the browser bundle when the core ships one | T4 | bundle size | M | Opus | UMF core | – | waits on DocumentDrivenDX/umf |
| 36 | HELIX product requirements document | missing artifacts | docs | M | Opus | 31 | `docs/helix/*` | after 31 |
| 37 | HELIX test plan | missing artifacts | docs | M | Opus | 31 | `docs/helix/*` | after 31 |

## Found while building

| ID | Finding | Evidence |
| --- | --- | --- |
| N1 | `@umf/core` 0.10.24 `copyJson` admits `NaN`, `Infinity`, `-0` and unsafe integers. This is a deliberate core contract change, not a regression: core plain JSON and YAML writers still refuse non-finite numbers. Resolved in PR #58: visual admission refuses them itself with the 0.10.19 diagnostic | PR #58 |
| N2 | Withdrawn. At 1.1.0 and later a valid 16-node network reaches `SUBSET` in `planMiroExport`; `VISUAL_INVALID` covers invalid documents (1.0.0 at 16 nodes, 0 nodes). Both codes are right. PR #57 now tests `SUBSET` at 1.1.0 and 1.8.0 | PR #57 |
| N3 | CONTRACT-084 error table still omits `EXPORT_ID` | `src/adapters/miro/web-sdk.ts:58` |
| N4 | `LINI_STATIC` is reachable only through the browser renderer; it needs a Playwright test | PR #55 |
| N5 | Mermaid export accepted a valid 16-node 1.1.0 network that DOT and Lini refuse, against CONTRACT-086:108,247 and its own importer. The contract is right: fixed in PR #64 (`MERMAID_SIZE`) | PR #64 |
| N7 | Under a load average near 40, browser and presentation tests still fail at 5,000 ms in the whole unit run although the preload sets a 30 s default; each file passes alone. Check whether `setDefaultTimeout` reaches every file | slice 27 runs, PRs #66–#69 |
| N8 | Mermaid 13.0.0 removes `mermaidAPI` (used by `scripts/native-wave-2.ts`, `native-mermaid-annotated.ts`, `native-mermaid-er-probe.ts`), changes SVG carriers to `data-id` (read by `scripts/presentation/quality.ts`), and `scripts/catalog/renderer-evidence.ts:75` gates evidence to 12.2.0; a bare bump fails about 40 tests | slice 21 attempt, not pushed |
| N6 | Bun 1.4.3 ignores `timeout` under `[test]` in `bunfig.toml`; only `--timeout` or a preload `setDefaultTimeout` work | PR #61 |

Pull requests from this queue: merged #54 (slice 2), #55 (slice 4), #56 (slice 1), #57 (slice 5), #58 (slice 3), #60 (slice 6), #61 (slice 12), #62 (slice 8), #63 (slice 9), #64 (N5); open #66 (slice 19), #67 (slice 30), #68 (slice 24), #69 (slice 26), #70 (slice 22), #71 (slice 28), #72 (slice 31), #73 (slice 18), #74 (slice 20).

## Owner questions

- **Q1.** Answered on the UMF side (ADR-011): the TypeScript interface becomes WebAssembly only; slice 23 waits on that release. Original question: Node and Bun load `@umf/core` as a native addon, not WebAssembly, so Windows and Intel Macs cannot import
  this package. Should this library switch to `@umf/core/runtime/wasm` on Node (or ask UMF to make WASM the Node
  default)? Recommendation: yes, ask UMF to make WASM the default Node entry, so this repository keeps one import
  path.
- **Q2.** Answered: mark them implemented and name the nightly job as the evidence (PR #66). Original question: CONTRACT-086 says the `.full/1` profiles are not implemented until evidence qualifies them. They ship,
  and the nightly native check exercises them. Do you accept the nightly evidence as qualification? Recommendation:
  yes. Mark them implemented with the nightly job named as the evidence.
- **Q3.** Answered: yes, on changed lines (PR #73). Original question: Should `check:comments` gate pull requests in CI (adds `uv` to the job)? Recommendation: yes, PR-only and
  diff-scoped, as AGENTS.md already states it.
- **Q4.** Answered: yes, those two; native cohorts stay nightly (PR #74). Original question: Should `build:catalog` and `test:site` move from nightly to the PR job, adding about 3 to 5 minutes?
  Recommendation: yes for those two; keep the native cohorts nightly.
- **Q5.** Answered: yes, one dedicated slice after the batch (slice 21). Original question: Take Mermaid 13? It changes native evidence and catalog output. Recommendation: yes, as one dedicated
  slice after the current batch merges.
- **Q6.** Answered: pin to a tagged release or commit; do not vendor (slice 22). Original question: Lini assets come from mutable URLs, guarded by hashes. Should the repository vendor them, or point at an
  immutable release? Recommendation: point at a tagged release or commit; do not vendor.
- **Q7.** Answered: TypeScript-only for now, stated in the architecture document; revisit before a Python or Go consumer needs visuals (PR #67). Original question: Should the visual vocabulary eventually move into the shared Rust core, so Python and Go get it too, or
  is TypeScript-only the intended scope of this library? Recommendation: decide before any Python or Go consumer
  needs visuals. Until then, state in `docs/architecture.md` that the scope is TypeScript-only.
- **Q8.** Answered: delete the 8 fully merged ones; list the rest. Original question: Delete the 30 merged or abandoned remote branches? Recommendation: yes for the 8 fully merged ones; review
  the codex spike branches first.
- **Q10.** Answered, not an owner question: the core change is deliberate. Visual admission keeps refusing these numbers (PR #58).
- **Q11.** Answered, not an owner question: keep both codes and the check (see N2).
- **Q12.** Answered, not an owner question: the contract holds; Mermaid export now refuses more than 15 nodes (PR #64).
- **Q9.** Answered: yes, starting with the decision records and a one-page vision (slice 31). Original question: Add a `.helix.yml` and HELIX artifacts (vision, PRD, ADRs from the decision table, test plan)?
  Recommendation: yes. Start with ADRs extracted from `docs/architecture.md` and a one-page vision.
- **Q13.** The ADR-002 fixture is a verbatim upstream copy with two home-directory links; its hash is pinned by
  frozen baselines and no repository command regenerates them. Fix upstream and recopy, hand-update the hashes, or
  accept the verbatim copy? Recommendation: fix upstream and recopy; accept the copy until then.
- **Q14.** Mermaid 13.0.0 is a rewrite (N8). Stay on 12.2.0 and record that 13 needs re-qualification, or take
  13 as several slices (carrier checks, native checks on the 13 parse model, regenerated evidence, version text)?
  Recommendation: stay on 12.2.0 now; re-qualify when Mermaid output matters for a consumer.
