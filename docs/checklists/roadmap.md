# 里程碑与任务台账

> 口径：本文件为本地源文档，远端 Issue / Milestone 与之对齐；一条可执行任务对应一个 Issue，PR 正文用 `Closes #<编号>` 关联。
> 状态取值：`未开始` / `进行中` / `完成` / `暂缓`。

## 1. 里程碑

| 里程碑 | 主题 | 内容 | 状态 |
| --- | --- | --- | --- |
| M0 | 仓库骨架与本地门禁 | 目录骨架、元文件、包元数据、门禁四步、CI 静态门禁 | 建仓、保护、真机验证已完成，Gitee 流水线与远端协作配置待办 |
| M1 | 结构对齐与开发回路 | 目录贴官方约定（`srcDir`）、图标、Edge 开发回路、单测接官方测试环境 | 完成（N-08~N-11 全部合入） |
| M2 | 官方能力落地 | 存储换 `wxt/utils/storage` + 键迁移、i18n、组件拆分与自动导入、多目标固化；前置的界面重设计（N-20）与后续版式切片（N-21 / N-22 / N-23 / N-24）已合入 | 完成（N-12 / N-13 / N-14 / N-15 / N-20~N-24 全部完成） |
| M3 | 验证与分发 | 产物断言脚本、Firefox sources zip、CI artifact 增强、依赖白名单与许可证扫描 | 未开始 |
| M4 | 业务能力 | 首个业务切片（N-03） | 方向待定 |

> 里程碑与任务定义以 [`docs/project-plan.md`](../project-plan.md) §7 为准，本表只维护状态。

## 2. M0 收尾清单

- [x] 目录骨架与元文件（README / CONTRIBUTING / CHANGELOG / LICENSE / CODEOWNERS / dependabot / SECURITY / gitignore / gitattributes）
- [x] 包元数据与许可字段（`private: true`、`license: SEE LICENSE IN LICENSE`，与 `LICENSE` 一致）
- [x] 本地门禁四步全绿（`npm run gate`：格式 → 静态 → 类型 → 单测）
- [x] 生产构建可出包（`npm run build` → `.output/chrome-mv3`）
- [x] GitHub Actions 静态门禁工作流（`.github/workflows/ci.yml`）
- [x] 创建 GitHub / Gitee 远端仓库并推送 `main`（两端公开，默认分支 `main`，首推 `99720b2`）
- [x] CI 首跑通过（GitHub Actions `ci` / push main 绿）
- [x] 配置 `main` 分支保护：必过 `static gate`（strict）、禁强推、禁删默认分支、对话解决、含管理员
- [x] Gitee 镜像同步（`git push gitee main` 已通）
- [x] 真实扩展环境验证：popup ↔ background ↔ `chrome.storage` 链路（`scripts/verify-extension.mjs`，10/10 项通过）
- [x] 远端 Issue 模板（issue forms：任务 / 缺陷 + 关闭空 Issue）与标签体系（`type` / `area` / `stage` / `status` 四组共 15 个）
- [ ] Projects 看板四列（阻塞：当前 PAT 仅 `repo, workflow` 两个 scope，缺 `project`）
- [ ] Gitee Go 静态门禁流水线（定义已入库 `.gitee/workflows/static-gate.yml`，待在控制台建流水线并核对公共池可用性；Gitee 侧分支保护的前置）

## 3. 任务台账

> N-08 起的任务定义、动作与验收全文见 [`docs/project-plan.md`](../project-plan.md) §7，本表只记状态与关键证据。

