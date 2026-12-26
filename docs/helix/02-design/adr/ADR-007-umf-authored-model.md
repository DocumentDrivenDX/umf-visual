# ADR-007: Author the visual model in UMF

| Field | Value |
| --- | --- |
| Status | Proposed (table status: Planned) |
| Date | Decision date not recorded; the row first appears, as "UMF-authored model and native adapters", in commit `a33f656` (2026-10-29) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "UMF-authored model" |

## Context

Today the JSON schema is the authored definition
([ADR-005](ADR-005-schema-as-authored-definition.md)). UMF intends to describe
vocabularies in its own metamodel, which would give the visual model a single
authority shared with core.

## Decision (proposed)

Author the visual definition in `umf.metamodel` and generate the schema and types
from it. This is planned, not implemented: authoring the definition in
`umf.metamodel` waits for UMF to publish its compiler (`UPSTREAM.json`,
knownIssues), and UMF-authored metamodel authority remains a subsequent governed
change (`docs/architecture.md`, Scope). The recorded rationale is a single
authority.

## Alternatives

- Keep the JSON schema as the authored definition, as today
  ([ADR-005](ADR-005-schema-as-authored-definition.md)).

## Consequences

- No change until a separate model-generation change is framed and accepted (table
  follow-up).
- A future model or profile contract must specify compatibility, typed extension
  ownership and migration of existing documents before it changes current rules
  (`docs/architecture.md`, Common Model, View Profiles and Application Annotations).
