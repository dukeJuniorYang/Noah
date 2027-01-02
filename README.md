# Noah

基于 [WXT](https://wxt.dev) 的浏览器扩展项目（TypeScript + Manifest V3），可选 Chromium / Firefox 目标。

> 当前阶段：仓库骨架与框架分层完成，界面已按 [`docs/ui-spec.md`](docs/ui-spec.md) 重做（popup + options 整页 + 插件市场整页 + 新标签页 + 右键菜单，即改即存 + 可撤销），全面采用 macOS 系统设计语言（系统语义色、22px 控件规范、正文 13 / 辅助 11、Apple 图标网格 824/1024），新标签页按开源项目 [`MacDock`](https://github.com/wanghcongcong-lulu/MacDock) 做成桌面版式（菜单栏 + 聚焦 + 启动台 + 桌面小组件 + 玻璃程序坞，书签即应用），业务切片尚未开始。主方案见 [`docs/project-plan.md`](docs/project-plan.md)（按 WXT 官方文档重制，含需求台账与 M1~M4 任务）；通用流程口径见 [`docs/local-dev-general-plan.md`](docs/local-dev-general-plan.md)。

## 技术栈

| 项 | 选型 |
| --- | --- |
| 扩展框架 | WXT 0.21（Vite 驱动，MV3） |
| 界面 | Vue 3.5（`@wxt-dev/module-vue`，仅用于 `src/entrypoints/`） |
| 语言 | TypeScript（strict，类型门禁用 `vue-tsc`） |
| 单测 | Vitest |
| 格式 / 静态 | Prettier / ESLint（flat config + typescript-eslint + eslint-plugin-vue） |
| 包管理 | npm（Node >= 22） |
| CI | GitHub Actions（主），Gitee 镜像后置 |

## 前置环境

- Node.js 22 及以上（`node -v`）
- npm 10 及以上（`npm -v`）
- 可选：Chrome / Edge / Firefox 用于加载未打包扩展

## 快速开始

```powershell
npm install
npm run dev
```

- `npm run dev`：Chromium 开发模式（自动打开浏览器并热更新）
- `npm run dev:edge`：Edge 开发模式（本机无 Chrome 时用）
- `npm run dev:firefox`：Firefox 开发模式
- `npm run build`：生产构建（Chrome/Edge MV3），产物在 `.output/chrome-mv3`
- `npm run build:firefox`：Firefox 构建（MV2），产物在 `.output/firefox-mv2`，manifest 额外带 `browser_specific_settings.gecko`（固定 id `noah@futbyte.dev`）
- `npm run zip`：打包 Chrome/Edge 可上传的 zip（`.output/noah-<version>-chrome.zip`）
- `npm run zip:firefox`：打包 Firefox 上架用的 `*-firefox.zip` 与源码包 `*-sources.zip`，再由 `npm run check:artifacts` 检查包内容
- 手动加载：扩展管理页开启开发者模式 → 加载已解压的扩展 → 选择 `.output/chrome-mv3`（Firefox 用 `about:debugging` → 临时载入 `.output/firefox-mv2/manifest.json`）
- 两个目标共用同一份源码，业务代码零分叉；后台启动日志会打出 `[Noah] build target browser=… manifest=v…`，用来确认当前跑的是哪份产物

### Edge 开发回路（本机专用）

Edge 159 起忽略 `--load-extension`，`wxt dev`（web-ext）只能起浏览器与 dev server、无法自动侧载扩展。两个终端配合：

```powershell
npm run dev:edge
```

```powershell
npm run dev:browser
```

- `dev:browser` 用 CDP `Extensions.loadUnpacked` 装载 `.output/edge-mv3-dev`，再打开 `popup.html`；浏览器与 dev server 保持运行，改 `App.vue` 由 HMR 直接推送（实测：改标题 4 秒内 DOM 更新，回滚同样即时）。
- 浏览器配置在 `web-ext.config.ts`（不入库，见 `.gitignore`）：`binaries.edge` 指 Edge、profile 固定 `.wxt/chrome-data`、调试端口 9334、`--enable-unsafe-extension-debugging`。
- 生产产物仍以 `verify:extension`（CDP 装载 + 26 项断言）为准，两条路径互不依赖。

## 本地门禁

提交前必跑，统一入口：

```powershell
npm run gate
```

分步排查（失败时定位用）：

```powershell
npm run format:check
npm run lint
npm run compile
npm run test
npm run build
npm run build:firefox
npm run zip
npm run zip:firefox
npm run check:artifacts
npm run check:licenses
npm run check:store
```

门禁口径：格式 → 静态 → 类型 → 单测 → 双目标构建 → zip 矩阵 → 产物断言 → 依赖许可证 → 三商店合规。CI 复跑同一入口，不另写判断。

`check:store` 是三家商店（Chrome Web Store / Firefox AMO / Edge Add-ons）的合规自检：从 `.output/` 的真实产物读 manifest，断言版本号、`__MSG__` 词条长度上限、图标尺寸、入口页面存在、权限白名单、无必授 host 权限、gecko 三件套、无 `eval`/远程脚本，再校验截图与徽标的真实像素尺寸。口径与逐条对照见 [`docs/store/compliance.md`](docs/store/compliance.md)。

`check:licenses` 扫的是**装到磁盘上的依赖**：遍历 `node_modules`（含嵌套）读每个包的 `license`，按 SPDX 归一后比对白名单（MIT / ISC / BSD 族 / Apache-2.0 / MPL-2.0 / CC0 / 0BSD / Unlicense / BlueOak，`(MIT OR CC0-1.0)` 这类 OR 表达式只要有一支宽松即通过）；GPL / AGPL / LGPL / SSPL / BUSL / CC-BY-NC 与「未声明」「`SEE LICENSE IN …`」一律红。它同时守 `NOTICE`：依赖有增减而没重跑 `node scripts/check-licenses.mjs --write`，文件与依赖树不一致就判过期。

`check:artifacts` 查的是产物本身而不是源码：manifest 结构（MV3/MV2 差异、gecko id）、权限集合（`storage` / `contextMenus` / `bookmarks` / `tabs`，inject 门开时再加 `scripting`；`alarms` / `notifications` 已随 M7-7 摘除）、五尺寸图标、双语词条键集、包体与 zip 阈值（总包体 < 340 kB、增长 < 106 kB、zip < 124 kB），以及按目标的双端一致性守卫：MV2 不得出现 `scripting` 与 `optional_host_permissions`，MV3 必须两者齐全。

`lint` 依赖 `wxt prepare` 生成的 `.wxt/eslint-auto-imports.mjs`（WXT 自动导入的全局声明：`browser`、`defineBackground`、Vue 的 `ref` / `computed` 等）。首次拉仓库先 `npm install`（会触发 `prepare`），否则 lint 会因缺这个文件直接失败——这也是 CI 在 `npm ci` 之后显式再跑一次 `npm run prepare` 的原因。

## 真机验证

单测只覆盖纯函数与替身，设置链路还要在真实扩展环境跑一遍。先构建，再带调试端口启动浏览器，最后跑脚本：

```powershell
npm run build
```

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --remote-debugging-port=9373 --user-data-dir="$env:TEMP\noah-verify-zh-$(Get-Date -Format 'HHmmss')" --load-extension="$PWD\.output\chrome-mv3" --disable-extensions-except="$PWD\.output\chrome-mv3" about:blank
```

```powershell
npm run verify:extension
```

- 脚本经 CDP `Extensions.loadUnpacked` 装载 `.output/chrome-mv3`，不依赖手动点“加载已解压的扩展”。
- **每次跑换一个全新的 profile 目录**（上面用时间戳后缀）：Edge 159 上同一个 profile 二次启动会把这个侧载扩展判成「已阻止」（页面变 `chrome-error://chromewebdata/` + `ERR_BLOCKED_BY_CLIENT`，`chrome.i18n` 为 `undefined`，脚本第一条就崩在 `getUILanguage`）。旧文档写的「必须带 `--enable-unsafe-extension-debugging`」不再成立——带不带都拦不住这种二次启动，换干净 profile 才是解法。
- 断言链（97 项）：双语文案表 key/占位符/译文一致（静态）→ popup 结构、文案与市场入口 → 初始值与存储一致 → background 有响应 → 主题段落库与撤销 → 开关落库与重开回读 → options 渲染、hero 与行图标 → 撤销时长落库与旧键清理 → 市场页渲染、文案、导航、搜索与空态 → 市场详情能力与权限 → 安装/停用/卸载与「只看已安装」→ 主题启用生效与撤销 → 命令项随启停出现消失 → 插件 API 子项与 `provider_disabled`/`forbidden` → 服务端点写便签 → 新增插件端到端与提供方被消费 → 注入授权四态 → 可更新与更新只抬版本 → 配置母版四种控件 → 配置状态/计数/恢复默认/深链 → 设置中心左栏构成、深链、搜索、四态徽章、信息面与动作面、停用保留、卸载回落 → 新标签页渲染、空态、**插件小组件（出现/空态/便签就地更新/停用消失）** → 聚焦面板与启动台 → **标签守护（全量 `autoDiscardable=false` / 盘点只读且一格没睡 / 阈值 0 只数不关 / `protect` 关掉即不动作 / 设置中心摘要与协议同源）**。
- 跑完会把设置还原成运行前的快照（含删除旧键），可反复执行；全部通过时输出 `结果：97/97 项通过`、退出码 0。
- 文案不硬编码：脚本按 `chrome.i18n.getUILanguage()` 选 `public/_locales/<locale>/messages.json` 断言，因此英文界面可直接复验 —— 另起一个带 `--lang=en-US` 的全新 profile 实例（端口 9375）后跑 `node scripts/verify-extension.mjs --port 9375`。
- 默认值口径（`DEFAULT_SETTINGS`）仍由 `tests/settings.test.ts` 负责，脚本不重复断言常量；界面 id 契约见 `docs/ui-spec.md` §7。
- 右键菜单项无法经 CDP 列举，靠 background 启动无异常 + 人工目视（登记在 `docs/ui-spec.md` §11）。

## 目录结构

```text
Noah/
├── src/                    # 源码根（wxt.config.ts 设 srcDir: 'src'）
│   ├── entrypoints/        # 扩展入口：background.ts、popup/、options/、market/（插件市场整页）、newtab/（新标签页）
│   ├── components/         # Vue 展示组件：ToggleSwitch / ThemeSegmented / UndoBar / SettingRow + newtab/ 六个桌面组件
│   ├── composables/        # useSettings（即改即存 + 撤销）、useThemeMode、useDock（书签项与打开行为）
│   ├── utils/              # copy.ts：i18n 查表（t(key) → browser.i18n，缺词条回落中文）
│   ├── core/               # 纯函数层：设置模型、消息协议、问候、新标签页纯函数（零宿主依赖）
│   ├── runtime/            # 适配层：storage / messaging / context-menu / bookmarks，唯一触碰 browser.* 的地方
│   └── assets/             # tokens.css：明暗两套设计令牌
├── public/                 # 静态资源（图标、_locales/{zh_CN,en}/messages.json 词条表）
├── modules/                # 本地 WXT 模块（预留）
├── tests/                  # 单测（外部依赖用 fakeBrowser）
├── scripts/                # 真机验证脚本（CDP 装载扩展 + 四入口链路断言）
├── docs/                   # 方案、UI 规格、ADR、架构、里程碑与任务台账
├── .github/                # CI、CODEOWNERS、dependabot、SECURITY
├── .gitee/workflows/       # Gitee Go 流水线定义（static-gate.yml，暂未启用，留作模板）
├── wxt.config.ts           # 扩展清单与构建配置
└── package.json
```

> `src/` 内 `@/` 指向源码根（`.wxt/tsconfig.json` 自动生成）：`@/core/settings`、`@/runtime/messaging` 即为 `src/core/settings`、`src/runtime/messaging`。

## 分支与提交

- 默认分支 `main`，受保护；特性分支 `feat/<切片编号>-<简述>`、修复 `fix/<简述>`、文档 `docs/<简述>`。
- 提交前缀：`feat:` / `fix:` / `chore:` / `docs:` / `refactor:` / `test:`。
- 一个切片对应一个 Issue，PR 正文用 `Closes #<编号>` 关联。
- 开 Issue 走 `.github/ISSUE_TEMPLATE/` 的表单；标签按 `type:` / `area:` / `stage:` / `status:` 前缀打，口径见 [`docs/checklists/roadmap.md`](docs/checklists/roadmap.md) 第 6 节。
- 受保护分支只认 `static gate` 这一项检查，改 CI job 名必须同步改保护规则。

## 仓库

| 远端 | 地址 | 角色 |
| --- | --- | --- |
| GitHub | https://github.com/dukeJuniorYang/Noah | 主远端，CI 与 Issue 台账 |
| Gitee | https://gitee.com/futbyte/Noah | 国内镜像，兜底同步 |

> 两端均为公开仓，默认分支 `main`。日常以 `origin`（GitHub）为准，合入后 `git push gitee main` 同步镜像。
> 仓库前身 `SyncDock` / `PluginDock` 已于 2026-12-31 删除，沿革与本地镜像位置见 `docs/checklists/roadmap.md` 的「仓库沿革」。

## 文档索引

- [主方案 v2.0（需求台账、官方口径对齐、M1~M4 任务）](docs/project-plan.md)
- [界面与交互规格（四入口含新标签页、设计令牌、撤销状态机、id 契约）](docs/ui-spec.md)
- [通用开发方案（含托管选型、元文件、门禁、台账、验收口径）](docs/local-dev-general-plan.md)
- [架构与分层（依赖方向、消息协议、设置归一）](docs/architecture.md)
- [文档总览](docs/README.md)
- [商店材料（文案、截图、分类与提审对照）](docs/store/listing.md)
- [隐私说明（商店用）](docs/store/privacy.md)
- [里程碑与任务台账](docs/checklists/roadmap.md)
- [ADR-0001 技术栈与仓结构](docs/decisions/0001-技术栈与仓结构.md)

## 许可

本项目采用**源码可见专有许可**：源码公开仅为便于检视，并非开源软件；使用、修改、分发、商用、托管或嵌入分发均需版权方书面授权。

- 许可全文：[`LICENSE`](LICENSE)
- 版权：Copyright (c) 2026 dukeJuniorYang，保留所有权利
- 商业授权与许可咨询：见 `LICENSE` 末尾联系方式
- 安全问题请走 [`SECURITY.md`](SECURITY.md) 的私下渠道，不要开公开 Issue
