# ADR-004: Retain the released 1.0.0 semantic baseline

| Field | Value |
| --- | --- |
| Status | Accepted (table status: Compatibility) |
| Date | Decision date not recorded; the current row first appears in commit `3139590` (2026-10-29, pull request #7). Its predecessor, "Retain #62 semantic baseline", appears in commit `a33f656` (2026-10-29) |
| Source | `docs/architecture.md`, Decisions and Tradeoffs table, row "Retain released 1.0.0 semantic baseline" |

## Context

Package v0.1.0 had already published `umf.visual` 1.0.0 when the review fixes from
UMF pull request #62 arrived (`docs/architecture.md`, Versioned review fixes). Known
1.0.0 limits are the 15-node cap, restricted ids, four cardinalities and
early-year dates (`README.md`; `ROADMAP.md`).

## Decision

The released 1.0.0 schema, manifest, validator and fixture bytes stay unchanged.
Fixes and additions ship as new versions (1.1.0 through 1.8.0) that register
beside it. `visualPackage`, `VISUAL_VERSION`, `./schema`, `./manifest` and default
creation keep designating 1.0.0; callers opt in through the third
`createVisualDocument` argument or `upgradeVisualDocument`
(`docs/contracts/CONTRACT-083-visual-vocabulary.md`, Released compatibility and API). The
recorded rationale is to make movement reviewable.

## Alternatives

- Fix the 1.0.0 behaviour in place. Not taken: 1.0.0 was already published, and the
  table's follow-up forbids a silent default change.
- Change the default authoring model to a newer version. Deferred: the default
  stays 1.0.0 until an opt-in default change is decided (`ROADMAP.md`).

## Consequences

- 1.0.0 stays registered with its exact released schema and semantic validator;
  fields added in 1.1.0 are kept as unknown content, never interpreted under 1.0.0
  (`CONTRACT-083`, Released compatibility).
- Native import defaults and retained-source receipts remain 1.0.0 (`CONTRACT-083`).
- Callers who need the corrected limits must opt in to 1.1.0 or later (`README.md`).
