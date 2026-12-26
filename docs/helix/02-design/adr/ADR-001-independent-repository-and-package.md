# ADR-001: Independent repository and package

| Field | Value |
| --- | --- |
| Status | Accepted (authorized by the owner) |
| Date | Decision date not recorded; the row first appears in commit `a33f656` (2026-10-29) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Independent repository/package" |

## Context

The visual vocabulary `umf.visual` was first written inside the UMF repository as
UMF pull request #62, commit `351c480` (`UPSTREAM.json`). Core UMF owns the
envelope, registry, serialization and generic validation; the visual library
declares and validates visual meaning on top of it, and renderers draw the result
(`docs/architecture.md`, Level 1 System Context).

## Decision

The visual vocabulary lives in its own repository and ships as its own package,
`@documentdrivendx/umf-visual` (`package.json`). It reaches core only through the
public `@umf/core` package, never through sibling or private source (`AGENTS.md`;
`docs/architecture.md`, Module Boundaries). The recorded rationale is to separate
its lifecycle from core and from rendering.

## Alternatives

- Keep the vocabulary inside the UMF repository, where pull request #62 introduced
  it (`UPSTREAM.json`). Not taken: it would tie visual releases to the core
  lifecycle.

## Consequences

- The library has its own versions, changelog and tag-driven release
  (`CHANGELOG.md`, `docs/releasing.md`, `.github/workflows/release.yml`).
- A boundary check enforces the public-API rule: `bun run check:source`
  (`scripts/check-source.ts`), with negative tests that deny core subpaths and
  sibling source (`docs/architecture.md`, Boundary Check).
- `UPSTREAM.json` records the provenance of the extraction.
- Follow-up recorded in the table: consumers migrate to this package.
