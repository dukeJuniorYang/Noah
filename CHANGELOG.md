# Changelog

本文件记录 Noah 的可见变更，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Added

- 插件能力执行层：主题 + 命令（M5-4）：清单里四类能力中的两类开始真正执行。新增 `src/core/plugin-abilities.ts`（纯函数翻译层：`resolveThemeApplication` 按 `installedAt` 升序合并所有已启用主题插件的 token——**后安装的赢**，同时间值按注册表顺序，因此不需要额外存「当前主题是哪个」；`buildPluginCommands` 产出已启用且声明 `command` 的菜单项；`pluginMenuId` / `pluginIdOfMenu` 成对反解；`localizedText` 取双语一侧）与 `src/runtime/plugin-theme.ts`（`applyThemeToRoot` 把 token 写到 `<html>` 的 inline style 并打 `data-plugin-theme`，撤销**逐项 `removeProperty`** 上一轮设置过的名字而不整表重置，免得把 `tokens.css` 的默认值一起删掉；`mountPluginTheme` 在四页入口 `mount` 前调一次，首屏先清残留再异步补真实主题）。popup / options / market / newtab 四个 `main.ts` 各加一行调用；`src/utils/locale.ts` 收口 `prefersChinese` / `currentPluginLocale`（清单双语只判中英，市场页与 background 共用）。右键菜单在「打开插件市场」之后新增一段：已启用且声明 `command` 的插件各占一项 `noah:plugin:<id>`，标题取自清单双语 `title`，点击执行四个**预定义动作**之一（`open-options` / `open-market` / `toggle-enabled` / `reset-settings`），停用即从菜单消失；`installContextMenus` 同时读设置与插件安装态，background 对 `settingsItem` 与 `pluginItem` 双订阅重建。协议新增 `plugins/commands`——`contextMenus` 没有查询接口，这型消息返回「当前应注册的命令项」（`menuId` / `pluginId` / `action` / `title`），既是给将来界面用的只读接口，也让「停用即消失」可断言。`tests/plugin-abilities.test.ts` 11 例（空视图、未启用不参与、单主题生效、多主题覆盖顺序、同时间值确定、扩展带 theme 同样参与、命令只取 enabled、双语标题、停用消失、菜单 id 往返、双语回落）；真机 37 → 41 项（主题基线无 token 无标记 / 启用 aqua 后 `data-plugin-theme` 与三个 token 恰为 `#2aa8a0`·`#0f2a2c`·`#17383a` / 停用后内联清空且 accent 回落到 `#0a84ff` / 命令项出现与消失），zh（9333）与 en（9335）各一轮全绿；包体 233.6 → 236.69 kB（+3.09 kB，在 M5-4 的 6 kB 切片预算内）。
- 包体与权限口径定案（M5-0）：两处前置决策从「待拍板」变成可机械执行的守卫。① **权限集合不再写死**，`check-artifacts.mjs` 改为 `PLUGIN_ABILITY_GATES = { inject: false }` 推出的「基础权限 + 已开门能力所需权限」，门关时照旧禁 `scripting` / `optional_host_permissions`，门开（M5-6）时断言自动变成「必须含 `scripting` 且 `optional_host_permissions` 恰为 `['<all_urls>']`」，不允许半开；实测把门临时打开后两个目标各报 2 项失败、退出码 1，改回即全绿。`host_permissions`（必授）与静态 `content_scripts` 任何阶段都禁。② **授权范围以清单的 `matches` 为准**，`permissions` 只是等级声明：新增 `hostScopeOf()` 求最小覆盖（全 `https://` 才算 `host:https`，出现 `http`/`file`/`ftp`/`*://`/`<all_urls>` 即升 `host:all`），并在 `parseManifest` 里强制与声明值严格相等——少报、多报、漏声明、白名单外取值一律拒绝；现有 12 条清单（`reader-pro` = `host:all`↔`<all_urls>`、`link-cleaner` = `host:https`↔`https://*/*`、其余 10 条无 host 声明）全部通过。③ **包体改为「上限 + 增长守卫 + 切片预算」**：上限 240 → 260 kB，新增 `TOTAL_BASELINE_KB = 233.6` 与 `TOTAL_GROWTH_LIMIT_KB = 16`（相对 M5-3 交付基线的增量超标即失败），并给出 M5-4/5/6 各 6 / 6 / 4 kB 的切片预算——不压 `summary` 文案（12 条双语仅 1236 B，压一半只省 0.6 kB，却会削掉详情页的说明能力）。`tests/plugins.test.ts` 30 → 36 例。
- 插件市场详情与装删（M5-3）：市场页从静态橱窗升级为读 `plugins/get` 的真实视图——`market/App.vue` 删掉写死的 `FEATURED` / `THEMES`（原只有 `name` / `author` / `users` / `tone` / `mark` 且不可点击），改为按清单 12 条渲染（扩展 8 + 主题 4，发现页分两组、组内保持清单原序）；卡片右上角新增安装态角标 `.market__badge`（已安装 / 已停用，停用态降浓度），顶栏搜索框右侧新增「只看已安装」胶囊 `.market__filter-installed`（带计数徽标，激活态实心白底，首版 `0.34` 白底在暗色下看不出差异故改实心）；点卡片开同页详情抽屉 `.market__detail`（`fixed` 覆盖层，遮罩 `rgba(8,10,14,.46)`，面板 560 宽 / 22 圆角 / 内部滚动，双层底「玻璃渐变 + `rgba(20,22,28,.46)`」并降到 `saturate(130%)`，避免背后彩色封面把能力列表染成绿紫），内含封面、名称、作者与用户数、双语简介、版本与作者两格、四类能力各一行（`command` / `widget` 给本地化标题）、权限提示（`host:*` 显示为「会读取并修改网页内容」）、主按钮按状态在安装 / 启用 / 停用间切换 + 卸载 ghost，`Esc` / 遮罩 / 关闭按钮三条退出路径；空态按「是否开了已安装筛选」分 `marketEmpty` 与 `marketInstalledEmpty` 两句。新增 `src/composables/usePlugins.ts`（视图加载、三态过滤、`apply()` 按 `applied` 决定刷新、`primaryActionOf()` 状态→动作映射、zh/en 投影）。options「关于」组新增「已安装插件 N 个」行（`#installed-count`，计数与 `plugins/get` 同源），点击打开 `market.html?installed=1` 直接落到已安装筛选。词条 83 → 101 条（`marketBadgeInstalled` / `marketBadgeDisabled` / `marketFilterInstalled` / `marketInstalledEmpty` / 详情四项 / 四个动作 / 四类能力 / `marketPermissionHostAll` / `optionsInstalledCount`）；真机断言 31 → 37 项（市场段 6 项：基线无角标、点卡开详情、详情能力与权限、安装后角标与按钮翻转、停用/卸载回落、只看已安装筛选与空态；options 段 1 项），市场期望从 8 张卡改 12 张（`gridSizes` `4,4` → `8,4`），zh / en 各一轮全绿。
- 插件存储与协议（M5-2）：新增 `src/runtime/plugin-storage.ts`——`pluginItem`（`storage.defineItem('local:noahPlugins')`，与 `local:noahSettings` 并列互不影响）+ `createPluginRepository()` 的 `list()` / `apply(id, action)`（状态推导走 `src/core/plugins.ts`，no-op 不写存储，未知 id 返回 `null`）；协议新增 `plugins/get` 与 `plugins/action` 两型并在 `background.ts` 分发，`plugins/action` 的 `id` 为空或 `action` 不在白名单时入站即拒。`tests/plugin-storage.test.ts` 11 例（fakeBrowser 真实适配器）+ `protocol.test.ts` 新增 2 例。`scripts/check-artifacts.mjs` 同步加守卫：清单 id 必须内联进产物、注入样式资源必须落包、manifest 不得含 `scripting` / `host_permissions` / `optional_host_permissions` / `content_scripts`（一期不放开注入）；包体上限由 220 kB 调到 240 kB（随包清单约 8 kB、注入资源约 1.3 kB）。两条负例已实测：移走 `plugins/reader-pro/reader.css` 报 1 项失败，往 manifest 塞 `scripting` 报 2 项失败。
- 插件体系立项与清单模型（M5-1）：新增 `docs/plugin-system.md`（形态判定、清单 schema、四类能力、状态机、存储 schema、消息协议、权限边界、分期台账）与 `src/core/plugins.ts`（`parseManifest` / `parseRegistry` 清单校验、`pluginStateOf` / `nextPluginState` / `applyPluginAction` 安装状态机、`toPluginView(s)` 视图投影、`filterPlugins` 三态过滤、`normalizePluginStore` 孤儿清理），以及 `src/data/plugins.json`（12 条随包清单：8 扩展 + 4 主题，覆盖 `theme` / `command` / `widget` / `inject` 四类能力）与 `public/plugins/` 下的两份注入样式资源。插件为「声明式清单 + 包内静态资源」，不执行第三方代码，四类能力由宿主执行；`tests/plugins.test.ts` 30 例覆盖清单合法性与 8 类反例、状态机四转移与幂等、no-op 不写存储、孤儿记录丢弃、分组/搜索/已安装过滤。
- MacDock 玻璃层全局化：新增共享样式 `src/assets/macdock.css`（`.md-wall` 七层纯 CSS 山湖壁纸 + `.md-glass` / `--thin` / `--widget` 三档玻璃 + `--md-*` 令牌 + 玻璃上下文控件调色 + `md-rise` 入场），popup / options / market / newtab 四个入口共用同一张底片；新标签页壁纸改由 `.md-wall` 提供、删除 `newtab/style.css` 里重复的 `.newtab__wallpaper*` 段；新标签页菜单栏新增「灵动胶囊」`.newtab__island`（`focus` / `focusRunning` 驱动，缺省不渲染）；popup 收紧到 56px 徽标 / gap 8 并隐藏滚动条。稳定选择器与真机 31 项断言不变，chrome 包体 203.95 kB、firefox 204.05 kB。
- 产物断言（N-16）：新增 `scripts/check-artifacts.mjs`（`npm run check:artifacts`），直接查产物而不是源码——manifest 结构（chrome `manifest_version: 3` + `service_worker` + `action`；firefox `2` + `background.scripts` + `browser_action` + `browser_specific_settings.gecko.id` 固定 id）、`version` 与 `package.json` 一致、`name/description` 走 `__MSG_*` 词条、`permissions` 恰为 `['storage','contextMenus']`、五尺寸图标（单张 < 10 kB、合计 < 50 kB）、双语词条键集一致、最大单文件 < 100 kB、包体 < 200 kB、zip < 100 kB；并带两条回归守卫——产物不得再含 `bookmarks` 权限或 `chrome_url_overrides`。负例实测：临时移走 `public/icon-48.png` 重建后脚本报「icons 为五尺寸 … 实际 16,32,96,128」且退出码 1。
- zip 矩阵（N-17）：新增 `npm run zip:firefox`（`wxt zip -b firefox`），产出 `noah-0.1.0-firefox.zip`（66.14 kB）与 `noah-0.1.0-sources.zip`（175.67 kB）；脚本内置 zip 中央目录解析，断言 sources 含 `package.json` / `src/`，不含 `.env` / `node_modules` / `.git` / `.output` / `.wxt`，普通 zip 含 `manifest.json` 且不夹带 `node_modules` / `.git`。

