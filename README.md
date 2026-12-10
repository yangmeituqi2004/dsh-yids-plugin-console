# dsh-yids-plugin-console

中文 | [English](README.en.md)

一个给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的整页插件管理器。它在侧栏「插件」下方加一个「插件管理」入口，用一个页面管理当前配置文件里已安装的插件：搜索、排序、备注、启停、更新、卸载，还能看到每个插件的安装路径。

## 效果图

**插件列表** —— 搜索、筛选（全部 / 已启用 / 已停用 / 可更新）、排序、启停、卸载与版本列表：

![插件列表](docs/screenshots/plugin-list.png)

**可更新与详情** —— 切到「可更新」，展开卡片查看来源、更新方式、安装来源与注册行：

![可更新筛选与插件详情](docs/screenshots/updatable-details.png)

**搜索与备注** —— 按关键字搜索插件，并为插件写本机备注：

![搜索与备注](docs/screenshots/search-and-note.png)

## 功能

- **搜索**：插件名、本地备注、描述、注册模块名都参与匹配。
- **筛选**：全部 / 已启用 / 已停用 / 可更新。「可更新」与官方插件页同一套判定：只有确实存在**可安装**新版本（声明了 bundle、非预发布/弃用、与当前 DSH 兼容）的插件才会显示。
- **排序**：手动顺序（↑↓ 调整，存本机）/ 按名称 / 按状态。
- **启用 / 停用**：直接调用 profile 自己的 `pluginManager`，行为与官方插件页一致。
- **详情**：点卡片标题展开来源、更新方式、安装 spec、安装日期、错误信息与注册行。
- **更新**：加载完成后按小批量（同时最多 3 个）检查注册表插件版本，列出可直接安装的版本，一键 `updateBundle`。
- **更新内容**：每个版本旁边有「更新内容」，点开是「更新详情」对话框，按版本从新到旧列出标题、日期和更新说明。内容优先取 GitHub Releases（仓库地址从安装 spec 或包内 `package.json` 读），取不到时用包里自带的 `CHANGELOG.md`，两边都有就合并——所以刚发版、Release 页还没跟上的版本也能看到。远程文字按纯文本渲染，不执行其中的 HTML。
- **卸载**：两步确认，立即从列表消失，并把卸载记录存在本机，刷新不会闪回。
- **备注**：每个插件可写本地备注，不写进插件包。
- **安装路径**：点击在文件资源管理器中打开，旁边一键复制。
- **秒开**：列表与版本检查结果跨打开次数缓存，再次进入立即显示；版本结果 10 分钟内不重复联网检查。Host 侧对列表读取也做了几秒缓存与并发合并，刷新页面不会重新扫一遍所有已装插件的 manifest。

## 安装

推荐：npm 发布在公共 registry 上，DSH 的插件详情页直接解析 npm 包。

```sh
dsh plugin add dsh-yids-plugin-console
```

也可装成开发依赖，固定版本或指定来源：

```sh
dsh plugin add dsh-yids-plugin-console@0.3.3
```

固定到源码的某个 commit，来源与版本可复核，改动立刻生效（无需重新发布）：

```sh
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-yids-plugin-console#6e5f1da2ea5d51f30fa37aa3147d8b2f5bba6646"
```

## 发布

1. 更新 `CHANGELOG.md`，把新版本写进顶部。
2. `npm version patch`（或 `minor` / `major`）：改 `package.json` 版本并生成 `vX.Y.Z` 标签。
3. `npm test && npm run pack:check`。
4. `npm publish`：走公共 registry，`publishConfig` 已写好 `access` 与 `registry`。也可以交给 CI —— 建 GitHub Release 时会自动发布（见下一步），两种方式二选一即可。
5. 建 GitHub Release：`gh release create vX.Y.Z --generate-notes`。`.github/workflows/publish.yml` 监听 `release: published`，用 OIDC provenance 自动 `npm publish --access public`（无需长期 token）。
6. 更新 `market/index.example.json` 里的 `versions` 与 `publishTimestamp`。

## 上架

DSH 没有内置的插件市场，索引源由用户自己登记，所以"上架"就是把自己的 `market/index.json` 放到一个静态地址：

- 本仓库把同一份索引发布在 GitHub Pages：`https://yangmeituqi2004.github.io/dsh-yids-plugin-console/market/index.json`。
- 在 DSH 里先打开「组合包 → 实验性组合包」中的**自定义插件索引**，然后进「发现」标签页 →「管理索引源」，添加上面的 URL；插件即出现在「发现」页，也可用 `plugin_market` 工具列出。
- 索引要求：`format: 1`、UTF-8 JSON、2xx 且不重定向；`title` 至少含 `en`；每个插件至少一个 `version`，且带 `version`、`publishTimestamp`（Unix 秒）与 `source`（`type: npm` 或 `git`）；图标可用 `data:` 内联（≤32 KiB）或 `https:` 绝对地址，跨源图标必须 https。
- 包名 `dsh-yids-plugin-console` 也直接发布在 `https://www.npmjs.com/package/dsh-yids-plugin-console`（`dsh plugin add dsh-yids-plugin-console`）。

## 兼容性

- DSH `>=0.2.0 <0.4.0`
- Node.js `^22.19.0 || >=24.0.0`

## 许可证

[MIT](LICENSE)
