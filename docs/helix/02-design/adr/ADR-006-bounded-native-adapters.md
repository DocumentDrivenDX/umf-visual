# ADR-006: Bounded native adapters

| Field | Value |
| --- | --- |
| Status | Accepted (table status: CONTRACT-086) |
| Date | Decision date not recorded; the row first appears in commit `10fdb00` (2026-10-29, pull request #3). Its predecessor, "UMF-authored model and native adapters", appears in commit `a33f656` (2026-10-29) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Bounded native adapters" |

## Context

Authors want to export a visual to Graphviz DOT, Mermaid and Lini and import those
formats back. Each native language has meaning the vocabulary does not express, and
each tool lacks some vocabulary concepts (`docs/architecture.md`, Typed Model
Evolution).

## Decision

Native interchange covers explicit, versioned profiles for `dot`, `mermaid` and
`lini`, each naming its subset and directions; declaring a profile does not claim
all syntax of the language or acceptance by an untested engine version
(`docs/contracts/CONTRACT-086-native-interchange.md`, Scope and Boundaries).
Strict mode is the default; `allow-reported-loss` permits only reported losses.
Unsupported meaning is reported before any renderer runs, and import keeps the
original native source in a companion so exact replay is possible (`README.md`,
Native interchange; `docs/architecture.md`, Data Flow). The recorded rationale is
explicit native scope and preservation.

## Alternatives

- Claim general support for each native language. Rejected by CONTRACT-086.
- Plan the adapters together with the UMF-authored model, as the original row did.
  Split: the adapters shipped under CONTRACT-086 while the model stays planned
  ([ADR-007](ADR-007-umf-authored-model.md)).

## Consequences

- Unsupported content produces located diagnostics instead of silent loss
  (`README.md`).
- Native input is limited to 256 KiB, and native source cannot register or execute
  code (`README.md`; `docs/architecture.md`, Construction Policy).
- Native engines run only in scripts and tests; the nightly CI job renders every
  catalog example with the real engines (`README.md`, Status; `.github/workflows/ci.yml`).
- Follow-up recorded in the table: US-094 and native and browser evidence.
