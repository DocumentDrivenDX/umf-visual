# Releasing

A release is a tag `vX.Y.Z`. CI builds it once, and the tarball it attests is what goes to GitHub and to npm.
The package is published only to npm, as `@documentdrivendx/umf-visual`. This repository publishes nothing to
PyPI or crates.io.

## Every release

1. In a PR, bump `version` in `package.json` and add a `## X.Y.Z - date` section to `CHANGELOG.md`. Merge it.
2. Tag the merge commit and push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. `release.yml` runs the tests, builds, packs, installs the tarball in a fresh project and runs the README
   quickstart. It fails if the tag differs from `package.json` or if `package.json` sets `private`. It then
   creates the GitHub Release with the tarball, `SHA256SUMS` and a build provenance attestation.
4. If the repository variable `NPM_PUBLISH` is `true`, `release.yml` then dispatches `publish-npm.yml` on `main`
   for the tag. That workflow downloads the release tarball and checks it against `SHA256SUMS` and the
   attestation, which must come from `release.yml` running on that tag. It checks the packed name and version
   and that the package is not `private`. Then it runs `npm publish` with npm trusted publishing (OIDC). No npm token is stored anywhere. npm adds its own
   provenance statement. If that version is already on npm, the run does nothing and succeeds.

`publish-npm.yml` always runs from `main`, even for an older tag, so a fix to the publish steps also works for
releases that already exist. To publish an existing release by hand, or to retry one:

```sh
gh workflow run publish-npm.yml --ref main -f tag=vX.Y.Z
```

npm does not let you publish a version over a previous one. To fix a bad release, make a new patch release.

## One-time setup (package owner)

npm only lets you add a trusted publisher to a package that already exists. So someone with publish rights in
the npm `@documentdrivendx` scope has to publish the first version by hand. That needs an npm account with 2FA.
After that, CI publishes.

0.12.0 cannot be the first npm version: its tarball was packed with `"private": true`, and npm refuses it. Use
0.12.1, which has the same library code.

1. Check the tarball you are about to publish. It must be the one CI built and attested:

   ```sh
   mkdir umf-visual-0.12.1 && cd umf-visual-0.12.1
   gh release download v0.12.1 --repo DocumentDrivenDX/umf-visual
   shasum -a 256 -c SHA256SUMS      # or: sha256sum -c SHA256SUMS
   gh attestation verify documentdrivendx-umf-visual-0.12.1.tgz --repo DocumentDrivenDX/umf-visual \
     --signer-workflow DocumentDrivenDX/umf-visual/.github/workflows/release.yml --source-ref refs/tags/v0.12.1
   ```

2. Publish it by path. Use `./`, because npm reads a bare `dir/name.tgz` as a GitHub repository. Use npm
   11.5.1 or later.

   ```sh
   npm login
   npm whoami
   npm publish ./documentdrivendx-umf-visual-0.12.1.tgz --access public
   npm view @documentdrivendx/umf-visual versions
   ```

   You cannot add `--provenance` to a publish from your own computer. Later versions published from CI carry npm
   provenance.

3. Allow only `main` to use the `npm` environment. Without this, anyone with write access could run a changed
   `publish-npm.yml` from another branch, and npm would accept it:

   ```sh
   gh api -X PUT repos/DocumentDrivenDX/umf-visual/environments/npm \
     -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
   gh api -X POST repos/DocumentDrivenDX/umf-visual/environments/npm/deployment-branch-policies -f name=main -f type=branch
   gh api repos/DocumentDrivenDX/umf-visual/environments/npm/deployment-branch-policies   # lists only main
   ```

4. Add the trusted publisher. It must name this repository, the workflow file `publish-npm.yml` (not
   `release.yml`) and the environment `npm`. You can do it on npmjs.com (package Settings, Trusted Publisher,
   GitHub Actions) or with npm 11.15 or later. Naming the environment means npm accepts only runs that the
   step 3 branch policy has allowed:

   ```sh
   npm trust github @documentdrivendx/umf-visual --repo DocumentDrivenDX/umf-visual \
     --file publish-npm.yml --env npm --allow-publish
   npm trust list @documentdrivendx/umf-visual
   ```

   npm allows one trusted publisher per package. Then, in the package's npm settings, you can require 2FA and
   disallow tokens, so that only the trusted publisher can publish.

5. Turn on publishing from CI: `gh variable set NPM_PUBLISH --body true --repo DocumentDrivenDX/umf-visual`.
   If you want an approval before each publish, add required reviewers to the repository's `npm` environment.

To check the setup without a new release, dispatch `publish-npm.yml` for the version you published by hand. It
should verify the tarball and stop, reporting that the version is already on npm. That run does not get as far
as the npm login. The trusted publisher is first used for real by the next release.