| 编号 | 任务 | 依赖 | 验收 | 状态 |
| --- | --- | --- | --- | --- |
| N-01 | 扩展入口骨架：`entrypoints/background.ts` + `entrypoints/popup/` | — | `npm run build` 产出可加载的 MV3 包 | 完成 |
| N-02 | 纯函数层基线与单测：`src/core/greeting.ts` | N-01 | `buildGreeting` 3 个用例通过 | 完成 |
| N-05 | 框架分层：`src/core`（设置模型 / 消息协议）+ `src/runtime`（storage / messaging 适配）+ 入口接线 | N-01 | 分层边界规则拦住宿主依赖；18 个单测全绿；构建 5.52 kB | 完成 |
| N-06 | 真机验证脚本：CDP 装载扩展 + popup 链路断言 + 存储快照复原 | N-05 | `npm run verify:extension` 10/10 项通过，可重复执行且不改动环境 | 完成 |
| N-07 | 界面层接 Vue 3：`@wxt-dev/module-vue` + `App.vue`，门禁换 `vue-tsc` 与 `eslint-plugin-vue`，lint 接 `.wxt/eslint-auto-imports.mjs` | N-05 | `npm run gate` 全绿；真机验证 10/10 通过；`.vue` 内免 import 的 `ref` 不再被判 `no-undef`；`core` 仍禁 `vue` 导入 | 完成 |
| N-08 | 目录结构对齐：`srcDir: 'src'`，`entrypoints/`、`assets/` 迁入 `src/`，建 `components/` `composables/` `utils/` 与 `modules/`，跨层引用改 `@/` 别名 | N-07 | `wxt prepare` 通过；`npm run gate` 全绿（18 测）；真机 10/10；产物 68.86 kB 且 manifest 不变 | 完成 |
| N-09 | 图标落地：`public/icon-{16,32,48,96,128}.png` | N-08 | 产物 manifest 含 5 个尺寸 `icons`；真机扩展页显示图标 | 完成 |
| N-10 | Edge 开发回路：`web-ext.config.ts`（gitignore）+ `dev:edge` + `dev:browser`（CDP 装载 dev 产物） | N-08 | `dev:edge` 起 dev server；`dev:browser` 装 `.output/edge-mv3-dev` 并打开 popup；改 `App.vue` 后 popup 4 秒内更新（双向验证） | 完成 |
| N-11 | 单测接官方环境：`WxtVitest()` + `fakeBrowser` | N-07 | 20 例全绿；`@/` 别名与 `import.meta.env.*` 用例通过；手写内存替身已删 | 完成 |
| N-12 | 存储换官方 API + 键迁移 | N-11 | 写入 `local:noahSettings`；旧键 `noah:settings` 自动迁移并删除（fakeBrowser 7 例覆盖含幂等） | 完成（随 N-20） |
| N-13 | i18n：`default_locale: 'zh_CN'` + `public/_locales/{zh_CN,en}/messages.json`（各 43 条）+ `copy.ts` 改 `t(key)` 查表 + manifest 走 `__MSG_*` | N-11 | 中文文案与改版前一致；`en-US` 实例下文案变化且 `#theme` 的 `data-value` 仍为 `auto/light/dark`；真机 zh 20/20 与 en 20/20；单测 43 例 | 完成 |
| N-14 | 组合式函数与组件拆分（`useSettings` + 4 个展示组件 + `useThemeMode`） | N-08 | 不再手写取数与状态；id 契约不变 | 完成（随 N-20） |
| N-15 | 多目标固化：manifest 函数化（firefox 补 gecko id `noah@futbyte.dev`）+ `background.ts` 打构建指纹 + CI 追加 `build:firefox` | N-08 | `chrome-mv3` 与 `firefox-mv2` 均构建成功、体积一致；CI 在 `static gate` job 内出两份 artifact；job 名与保护 context 不变 | 完成 |
| N-20 | 界面重设计：popup 重做 + options 整页 + 右键菜单 + macOS 系统设计（语义色/22px 控件/Apple 图标网格）+ 即改即存/撤销 | N-08 | `docs/ui-spec.md` §10：gate 绿、37 单测、真机 17/17、manifest 含 `contextMenus` 与 `options_ui.open_in_tab` | 完成 |
| N-21 | popup 版式改造（个人资料面板式）：头部沉入层卡片（64px 圆形徽标 + 17px 标题 + 13px 问候 + 蓝链）+ 18px 图标列表行 + 底部状态条 | N-20 | 稳定 id 与 `.popup__*` 选择器不变；gate 绿、43 单测；真机 zh-CN 20/20 与 en-US 20/20；亮/暗截图核对 | 完成 |
| N-22 | 插件市场整页：新增 `market.html`（sticky 顶栏 + 搜索、scroll-snap 轮播 5 卡 + 圆点、三张入口卡、两组四列网格），静态橱窗数据 + `copy.market.*` 26 条词条 + options 入口按钮 | N-20 / N-13 | gate 绿、43 单测；真机 zh-CN 22/22 与 en-US 22/22（新增 market 2 项）；原有 id 契约不变；产物 150 kB | 完成 |
| N-23 | 界面收口：popup 加「Noah 市场」文字链、options 换沉入层 hero + 每行 18px 图标、右键菜单加 `noah:market`、市场页导航/搜索改真实筛选 + 空态 | N-20 / N-21 / N-22 | gate 绿、43 单测；真机 zh-CN 26/26 与 en-US 26/26（新增 4 项）；`#theme` 的 `data-value` 与全部稳定 id 不变；词条 70 条、产物 154 kB | 完成 |
| N-24 | 新标签页（MacDock 视觉语汇）：新增 `newtab.html` + `chrome_url_overrides.newtab` + `bookmarks` 只读权限；液态玻璃菜单栏 + 灵动岛聚焦搜索 + 鱼眼放大书签 Dock；`src/core/newtab.ts` 纯函数（摊平/鱼眼/筛选/时钟/色相）+ `bookmarks.ts` + `useDock.ts` | N-20 / N-23 | gate 绿、58 单测（newtab 15 例）；真机 zh-CN 29/29 与 en-US 29/29；目视核对暗/亮与搜索过滤；词条 75 条、产物 168 kB | 完成 |
| N-16 | 产物断言脚本 `scripts/check-artifacts.mjs` | N-09 | 门禁拦得住缺图标 / 权限漂移 / 超阈值 | 未开始 |
| N-17 | Firefox sources zip 与 zip 矩阵 | N-16 | 两个 zip 生成；sources 不含 `.env` / `node_modules` | 未开始 |
| N-18 | CI 增强：`check:artifacts` + `build:firefox` | N-16 | PR 上 `static gate` 绿且上传两份 artifact | 未开始 |
| N-03 | 首个业务切片（待定方向） | M4 | 待切片评审后补验收点 | 未开始 |
| N-04 | 依赖白名单与许可证扫描（`npm ls` / license checker） | M3 | 无强 copyleft 依赖，脚本入 `scripts/` | 未开始 |

