# ADR-005: The schema is the authored definition

| Field | Value |
| --- | --- |
| Status | Accepted (table status: Adopted for 1.1.0) |
| Date | Decision date not recorded; the row first appears in commit `3139590` (2026-10-29, pull request #7) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Schema as authored definition" |

## Context

The vocabulary needs one authored source for its embedded schema, manifest and
TypeScript shapes. The intended single authority, a definition authored in the UMF
metamodel ([ADR-007](ADR-007-umf-authored-model.md)), needs a UMF metamodel
compiler that has not been published (`UPSTREAM.json`, knownIssues).

## Decision

`spec/extensions/visual/schema.json` is the authored definition. `bun run generate`
(`scripts/generate.ts`) writes the manifest `spec/extensions/visual/package.json`
and the TypeScript shapes `src/extensions/visual/generated.ts` from it, and
`bun run check:source` fails when any generated file is out of date
(`scripts/check-source.ts`). Frozen versions keep their own schemas under
`spec/extensions/visual/<version>/` (`package.json` exports).

## Alternatives

- Author the definition in the UMF metamodel. Planned, waiting for the compiler
  ([ADR-007](ADR-007-umf-authored-model.md)).

## Consequences

- Schema, manifest and types cannot drift silently; the check runs locally, in the
  pre-commit hook and in CI (`docs/architecture.md`, Boundary Check).
- The catalog reads the exact parsed schema as the language reference
  (`docs/contracts/CONTRACT-085-visual-catalog.md`).
- Semantic pairing rules for kinds and forms live in TypeScript, not in the flat
  schema enums (`CONTRACT-085`).
- Follow-up recorded in the table: await the published UMF metamodel compiler.
