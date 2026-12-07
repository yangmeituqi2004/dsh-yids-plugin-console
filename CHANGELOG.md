# Changelog

## 0.2.0

- The expanded card now shows each plugin's install date. The plugin manager keeps no install timestamp, so the panel records the directory creation time the first time it sees a plugin and keeps that value in `state.json`; a reinstalled directory never rewrites history.

## 0.1.0

- Initial release.
- Full-page plugin console: search, filter (all / enabled / disabled / updatable), sort, local notes, install paths.
- Enable / disable, update and two-step uninstall through the profile's own `pluginManager`.
- Update detection aligned with the official plugin page: only installable newer versions count as "updatable"; version checks run in parallel after load.
- Circular SVG loading spinner.
- MIT license, npm publish metadata, market index example.
