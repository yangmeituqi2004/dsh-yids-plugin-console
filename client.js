window.__ModuleLoader__.load({
  id: 'dsh-yids-plugin-console',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback, useRef } = React
    const { Fragment } = React

    /** Sidebar entry id and main panel key. */
    const PANEL_ID = 'plugin-admin'
    /** Root route served by this bundle's Host half. */
    const ROUTE = '/dsh-yids-plugin-console'
    /** Locale namespace owned by this bundle. */
    const NS = 'pluginAdmin'

    /** Cross-mount cache. PanelPage unmounts every time the user leaves the
     * panel and remounts on return; keeping this at module scope (evaluated
     * once) lets a returning user see the previous inventory instantly
     * instead of waiting for a fresh network round trip.
     */
    const PANEL_CACHE = { inventory: undefined, versions: {}, notes: {} }
    /** How long a cached `listVersions` result stays fresh, in milliseconds. */
    const VERSIONS_TTL = 10 * 60 * 1000
    /** How many registry lookups may be in flight at the same time. */
    const VERSION_CHECK_CONCURRENCY = 3
    /** How long a cached release-note answer stays fresh, in milliseconds. */
    const NOTES_TTL = 5 * 60 * 1000

    /** Whether a timestamped cache entry is still within its TTL. */
    function isFresh(entry, ttl, now) {
      return typeof entry?.at === 'number' && now - entry.at < ttl
    }

    /** Flatten the timestamped version cache into the map the renderer reads. */
    function hydrateVersions(versions) {
      const out = {}
      if (versions !== undefined && versions !== null) {
        for (const [name, entry] of Object.entries(versions)) out[name] = entry.result
      }
      return out
    }

    const zh = {
      panel: '插件管理',
      title: '插件管理',
      subtitle: '管理这个配置文件里已安装的插件：搜索、排序、备注、启停、更新与卸载。',
      search: '搜索插件名、备注或描述',
      refresh: '刷新',
      refreshing: '正在读取…',
      all: '全部',
      enabled: '已启用',
      disabled: '已停用',
      updatable: '可更新',
      sortLabel: '排序',
      sortManual: '手动顺序',
      sortName: '按名称',
      sortState: '按状态',
      countOf: '共',
      countUnit: (total) => `个插件`,
      countMatched: '匹配',
      notePlaceholder: '备注（例如：登录依赖、勿动、实验性…）',
      pathLabel: '安装路径',
      openPath: '在文件资源管理器中打开',
      openingPath: '正在打开…',
      copy: '复制',
      copied: '已复制',
      moveUp: '上移',
      moveDown: '下移',
      enable: '启用',
      disable: '停用',
      checking: '正在检查更新…',
      update: '更新',
      updating: '更新中…',
      remove: '卸载',
      removing: '卸载中…',
      confirmRemove: '确认卸载',
      cancel: '取消',
      latest: '已是最新',
      noVersions: '没有可用版本',
      noInstallable: '有新版本，但没有可直接安装的版本（预发布 / 已弃用 / 与当前 DSH 不兼容）',
      skippedVersions: (count) => `另有 ${count} 个版本不可直接安装`,
      loadFailed: '读取插件列表失败',
      retry: '重试',
      restartRequired: '需要重启 DSH 才能生效',
      applied: '已生效',
      removed: '已卸载',
      removeFailed: '卸载失败',
      readOnly: '由安装包管理，只读',
      thirdParty: '第三方',
      officialTag: '内置',
      missing: '文件缺失',
      notInstalled: '未安装',
      empty: '没有匹配的插件',
      removeHint: '卸载会从配置文件移除这个插件，可随时重新安装。',
      versionListTitle: '选择版本',
      notesAction: '更新内容',
      notesTitle: '更新详情',
      notesLoading: '正在读取更新内容…',
      notesEmpty: '这个插件没有提供更新说明：既没有发布 Release，安装目录里也没有 CHANGELOG。',
      notesFailed: '读取更新内容失败',
      notesRetry: '重试',
      notesClose: '关闭',
      notesCurrent: '当前版本',
      notesNewer: '新版本',
      notesOlder: '旧版本',
      notesFromGithub: '来自 GitHub Releases',
      notesFromBoth: '来自 GitHub Releases 与本地 CHANGELOG',
      notesFromChangelog: '来自本地 CHANGELOG',
      notesNoBody: '这个版本没有写更新说明',
      errorPrefix: '操作失败：',
      hiddenNote: '备注不会同步到插件本身，只保存在本机。',
      detailsTitle: '详细信息',
      rowsTitle: '注册的行',
      availabilityLabel: '来源',
      sourceLabel: '安装来源',
      updateLabel: '更新方式',
      installedAtLabel: '安装日期',
      errorLabel: '错误',
      none: '无',
      expand: '展开详情',
      collapse: '收起详情',
      jump: '跳转',
      jumpNative: '打开 DSH 原生插件页',
      jumpUnavailable: 'DSH 原生插件页还没打开，先打开左侧「插件」页再试',
      skillManage: 'Skill管理',
      pluginsBack: '返回插件列表',
      skillTitle: 'Skill 管理',
      skillSubtitle: 'DSH 已按任务按需检索并加载 skill。这里列出当前可用的全部 skill：名称、描述、来源、文件路径与目录约耗。',
      skillSearch: '搜索 skill 名称、描述、来源或路径',
      skillSource: '来源',
      skillPath: '文件路径',
      skillTokens: '目录约耗',
      skillTokensUnit: 'token',
      skillWhenToUse: '使用时机',
      skillEmpty: '没有匹配的 skill',
      skillLoading: '正在读取 skill 列表…',
      skillFailed: '读取 skill 列表失败',
      skillUnavailable: '当前宿主没有暴露 skills 注册服务',
      skillOnDemandNote: '按需启动是 DSH 的默认行为：执行任务前检索目录，按任务描述选择并加载对应 skill 的正文，无需额外设置。',
      skillOpenPath: '在文件资源管理器中打开',
      skillCopyPath: '复制路径',
      skillCopiedPath: '已复制',
      skillClose: '关闭',
      skillNoPath: '虚拟 skill（无文件路径）',
    }

    const en = {
      panel: 'Plugin Manager',
      title: 'Plugin Manager',
      subtitle: 'Manage the plugins installed in this profile: search, reorder, annotate, toggle, update, and remove.',
      search: 'Search name, note, or description',
      refresh: 'Refresh',
      refreshing: 'Reading…',
      all: 'All',
      enabled: 'Enabled',
      disabled: 'Disabled',
      updatable: 'Updatable',
      sortLabel: 'Sort',
      sortManual: 'Manual order',
      sortName: 'By name',
      sortState: 'By state',
      countOf: '',
      countUnit: (total) => `plugin${total === 1 ? '' : 's'}`,
      countMatched: 'matching',
      notePlaceholder: 'Note (for example: sign-in dependency, do not touch, experimental…)',
      pathLabel: 'Install path',
      openPath: 'Reveal in file explorer',
      openingPath: 'Opening…',
      copy: 'Copy',
      copied: 'Copied',
      moveUp: 'Move up',
      moveDown: 'Move down',
      enable: 'Enable',
      disable: 'Disable',
      checking: 'Checking for updates…',
      update: 'Update',
      updating: 'Updating…',
      remove: 'Remove',
      removing: 'Removing…',
      confirmRemove: 'Confirm removal',
      cancel: 'Cancel',
      latest: 'Up to date',
      noVersions: 'No versions available',
      noInstallable: 'Newer versions exist, but none can be installed directly (prerelease / deprecated / incompatible with this DSH)',
      skippedVersions: (count) => `${count} more version${count === 1 ? '' : 's'} cannot be installed directly`,
      loadFailed: 'Could not read the plugin list',
      retry: 'Retry',
      restartRequired: 'Restart DSH to apply this change',
      applied: 'Applied',
      removed: 'Removed',
      removeFailed: 'Removal failed',
      readOnly: 'Managed by the installation',
      thirdParty: 'Third party',
      officialTag: 'Built in',
      missing: 'Files missing',
      notInstalled: 'Not installed',
      empty: 'No plugin matches',
      removeHint: 'Removal drops this plugin from the profile; you can install it again at any time.',
      versionListTitle: 'Choose a version',
      notesAction: 'What changed',
      notesTitle: 'Release notes',
      notesLoading: 'Reading release notes…',
      notesEmpty: 'No release notes for this plugin: it publishes no releases and ships no changelog.',
      notesFailed: 'Could not read release notes',
      notesRetry: 'Retry',
      notesClose: 'Close',
      notesCurrent: 'Installed',
      notesNewer: 'Newer',
      notesOlder: 'Older',
      notesFromGithub: 'From GitHub Releases',
      notesFromBoth: 'From GitHub Releases and the local changelog',
      notesFromChangelog: 'From the local changelog',
      notesNoBody: 'This release has no description',
      errorPrefix: 'Action failed: ',
      hiddenNote: 'Notes stay on this machine and are not written into the plugin itself.',
      detailsTitle: 'Details',
      rowsTitle: 'Registered rows',
      availabilityLabel: 'Source',
      sourceLabel: 'Install spec',
      updateLabel: 'Update path',
      installedAtLabel: 'Installed',
      errorLabel: 'Error',
      none: 'None',
      expand: 'Expand details',
      collapse: 'Collapse details',
      jump: 'Jump',
      jumpNative: 'Open in the native DSH plugin page',
      jumpUnavailable: 'The native Plugins page is not loaded yet — open it from the sidebar first',
      skillManage: 'Skill Management',
      pluginsBack: 'Back to plugins',
      skillTitle: 'Skill Management',
      skillSubtitle: 'DSH already discovers and loads skills on demand. This page lists every available skill: name, description, source, file path, and approximate catalog cost.',
      skillSearch: 'Search skill name, description, source, or path',
      skillSource: 'Source',
      skillPath: 'File path',
      skillTokens: 'Catalog ~',
      skillTokensUnit: 'tokens',
      skillWhenToUse: 'When to use',
      skillEmpty: 'No skill matches',
      skillLoading: 'Reading skill list…',
      skillFailed: 'Could not read the skill list',
      skillUnavailable: 'This host does not expose the skills registry',
      skillOnDemandNote: 'On-demand loading is DSH’s default: before a task it searches the catalog and loads only the matching skill bodies. No extra configuration is needed.',
      skillOpenPath: 'Reveal in file explorer',
      skillCopyPath: 'Copy path',
      skillCopiedPath: 'Copied',
      skillClose: 'Close',
      skillNoPath: 'Virtual skill (no file path)',
    }

    /** Mirror the official plugin page so both panels read as one surface. */
    const CSS = `
      @keyframes dsh-pa-spin { to { transform: rotate(360deg); } }
      .dsh-pa-page {
        --dsh-pa-inset: clamp(24px, 4vw, 48px);
        display: flex;
        flex-direction: column;
        align-items: center;
        box-sizing: border-box;
        height: 100%;
        padding: 0 var(--dsh-pa-inset);
        color: var(--dsw-alias-label-primary);
      }
      @media (max-width: 767px) { .dsh-pa-page { --dsh-pa-inset: 20px; } }
      .dsh-pa-page > * { flex: none; width: 100%; max-width: 960px; }
      .dsh-pa-page > .dsh-pa-body {
        flex: 1;
        min-height: 0;
        width: calc(100% + 2 * var(--dsh-pa-inset));
        max-width: none;
        margin-inline: calc(-1 * var(--dsh-pa-inset));
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        box-sizing: border-box;
        padding: 0 var(--dsh-pa-inset) 48px;
        overflow-x: hidden;
        overflow-y: auto;
        position: relative;
      }
      .dsh-pa-body > * { flex: none; width: 100%; max-width: 960px; }

      .dsh-pa-head { padding: 28px 0 20px; display: flex; flex-direction: column; gap: 6px; }
      .dsh-pa-title { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600; letter-spacing: -0.01em; }
      .dsh-pa-sub { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }

      .dsh-pa-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .dsh-pa-search {
        flex: 1 1 240px; min-width: 180px; height: 34px; box-sizing: border-box;
        padding: 0 12px; border-radius: var(--dsw-radius-md, 10px);
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px;
      }
      .dsh-pa-search::placeholder { color: var(--dsw-alias-label-caption); }
      .dsh-pa-search:focus-visible { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }

      .dsh-pa-btn {
        display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px;
        border-radius: var(--dsw-radius-md, 10px); border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
        font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap;
      }
      .dsh-pa-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .dsh-pa-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsh-pa-btn:disabled { opacity: 0.55; cursor: default; }
      .dsh-pa-btn[data-variant='danger'] { color: var(--dsw-alias-state-error-primary); }
      .dsh-pa-btn[data-variant='danger']:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); }

      .dsh-pa-chips { display: flex; gap: 6px; flex-wrap: wrap; }
      .dsh-pa-chip {
        height: 28px; padding: 0 11px; border-radius: 999px; font: inherit; font-size: 12px;
        border: 1px solid var(--dsw-alias-border-l2); background: transparent;
        color: var(--dsw-alias-label-secondary); cursor: pointer;
      }
      .dsh-pa-chip[aria-pressed='true'] {
        background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary);
        border-color: var(--dsw-alias-border-selected);
      }
      .dsh-pa-chip:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

      .dsh-pa-select {
        height: 28px; padding: 0 8px; border-radius: 999px; font: inherit; font-size: 12px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary); cursor: pointer;
      }
      .dsh-pa-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

      .dsh-pa-list { display: flex; flex-direction: column; gap: 10px; }
      .dsh-pa-card {
        display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 12px;
        padding: 14px; border-radius: var(--dsw-radius-lg, 14px);
        background: var(--dsw-alias-card-fill); border: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-pa-card[data-state='disabled'] { background: var(--dsw-alias-settings-card-fill); }
      .dsh-pa-card[data-state='disabled'] .dsh-pa-name { color: var(--dsw-alias-label-secondary); }
      .dsh-pa-card[data-expanded='true'] { border-color: var(--dsw-alias-border-selected); }

      .dsh-pa-art {
        width: 40px; height: 40px; border-radius: 10px; overflow: hidden; flex: none;
        display: grid; place-items: center;
        background: var(--dsw-alias-card-tile-fill); border: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-tertiary);
      }
      .dsh-pa-art > img { width: 100%; height: 100%; object-fit: cover; display: block; }

      .dsh-pa-main { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
      .dsh-pa-line { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
      .dsh-pa-name { font-size: 14px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }
      .dsh-pa-ver { font-size: 12px; color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; }
      .dsh-pa-desc { font-size: 12.5px; line-height: 19px; color: var(--dsw-alias-label-secondary); margin: 0; overflow-wrap: anywhere; }

      .dsh-pa-tags { display: flex; gap: 6px; flex-wrap: wrap; }
      .dsh-pa-tag {
        font-size: 11px; line-height: 18px; padding: 0 7px; border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-tertiary);
      }
      .dsh-pa-tag[data-tone='ok'] { color: var(--dsw-alias-state-done-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-done-primary) 40%, transparent); }
      .dsh-pa-tag[data-tone='warn'] { color: var(--dsw-alias-state-business-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 40%, transparent); }
      .dsh-pa-tag[data-tone='bad'] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent); }

      .dsh-pa-path {
        display: flex; align-items: center; gap: 8px; min-width: 0;
      }
      .dsh-pa-path > code {
        flex: 1; min-width: 0; font-family: var(--dsw-font-mono, ui-monospace, monospace);
        font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
        background: var(--dsw-alias-markdown-code-block); border-radius: 6px; padding: 2px 7px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext;
        cursor: pointer; border: 1px solid transparent;
      }
      .dsh-pa-path > code:hover { color: var(--dsw-alias-link); border-color: var(--dsw-alias-border-l2); }
      .dsh-pa-path > code:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsh-pa-path-opened { position: relative; }
      .dsh-pa-mini {
        height: 24px; padding: 0 8px; font-size: 11.5px; border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l2); background: transparent;
        color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 11.5px; cursor: pointer;
      }
      .dsh-pa-mini:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-pa-mini:disabled { opacity: 0.45; cursor: default; }
      .dsh-pa-mini:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

      .dsh-pa-note {
        width: 100%; box-sizing: border-box; min-height: 32px; resize: vertical;
        padding: 6px 9px; border-radius: 8px; font: inherit; font-size: 12.5px; line-height: 19px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
      }
      .dsh-pa-note::placeholder { color: var(--dsw-alias-label-caption); }
      .dsh-pa-note:focus-visible { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }

      @media (max-width: 400px) {
        .dsh-pa-switch > span:last-child { display: none; }
        .dsh-pa-switch { padding-right: 0; }
      }
      .dsh-pa-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; row-gap: 6px; }

      .dsh-pa-switch {
        display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 4px 0 0;
        min-width: 0; flex: 0 1 auto;
        border: none; background: transparent; color: inherit; font: inherit; font-size: 12px;
        cursor: pointer;
      }
      .dsh-pa-switch:disabled { opacity: 0.45; cursor: default; }
      .dsh-pa-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 999px; }
      .dsh-pa-track {
        width: 36px; height: 20px; border-radius: 999px; position: relative; flex: none;
        background: var(--dsw-alias-border-l3); transition: background 120ms ease;
      }
      .dsh-pa-switch[aria-checked='true'] .dsh-pa-track { background: var(--dsw-alias-brand-primary); }
      .dsh-pa-knob {
        position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
        background: var(--dsw-alias-bg-layer-1); transition: transform 120ms ease;
      }
      .dsh-pa-switch[aria-checked='true'] .dsh-pa-knob { transform: translateX(16px); }

      .dsh-pa-versions {
        border-top: 1px dashed var(--dsw-alias-border-l2); padding-top: 8px;
        display: flex; flex-direction: column; gap: 6px;
      }
      .dsh-pa-versions > .dsh-pa-dim { font-size: 12px; color: var(--dsw-alias-label-caption); }
      .dsh-pa-versionrow { display: flex; align-items: center; gap: 8px; font-size: 12px; }
      .dsh-pa-versionrow > span { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .dsh-pa-versions-empty { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

      /* Release notes live in a dialog: eight versions of prose would bury the
         card that opened them. */
      .dsh-pa-modal {
        position: fixed; inset: 0; z-index: 2100;
        display: grid; place-items: center;
        padding: 28px 24px;
        overflow: auto;
        background: rgba(0, 0, 0, 0.46);
        animation: dsh-pa-fade 140ms ease-out;
      }
      .dsh-pa-dialog {
        position: relative;
        width: min(680px, 100%);
        max-height: min(84vh, 780px); min-height: 0;
        display: flex; flex-direction: column; overflow: hidden;
        border-radius: var(--dsw-radius-lg, 14px); border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-1); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
        animation: dsh-pa-rise 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      @keyframes dsh-pa-fade { from { opacity: 0 } to { opacity: 1 } }
      @keyframes dsh-pa-rise {
        from { opacity: 0; transform: translateY(10px) scale(0.985) }
        to { opacity: 1; transform: none }
      }
      .dsh-pa-dialog-head {
        display: flex; align-items: flex-start; gap: 12px; padding: 16px 18px 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-pa-dialog-title { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; }
      .dsh-pa-dialog-sub { margin: 3px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
      .dsh-pa-dialog-close {
        margin-left: auto; flex: none; width: 28px; height: 28px; border-radius: 8px;
        border: 1px solid var(--dsw-alias-border-l2); background: transparent; cursor: pointer;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 15px; line-height: 1;
      }
      .dsh-pa-dialog-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-pa-dialog-close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsh-pa-dialog-body { overflow-y: auto; min-height: 0; padding: 4px 18px 18px; }
      .dsh-pa-dialog-state {
        display: flex; align-items: center; justify-content: center; gap: 10px;
        padding: 40px 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary);
      }


      .dsh-pa-jump-btn { flex: 0 0 auto; flex-shrink: 0; min-width: 0; overflow-wrap: anywhere;
        display: inline-flex; align-items: center; flex: none; height: 26px;
        padding: 0 9px; border-radius: 8px; font-size: 12px;
        border: 1px solid var(--dsw-alias-border-l2); background: transparent;
        color: var(--dsw-alias-brand-primary, #0b6bcb); cursor: pointer;
      }
      .dsh-pa-jump-btn:hover {
        border-color: color-mix(in oklab, var(--dsw-alias-brand-primary, #0b6bcb) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in oklab, var(--dsw-alias-brand-primary, #0b6bcb) 10%, transparent);
      }


      .dsh-pa-note-block { padding: 14px 0; border-bottom: 1px dashed var(--dsw-alias-border-l1); }
      .dsh-pa-note-block:last-child { border-bottom: none; padding-bottom: 4px; }
      .dsh-pa-note-block[data-focus='true'] { box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); padding-left: 10px; }
      .dsh-pa-note-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
      .dsh-pa-note-version { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .dsh-pa-note-date { font-size: 11.5px; color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; }
      .dsh-pa-note-text { font-size: 12.5px; line-height: 20px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
      .dsh-pa-note-text p { margin: 0 0 8px; }
      .dsh-pa-note-text p:last-child { margin-bottom: 0; }
      .dsh-pa-note-text ul { margin: 0 0 8px; padding-left: 20px; }
      .dsh-pa-note-text li { margin: 2px 0; }
      .dsh-pa-note-text code {
        font-family: var(--dsw-font-mono, ui-monospace, monospace); font-size: 11.5px;
        background: var(--dsw-alias-markdown-code-block); border-radius: 4px; padding: 1px 4px;
      }
      .dsh-pa-note-text pre {
        margin: 0 0 8px; padding: 8px 10px; border-radius: 8px; overflow-x: auto;
        background: var(--dsw-alias-markdown-code-block); font-size: 11.5px; line-height: 17px;
        font-family: var(--dsw-font-mono, ui-monospace, monospace);
      }
      .dsh-pa-note-text strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .dsh-pa-note-empty { margin: 0; font-size: 12.5px; line-height: 20px; color: var(--dsw-alias-label-caption); }

      .dsh-pa-details {
        border-top: 1px dashed var(--dsw-alias-border-l2); padding-top: 10px;
        display: flex; flex-direction: column; gap: 8px; min-width: 0;
      }
      .dsh-pa-details-title { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-caption); margin: 0; }
      .dsh-pa-detail-row { display: flex; gap: 8px; font-size: 12px; min-width: 0; }
      .dsh-pa-detail-row > .dsh-pa-detail-key { flex: none; width: 108px; color: var(--dsw-alias-label-caption); }
      .dsh-pa-detail-row > .dsh-pa-detail-val { min-width: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-secondary); }
      .dsh-pa-rowlist { display: flex; flex-direction: column; gap: 3px; font-size: 12px; }
      .dsh-pa-rowlist > div { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
      .dsh-pa-rowlist code { font-family: var(--dsw-font-mono, ui-monospace, monospace); font-size: 11px; overflow-wrap: anywhere; }
      .dsh-pa-rowlist .dsh-pa-ver { flex: none; }
      .dsh-pa-err { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }

      /* Loading spinner: a true SVG circle instead of a border box. */
      .dsh-pa-spin { display: inline-block; flex: none; vertical-align: -0.15em; color: var(--dsw-alias-brand-primary); }
      .dsh-pa-spin[data-large='true'] { width: 22px; height: 22px; }
      .dsh-pa-spin-track { opacity: 0.22; }
      .dsh-pa-spin-arc { transform-origin: 12px 12px; animation: dsh-pa-spin 0.8s linear infinite; }

      .dsh-pa-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 48px 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
      .dsh-pa-error { color: var(--dsw-alias-state-error-primary); font-size: 12.5px; line-height: 19px; overflow-wrap: anywhere; }
      .dsh-pa-toast {
        position: sticky; bottom: 12px; align-self: center; max-width: 640px;
        padding: 8px 12px; border-radius: 10px; font-size: 12.5px;
        background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-primary); box-shadow: 0 6px 20px rgba(0,0,0,0.12);
      }
      .dsh-pa-foot { padding-bottom: 24px; font-size: 11.5px; color: var(--dsw-alias-label-caption); }
    `

    /** Panel glyph: a puzzle piece with a small cog, drawn locally. */
    function PanelIcon({ size }) {
      const px = typeof size === 'number' ? size : 20
      return h(
        'svg',
        { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M9.5 4.5a2 2 0 1 1 4 0V5h2.5a1 1 0 0 1 1 1v2.5h.5a2 2 0 1 1 0 4H17V15a1 1 0 0 1-1 1h-2.5v.5a2 2 0 1 1-4 0V16H7a1 1 0 0 1-1-1v-2.5H5.5a2 2 0 1 1 0-4H6V6a1 1 0 0 1 1-1h2.5v-.5Z',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinejoin: 'round',
        }),
        h('circle', { cx: 12, cy: 11.5, r: 1.6, stroke: 'currentColor', strokeWidth: 1.3 }),
      )
    }

    /** Route root for this app, honouring a mounted base path. */
    function mountPrefix() {
      try {
        const base = document.baseURI
        if (!base) return ''
        const url = new URL(base)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
        return url.pathname.replace(/\/+$/, '')
      } catch {
        return ''
      }
    }

    /** One API call against this bundle's Host half. */
    async function api(path, options) {
      const response = await fetch(`${mountPrefix()}${ROUTE}${path}`, {
        method: options === undefined ? 'GET' : 'POST',
        headers: options === undefined ? undefined : { 'content-type': 'application/json' },
        body: options === undefined ? undefined : JSON.stringify(options),
        cache: 'no-store',
      })
      const text = await response.text()
      let payload
      try {
        payload = JSON.parse(text)
      } catch {
        throw new Error(`unexpected response (${response.status})`)
      }
      if (payload.ok !== true) {
        throw new Error(payload.error?.message ?? `request failed (${response.status})`)
      }
      return payload.data
    }

    /** Copy text to the clipboard without failing the row when denied. */
    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    /** The native Plugins page navigation, present while that page is loaded. */
    let nativeNavigation
    /** Open a bundle on the native DSH plugin page; false when that page is absent. */
    function openNativePlugin(name) {
      const navigation = nativeNavigation
      if (typeof navigation?.openBundle !== 'function') return false
      try {
        navigation.openBundle(name)
        return true
      } catch {
        try {
          if (typeof navigation.openList === 'function') navigation.openList()
        } catch {
          return false
        }
        return false
      }
    }

    let runtimeLocale = 'zh'

    /**
     * Resolve a `LocalizedText` (`string | { en, zh, ... }`) into the display
     * string for the active locale. Rendering the raw value would hand React an
     * object, which throws and blanks the whole page.
     */
    function pickText(value) {
      if (typeof value === 'string') return value === '' ? undefined : value
      if (value === null || typeof value !== 'object') return undefined
      const keys = [runtimeLocale, String(runtimeLocale).split('-')[0], 'zh', 'en']
      for (const key of keys) {
        if (key !== undefined && key !== '' && typeof value[key] === 'string' && value[key] !== '') return value[key]
      }
      for (const key of Object.keys(value)) {
        if (typeof value[key] === 'string' && value[key] !== '') return value[key]
      }
      return undefined
    }

    /**
     * Turn a stored install stamp into a short local calendar date.
     *
     * A missing or unparsable value returns undefined so the caller falls back to
     * "none" instead of inventing a date.
     */
    function formatInstallDate(value) {
      if (typeof value !== 'string' || value === '') return undefined
      const date = new Date(value)
      if (!Number.isFinite(date.getTime())) return undefined
      const pad = (number) => String(number).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    /** A tiny inline spinner reused across buttons and loading states. */
    function Spinner({ large }) {
      const px = large === true ? 22 : 13
      return h(
        'svg',
        { className: 'dsh-pa-spin', width: px, height: px, viewBox: '0 0 24 24', fill: 'none', 'data-large': large === true ? 'true' : undefined, 'aria-hidden': 'true' },
        h('circle', { className: 'dsh-pa-spin-track', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 2.5 }),
        h('circle', { className: 'dsh-pa-spin-arc', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round', strokeDasharray: '42 15' }),
      )
    }

    /**
     * A published version can actually be installed only when it declares a
     * bundle, is not incompatible with this DSH, and is neither deprecated nor
     * a prerelease. This mirrors the official plugin manager's updateCandidate.
     */
    function installableUpdate(version, installed) {
      return Boolean(
        version && version.version !== installed && version.bundle && version.incompatible === undefined
        && version.deprecated === undefined && !version.prerelease,
      )
    }

    /** Pick the first installable newer version, mirroring the official page. */
    function updateCandidate(bundle, result) {
      if (bundle?.update === undefined || result?.status !== 'listed') return undefined
      const installed = result.installed ?? bundle.version
      return (result.versions ?? []).find((item) => installableUpdate(item, installed))?.version
    }

    function BundleCard(props) {
      const { bundle, t, prefs, index, total, busy, onToggle, onRemove, onNote, onMove, onOpenPath, onUpdate, onShowNotes, onJump, versions, path, installedAt } = props
      const [draftNote, setDraftNote] = useState(prefs.notes?.[bundle.name] ?? '')
      const [copied, setCopied] = useState(false)
      const [confirming, setConfirming] = useState(false)
      const [expanded, setExpanded] = useState(false)

      useEffect(() => {
        setDraftNote(prefs.notes?.[bundle.name] ?? '')
      }, [bundle.name, prefs.notes])

      const title = pickText(bundle.meta?.title) ?? bundle.name
      const description = pickText(bundle.description) ?? pickText(bundle.meta?.description)
      const tone = bundle.error !== undefined || bundle.availability === 'missing'
        ? 'bad'
        : !bundle.installed
          ? 'warn'
          : bundle.enabled
            ? 'ok'
            : undefined
      const stateLabel = bundle.error !== undefined
        ? t('missing')
        : !bundle.installed
          ? t('notInstalled')
          : bundle.enabled
            ? t('enabled')
            : t('disabled')
      const locked = bundle.readOnlyReason !== undefined
      const busyHere = busy === 'remove:' + bundle.name
        || busy === 'toggle:' + bundle.name
        || busy === 'update:' + bundle.name

      const commitNote = () => {
        if (draftNote === (prefs.notes?.[bundle.name] ?? '')) return
        onNote(bundle.name, draftNote)
      }

      const copyBubble = (event) => event.stopPropagation()

      const detailBody = () => {
        const detail = (key, value) =>
          h(
            'div',
            { className: 'dsh-pa-detail-row' },
            h('span', { className: 'dsh-pa-detail-key' }, key),
            h('span', { className: 'dsh-pa-detail-val' }, value === undefined || value === null ? t('none') : String(value)),
          )
        const rows = bundle.rows ?? []
        return h(
          'div',
          { className: 'dsh-pa-details' },
          h('p', { className: 'dsh-pa-details-title' }, t('detailsTitle')),
          detail(t('availabilityLabel'), bundle.availability),
          detail(t('updateLabel'), bundle.update ?? t('none')),
          typeof bundle.source === 'string' && bundle.source !== ''
            ? detail(t('sourceLabel'), bundle.source)
            : null,
          installedAt !== undefined ? detail(t('installedAtLabel'), formatInstallDate(installedAt)) : null,
          typeof bundle.error?.message === 'string' && bundle.error.message !== ''
            ? h('div', { className: 'dsh-pa-detail-row' }, h('span', { className: 'dsh-pa-detail-key' }, t('errorLabel')), h('span', { className: 'dsh-pa-err' }, bundle.error.message))
            : null,
          rows.length > 0
            ? h(
                'div',
                null,
                h('p', { className: 'dsh-pa-details-title', style: { margin: '8px 0 3px' } }, t('rowsTitle')),
                h(
                  'div',
                  { className: 'dsh-pa-rowlist' },
                  ...rows.map((row) =>
                    h(
                      'div',
                      { key: row.rowId + ':' + row.moduleName },
                      h('code', null, row.moduleName),
                      h('span', { className: 'dsh-pa-ver' }, row.rowId),
                      h('span', { className: 'dsh-pa-ver' }, row.enabled ? t('enabled') : t('disabled')),
                    ),
                  ),
                ),
              )
            : null,
        )
      }

      return h(
        'article',
        {
          className: 'dsh-pa-card',
          'data-state': bundle.enabled ? 'on' : 'off',
          'data-expanded': expanded ? 'true' : 'false',
        },
        h(
          'div',
          { className: 'dsh-pa-art', 'aria-hidden': 'true' },
          typeof bundle.meta?.icon === 'string' && bundle.meta.icon !== ''
            ? h('img', { src: bundle.meta.icon, alt: '', loading: 'lazy', decoding: 'async' })
            : h('span', null, String(title).slice(0, 1).toUpperCase()),
        ),
        h(
          'div',
          { className: 'dsh-pa-main' },
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-pa-expander',
              style: { appearance: 'none', border: 0, background: 'none', padding: 0, margin: 0, textAlign: 'left', color: 'inherit', font: 'inherit', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, width: '100%' },
              onClick: () => setExpanded((current) => !current),
              'aria-expanded': expanded ? 'true' : 'false',
              title: expanded ? t('collapse') : t('expand'),
            },
            h(
              'div',
              { className: 'dsh-pa-line' },
              h('span', { className: 'dsh-pa-name' }, title),
              bundle.version !== undefined ? h('span', { className: 'dsh-pa-ver' }, bundle.version) : null,
              bundle.official ? h('span', { className: 'dsh-pa-tag' }, t('officialTag')) : h('span', { className: 'dsh-pa-tag' }, t('thirdParty')),
              h('span', { className: 'dsh-pa-tag', 'data-tone': tone }, stateLabel),
              locked ? h('span', { className: 'dsh-pa-tag' }, t('readOnly')) : null,
              h('span', { className: 'dsh-pa-ver', 'aria-hidden': 'true' }, expanded ? '▾' : '▸'),
            ),
            typeof description === 'string' && description !== ''
              ? h(
                  'p',
                  { className: 'dsh-pa-desc' },
                  description.length > 220 ? `${description.slice(0, 220)}…` : description,
                )
              : null,
          ),
          expanded ? detailBody() : null,
          path !== undefined
            ? h(
                'div',
                { className: 'dsh-pa-path' },
                h('code', {
                  role: 'button',
                  tabIndex: 0,
                  title: t('openPath'),
                  onClick: (event) => { event.stopPropagation(); onOpenPath(path) },
                  onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onOpenPath(path) } },
                }, path),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-pa-mini',
                    onClick: (event) => { event.stopPropagation(); copyText(path).then((done) => { if (done) { setCopied(true); window.setTimeout(() => setCopied(false), 1200) } }) },
                  },
                  copied ? t('copied') : t('copy'),
                ),
              )
            : null,
          h('textarea', {
            className: 'dsh-pa-note',
            rows: 1,
            placeholder: t('notePlaceholder'),
            value: draftNote,
            onChange: (event) => setDraftNote(event.target.value),
            onBlur: commitNote,
            onClick: (event) => event.stopPropagation(),
          }),
          h(
            'div',
            { className: 'dsh-pa-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-pa-switch',
                role: 'switch',
                'aria-checked': bundle.enabled ? 'true' : 'false',
                disabled: locked || busyHere || !bundle.installed,
                onClick: (event) => { event.stopPropagation(); onToggle(bundle.name, !bundle.enabled) },
                title: locked ? t('readOnly') : bundle.enabled ? t('disable') : t('enable'),
              },
              h('span', { className: 'dsh-pa-track' }, h('span', { className: 'dsh-pa-knob' })),
              h('span', null, bundle.enabled ? t('disable') : t('enable')),
            ),
            bundle.removable && !locked
              ? confirming
                ? h(
                    'span',
                    { style: { display: 'inline-flex', gap: 6, alignItems: 'center' } },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-pa-btn',
                        'data-variant': 'danger',
                        style: { height: 26, fontSize: 12 },
                        disabled: busy === 'remove:' + bundle.name,
                        onClick: (event) => { event.stopPropagation(); onRemove(bundle.name, true) },
                      },
                      busy === 'remove:' + bundle.name ? h(Fragment, null, h(Spinner, null), t('removing')) : t('confirmRemove'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-pa-mini',
                        onClick: (event) => { event.stopPropagation(); setConfirming(false) },
                      },
                      t('cancel'),
                    ),
                  )
                : h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsh-pa-btn',
                      'data-variant': 'danger',
                      style: { height: 26, fontSize: 12 },
                      disabled: busyHere,
                      onClick: (event) => { event.stopPropagation(); setConfirming(true) },
                      title: t('removeHint'),
                    },
                    t('remove'),
                  )
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-pa-btn dsh-pa-jump-btn',
                style: { height: 26, fontSize: 12 },
                onClick: (event) => { event.stopPropagation(); onJump(bundle.name) },
                title: t('jumpNative'),
              },
              t('jump'),
            ),
            h(
              'div',
              { style: { display: 'flex', gap: 4, marginLeft: 'auto' }, onClick: copyBubble },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-pa-mini',
                  disabled: busyHere || index === 0,
                  onClick: () => onMove(index, -1),
                  title: t('moveUp'),
                },
                '↑',
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-pa-mini',
                  disabled: busyHere || index === total - 1,
                  onClick: () => onMove(index, 1),
                  title: t('moveDown'),
                },
                '↓',
              ),
            ),
          ),
          versions !== undefined
            ? h(VersionList, {
                versions,
                t,
                busy,
                bundleName: bundle.name,
                onUpdate,
                onShowNotes: (version) => onShowNotes(bundle, version),
              })
            : null,
        ),
      )
    }

    /**
     * Release notes per version, in one dialog.
     *
     * GitHub Releases wins when the installed spec points at github: — that is
     * where maintainers actually write changes — and the changelog shipped in
     * the package backs it up. The dialog is the one surface allowed to hold
     * long prose; on the card it is a single entry point.
     */
    function ReleaseNotesDialog(props) {
      const { open, title, versionLabel, blocks, focusVersion, state, message, t, onClose, onRetry } = props
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open, onClose])
      if (!open) return null
      return createPortal(h(
        'div',
        {
          className: 'dsh-pa-modal',
          role: 'presentation',
          onClick: (event) => { if (event.target === event.currentTarget) onClose() },
        },
        h(
          'div',
          { className: 'dsh-pa-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h(
            'div',
            { className: 'dsh-pa-dialog-head' },
            h(
              'div',
              { style: { minWidth: 0 } },
              h('h2', { className: 'dsh-pa-dialog-title' }, title),
              versionLabel !== undefined ? h('p', { className: 'dsh-pa-dialog-sub' }, versionLabel) : null,
            ),
            h('button', { type: 'button', className: 'dsh-pa-dialog-close', onClick: onClose, 'aria-label': t('notesClose'), title: t('notesClose') }, '×'),
          ),
          h(
            'div',
            { className: 'dsh-pa-dialog-body' },
            state === 'loading' ? h('div', { className: 'dsh-pa-dialog-state' }, h(Spinner, null), t('notesLoading')) : null,
            state === 'error'
              ? h(
                  'div',
                  { className: 'dsh-pa-dialog-state', style: { color: 'var(--dsw-alias-state-error-primary)' } },
                  h('div', null, message ?? t('notesFailed')),
                  onRetry === undefined
                    ? null
                    : h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-pa-mini',
                          style: { marginTop: '10px' },
                          onClick: onRetry,
                        },
                        t('notesRetry'),
                      ),
                )
              : null,
            state === 'done'
              ? (blocks.length === 0
                  ? h('div', { className: 'dsh-pa-dialog-state' }, t('notesEmpty'))
                  : blocks.map((block) =>
                      h(
                        'section',
                        { key: block.key, className: 'dsh-pa-note-block', 'data-focus': block.version === focusVersion ? 'true' : undefined },
                        h(
                          'div',
                          { className: 'dsh-pa-note-head' },
                          h('span', { className: 'dsh-pa-note-version' }, block.version),
                          block.date !== undefined ? h('span', { className: 'dsh-pa-note-date' }, block.date) : null,
                          block.tag !== undefined ? h('span', { className: 'dsh-pa-note-date' }, block.tag) : null,
                        ),
                        block.body.length > 0
                          ? h('div', { className: 'dsh-pa-note-text' }, renderMarkdown(block.body))
                          : h('p', { className: 'dsh-pa-note-empty' }, t('notesNoBody')),
                      ),
                    ))
              : null,
          ),
        ),
      ), document.body)
    }

    /**
     * A very small markdown subset.
     *
     * Release notes are prose plus lists and code, not a document: headings and
     * tables stay as escaped text. Rendering raw HTML from a remote server
     * would hand that server a script path into the panel, so text is escaped
     * first and only structure is rebuilt.
     */
    function renderMarkdown(lines) {
      const out = []
      let list = null
      let code = null
      let paragraph = null
      const flushList = () => {
        if (list === null) return
        const items = list
        list = null
        out.push(h('ul', null, ...items))
      }
      const flushParagraph = () => {
        if (paragraph === null) return
        const children = paragraph
        paragraph = null
        out.push(h('p', null, ...children))
      }
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '')
        if (code !== null) {
          if (/^\s*```/.test(line)) {
            out.push(h('pre', null, code.join('\n')))
            code = null
            continue
          }
          code.push(raw)
          continue
        }
        if (/^\s*```/.test(line)) {
          flushParagraph()
          flushList()
          code = []
          continue
        }
        const item = /^\s*[-*+]\s+(.*)$/.exec(line)
        if (item !== null) {
          flushParagraph()
          if (list === null) list = []
          list.push(h('li', null, renderInline(item[1])))
          continue
        }
        if (line.trim() === '') {
          flushParagraph()
          flushList()
          continue
        }
        const heading = /^#{1,6}\s+(.*)$/.exec(line)
        if (heading !== null) {
          flushParagraph()
          flushList()
          out.push(h('p', null, h('strong', null, renderInline(heading[1]))))
          continue
        }
        flushList()
        if (paragraph === null) paragraph = []
        paragraph.push(renderInline(line))
      }
      flushParagraph()
      flushList()
      if (code !== null) out.push(h('pre', null, code.join('\n')))
      return out
    }

    /** `**bold**` and `` `code` `` inside one prose line. */
    function renderInline(text) {
      if (text === '') return null
      const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
      const out = []
      for (const part of parts) {
        if (part === '') continue
        const bold = /^\*\*([^*]+)\*\*$/.exec(part)
        if (bold !== null) {
          out.push(h('strong', null, bold[1]))
          continue
        }
        const code = /^`([^`]+)`$/.exec(part)
        if (code !== null) {
          out.push(h('code', null, code[1]))
          continue
        }
        out.push(part)
      }
      return out
    }

    /**
     * Flatten one `/notes` answer into the blocks the dialog renders.
     *
     * The host sorts newest first; the panel keeps that order and only adds the
     * display fields it can compute locally.
     */
    function notesBlocks(data) {
      const notes = Array.isArray(data?.notes) ? data.notes : []
      return notes.map((note, index) => ({
        key: `${note.version ?? 'unknown'}:${index}`,
        version: typeof note.version === 'string' && note.version !== '' ? note.version : '—',
        date: formatInstallDate(note.publishedAt),
        tag: typeof note.title === 'string' && note.title !== '' ? note.title : undefined,
        body: String(note.body ?? '').replace(/\r\n/g, '\n').split('\n'),
      }))
    }

    function VersionList(props) {
      const { versions, t, busy, bundleName, onUpdate, onShowNotes } = props
      if (versions === null) return null
      if (versions.status !== 'listed') {
        return h(
          'div',
          { className: 'dsh-pa-versions' },
          h('div', { className: 'dsh-pa-dim' }, versions.reason ?? t('noVersions')),
          // A Git install lists no versions, but its releases are exactly what a
          // user needs before reinstalling by hand.
          h(
            'div',
            { className: 'dsh-pa-versions-empty' },
            h(
              'button',
              { type: 'button', className: 'dsh-pa-mini', onClick: () => onShowNotes(versions.installed) },
              t('notesAction'),
            ),
          ),
        )
      }
      const newer = (versions.versions ?? []).filter((item) => item.version !== versions.installed)
      const installable = newer.filter((item) => installableUpdate(item, versions.installed))
      if (newer.length === 0) {
        return h(
          'div',
          { className: 'dsh-pa-versions' },
          h('div', { className: 'dsh-pa-dim' }, t('latest')),
          h('div', { className: 'dsh-pa-versions-empty' },
            h(
              'button',
              { type: 'button', className: 'dsh-pa-mini', onClick: () => onShowNotes(versions.installed) },
              t('notesAction'),
            ),
          ),
        )
      }
      if (installable.length === 0) {
        return h(
          'div',
          { className: 'dsh-pa-versions' },
          h('div', { className: 'dsh-pa-dim' }, t('noInstallable')),
          h('div', { className: 'dsh-pa-versions-empty' },
            h(
              'button',
              { type: 'button', className: 'dsh-pa-mini', onClick: () => onShowNotes(versions.installed) },
              t('notesAction'),
            ),
          ),
        )
      }
      return h(
        'div',
        { className: 'dsh-pa-versions' },
        h('div', { className: 'dsh-pa-dim' }, t('versionListTitle')),
        ...installable.slice(0, 8).map((item) =>
          h(
            'div',
            { key: item.version, className: 'dsh-pa-versionrow' },
            h('span', null, item.version),
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-pa-mini',
                disabled: busy === 'update:' + bundleName,
                onClick: () => onUpdate(item.version),
              },
              busy === 'update:' + bundleName ? h(Fragment, null, h(Spinner, null), t('updating')) : t('update'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-pa-mini',
                onClick: () => onShowNotes(item.version),
                title: t('notesAction'),
              },
              t('notesAction'),
            ),
          ),
        ),
        newer.length > installable.length
          ? h('div', { className: 'dsh-pa-dim' }, t('skippedVersions')(newer.length - installable.length))
          : null,
      )
    }

    const SKILL_CACHE = { data: undefined, at: 0 }
    const SKILLS_TTL = 5000

    function SkillManagementPage(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => (zh[key] ?? key)
      const [loading, setLoading] = useState(SKILL_CACHE.data === undefined)
      const [error, setError] = useState(undefined)
      const [skills, setSkills] = useState(SKILL_CACHE.data?.skills ?? [])
      const [complete, setComplete] = useState(SKILL_CACHE.data?.complete === true)
      const [query, setQuery] = useState('')
      const [expanded, setExpanded] = useState(undefined)
      const [copied, setCopied] = useState(undefined)
      const [toast, setToast] = useState(undefined)
      const alive = useRef(true)
      const toastTimer = useRef(undefined)

      useEffect(() => {
        alive.current = true
        return () => {
          alive.current = false
          if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current)
        }
      }, [])

      const flashToast = useCallback((message) => {
        if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current)
        setToast(message)
        toastTimer.current = window.setTimeout(() => setToast(undefined), 4000)
      }, [])

      const load = useCallback(async (force) => {
        if (!force && SKILL_CACHE.data !== undefined && Date.now() - SKILL_CACHE.at < SKILLS_TTL) {
          setSkills(SKILL_CACHE.data.skills ?? [])
          setComplete(SKILL_CACHE.data.complete === true)
          setError(undefined)
          setLoading(false)
          return
        }
        setLoading(true)
        setError(undefined)
        try {
          const payload = await api('/skills')
          if (!alive.current) return
          SKILL_CACHE.data = payload
          SKILL_CACHE.at = Date.now()
          setSkills(payload.skills ?? [])
          setComplete(payload.complete === true)
        } catch (cause) {
          if (alive.current) setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          if (alive.current) setLoading(false)
        }
      }, [])

      useEffect(() => { void load(false) }, [load])

      const copyPath = useCallback(async (path) => {
        try {
          await navigator.clipboard.writeText(path)
          if (!alive.current) return
          setCopied(path)
          window.setTimeout(() => { if (alive.current) setCopied(undefined) }, 2000)
        } catch {
          flashToast(t('errorPrefix') + path)
        }
      }, [flashToast, t])

      const visible = skills.filter((s) => {
        const q = query.trim().toLowerCase()
        if (q === '') return true
        return `${s.name ?? ''} ${s.description ?? ''} ${s.whenToUse ?? ''} ${s.provider ?? ''} ${s.source ?? ''} ${s.path ?? ''}`
          .toLowerCase().includes(q)
      }).sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))

      const pathOf = (s) => s.path ?? (s.resourceBase?.kind === 'directory' ? s.resourceBase.path : undefined)

      return h(
        'div',
        { className: 'dsh-pa-page' },
        h(
          'header',
          { className: 'dsh-pa-head' },
          h('h1', { className: 'dsh-pa-title' }, t('skillTitle')),
          h('p', { className: 'dsh-pa-sub' }, t('skillSubtitle')),
        ),
        h(
          'div',
          { className: 'dsh-pa-toolbar', style: { paddingBottom: 12 } },
          h('button', { type: 'button', className: 'dsh-pa-btn', onClick: () => {
            if (typeof props.onBack === 'function') return props.onBack()
            nativeNavigation?.openList?.()
          } }, t('pluginsBack')),
          h('input', {
            className: 'dsh-pa-search',
            type: 'search',
            value: query,
            placeholder: t('skillSearch'),
            onChange: (event) => setQuery(event.target.value),
            'aria-label': t('skillSearch'),
          }),
          h(
            'button',
            { type: 'button', className: 'dsh-pa-btn', disabled: loading, onClick: () => void load(true) },
            loading ? h(Fragment, null, h(Spinner, null), t('refreshing')) : t('refresh'),
          ),
        ),
        h(
          'div',
          { className: 'dsh-pa-body' },
          h(
            'div',
            {
              style: {
                fontSize: 12,
                color: 'var(--dsw-alias-label-secondary)',
                padding: '0 2px 10px',
                lineHeight: 1.6,
              },
            },
            t('skillOnDemandNote'),
          ),
          error !== undefined
            ? h('div', { className: 'dsh-pa-card', style: { gridTemplateColumns: '1fr' } }, `${t('skillFailed')}：${error}`)
            : loading
              ? h('div', { className: 'dsh-pa-card', style: { gridTemplateColumns: '1fr' } },
                  h(Fragment, null, h(Spinner, null), t('skillLoading')))
              : skills.length === 0
                ? h('div', { className: 'dsh-pa-card', style: { gridTemplateColumns: '1fr' } }, t('skillUnavailable'))
                : visible.length === 0
                  ? h('div', { className: 'dsh-pa-card', style: { gridTemplateColumns: '1fr' } }, t('skillEmpty'))
                  : h(
                    'div',
                    { className: 'dsh-pa-list' },
                    ...visible.map((skill) => {
                      const path = pathOf(skill)
                      const open = expanded === skill.name
                      return h(
                        'div',
                        { key: skill.name, className: 'dsh-pa-card', style: { gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'flex-start' } },
                        h(
                          'div',
                          { style: { minWidth: 0 } },
                          h('div', { style: { fontWeight: 600, fontSize: 14 } }, skill.name),
                          h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 4, lineHeight: 1.5 } },
                            skill.description ?? ''),
                          h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-caption)', marginTop: 4, wordBreak: 'break-all' } },
                            `${t('skillSource')}: ${skill.provider ?? skill.source ?? '—'} · ${t('skillTokens')} ~${skill.estimatedTokens ?? 0} ${t('skillTokensUnit')}`),
                          path !== undefined
                            ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-caption)', marginTop: 3, wordBreak: 'break-all' } },
                                `${t('skillPath')}: ${path}`)
                            : h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-caption)', marginTop: 3 } }, t('skillNoPath')),
                          open
                            ? h(
                              'div',
                              { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 } },
                              skill.whenToUse
                                ? h('div', null, h('strong', null, `${t('skillWhenToUse')}: `), skill.whenToUse)
                                : null,
                              path !== undefined
                                ? h(
                                  'div',
                                  { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'dsh-pa-mini',
                                      onClick: () => void api('/action', { kind: 'open-path', path }).catch((cause) =>
                                        flashToast(`${t('errorPrefix')}${cause instanceof Error ? cause.message : String(cause)}`)),
                                    },
                                    t('skillOpenPath'),
                                  ),
                                  h(
                                    'button',
                                    { type: 'button', className: 'dsh-pa-mini', onClick: () => void copyPath(path) },
                                    copied === path ? t('skillCopiedPath') : t('skillCopyPath'),
                                  ),
                                )
                                : null,
                              h('div', { style: { color: 'var(--dsw-alias-label-caption)', fontSize: 11 } },
                                `${t('skillSource')}: ${skill.source ?? skill.provider ?? '—'}`),
                            )
                            : null,
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dsh-pa-mini',
                            onClick: () => setExpanded(open ? undefined : skill.name),
                          },
                          open ? t('collapse') : t('expand'),
                        ),
                      )
                    }),
                  ),
          !complete && !loading && error === undefined
            ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-caption)', paddingTop: 8 } }, t('refreshing'))
            : null,
          toast === undefined ? null : h('div', { className: 'dsh-pa-toast' }, toast),
        ),
      )
    }

    function PanelPage(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => (zh[key] ?? key)
      const [skillView, setSkillView] = useState(false)
      const [loading, setLoading] = useState(!PANEL_CACHE.inventory)
      const [error, setError] = useState(undefined)
      const [data, setData] = useState(PANEL_CACHE.inventory?.data ?? undefined)
      const [prefs, setPrefs] = useState(PANEL_CACHE.inventory?.prefs ?? { notes: {}, order: [], hidden: [], removed: [] })
      const [removedLocal, setRemovedLocal] = useState(() => new Set(PANEL_CACHE.inventory?.removed ?? []))
      const [query, setQuery] = useState('')
      const [filter, setFilter] = useState('all')
      const [sort, setSort] = useState('manual')
      const [busy, setBusy] = useState(null)
      const [updateState, setUpdateState] = useState(() => hydrateVersions(PANEL_CACHE.versions))
      const [checkingUpdates, setCheckingUpdates] = useState(false)
      const [dialog, setDialog] = useState(undefined) /* release-notes dialog state */
      const [toast, setToast] = useState(undefined)
      const [toastTone, setToastTone] = useState(undefined)
      const alive = useRef(true)
      const toastTimer = useRef(undefined)
      // Which inventory generation has already had its versions checked. A ref
      // avoids a render cycle and cannot desync from load()'s timing.
      const checkedRef = useRef(PANEL_CACHE.inventory?.generatedAt)
      const checkingRef = useRef(false)

      useEffect(() => {
        alive.current = true
        return () => {
          alive.current = false
          if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current)
        }
      }, [])

      const flashToast = useCallback((message, tone) => {
        if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current)
        setToast(message)
        setToastTone(tone)
        toastTimer.current = window.setTimeout(() => {
          setToast(undefined)
          setToastTone(undefined)
        }, 4000)
      }, [])

      const load = useCallback(async (silent, force) => {
        if (silent !== true) setLoading(true)
        setError(undefined)
        try {
          const payload = await api('/inventory')
          if (!alive.current) return
          const nextPrefs = payload.prefs ?? { notes: {}, order: [], hidden: [], removed: [] }
          const nextRemoved = new Set(nextPrefs.removed ?? [])
          // Write through to the cross-mount cache. A returning user reads
          // these on the next mount without waiting for the network again.
          PANEL_CACHE.inventory = {
            data: payload,
            prefs: nextPrefs,
            removed: [...nextRemoved],
            generatedAt: payload.generatedAt,
          }
          setData(payload)
          setPrefs(nextPrefs)
          // A forced refresh invalidates stale version results so they get
          // re-checked; a silent background refresh keeps them.
          if (force === true) {
            PANEL_CACHE.versions = {}
            setUpdateState({})
            checkedRef.current = undefined
          }
          // Merge, never replace: a removal recorded locally one beat ago
          // (and possibly not yet flushed to disk) must stay hidden even if a
          // stale inventory read comes back without it.
          setRemovedLocal((current) => {
            const next = new Set(current)
            for (const name of nextRemoved) next.add(name)
            return next
          })
        } catch (cause) {
          if (alive.current) setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          if (alive.current) setLoading(false)
        }
      }, [])

      useEffect(() => {
        // With a cache hit, show it instantly and refresh quietly behind the
        // scenes; only the very first visit blocks on the network.
        void load(PANEL_CACHE.inventory !== undefined, false)
      }, [load])

      const savePrefs = useCallback(
        async (next) => {
          setPrefs(next)
          if (PANEL_CACHE.inventory !== undefined) PANEL_CACHE.inventory.prefs = next
          try {
            await api('/prefs', next)
          } catch (cause) {
            if (alive.current) flashToast(`${t('errorPrefix')}${cause instanceof Error ? cause.message : String(cause)}`, 'bad')
          }
        },
        [flashToast, t],
      )

      const run = useCallback(
        async (payload, busyTag, onDone, tone) => {
          setBusy(busyTag)
          setError(undefined)
          try {
            const result = await api('/action', payload)
            const application = result?.application
            if (typeof application === 'string' && application !== 'applied') {
              flashToast(application === 'restart-required' ? t('restartRequired') : application === 'overridden' ? `${t('errorPrefix')}overridden` : undefined, 'warn')
            }
            await onDone?.(result)
            return result
          } catch (cause) {
            const message = `${t('errorPrefix')}${cause instanceof Error ? cause.message : String(cause)}`
            flashToast(message, tone ?? 'bad')
            return undefined
          } finally {
            if (alive.current) setBusy(null)
          }
        },
        [flashToast, t],
      )

      const bundles = data?.bundles ?? []
      const paths = data?.paths ?? {}
      const installDates = data?.installedAt ?? data?.prefs?.installedAt ?? {}

      const displayedBundles = useMemo(() => {
        // A bundle the user removed stays hidden even when the Host still
        // reports it briefly (stale profile write): hide whenever the removal
        // mark exists and the bundle is not (yet) installed again. Only a real
        // reinstall (installed returns true) lifts the mark's effect.
        return bundles.filter((bundle) => {
          if (removedLocal.has(bundle.name) && !bundle.installed) return false
          return true
        })
      }, [bundles, removedLocal])

      const installedCount = displayedBundles.filter((bundle) => bundle.installed).length

      const ordered = useMemo(() => {
        const flat = displayedBundles.filter((bundle) => bundle.installed)
        const rank = new Map()
        const order = prefs.order ?? []
        order.forEach((name, at) => {
          if (!rank.has(name)) rank.set(name, at)
        })
        const withRank = flat.map((bundle, at) => ({ bundle, at, key: rank.has(bundle.name) ? rank.get(bundle.name) : Number.MAX_SAFE_INTEGER }))
        if (sort === 'manual') {
          withRank.sort((left, right) => {
            if (left.key !== right.key) return left.key - right.key
            return left.at - right.at
          })
        } else if (sort === 'name') {
          withRank.sort((left, right) => {
            const leftTitle = String(pickText(left.bundle.meta?.title) ?? left.bundle.name).toLowerCase()
            const rightTitle = String(pickText(right.bundle.meta?.title) ?? right.bundle.name).toLowerCase()
            return leftTitle.localeCompare(rightTitle, 'zh-Hans-CN') || left.bundle.name.localeCompare(right.bundle.name)
          })
        } else {
          withRank.sort((left, right) => {
            const rankOf = (bundle) => (bundle.enabled ? 0 : 1)
            return rankOf(left.bundle) - rankOf(right.bundle) || left.at - right.at
          })
        }
        return withRank
      }, [displayedBundles, prefs.order, sort])

      const visible = useMemo(() => {
        const needle = query.trim().toLowerCase()
        return ordered.filter(({ bundle }) => {
          if (filter === 'enabled' && !bundle.enabled) return false
          if (filter === 'disabled' && bundle.enabled) return false
          if (filter === 'updatable') {
            // Only show plugins whose version check has completed AND confirmed
            // an installable update. bundle.update from the inventory snapshot is
            // not sufficient — it may be stale or imprecise. While checking is
            // still in progress, show the spinner in the body; once all checks
            // finish, the list appears at once.
            if (checkingUpdates) return false
            const result = updateState[bundle.name]
            if (result === undefined) return false
            if (updateCandidate(bundle, result) === undefined) return false
          }
          if (needle === '') return true
          const note = prefs.notes?.[bundle.name] ?? ''
          const haystack = [
            bundle.name,
            pickText(bundle.meta?.title) ?? '',
            pickText(bundle.description) ?? '',
            pickText(bundle.meta?.description) ?? '',
            note,
            ...(bundle.rows ?? []).map((row) => row.moduleName),
            // The host flattens a row's localized meta to `row.title`; older builds
            // still send the raw `row.meta`, so both shapes stay readable.
            ...(bundle.rows ?? []).map((row) => row.title ?? pickText(row.meta?.title) ?? ''),
          ]
            .join('\n')
            .toLowerCase()
          return haystack.includes(needle)
        })
      }, [ordered, query, filter, prefs.notes, updateState, checkingUpdates])

      const onToggle = useCallback(
        (name, enabled) => {
          void run(
            { kind: 'toggle-bundle', name, enabled },
            'toggle:' + name,
            (result) => {
              if (result?.application === 'applied') flashToast(t('applied'), 'ok')
            },
            'bad',
          )
        },
        [run, flashToast, t],
      )

      const onRemove = useCallback(
        (name, confirmed) => {
          if (confirmed !== true) return
          void (async () => {
            const result = await run(
              { kind: 'remove', name },
              'remove:' + name,
              async () => {
                // Local removal first: never flash back.
                setRemovedLocal((current) => {
                  const next = new Set(current)
                  next.add(name)
                  if (PANEL_CACHE.inventory !== undefined) PANEL_CACHE.inventory.removed = [...next]
                  return next
                })
                flashToast(t('removed'), 'ok')
                try {
                  await api('/action', { kind: 'mark-removed', name, value: true })
                } catch {
                  // Best effort: the in-memory filter already hid the plugin.
                }
                delete PANEL_CACHE.versions[name]
                await load(true)
              },
              'bad',
            )
            if (result === undefined) {
              // Removal failed: restore the row.
              setRemovedLocal((current) => {
                const next = new Set(current)
                next.delete(name)
                return next
              })
            }
          })()
        },
        [run, flashToast, t, load],
      )

      const onNote = useCallback(
        (name, note) => {
          const notes = { ...(prefs.notes ?? {}) }
          if (note === '') delete notes[name]
          else notes[name] = note
          void savePrefs({ ...prefs, notes })
        },
        [prefs, savePrefs],
      )

      const onMove = useCallback(
        (index, delta) => {
          const names = visible.map((item) => item.bundle.name)
          const target = index + delta
          if (target < 0 || target >= names.length) return
          const [moved] = names.splice(index, 1)
          names.splice(target, 0, moved)
          const rest = ordered.map((item) => item.bundle.name).filter((name) => !names.includes(name))
          void savePrefs({ ...prefs, order: [...names, ...rest] })
        },
        [visible, ordered, prefs, savePrefs],
      )

      const onOpenPath = useCallback(
        (path) => {
          void (async () => {
            setBusy('open:' + path)
            try {
              const result = await api('/action', { kind: 'open-path', path })
              if (alive.current && result?.opened !== true) {
                flashToast(`${t('errorPrefix')}${t('openPath')}`, 'bad')
              }
            } catch (cause) {
              if (alive.current) flashToast(`${t('errorPrefix')}${cause instanceof Error ? cause.message : String(cause)}`, 'bad')
            } finally {
              if (alive.current) setBusy(null)
            }
          })()
        },
        [flashToast, t],
      )

      const checkBundleVersions = useCallback(
        async (name) => {
          // A lookup performed recently is still valid: skip the network.
          if (isFresh(PANEL_CACHE.versions[name], VERSIONS_TTL, Date.now())) return
          try {
            const result = await api('/action', { kind: 'versions', name })
            PANEL_CACHE.versions[name] = { at: Date.now(), result }
            if (alive.current) setUpdateState((current) => ({ ...current, [name]: result }))
          } catch (cause) {
            const result = { status: 'refused', reason: String(cause) }
            PANEL_CACHE.versions[name] = { at: Date.now(), result }
            if (alive.current) setUpdateState((current) => ({ ...current, [name]: result }))
          }
        },
        [],
      )

      useEffect(() => {
        const gen = data?.generatedAt
        if (loading || gen === undefined || checkedRef.current === gen || checkingRef.current) return
        const targets = (data.bundles ?? []).filter((b) => b.update !== undefined && b.installed)
        // Only mark "checking" while there is real work to do: entries already
        // fresh are skipped by checkBundleVersions' TTL guard.
        const pending = targets.filter((b) => !isFresh(PANEL_CACHE.versions[b.name], VERSIONS_TTL, Date.now()))
        if (pending.length === 0) {
          checkedRef.current = gen
          return
        }
        checkingRef.current = true
        setCheckingUpdates(true)
        // Every registry lookup costs seconds of network time, and a profile with
        // thirty registry plugins fired them all at once — which starved the very
        // server this panel talks to, so unrelated clicks waited behind the queue.
        // A small pool drains the same work without occupying every connection.
        const queue = targets.map((b) => () => checkBundleVersions(b.name))
        const lanes = Array.from(
          { length: Math.min(VERSION_CHECK_CONCURRENCY, queue.length) },
          async () => {
            for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
              await next()
            }
          },
        )
        void Promise.allSettled(lanes).then(() => {
          checkingRef.current = false
          checkedRef.current = gen
          if (alive.current) setCheckingUpdates(false)
        })
      }, [loading, data, checkBundleVersions])

      const onUpdate = useCallback(
        (name, version) => {
          void (async () => {
            await run(
              { kind: 'update', name, version },
              'update:' + name,
              async (result) => {
                if (result?.application === 'applied') flashToast(t('applied'), 'ok')
                setUpdateState((current) => {
                  const next = { ...current }
                  delete next[name]
                  return next
                })
                delete PANEL_CACHE.versions[name]
                await load(true)
              },
              'bad',
            )
          })()
        },
        [run, flashToast, t, load],
      )

      const onShowNotes = useCallback(
        (bundle, focusVersion) => {
          const name = bundle?.name ?? ''
          if (name === '') return
          const title = pickText(bundle.meta?.title) ?? name
          const installed = typeof bundle.version === 'string' ? bundle.version : undefined
          const present = (state, data, message) => {
            const source = data?.source === 'github'
              ? t('notesFromGithub')
              : data?.source === 'both'
                ? t('notesFromBoth')
                : data?.source === 'changelog'
                  ? t('notesFromChangelog')
                  : undefined
            const versionLabel = [
              installed === undefined ? undefined : `${t('notesCurrent')} ${installed}`,
              source,
            ]
              .filter((part) => typeof part === 'string' && part !== '')
              .join(' · ')
            setDialog({
              name,
              title,
              bundle,
              state,
              message,
              versionLabel: versionLabel === '' ? undefined : versionLabel,
              blocks: state === 'done' ? notesBlocks(data) : [],
              focusVersion: focusVersion ?? data?.installed ?? installed,
            })
          }
          const cached = PANEL_CACHE.notes[name]
          if (isFresh(cached, NOTES_TTL, Date.now())) {
            present('done', cached.data)
            return
          }
          present('loading')
          void api(`/notes?name=${encodeURIComponent(name)}`)
            .then((payload) => {
              if (payload?.source === 'error') {
                // A rate-limited or unreachable repository is not the same as a
                // plugin with no notes. Report the failure so the user can retry
                // instead of being told the plugin publishes nothing.
                present('error', payload, `${t('notesFailed')}：${payload.githubFailure ?? ''}`.trim())
                return
              }
              // An empty history is what a failed lookup looks like, so it must
              // not be remembered: caching it is how one dropped request turned
              // into five minutes of "this plugin provides no update notes".
              if (Array.isArray(payload?.notes) && payload.notes.length > 0) {
                PANEL_CACHE.notes[name] = { at: Date.now(), data: payload }
              }
              if (alive.current) present('done', payload)
            })
            .catch((cause) => {
              if (alive.current) present('error', undefined, cause instanceof Error ? cause.message : String(cause))
            })
        },
        [t],
      )

      const body = () => {
        if (loading && data === undefined) {
          return h('div', { className: 'dsh-pa-state' }, h(Spinner, { large: true }), t('refreshing'))
        }
        if (error !== undefined && data === undefined) {
          return h(
            'div',
            { className: 'dsh-pa-state' },
            h('div', { className: 'dsh-pa-error' }, `${t('loadFailed')}：${error}`),
            h('button', { type: 'button', className: 'dsh-pa-btn', onClick: () => void load(false, true) }, t('retry')),
          )
        }
        if (visible.length === 0) {
          if (filter === 'updatable') {
            const allTargets = (data?.bundles ?? []).filter((b) => b.update !== undefined && b.installed)
            const unsettled = checkingUpdates || allTargets.some((b) => updateState[b.name] === undefined)
            if (unsettled) {
              return h('div', { className: 'dsh-pa-state' }, h(Spinner, { large: true }), t('checking'))
            }
          }
          return h('div', { className: 'dsh-pa-state' }, t('empty'))
        }
        return h(
          'div',
          { className: 'dsh-pa-list' },
          ...visible.map(({ bundle }, index) =>
            h(BundleCard, {
              key: bundle.name,
              bundle,
              t,
              prefs,
              index,
              total: visible.length,
              busy,
              path: paths[bundle.name],
              installedAt: installDates[bundle.name],
              versions: updateState[bundle.name],
              onToggle,
              onRemove,
              onNote,
              onMove,
              onOpenPath,
              onUpdate: (version) => onUpdate(bundle.name, version),
              onShowNotes: (version) => onShowNotes(bundle, version),
              onJump: (name) => {
                if (!openNativePlugin(name)) flashToast(t('jumpUnavailable'), 'warn')
              },
            }),
          ),
        )
      }

      if (skillView) return h(SkillManagementPage, { ...props, onBack: () => setSkillView(false) })

      return h(
        'div',
        { className: 'dsh-pa-page' },
        h(
          'header',
          { className: 'dsh-pa-head' },
          h('h1', { className: 'dsh-pa-title' }, t('title')),
          h('p', { className: 'dsh-pa-sub' }, t('subtitle')),
        ),
        h(
          'div',
          { className: 'dsh-pa-toolbar', style: { paddingBottom: 12 } },
          h('input', {
            className: 'dsh-pa-search',
            type: 'search',
            value: query,
            placeholder: t('search'),
            onChange: (event) => setQuery(event.target.value),
            'aria-label': t('search'),
          }),
          h(
            'button',
            { type: 'button', className: 'dsh-pa-btn', disabled: loading, onClick: () => void load(false, true) },
            loading ? h(Fragment, null, h(Spinner, null), t('refreshing')) : t('refresh'),
          ),
        ),
        h(
          'div',
          { style: { paddingBottom: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
          h(
            'div',
            { className: 'dsh-pa-chips' },
            ...['all', 'enabled', 'disabled', 'updatable'].map((id) =>
              h(
                'button',
                {
                  key: id,
                  type: 'button',
                  className: 'dsh-pa-chip',
                  'aria-pressed': filter === id ? 'true' : 'false',
                  onClick: () => setFilter(id),
                },
                t(id),
              ),
            ),
          ),
          h(
            'div',
            { className: 'dsh-pa-chips', style: { marginLeft: 'auto', alignItems: 'center' } },
            h(
              'button',
              { type: 'button', className: 'dsh-pa-btn', style: { height: 28 }, onClick: () => setSkillView(true) },
              t('skillManage'),
            ),
            h('label', { style: { fontSize: 12, color: 'var(--dsw-alias-label-caption)', display: 'inline-flex', gap: 6, alignItems: 'center' } },
              t('sortLabel'),
              h(
                'select',
                {
                  className: 'dsh-pa-select',
                  value: sort,
                  onChange: (event) => setSort(event.target.value),
                  'aria-label': t('sortLabel'),
                },
                h('option', { value: 'manual' }, t('sortManual')),
                h('option', { value: 'name' }, t('sortName')),
                h('option', { value: 'state' }, t('sortState')),
              ),
            ),
            h(
              'span',
              { className: 'dsh-pa-ver' },
              `${t('countOf') ? `${t('countOf')} ` : ''}${installedCount} ${t('countUnit')(installedCount)}` +
                (visible.length === installedCount ? '' : ` · ${t('countMatched')} ${visible.length}`),
            ),
          ),
        ),
        h('div', { className: 'dsh-pa-body' }, body(), toast === undefined ? null : h('div', { className: 'dsh-pa-toast', style: toastTone === 'bad' ? { color: 'var(--dsw-alias-state-error-primary)' } : toastTone === 'ok' ? { color: 'var(--dsw-alias-state-done-primary)' } : undefined }, toast)),
        dialog !== undefined
          ? h(ReleaseNotesDialog, {
              open: true,
              title: dialog.title,
              versionLabel: dialog.versionLabel,
              state: dialog.state,
              message: dialog.message,
              blocks: dialog.blocks,
              focusVersion: dialog.focusVersion,
              t,
              onClose: () => setDialog(undefined),
              onRetry:
                dialog.state === 'error' && dialog.bundle !== undefined
                  ? () => {
                      delete PANEL_CACHE.notes[dialog.name]
                      onShowNotes(dialog.bundle, dialog.focusVersion)
                    }
                  : undefined,
            })
          : null,
        h('div', { className: 'dsh-pa-foot' }, t('hiddenNote')),
      )
    }

    return {
      name: NS,
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.inject(['pluginNavigation'], (scope) => {
          scope.effect(() => {
            nativeNavigation = scope.pluginNavigation
            return () => { nativeNavigation = undefined }
          }, 'dsh-yids-plugin-console: native navigation')
        })
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-yids-plugin-console: dictionaries')
        ctx.effect(() => {
          const sync = () => {
            const next = String(ctx.locale.getLocale())
            runtimeLocale = next === '' ? 'zh' : next
          }
          sync()
          return ctx.locale.subscribe(sync)
        }, 'dsh-yids-plugin-console: locale mirror')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.dshPluginAdmin = 'true'
          style.textContent = CSS
          document.head.append(style)
          return () => style.remove()
        }, 'dsh-yids-plugin-console: styles')

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 1, locale: NS, label: () => ctx.locale.bind(NS)('panel') },
            PanelIcon,
          ),
        )

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, PanelPage),
        )
      },
    }
  },
})