## 4. 暂缓边界

- 商店签名、自动发布与审核材料：M3 之后（`wxt submit` 需开发者账号与密钥），且需商业版节奏对齐。
- 暗色主题适配：已在 N-20 完成（macOS 语义色令牌 + 明暗两套 + `auto` 跟随系统）。
- content script / sidepanel：无匹配业务需求前不引入，避免增加权限面与审核成本；options、右键菜单（2026-12-31 界面决策）与 newtab 入口（N-24，2026-12-31）已按需引入，见 `docs/ui-spec.md`。
- 跨设备 / 云同步：涉及服务端，单独里程碑，不混入扩展切片验收。

## 5. 仓库沿革

| 时间 | 事件 | 说明 |
| --- | --- | --- |
| 2026-12-31 | 删除 Gitee `futbyte/SyncDock` | 项目前身（公开仓），`master` 7 个提交 |
| 2026-12-31 | 删除 Gitee `futbyte/PluginDock` | 项目前身（私有仓），空仓、0 提交 |
| 2026-12-31 | 新建 GitHub `dukeJuniorYang/Noah` + Gitee `futbyte/Noah` | 均为公开仓，默认分支 `main`，首推 `99720b2` |
| 2026-12-31 | 界面重设计（N-20）合入 | popup 重做 + options 整页 + 右键菜单，五字段设置、即改即存/撤销；规格见 `docs/ui-spec.md`，gate 绿、37 单测、真机 17/17 |
| 2026-12-31 | 配色改版（否决深蓝紫） | 改用 Apple keynote 中性黑银 + Apple 蓝（取自 `wanghcongcong-lulu/MacDock` 的 `website/styles.css` 与 `src/app/Theme.cpp`，亮色取 macOS 系统配色）；图标同步重绘为「黑底银 N + 蓝冷光 + 底部光条」；`docs/ui-spec.md` v1.1 |
| 2026-12-31 | 界面切 macOS 系统设计 | 全部界面改为 macOS 系统语义色（`labelColor` / `separatorColor` / `systemBlue` / `systemRed`）+ 22px 控件规范（开关 38×22、分段选中浅灰、圆角 5/10、正文 13 / 辅助 11、单选 14）+ Apple 图标网格（824/1024、圆角 22.5%）；popup 加 32px、options 加 48px 应用徽标；`docs/ui-spec.md` v1.2 |
| 2026-12-31 | i18n 落地（N-13） | `default_locale: 'zh_CN'` + `public/_locales/{zh_CN,en}/messages.json`（各 43 条）；`copy.ts` 改 `t(key)` → `browser.i18n.getMessage` 并回落中文；manifest `name`/`description` 走 `__MSG_*`；右键菜单标题由词条组装；验证脚本按 `getUILanguage()` 选词条表；gate 绿、43 单测、真机 zh-CN 20/20 与 en-US 20/20、产物 128 kB；`docs/ui-spec.md` v1.3 |
| 2026-12-31 | popup 版式改造（个人资料面板式） | 头部沉入层卡片：居中 64px 圆形徽标 + `Noah`（17px/600）+ 问候（13px secondary）+「更多设置」蓝链；分组卡改 18px 线性图标 + 标签 + 右侧控件（行高 40、hairline）；新增令牌 `--noah-surface-sunken`；稳定 id 与选择器不变，gate 绿、43 单测、真机 zh-CN 20/20 与 en-US 20/20、产物 129 kB；`docs/ui-spec.md` v1.4 |
| 2026-12-31 | 插件市场整页（N-22） | 新增 `src/entrypoints/market/`（产物 `market.html`）：sticky 顶栏（品牌 + 发现/扩展/主题 + 搜索 + 头像）、scroll-snap 轮播 5 卡（圆形箭头 + 5 圆点）、三张入口卡、精选扩展/精选主题两组四列网格；静态橱窗数据 + `copy.market.*` 26 条词条（占位符 `{count}`）；options「关于」加「打开插件市场」；真机扩到 zh-CN 22/22 与 en-US 22/22，产物 150 kB；`docs/ui-spec.md` v1.5 |
| 2026-12-31 | 界面收口（N-23） | popup 头部并列「更多设置 · Noah 市场」；options 头部改沉入层 `.options__hero`（含「Noah 市场」按钮）、每行加 18px 线性图标（`SettingRow` 新增 `icon` 插槽）；右键菜单加 `noah:market`；市场页导航（发现/扩展/主题）与搜索改真实筛选并加 `.market__empty` 空态，新增词条 `marketEmpty`（共 70 条）；真机扩到 zh-CN 26/26 与 en-US 26/26，产物 154 kB；`docs/ui-spec.md` v1.6 |
| 2026-12-31 | 新标签页（N-24） | 新增第 5 个入口 `src/entrypoints/newtab/`（`newtab.html`）+ `chrome_url_overrides.newtab` 接管默认新标签页，新增 `bookmarks` 只读权限；版式取 MacDock 视觉语汇：液态玻璃菜单栏（品牌 + 市场/设置 + 日期时间）、灵动岛式聚焦搜索（输入即过滤 Dock、回车开首个匹配）、底部鱼眼放大书签 Dock（基准 52px、悬停 1.9 倍推开邻居、点击当前标签打开）；纯函数层 `src/core/newtab.ts`（摊平/鱼眼/筛选/时钟/色相）；新增词条 5 条（共 75 条）；gate 绿、58 单测、真机 zh-CN 29/29 与 en-US 29/29，产物 168 kB；`docs/ui-spec.md` v1.7 |
| 2026-12-31 | 多目标固化（N-15） | `wxt.config.ts` 的 manifest 改函数形式，`firefox` 分支补 `browser_specific_settings.gecko`（固定 id 与 `strict_min_version: 115.0`，避免临时加载换 UUID 丢 `storage.local`）；`background.ts` 启动打出 `browser` / `manifestVersion` 指纹；CI 在 `build` 后追加 `build:firefox` 并分别上传 `chrome-mv3` / `firefox-mv2` artifact，`static gate` job 名不变。本地实测两目标均 154 kB，MV2 自动转换 `background.scripts` / `browser_action` |

