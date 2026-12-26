# ADR-003: Use the UMF SDK 0.10.24 public release

| Field | Value |
| --- | --- |
| Status | Accepted (supersedes [ADR-002](ADR-002-umf-sdk-0-5-7.md)) |
| Date | 2026-12-12 for the move to the 0.10 line (commit `5e7978a`, 0.10.18); 2026-12-25 for 0.10.24 (commit `29213fc`, pull request #58) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Use SDK 0.10.24 public release" |

## Context

[ADR-002](ADR-002-umf-sdk-0-5-7.md) chose a public core release over private
source. Core then moved to a Rust SDK distributed as one npm package with a native
addon for Node and Bun and a WASM build for browsers (`README.md`, Install).

## Decision

`@umf/core` is `npm:@documentdrivendx/umf-core@0.10.24` (`package.json`), the
`umf-v0.10.24` release, used through its public API only. The steps were 0.10.18
(commit `5e7978a`), 0.10.19 (commit `b0c729c`) and 0.10.24 (commit `29213fc`).
The recorded rationale is unchanged: avoid a private source dependency.

## Alternatives

- Stay on the 0.5.7 JavaScript SDK ([ADR-002](ADR-002-umf-sdk-0-5-7.md)), which
  imported on every platform. Superseded.
- Import private or sibling core source. Rejected, as in ADR-002.

## Consequences

- Node and Bun load a native addon built for Linux x64, Linux arm64 and macOS
  arm64; Windows and Intel Macs fail at import (`README.md`, Install).
- Browser callers serve `umf_core_wasm_bg.wasm` beside the bundle (table
  follow-up). The browser drawing entry now loads a 47 MB engine plus a 7.1 MB glue
  file, a known step back from 0.11.0 that is not solved (`README.md`, Quickstart).
- 0.10.24 admits every binary64 number in `copyJson`, so visual admission applies
  its own number rule (refusing non-finite numbers, negative zero and unsafe
  integers) at every public copy of caller input (commit `29213fc`; `CHANGELOG.md`).
