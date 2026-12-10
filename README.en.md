# dsh-yids-plugin-console

[中文](README.md) | English

A full-page plugin manager for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It adds a **Plugin Console** entry below *Plugins* in the sidebar and gives you one surface to search, sort, annotate, enable/disable, update and uninstall the bundles installed in the current profile — plus each plugin's install path.

## Screenshots

**Plugin list** — search, filters (all / enabled / disabled / updatable), sort, toggle, uninstall and version list:

![Plugin list](docs/screenshots/plugin-list.png)

**Updatable & details** — switch to "Updatable" and expand a card to see source, update path, install spec and registered rows:

![Updatable filter and details](docs/screenshots/updatable-details.png)

**Search & notes** — search by keyword and write a local-only note per plugin:

![Search and notes](docs/screenshots/search-and-note.png)

## Features

- **Search** across plugin name, local note, description and registered module names.
- **Filter**: all / enabled / disabled / updatable. The *updatable* filter matches the official plugin page: only bundles that actually have an **installable** newer version (declares a bundle, not deprecated/prerelease, compatible with the running DSH).
- **Sort**: manual order (↑↓ buttons, stored locally), by name, or by state.
- **Enable / disable** via the profile's own `pluginManager`, identical to the official page.
- **Details**: click a card title to expand source, update path, install spec, install date, errors and registered rows.
- **Update**: version checks run through a small pool (three at a time) after load; installable versions are listed for one-click `updateBundle`.
- **What changed**: every version row has a "what changed" button that opens a release-notes dialog, listing each version newest first with its title, date and notes. Notes come from GitHub Releases (repository read from the install spec, or from the packaged `package.json`), falling back to the `CHANGELOG.md` inside the package, and merging both — so a version released before its release page is written still has an entry. Remote text is rendered as plain text; HTML in it is never executed.
- **Uninstall**: two-step confirmation, hides the row immediately and remembers the removal locally.
- **Local notes**: per-plugin notes that never touch the plugin package.
- **Install path**: click to reveal in your file explorer, plus a copy button.
- **Instant reopen**: list and version results are cached across mounts; version results stay fresh for 10 minutes. The host also caches inventory reads for a few seconds and merges concurrent ones, so a page reload no longer re-scans every installed manifest.

## Install

Recommended: the package is published to the public npm registry, and DSH's plugin page resolves npm sources directly.

```sh
dsh plugin add dsh-yids-plugin-console
```

You can pin a version or pick a specific source:

```sh
dsh plugin add dsh-yids-plugin-console@0.3.2
```

Or pin to a source commit, which keeps the source and version verifiable — edits take effect immediately without republishing:

```sh
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-yids-plugin-console#6e5f1da2ea5d51f30fa37aa3147d8b2f5bba6646"
```

## Releasing

1. Update `CHANGELOG.md`, adding the new version at the top.
2. `npm version patch` (or `minor` / `major`): bumps `package.json` and creates the `vX.Y.Z` tag.
3. `npm test && npm run pack:check`.
4. `npm publish` — `publishConfig` already sets `access` and `registry`. You can also leave it to CI: creating the GitHub Release publishes it (next step). Either way works.
5. Create the GitHub Release: `gh release create vX.Y.Z --generate-notes`. `.github/workflows/publish.yml` listens for `release: published` and runs `npm publish --access public` with OIDC provenance (no long-lived token needed).
6. Update `versions` and `publishTimestamp` in `market/index.example.json`.

## Listing

DSH ships no built-in plugin market; index sources are registered by the user, so "listing" means publishing your `market/index.json` at a static URL:

- This repo serves the same index on GitHub Pages: `https://yangmeituqi2004.github.io/dsh-yids-plugin-console/market/index.json`.
- Open **Custom plugin index** under **Bundles → Experimental bundles** in DSH, then add that URL on the Discover page via **Manage index sources**. The plugin then shows on Discover and through the `plugin_market` tool.
- Index requirements: `format: 1`, UTF-8 JSON, 2xx with no redirect; `title` needs at least `en`; every plugin needs at least one `version` carrying `version`, `publishTimestamp` (Unix seconds) and `source` (`npm` or `git`); icons may be inlined as `data:` (≤32 KiB) or served over `https:` — cross-origin icons must use https.
- The package `dsh-yids-plugin-console` is also published directly at `https://www.npmjs.com/package/dsh-yids-plugin-console` (`dsh plugin add dsh-yids-plugin-console`).

## Compatibility

- DSH `>=0.2.0 <0.4.0`
- Node.js `^22.19.0 || >=24.0.0`

## License

[MIT](LICENSE)
