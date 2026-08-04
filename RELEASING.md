# Releasing ClaudeHopper

Publishing is automated via GitHub Actions (`.github/workflows/publish.yml`).
You never need a Marketplace token on your own machine.

## One-time setup

1. Create a Marketplace Personal Access Token (PAT) for the `TheHumanRace`
   publisher: https://dev.azure.com → User settings → Personal access tokens →
   scope **Marketplace: Manage**, expiry up to 1 year.
2. In the GitHub repo: **Settings → Secrets and variables → Actions → New
   repository secret**, name `VSCE_PAT`, paste the token.
3. (Optional) To also publish to Open VSX for Cursor/Windsurf/VSCodium users,
   add an `OVSX_PAT` secret from https://open-vsx.org. If absent, that step is
   skipped automatically.

## Every release

```sh
# 1. bump the version
npm version patch            # or: minor / major — edits package.json + commits
# 2. push commit + tag; the tag is what triggers publishing
git push origin main --follow-tags
```

`npm version` bumps `package.json`, commits, and creates a matching `vX.Y.Z`
tag. Pushing the tag runs the workflow: it verifies the tag matches
`package.json`, compiles, and publishes. Watch it under the repo's **Actions**
tab.

## Manual fallback

If CI is unavailable:

```sh
npx vsce login TheHumanRace   # paste PAT once
npx vsce publish              # publishes the version in package.json
```
