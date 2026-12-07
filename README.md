# dsh-plugin-console

[中文](README.zh.md) | English

A full-page plugin manager for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It adds a **Plugin Console** entry below *Plugins* in the sidebar and gives you one surface to search, sort, annotate, enable/disable, update and uninstall the bundles installed in the current profile — plus each plugin's install path.

> Unofficial community plugin. Developed and maintained independently.

## Features

- **Search** across plugin name, your local note, description and registered module names.
- **Filter**: all / enabled / disabled / updatable. The *updatable* filter matches the official plugin page: only bundles that actually have an **installable** newer version (declares a bundle, not deprecated/prerelease, compatible with the running DSH).
- **Sort**: manual order (drag with the ↑↓ buttons, stored locally), by name, or by state.
- **Enable / disable** via the profile's own `pluginManager`, identical to the official plugin page.
- **Details**: click a card title to expand source, update path, install spec, errors and registered rows.
- **Update**: version checks run in parallel right after load; installable versions are listed for one-click `updateBundle`.
- **Uninstall**: two-step confirmation, hides the row immediately, remembers the removal locally so it never flashes back on a stale inventory read.
- **Local notes**: per-plugin notes that never touch the plugin package.
- **Install path**: click to reveal in your file explorer, plus a copy button.

## Install

From npm (once published):

```sh
dsh plugin --profile desktop add dsh-plugin-console
```

From source (build artifacts are committed):

```sh
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-plugin-console#main"
```

Restart DSH once after a bundle install. For local development:

```sh
dsh plugin --profile desktop add link:/path/to/dsh-plugin-console
```

Uninstall:

```sh
dsh plugin --profile desktop remove dsh-plugin-console
```

Note: `remove` deletes the dependency but does **not** write back the patch layer. Remove the `insert` line for `dsh-plugin-console` from the profile's `cordis.patch.yml` by hand.

## Compatibility

- DSH `>=0.2.0 <0.3.0`
- Node.js `^22.19.0 || >=24.0.0`

## How it works

This is a DSH **bundle plugin** with two halves:

- `index.js` (Host): serves a local HTTP API under `/dsh-plugin-console`. It reads the profile inventory and forwards every mutation to the profile's own `pluginManager`, so it never becomes a second writer of profile state and never edits `cordis.patch.yml` itself.
- `client.js` (Client): injects the sidebar entry and the full-page React panel.

Notes, manual order and removal marks are stored in `<DSH home>/plugin-admin/state.json` on this machine only; they never enter the plugin package and survive plugin upgrades.

The `dsh.bundle.patch` in `package.json` points to `cordis.patch.yml`, which mounts the bundle.

## Development

```sh
npm install
npm run check       # syntax check + tests
npm run pack:check  # verify the published file list
```

## Publishing to the plugin market

1. Publish to npm: `npm publish --access public` (the repo URLs and author are already set to `yangmeituqi2004`).
2. Submit to the community index: [dsh-plugin-index plugin-add](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml). Requirements: public source, npm-installable, a license. `market/index.example.json` is a format-1 reference — after publishing, confirm each version's `publishTimestamp` matches the real npm publish time (Unix seconds).
3. Optionally enable the **Custom plugin indexes** bundle in DSH and add your index URL under Plugins → Discover.

## License

[MIT](LICENSE)
