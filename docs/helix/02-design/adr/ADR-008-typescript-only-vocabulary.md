# ADR-008: The visual vocabulary stays TypeScript-only for now

| Field | Value |
| --- | --- |
| Status | Accepted (decided by the owner) |
| Date | 2026-12-25 |
| Source | Owner decision on the repository alignment review |

## Context

UMF core is a Rust SDK shipped as a native addon for Node and Bun and as WASM for
browsers ([ADR-003](ADR-003-umf-sdk-0-10-24.md); `README.md`, Install). The visual
vocabulary's validation, interchange and presentation are written in TypeScript in
this library: `src/extensions/visual`, `src/interchange` and `src/presentation`
(`docs/architecture.md`, Module Boundaries). The question was whether those should
move into the shared Rust core so that consumers in other languages could use them.

## Decision

The visual vocabulary stays TypeScript-only for now. Validation, interchange and
presentation live in this TypeScript library, not in the shared Rust core. The
decision is revisited before any Python or Go consumer needs visuals.

## Alternatives

- Move the visual vocabulary into the shared Rust core. Not taken now; it is the
  option to revisit when a Python or Go consumer needs visuals.

## Consequences

- Python and Go consumers have no visual API until this decision is revisited.
- The library keeps depending on core only through the public `@umf/core` API
  ([ADR-001](ADR-001-independent-repository-and-package.md)).
- The Scope section of `docs/architecture.md` states this decision; that edit is a
  separate change (pull request #67).
