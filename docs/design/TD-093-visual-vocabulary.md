# TD-093: Visual vocabulary extension

## Scope

Implement opt-in `umf.visual` 1.1.0 as CONTRACT-083 defines it: package, payload schema, semantic
validation, typed TypeScript API, the example set and tests. Rendering is out of scope.

## Technical Approach

Register one vocabulary at document scope, following TD-077 (dashboard). One payload per
document keeps identity simple: the visual's id is the document's subject, and every item id
lives in one namespace, so a walkthrough step can focus any item without a sort qualifier.

The payload schema checks shape: closed enums, required fields, id pattern, one value key per
comparison value. It does not set `additionalProperties: false`; the semantic walker reports
unknown keys as `VISUAL_UNKNOWN`, as the dashboard walker does. Rules that depend on the kind
or on other items (form membership, kind blocks, references, cycles, form rules, dates and
values) are semantic, so each failure has its own code rather than a generic structure error.

Composition advice (`VISUAL_DENSITY`, `VISUAL_SPLIT`) is computed outside the registry. Core
sets `complete` false on any diagnostic, so emitting density as a warning would make ordinary
visuals of eight or more nodes uneditable. The registry keeps only a resource limit
(`VISUAL_SIZE`: 500 nodes, 10,000 connections per list); how many nodes read well is advice that
a profile such as HELIX's may enforce (review of UMF #62, 2026-10-30).

Dates are built with `setUTCFullYear` rather than `Date.UTC`, which reads years 0–99 as
1900–1999; the month-length check and the epoch value use the same construction, so years
0000–9999 validate and order as written.

Exact multiplicities sit beside the four cardinalities rather than replacing them: a renderer
that draws crow's feet keeps reading the markers, a source's `2..5` survives as bounds and text,
and the validator rejects any disagreement instead of choosing one. Field ids are scoped to their
entity so a schema's column identity need not fit the visual-wide namespace.

Optionality in a flow is carried by the walkthrough's `when: optional`, not by a field on nodes
or edges. It describes runs of the flow rather than an item's finish, so it does not belong beside
`status`, and it needs no new version. CONTRACT-083 states the form and renderer expectations;
`fixtures/visual/patterns/` holds worked examples and `tests/visual/optional-flow-step.test.ts`
checks them. Adding a node-level flag later is a minor version with a frozen snapshot of the
previous one.

## Component Changes

### New: `spec/extensions/visual/`

`schema.json`, the authored definition, and `package.json` (scopes `["document"]`, semantic
validation, evidence `tests/visual/vocabulary.test.ts`), whose embedded schema
`scripts/generate.ts` writes from `schema.json`.

### New: `scripts/generate.ts` and `src/extensions/visual/generated.ts`

The generator turns the schema into the manifest's copy and into TypeScript: one entry of
`VisualDefs` per definition, and `VisualShape` for the payload. `--check`, run by
`check:source` and the pre-commit hook, fails without writing when an output is stale.

### New: `src/extensions/visual/index.ts`

Public type names (aliases of the generated shapes), the kind-to-forms table (checked against
the schema), the semantic validator and the API. Form rules are one table of functions keyed by
form, so adding a form is a schema enum change, a regeneration, a table row and a test.

### Modified: `src/index.ts`

Exports the extension.

### New: `fixtures/visual/`

`inventory/`: one JSON document per visuals-inventory row with a target kind, derived from
HELIX's `architecture-model.toml` and from `sources/`, a fictional example system (Beacon, a
support desk's reply drafter: its architecture model, migrations, CI workflows, ticket states
and estate) that stands in for the inventory's pilot system (source path and digest recorded).
Rows whose target is "embed X" reuse X and have no document of their own; rows that stay
tables have none. `forms/`: one document per form the inventory does not exercise. Both sets
are built by `~/Documents/visuals/build-umf-visual-fixtures.py` (outside this repository,
because it reads the HELIX checkout) and checked in as data.

## API/Interface Design

CONTRACT-083 §API. Names mirror the dashboard extension (`inspect…`, `read…Document`,
`write…Document`, `get…`, `edit…`).

## Data Model Changes

None to core.

## Integration Points

`@ux-builder/visuals` imports the types and `inspectVisual`; documentor writes documents and may
check structure with `schema.json`.

### External Dependencies

None added.

## Security

Payloads are untrusted data. Validation runs no code from the document; evidence paths are
retained and never opened.

## Performance

Validation is linear in items, plus cycle walks bounded by node count (≤ 500, the resource
limit).

## Testing

`tests/visual/vocabulary.test.ts`: every fixture round-trips and is complete (AC1); a mutation
table checks each code independently (AC2); unknown fields (AC3); atomic edits (AC4); advice
(AC5); exact multiplicities and field ids (AC6). `tests/generate.test.ts`: generated outputs
match the schema, and a changed schema changes both (AC7). The source check must pass.

## Migration & Rollback

New vocabulary; removing it touches no other extension.

## Implementation Sequence

1. Schema and package. 2. Semantics and API. 3. Fixtures. 4. Tests and audits. 5. Ledger.

## Risks

Renderers may need fields M3 reveals; those are minor versions. The id pattern admits
underscores, which the PRD's `[a-z0-9-]+` did not; architecture-model ids require them.

## Versioned extraction integration

Package v0.1.0 already shipped vocabulary 1.0.0. Freeze its manifest, schema and validator in versioned assets; register both versions. Preserve default creation, native import receipts and public schema aliases at 1.0.0. Expose explicit 1.1.0 creation and copy-on-upgrade validation. See CONTRACT-083 for the version boundary.