### Changed

- MacDock 观感打磨（PR #43）：壁纸在雪峰与地平线之间加两条极淡云带（`.md-wall__glow` 的 21%–28%、31%–39% 两段，`mix-blend-mode: screen`），近山 `.md-wall__peaks--near` 叠 104° 左上迎光渐变，山体从纯剪影变为有受光面与暗面；程序坞标签 `.newtab__dock-label` 从单色底改为玻璃胶囊（两段白 + `backdrop-filter: blur(10px) saturate(170%)` + 内高光 + 0.5px 描边），出现按 MacDock 的 `DockConfig::tooltipDelayMs = 110` 延迟、移开立即收（`transition-delay` 只加在显示侧）；聚焦面板选中行 `.newtab__spotlight-row--active` 改白玻璃底 + 左侧 2px 强调条 + 内高光，替代原来的单色 hover 灰。改动仅 2 个文件（+28/−11），稳定选择器与断言不变；悬停实测 48 → 79px、邻居 49/52/60/73px、标签 `Gitee` 118px。
- CI 与本地门禁统一到九步（N-18）：`npm run gate` 由「format:check → lint → compile → test」扩为「… → build → build:firefox → zip → zip:firefox → check:artifacts」，构建与打包放在断言之前，断言才有真实产物可查；`ci.yml` 相应去掉单列的 build 步骤，只跑 `npm run prepare` + `npm run gate`，artifact 由两份扩到三份（`chrome-mv3` / `firefox-mv2` / `zips`），job 名与分支保护 context 仍为 `static gate`。
- popup 版式改为「个人资料面板」结构（参照 macOS / Edge 面板）：头部沉入层卡片内居中 64px 圆形徽标、`Noah` 标题（17px/600）、问候（13px secondary）与「更多设置」蓝色文字链；下方分组卡改为 18px 线性图标 + 标签 + 右侧控件的两行列表（行高 40px、hairline 分隔）；新增令牌 `--noah-surface-sunken`（暗 `#232325` / 亮 `#F2F2F7`）。稳定 id（`#greeting` / `#enabled` / `#theme` / `#status` / `#undo`）与 `.popup__brand` / `.popup__label` / `.popup__link` 选择器不变，真机 20 项断言沿用。

