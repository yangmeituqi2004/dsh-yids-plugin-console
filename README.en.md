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
- **Skill Management**: a read-only "Skill Management" view beside the "Updatable" filter lists the installed skill catalog (name, routing description, source, invocation flags, instruction path and approximate catalog token cost), with search and copy/reveal path actions; it does not change DSH's on-demand skill loading.
- **Install path**: click to reveal in your file explorer, plus a copy button.
- **Instant reopen**: list and version results are cached across mounts; version results stay fresh for 10 minutes. The host also caches inventory reads for a few seconds and merges concurrent ones, so a page reload no longer re-scans every installed manifest.

## Install

Recommended: the package is published to the public npm registry, and DSH's plugin page resolves npm sources directly.

```sh
dsh plugin add dsh-yids-plugin-console
```

You can pin a version or pick a specific source:

```sh
dsh plugin add dsh-yids-plugin-console@0.3.5
```

Or pin to a source commit, which keeps the source and version verifiable — edits take effect immediately without republishing:

```sh
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-yids-plugin-console#6e5f1da2ea5d51f30fa37aa3147d8b2f5bba6646"
```

## Compatibility

- DSH `>=0.2.0 <0.4.0`
- Node.js `^22.19.0 || >=24.0.0`

## License

[MIT](LICENSE)
