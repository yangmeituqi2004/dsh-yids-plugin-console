# dsh-plugin-console

中文 | [English](README.en.md)

一个给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的整页插件管理器。它在侧栏「插件」下方加一个「插件管理」入口，用一个页面管理当前配置文件里已安装的插件：搜索、排序、备注、启停、更新、卸载，还能看到每个插件的安装路径。

> 非官方社区插件，由社区成员独立开发和维护。

## 效果图

**侧栏入口** —— 安装完成后，「插件管理」出现在「插件」下方：

![侧栏中的插件管理入口](docs/screenshots/sidebar-entry.png)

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
- **详情**：点卡片标题展开来源、更新方式、安装 spec、错误信息与注册行。
- **更新**：加载完成后并行检查所有注册表插件版本，列出可直接安装的版本，一键 `updateBundle`。
- **卸载**：两步确认，立即从列表消失，并把卸载记录存在本机，刷新不会闪回。
- **备注**：每个插件可写本地备注，不写进插件包。
- **安装路径**：点击在文件资源管理器中打开，旁边一键复制。
- **秒开**：列表与版本检查结果跨打开次数缓存，再次进入立即显示；版本结果 10 分钟内不重复联网检查。

## 安装

发布到 npm 后：

```sh
dsh plugin --profile desktop add dsh-plugin-console
```

从源码安装（构建产物已提交）：

```sh
dsh plugin --profile desktop add "github:yangmeituqi2004/dsh-plugin-console#main"
```

bundle 安装后重启 DSH 一次。本地开发：

```sh
dsh plugin --profile desktop add link:/path/to/dsh-plugin-console
```

卸载：

```sh
dsh plugin --profile desktop remove dsh-plugin-console
```

注意：`remove` 只删依赖，**不会**回写 patch 层。需要手动从 profile 的 `cordis.patch.yml` 中删除 `dsh-plugin-console` 的 `insert` 行。

## 兼容性

- DSH `>=0.2.0 <0.3.0`
- Node.js `^22.19.0 || >=24.0.0`

## 原理

这是一个 DSH **bundle 插件**，分两半：

- `index.js`（Host）：在 `/dsh-plugin-console` 提供本地 HTTP API，读取 profile inventory，把所有写操作转发给 profile 自己的 `pluginManager`，因此不会成为第二个写 profile 的地方，也不碰 `cordis.patch.yml`。
- `client.js`（Client）：注入侧栏入口和整页 React 面板。

备注、手动顺序与卸载记录存在 `<DSH home>/plugin-admin/state.json`，只在本机，不进插件包，升级插件不会丢。

`package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`，用来挂载这个 bundle。

## 开发

```sh
npm install
npm run check       # 语法检查 + 测试
npm run pack:check  # 核对发布文件清单
```

## 发布到插件市场

1. 发布到 npm：`npm publish --access public`（仓库地址与作者已设为 `yangmeituqi2004`）。
2. 提交到社区索引：[dsh-plugin-index plugin-add](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml)。要求：源码公开、npm 可安装、有许可证。`market/index.example.json` 是 format-1 索引条目参考，发布后核对 `publishTimestamp` 为真实 npm 发布时间（Unix 秒）。
3. 可选：在 DSH 里启用「自定义插件索引」bundle，并在「插件 → 发现」添加你的索引地址。

## 许可证

[MIT](LICENSE)
