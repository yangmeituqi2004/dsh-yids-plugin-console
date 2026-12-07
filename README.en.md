# dsh-plugin-console

[中文](README.md) | English

A full-page plugin manager for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It adds a **Plugin Console** entry below *Plugins* in the sidebar and gives you one surface to search, sort, annotate, enable/disable, update and uninstall the bundles installed in the current profile — plus each plugin's install path.

> Unofficial community plugin. Developed and maintained independently.

## Screenshots

**Sidebar entry** — after installation, "Plugin Console" appears below "Plugins":

![Sidebar entry](docs/screenshots/sidebar-entry.png)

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
- **Details**: click a card title to expand source, update path, install spec, errors and registered rows.
- **Update**: version checks run in parallel after load; installable versions are listed for one-click `updateBundle`.
- **Uninstall**: two-step confirmation, hides the row immediately and remembers the removal locally.
- **Local notes**: per-plugin notes that never touch the plugin package.
- **Install path**: click to reveal in your file explorer, plus a copy button.
- **Instant reopen**: list and version results are cached across mounts; version results stay fresh for 10 minutes.

## Install

```sh
dsh plugin --profile desktop add dsh-plugin-console
# or from source
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-plugin-console#main"
```

Restart DSH once after installing a bundle. Uninstall: `dsh plugin --profile desktop remove dsh-plugin-console` (also remove its `insert` line from the profile's `cordis.patch.yml` by hand).

## Compatibility

- DSH `>=0.2.0 <0.3.0`
- Node.js `^22.19.0 || >=24.0.0`

## License

[MIT](LICENSE)
