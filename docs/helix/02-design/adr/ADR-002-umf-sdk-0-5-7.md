# ADR-002: Use the UMF SDK 0.5.7 public release

| Field | Value |
| --- | --- |
| Status | Superseded by [ADR-003](ADR-003-umf-sdk-0-10-24.md) |
| Date | Decision date not recorded; the row first appears in commit `a33f656` (2026-10-29); marked superseded in commit `5e7978a` (2026-12-12) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Use SDK 0.5.7 public release" |

## Context

The extracted library needs UMF core for the document envelope, registry and
generic validation (`docs/architecture.md`, Level 1 System Context). Under
[ADR-001](ADR-001-independent-repository-and-package.md) it may not depend on
private or sibling core source.

## Decision

Depend on the released UMF SDK 0.5.7: at commit `a33f656`, `package.json` points
`@umf/core` at the `umf-v0.5.7` release tarball `umf-sdk.tgz`. The recorded
rationale is to avoid a private source dependency. The original status was
"Bootstrap choice" with the follow-up "Expand version matrix through evidence".

## Alternatives

- Import core from a private or sibling source checkout. Rejected by the rationale
  above and by the boundary rule in `AGENTS.md`.

## Consequences

- The 0.5.7 SDK was one JavaScript file, `dist/umf.js`, with no operating-system
  list, so every Node or Bun platform could import it (`README.md`, Install).
- Commit `5e7978a` (2026-12-12) moved `@umf/core` to the `umf-v0.10.18` release
  and marked this decision superseded; [ADR-003](ADR-003-umf-sdk-0-10-24.md)
  records the current choice.