- 删除前已做本地 `--mirror` 备份：`C:\programWorkStation\_archive\gitee-SyncDock.git`、`gitee-PluginDock.git`（bare 仓，可直接 `git clone` 恢复）。
- 备份不在本仓内，确认无需追溯历史后自行删除即可。
- 命名口径固定为三处同名：本地目录 `Noah` / GitHub `dukeJuniorYang/Noah` / Gitee `futbyte/Noah`。

## 6. 远端协作口径

模板在 `.github/ISSUE_TEMPLATE/`：`task.yml`（任务 / 切片）、`bug.yml`（缺陷）、`config.yml`（关闭空 Issue，指向 `SECURITY.md` 与台账）。

标签四组，前缀即分组，靠前缀筛选即可，不用额外建视图：

| 组 | 取值 |
| --- | --- |
| `type:` | `feature` / `bug` / `docs` / `chore` |
| `area:` | `core` / `runtime` / `entrypoints` / `ci` / `docs`（对应 `docs/architecture.md` 的分层） |
| `stage:` | `M0` / `M1` / `M2`（对应里程碑） |
| `status:` | `blocked`（等外部条件）/ `needs-decision`（等口径拍板） |

另有 `deps` 标记依赖升级与许可证事项。

看板列口径已定，待有 `project` scope 的凭据后建：**待办 → 进行中 → 待验收 → 完成**；一条 Issue 同一时刻只在一列，「待验收」表示 PR 已开但 `static gate` 未绿或未合并。
