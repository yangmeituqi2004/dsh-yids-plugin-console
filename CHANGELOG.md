# Changelog

## 0.3.5

- Added a read-only **Skill Management** view next to the "Updatable" filter: 「Skill管理」/「Skill Management」. It shows the host's installed skill catalog — name, routing description, source, provider, invocation flags, absolute instruction path and an approximate catalog token cost — with copy/reveal path actions and a "返回插件列表" / "Back to plugins" button.
- The new `/skills` route is read-only and inherits the single host-session gate. It reports `unavailable` when the host has no skills service, and never changes skill loading preferences or the host's on-demand skill loader; DSH already selects skills on demand from their catalog descriptions.

## 0.3.4

- Removed the "发布" (releasing) and "上架" (listing) sections from README.md and README.en.md. npm displays the README snapshot from publish time, so this version republishes the package to refresh the npm page.

## 0.3.3

CI 自动发布链路验证。

- 将 npm 包与 GitHub Actions workflow `publish.yml` 绑定为 trusted publisher，使 GitHub Release 触发的 CI 可通过 OIDC 直接发布到 npm，无需在仓库内存放 npm token、也不再受账号 2FA 交互限制。
- 本版本内容与 0.3.2 一致，用于端到端验证 Release → `publish.yml` → npm 的自动发布链路。

## 0.3.2

上架与安装方式。

- Added `dsh plugin add dsh-yids-plugin-console` as the primary install path. The package resolves from the public registry, so the README no longer opens with a commit-pinned GitHub spec — that form stays documented as the way to pin a source review.
- The market index is now served from GitHub Pages at `https://yangmeituqi2004.github.io/dsh-yids-plugin-console/market/index.json`, and `.github/workflows/pages.yml` deploys `market/` on every push that touches it. Adding that URL as an index source is the whole of "listing" — DSH ships no central registry.
- `npm test` used `node tests/*.test.mjs`, which neither cmd nor a POSIX shell expands for Node: the glob reached Node as a literal path and the run died with `MODULE_NOT_FOUND`. Both `test` and `check` now use `node --test "tests/*.test.mjs"`, which resolves the glob itself.
- Corrected the README release steps: creating the GitHub Release is what triggers `.github/workflows/publish.yml`, rather than following a manual `npm publish`.

## 0.3.1

体积与上架。

- The published tarball dropped from 1.4 MB to 912 kB. The three screenshots in `docs/` were 1.37 MB of that — more than the code itself — and are now 1200 px wide, which still exceeds the width the README renders them at. Nothing else in the bundle changed.
- Published to the public registry for the first time, so `npx dsh-yids-plugin-console` and the market entry's install spec now resolve from npmjs.org rather than a local directory.

## 0.3.0

更新内容。

- The update row now has a "what changed" button next to the update button. The host resolves each plugin's release history and the panel shows it in a dialog: the latest version first, every version's title and date, and its release notes.
- GitHub Releases is the preferred source. The repository is read from the install spec, or from the package.json a plugin ships when the spec names none, and the notes arrive with the version, title, date, body and link. A failed or missing lookup falls through to the CHANGELOG shipped inside the package.
- Both sources are merged: a version present in GitHub Releases keeps the maintainer's prose and inherits a title, date or body only where the release left it blank; a version only the package knows is kept as well. A release page that lags behind the package no longer leaves the installed version with no entry at all.
- The shipped CHANGELOG is parsed into one entry per version heading, so the dialog works offline too. An entry with no written notes says so instead of leaving a gap.
- Lookups are cached for five minutes, so reopening a dialog is instant. A failure is not cached at all.
- A GitHub lookup that fails — a timeout, a rate limit, a deleted or private repository — is now its own state instead of being reported as "this plugin publishes no release notes". The dialog shows the reason and a retry button. A failure is never cached at all, so the next open retries; plugins whose repository publishes releases but whose lookup was silently swallowed used to render an empty dialog permanently.
- A transient failure (timeout, 429, 502/503/504) is retried once after 400 ms before the lookup is called failed. One dropped request is no longer enough to blank the dialog.
- Every panel route now requires a live host session. The routes are mounted on the shared webserver, where the index gate never runs, so before this change any local process could call them without a cookie: read the profile's plugin inventory, and enable, disable, update or uninstall a plugin. A refused request now gets a 401 in the panel's own JSON shape, and a host that cannot offer the check refuses as well — "no way to verify" never reads as "verified".
- `engines.dsh` widened to `>=0.2.0 <0.4.0` so the bundle loads on DSH 0.2.x as well as 0.3.x.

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
