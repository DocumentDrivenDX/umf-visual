# Roadmap

Not commitments; the work most likely next.

- **npm publication** of `@documentdrivendx/umf-visual`: from 0.12.1 releases publish through
  `.github/workflows/publish-npm.yml` with trusted publishing, gated on the repository variable `NPM_PUBLISH`.
  Still pending: the package owner publishes the first version by hand and sets up the trusted publisher
  ([releasing](docs/releasing.md), One-time setup). `@umf/core` is installed from `@documentdrivendx/umf-core` on npm.
- **Editable host integrations** (PowerPoint, Google Slides, Miro) are experimental: planning/import code is unit-tested
  but no CI job drives a live host. Qualifying them needs a host test environment.
- **Presentation quality**: more Lini/Mermaid/Graphviz views per vocabulary form; Mermaid E/R for unspecified
  identification is refused today.
- **Known vocabulary limits** in frozen 1.0.0 (15-node cap, restricted IDs, four cardinalities, early-year dates) are fixed
  in explicit 1.1.0+ models; the default authoring model stays 1.0.0 until an opt-in default change is decided.
