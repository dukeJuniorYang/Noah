# Noah

基于 [WXT](https://wxt.dev) 的浏览器扩展项目（TypeScript + Manifest V3），可选 Chromium / Firefox 目标。

> 当前阶段：仓库骨架初始化完成，业务切片尚未开始。主方案见 [`docs/project-plan.md`](docs/project-plan.md)（按 WXT 官方文档重制，含需求台账与 M1~M4 任务）；通用流程口径见 [`docs/local-dev-general-plan.md`](docs/local-dev-general-plan.md)。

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
- `npm run build`：生产构建，产物在 `.output/`
- `npm run zip`：打包可上传的 zip
- 手动加载：扩展管理页开启开发者模式 → 加载已解压的扩展 → 选择 `.output/chrome-mv3`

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
- 生产产物仍以 `verify:extension`（CDP 装载 + 10 项断言）为准，两条路径互不依赖。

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
```

门禁口径：格式 → 静态 → 类型 → 单测。CI 复跑同一入口，不另写判断。

`lint` 依赖 `wxt prepare` 生成的 `.wxt/eslint-auto-imports.mjs`（WXT 自动导入的全局声明：`browser`、`defineBackground`、Vue 的 `ref` / `computed` 等）。首次拉仓库先 `npm install`（会触发 `prepare`），否则 lint 会因缺这个文件直接失败——这也是 CI 在 `npm ci` 之后显式再跑一次 `npm run prepare` 的原因。

## 真机验证

单测只覆盖纯函数与替身，设置链路还要在真实扩展环境跑一遍。先构建，再带调试端口启动浏览器，最后跑脚本：

```powershell
npm run build
```

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --remote-debugging-port=9333 --user-data-dir="$env:TEMP\noah-verify-profile" --enable-unsafe-extension-debugging about:blank
```

```powershell
npm run verify:extension
```

- 脚本经 CDP `Extensions.loadUnpacked` 装载 `.output/chrome-mv3`，不依赖手动点“加载已解压的扩展”。
- Edge 159 起不再接受 `--load-extension` 侧载，必须带 `--enable-unsafe-extension-debugging`，否则装载会被拒。
- 断言链：初始渲染结构 → 初始渲染与存储一致 → background 有响应 → 改主题落库 → 不清空其他字段 → 改勾选落库 → 关闭重开回读 → 无读取失败。
- 跑完会把 `noah:settings` 复原成运行前的快照，可反复执行；全部通过时输出 `结果：10/10 项通过`、退出码 0。
- 默认值口径（`DEFAULT_SETTINGS`）仍由 `tests/settings.test.ts` 负责，脚本不重复断言常量。

## 目录结构

```text
Noah/
├── src/                    # 源码根（wxt.config.ts 设 srcDir: 'src'）
│   ├── entrypoints/        # 扩展入口（background / popup，popup 界面为 App.vue）
│   ├── components/         # Vue 展示组件（约定目录，自动导入）
│   ├── composables/        # Vue 组合式函数（约定目录，自动导入）
│   ├── utils/              # 通用工具（约定目录，自动导入）
│   ├── core/               # 纯函数层：设置模型、消息协议、纯数据变换（零宿主依赖）
│   ├── runtime/            # 适配层：storage / messaging，唯一触碰 browser.* 的地方
│   └── assets/             # 参与构建的素材
├── public/                 # 静态资源（图标、_locales 等，按文件名自动进 manifest）
├── modules/                # 本地 WXT 模块（预留）
├── tests/                  # 单测（外部依赖用内存替身）
├── scripts/                # 真机验证脚本（CDP 装载扩展 + popup 链路断言）
├── docs/                   # 方案、ADR、架构、里程碑与任务台账
├── .github/                # CI、CODEOWNERS、dependabot、SECURITY
├── .gitee/workflows/       # Gitee Go 流水线定义（static-gate.yml，与 static gate 对等）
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
- [通用开发方案（含托管选型、元文件、门禁、台账、验收口径）](docs/local-dev-general-plan.md)
- [架构与分层（依赖方向、消息协议、设置归一）](docs/architecture.md)
- [文档总览](docs/README.md)
- [里程碑与任务台账](docs/checklists/roadmap.md)
- [ADR-0001 技术栈与仓结构](docs/decisions/0001-技术栈与仓结构.md)

## 许可

本项目采用**源码可见专有许可**：源码公开仅为便于检视，并非开源软件；使用、修改、分发、商用、托管或嵌入分发均需版权方书面授权。

- 许可全文：[`LICENSE`](LICENSE)
- 版权：Copyright (c) 2026 dukeJuniorYang，保留所有权利
- 商业授权与许可咨询：见 `LICENSE` 末尾联系方式
- 安全问题请走 [`SECURITY.md`](SECURITY.md) 的私下渠道，不要开公开 Issue