### Fixed

- ESLint 未接 WXT 的自动导入全局：`.vue` 里免 import 的 `ref` / `computed` 会被判 `no-undef`，而 `vue-tsc` 同时通过，两层判定不一致。现于 `eslint.config.js` 引入 `.wxt/eslint-auto-imports.mjs`，探针实测转为干净。

### Added

- 界面层采用 Vue 3.5（`@wxt-dev/module-vue`）：popup 改为 `App.vue`（`<script setup lang="ts">`），`main.ts` 只做挂载；保留 `#greeting` / `#enabled` / `#theme` / `#status` 四个 id，真机验证脚本无需改动，Vue 版实测 10/10 通过。
- 类型门禁从 `tsc --noEmit` 换成 `vue-tsc --noEmit`（探针实测能报 `.vue` 内的类型错误），新增 `eslint-plugin-vue`（`flat/essential`，排版仍归 Prettier）。
- `src/core` 的边界规则把 `vue` 与 `wxt` 同列禁止，`src/core/boundary-probe.ts` 探针实测报 `no-restricted-imports`。
- ADR-0002 记录选型与代价：产物从 5.53 kB 增至 67.2 kB。
- 框架分层：`src/core`（设置模型、消息协议、结构守卫，零宿主依赖）+ `src/runtime`（settings 仓储与消息通道适配器）+ `entrypoints` 接线。
- 消息协议三型：`ping` / `settings/get` / `settings/patch`，入站统一校验、出站异常收敛为失败响应。
- 设置持久化：存储键 `noah:settings`，读写两侧统一归一（主题白名单、名称长度上限、缺省回落）。
- 分层边界门禁：ESLint `no-restricted-imports` 禁止 `src/core` 依赖 `wxt` / DOM / 适配层。
- 单测扩到 18 例（设置归一、协议校验、仓储替身、文案生成）。
- 真机验证脚本 `scripts/verify-extension.mjs`：CDP `Extensions.loadUnpacked` 装载产物，断言 `popup → background → chrome.storage` 的初始渲染、改主题落库、改勾选落库、关闭重开回读，跑完复原存储快照；入口 `npm run verify:extension`（10/10 项通过）。
- ESLint 为 `scripts/**/*.mjs` 补 Node 全局声明，验证脚本不参与扩展运行时与 `src/core` 边界规则。
- 远端协作配置：Issue 表单模板（任务 / 缺陷 / 关闭空 Issue）与四组共 15 个标签（`type` / `area` / `stage` / `status`），标签口径记入 roadmap 第 6 节。
- 依赖升级：`actions/upload-artifact` 4 → 7、`actions/setup-node` 4 → 7（Dependabot PR #1 / #2，`static gate` 绿后合并）。
- `.gitee/workflows/static-gate.yml`：与 GitHub `static gate` 对等的 Gitee Go 流水线定义（扁平 stages，公共池 `gitee-go`），供控制台建流水线时粘贴；建流水线与公共池可用性仍是待办。
- i18n（N-13）：`manifest.default_locale` 固定 `zh_CN`，新增 `public/_locales/{zh_CN,en}/messages.json`（各 43 条，键集合与占位符一致）；`src/utils/copy.ts` 由中文常量表改为 `t(key)` → `browser.i18n.getMessage`（缺词条回落中文），模板与组件零改动；`manifest.name` / `description` 改走 `__MSG_extName__` / `__MSG_extDescription__`；右键菜单标题由词条组装；真机脚本改为按 `chrome.i18n.getUILanguage()` 读期望文案并新增 3 项断言（20/20），同一产物在 `en-US` 实例下复验 20/20；单测 43 例。
- 插件市场整页（N-22）：新增 entrypoint `src/entrypoints/market/`（产物 `market.html`），版式对齐 Edge 扩展市场首页 —— sticky 顶栏（24px 品牌标 + `发现/扩展/主题` 导航 + 30px 搜索框 + 头像 + `⋯`）、横向 `scroll-snap` 轮播 hero（5 张渐变卡 + 圆形左右箭头 + 5 个圆点，滚动反向同步指示器）、三张入口卡、精选扩展 / 精选主题两组四列卡片网格。镜头数据为本地静态橱窗（不发网络请求），文案全部走 `copy.market.*`（26 条新词条，用户数模板 `{count}`）；设置页「关于」组新增「打开插件市场」入口（`#open-market`，`browser.tabs.create`）。真机新增 2 项断言（22/22），`zh-CN` / `en-US` 各跑一轮，原有稳定 id 与 `#theme` 的 `data-value` 不变；产物 150 kB；`docs/ui-spec.md` v1.5。
- 界面收口（N-23）：四入口去掉占位并统一版式 —— popup 头部「更多设置 · Noah 市场」并列双入口（`.popup__market`，`browser.tabs.create` 打开 `market.html`）；options 头部改沉入层 `.options__hero`（48px 图标 + 标题 + 副标题 + 「Noah 市场」按钮），每行加 18px 线性图标（`SettingRow` 新增 `icon` 插槽，统一 1.4 描边）；右键菜单新增 `noah:market`（打开插件市场）；市场页导航（发现/扩展/主题）与搜索改为真实筛选（`activeTab` + `query`，按名称/作者包含匹配），无结果时显示 `.market__empty`（新词条 `marketEmpty`，共 70 条）。真机扩到 4 项新断言（26/26），`zh-CN` / `en-US` 各跑一轮；`#theme` 的 `data-value` 与全部稳定 id 不变；产物 154 kB；`docs/ui-spec.md` v1.6。
- 多目标固化（N-15）：`wxt.config.ts` 的 `manifest` 改为函数形式，仅在 `browser === 'firefox'` 时补 `browser_specific_settings.gecko`（`id: noah@futbyte.dev`、`strict_min_version: 115.0`）——固定 id 避免 Firefox 临时加载每次换 UUID 导致 `storage.local` 丢失；`background.ts` 启动打印 `[Noah] build target browser=<chrome|firefox> manifest=v<2|3>` 指纹；CI 在 `npm run build` 后追加 `npm run build:firefox`，并各上传一份 artifact（`chrome-mv3` / `firefox-mv2`），`static gate` job 名与分支保护 context 不变。本地实测两目标均构建成功、体积一致（154 kB），MV2 侧 WXT 自动转换 `background.scripts` / `browser_action`；M2 五项全部完成。
- 新标签页（N-24 第二版，按开源项目 [`MacDock`](https://github.com/wanghcongcong-lulu/MacDock) 重做）：`chrome_url_overrides.newtab: newtab.html` 接管默认新标签页，整页换成「山湖壁纸 + 28px 菜单栏 + 聚焦（Spotlight）+ 启动台 + 桌面小组件 + 玻璃程序坞」。几何与玻璃浓度逐项对齐 MacDock `DockConfig` / 菜单栏 / 小组件 / 启动台默认值（图标 48、间距 8、内边距 12×7、圆角 18、玻璃 0.22、模糊 30、悬停 1.65；菜单栏 28/0.16/24；小组件 280 宽 / 0.36 / 圆角 14；启动台 1080×684 / 0.22 / 15 / 14）。壁纸用纯 CSS 渐变 + `clip-path` 画夜空、两层雪山、湖面倒影与颗粒，不加载任何图片、不发网络请求。程序坞读 `bookmarks` 权限（上限 12 项、`http(s)`/`file:` only、`bookmarks` 事件增量刷新），书签即"应用"；专注组件的 25 分钟番茄钟只在本页内存走。`src/core/newtab.ts` 扩 `DOCK_METRICS` / `filterActions` / `clampFocusMinutes` / `formatRemaining` / `advanceFocus`，新增 8 条词条（共 83 条）。真机新增 5 项断言（31/31），`zh-CN` / `en-US` 各跑一轮；单测 65 例；产物 197 kB；`docs/ui-spec.md` v1.7。

## [0.1.0] - 2026-12-31

### Added

- 仓库骨架初始化：`entrypoints/`（background + popup）、`src/shared/` 纯函数层、`tests/` 单测。
- WXT 0.21 + TypeScript strict + Vitest + ESLint（flat config）+ Prettier 工具链，`npm run gate` 统一门禁入口。
- 元文件齐备：`LICENSE`（源码可见专有）、`CONTRIBUTING.md`、`CHANGELOG.md`、`.github/CODEOWNERS`、`.github/dependabot.yml`、`.github/SECURITY.md`、`.gitignore`、`.gitattributes`。
- GitHub Actions 静态门禁工作流 `.github/workflows/ci.yml`（`npm ci` → `npm run gate` → `npm run build`）。
- 文档：通用开发方案、里程碑台账、ADR-0001 技术栈与仓结构。

### Notes

- 本仓首次发布即采用源码可见专有许可，未使用过 MIT / Apache-2.0；历史条目无需迁移。

