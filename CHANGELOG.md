# Changelog

## 0.2.0

安装日期与性能修复。

- The expanded card now shows each plugin's install date. The plugin manager keeps no install timestamp, so the panel records the directory creation time the first time it sees a plugin and keeps that value in `state.json`; a reinstalled directory never rewrites history.
- Fixed sluggish responses while the panel is open. The host used to ship the manager's entire record set — including the plugin-entry list the client never reads — on every inventory read. That payload was megabytes per visit and it stalled everything else the same server had to answer, so actions issued from the panel (such as revealing an install path) waited behind it. The inventory is now projected onto the fields the panel renders, and repeated row metadata no longer carries a second copy of its package icon.
- Inventory reads are cached for a few seconds and concurrent reads collapse into one, so reloading the page no longer re-scans every installed manifest. Any forwarded action clears the cache, so a mutation is visible on the next read.
- Version checks now drain through a pool of three instead of firing every registry lookup at once. Thirty plugins no longer occupy the whole server while they all wait on npm.

## 0.1.0

- Initial release.
- Full-page plugin console: search, filter (all / enabled / disabled / updatable), sort, local notes, install paths.
- Enable / disable, update and two-step uninstall through the profile's own `pluginManager`.
- Update detection aligned with the official plugin page: only installable newer versions count as "updatable"; version checks run in parallel after load.
- Circular SVG loading spinner.
- MIT license, npm publish metadata, market index example.
