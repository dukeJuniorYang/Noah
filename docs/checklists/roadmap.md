# 里程碑与任务台账

> 口径：本文件为本地源文档，远端 Issue / Milestone 与之对齐；一条可执行任务对应一个 Issue，PR 正文用 `Closes #<编号>` 关联。
> 状态取值：`未开始` / `进行中` / `完成` / `暂缓`。

## 1. 里程碑

| 里程碑 | 主题 | 内容 | 状态 |
| --- | --- | --- | --- |
| M0 | 仓库骨架与本地门禁 | 目录骨架、元文件、包元数据、门禁四步、CI 静态门禁 | 建仓、保护、真机验证已完成，Gitee 流水线与远端协作配置待办 |
| M1 | 结构对齐与开发回路 | 目录贴官方约定（`srcDir`）、图标、Edge 开发回路、单测接官方测试环境 | 完成（N-08~N-11 全部合入） |
| M2 | 官方能力落地 | 存储换 `wxt/utils/storage` + 键迁移、i18n、组件拆分与自动导入、多目标固化；前置的界面重设计（N-20）与后续版式切片（N-21 / N-22 / N-23 / N-24）已合入 | 完成（N-12 / N-13 / N-14 / N-15 / N-20~N-24 全部完成） |
| M3 | 验证与分发 | 产物断言脚本、Firefox sources zip、CI artifact 增强、依赖白名单与许可证扫描 | 完成（N-16 / N-17 / N-18 已合入；许可证扫描 N-04 由 M8-3 交付） |
| M4 | 业务能力 | 首个业务面 | 由 M5 承接（插件体系即首个业务面）；独立业务切片仍待定 |
| M5 | 插件体系与插件市场 | 声明式清单 + 宿主执行四类能力（theme / command / inject / widget）、跨插件 API、配置母版与消费通道 | 完成（M5-0~M5-15 全部合入，方案见 `docs/plugin-system.md`） |
| M6 | 设置中心 | 左导航 + 右面板的两栏设置中心，补成完整插件管理面 | 完成（M6-0 / M6-1） |
| M7 | 补消费侧与观测 | 文档纠偏、右键菜单结构单测、被阻止错误码、便签管理面、卸载撤销、小组件守卫、休眠接线与提醒 | 完成（M7-0~M7-8 全部交付：M7-5 手动休眠 → M7-6 自动提醒 → **M7-7 用户叫停 `tabs.discard`，改「标签守护」**，清单键 `notify` 也随之改名 `protect`，见 `docs/plan-2027-01.md` §5-1；M7-8 再按窗口分组统计，见 `docs/plugin-system.md` §5-1 M7-8 追加） |
| M8 | 收口与分发 | 版本与 Release、商店材料、依赖许可证扫描、真实上架、Projects 看板、Gitee Go 流水线、真机进 CI | 部分完成（M8-3 / M8-4 / M8-5 / 提交准备 / **M8-1 看板** 已交付，版本定版 `0.1.2`；**AMO 已提交待审核**，Chrome 决定不上架，Edge 待微软账号；**M8-2 决定不做**；**M8-6 已实测可行**——`edge smoke` 3/3 绿，只在 `main` push 上跑、不进必跑） |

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
- [x] Projects 看板四列（`https://github.com/users/dukeJuniorYang/projects/3`，四列 `待办` / `在做` / `待审核（商店）` / `已完成`，`#82`~`#89` 全部入列；由网页会话直接建，绕开了 PAT 缺 `project` scope 的死结）
- [x] ~~Gitee Go 静态门禁流水线~~ **决定不做**（`#83` wontfix）：门禁只认 GitHub Actions 一条，Gitee 仓保持只读镜像；`.gitee/workflows/static-gate.yml` 留作可复用模板，需要时再建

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
| N-24 | 新标签页（按 MacDock 重做）：`chrome_url_overrides.newtab` 接管，整页 = 壁纸 + 28px 菜单栏 + 聚焦 + 启动台 + 两组桌面小组件 + 玻璃程序坞（书签即应用） | N-23 | 几何对齐 MacDock `DockConfig`（48/8/12×7/18/0.22/30/1.65）；gate 绿、65 单测；真机 zh-CN 31/31 与 en-US 31/31（新增 5 项）；壁纸纯 CSS、无网络请求；词条 83 条、产物 197 kB | 完成 |
| N-16 | 产物断言脚本 `scripts/check-artifacts.mjs` | N-09 | 门禁拦得住缺图标 / 权限漂移 / 超阈值（现含双目标权限分化、清单内联、注入资源落包、切片预算与增长守卫） | 完成 |
| N-17 | Firefox sources zip 与 zip 矩阵 | N-16 | `noah-0.1.0-firefox.zip` 与 `noah-0.1.0-sources.zip` 均生成；sources 不含 `.env` / `node_modules` | 完成 |
| N-18 | CI 增强：`check:artifacts` + `build:firefox` | N-16 | `static gate` 只跑 `npm run gate` 并上传 `chrome-mv3` / `firefox-mv2` / `zips` 三份 artifact | 完成 |
| N-03 | 首个业务面（原「首个业务切片」） | M4 | 已由 M5 插件体系承接（见下表 M5 行），不再单列 | 由 M5 承接 |
| N-04 | 依赖白名单与许可证扫描（`npm ls` / license checker） | M3 | 无强 copyleft 依赖，脚本入 `scripts/` | 完成（M8-3）：`scripts/check-licenses.mjs` + `NOTICE`，接进 gate 第 10 步 |
| M5-0 ~ M5-15 | 插件体系全链路：包体与权限口径 → 清单与模型 → 存储与协议 → 市场装删 → 四类能力（theme / command / inject / widget）→ 独立更新与跨插件 API → 宿主服务端点 → 断言派生与变异守卫 → 配置母版 / 交互 / 消费通道 | 见 `docs/project-plan.md` §7 | 单测 241、真机 82、gate 九步全绿（M5-7 收尾：`cd0e34a`，PR #64） | 完成 |
| M6-0 | 设置中心两栏（左导航 + 右面板 + hash 深链） | M5-15 | 单测 227、真机 72、包体 301.25 / 300.79 kB | 完成 |
| M6-1 | 设置中心补成完整插件管理面（四态徽章 / 动作条 / 补授权 / 停用保留） | M6-0 | 单测 231、真机 78、包体 311.45 / 310.99 kB | 完成 |
| M7-0 | 文档纠偏（架构状态行 / 方案边界与包体数字 / 真机口径 / 里程碑台账 / 脚本头注释 / 索引版本号） | `docs/plan-2027-01.md` §3.4 | 六处过期陈述消失，`npm run gate` 不受影响 | 完成 |
| M7-1 | 观测补强：右键菜单结构单测 + 真机「扩展被阻止」错误码 | `docs/plan-2027-01.md` §4.2 | 新增 `tests/context-menu.test.ts`；`verify-extension.mjs` 在首条断言前探 `chrome.i18n`，缺失即报 `EXTENSION_BLOCKED`；包体不变 | 完成 |
| M7-4 | 小组件守卫 + `widget: clock` 定案（选方案 A：删死分支） | `docs/plan-2027-01.md` §3.2 G2 / C3 / C4 | `WIDGET_KINDS` 收敛为 `focus` / `note`（清单写 `clock` 解析期即拒）；真机插件小组件段 4 → 6 项、总数 82 → 84；变异 8 → 10 条（`widget-title` / `widget-order`）；单测 253、包体 316.07 / 315.62 kB（−0.23 / −0.22） | 完成 |
| M7-2 | 便签管理面：让 `notes.append` 的落点可见、可删、可救 | `docs/plan-2027-01.md` §3.2 G3 | `core/notes.ts` 加 `removeNote` / `clearNotes` / `mergeNotes`；协议 `notes/list|remove|clear|restore`；设置中心新增「便签」分区（逐条删 + 清空，各带 5 秒撤销）；单测 +19（272）、词条 147、真机 +4（90） | 完成 |
| M7-3 | 卸载撤销：`local:noahPluginsTrash` + 5 秒窗口 | `docs/plan-2027-01.md` §4.2 | `core/plugin-trash.ts` + `plugins/undo{id}`；撤销把记录与配置一起写回、非 uninstall 动作让 trash 失效、过期在读取侧判；真机 +3（净 +2，90） | 完成 |
| M7-5 | 休眠行为接线（手动版）：`idle-minutes` 真的驱动一次整理 | `docs/plan-2027-01.md` §5-1 | 新增 `core/tab-suspender.ts` + `runtime/tab-suspender.ts`，`tabs/sweep` 协议，manifest 加 `tabs`；菜单动作 `toggle-enabled` → `sweep-idle-tabs`；单测 +11（283）、真机 +2（92）、包体 329.51 / 329.06 kB（上限 330 → 336、增长 96 → 100） | 完成 |
| M7-6 | 提醒自动版 + 市场卸载撤销：`notify` 真的会发，市场与设置中心共用同一撤销窗口 | `docs/plan-2027-01.md` §5-1 | 新增 `suspensionSettingsOf` / `shouldNotifySweep` / `renderSuspensionNotice` 与 `sweepIdleTabsWithNotice` / `syncSuspensionAlarm`；`alarms.onAlarm` + `onStartup` + `onInstalled` 重注册；manifest 加 `alarms` / `notifications`；市场详情页 `[data-market-undo]`；单测 +8（291）、真机 +5（97）、包体 333.86 / 333.41 kB（上限 336 → 340、增长 100 → 106、切片预算 124） | 完成 |
| M7-7 | 取消标签休眠，改「标签守护」：普通标签全量 `autoDiscardable=false` + 只读盘点提示 | `docs/plan-2027-01.md` §5-1 / §5-4 | 删 `core/tab-suspender.ts` / `runtime/tab-suspender.ts`（含 `discard` 与闹钟），新增 `core/tab-guard.ts` / `runtime/tab-guard.ts`；协议 `tabs/sweep` → `tabs/guard`（只读）+ `tabs/protect`（守护）；清单 `notify` → `protect`（默认 true）、动作 `sweep-idle-tabs` → `guard-tabs`；设置中心加 `[data-guard-digest]` 摘要行；manifest 摘掉 `alarms` / `notifications`（回到四格 + `scripting`）；单测 291 → 295、真机仍 97（五条守护断言替换三条闹钟/提醒断言）、词条 150 → 151、包体 335.29 / 334.84 kB、zip 上限 120 → 124、切片预算 124 → 127 | 完成 |
| M7-8 | 标签守护按窗口分组统计（Issue #87）：摘要下面每个窗口一行，仍只读、不做一键关闭 | `docs/plugin-system.md` §5-1 M7-8 追加 | `core/tab-guard.ts` 加 `windowDigestsOf` / `GuardWindowDigest`，`GuardDigest.windows` 经 `tabs/guard` spread 透传；设置中心摘要下新增 `[data-guard-windows]` 列表（仅多窗口时出现）；词条 `optionsGuardWindow`（152）；单测 295 → 300、真机 97 → 98（zh/en 各 98/98）、包体 337.19 / 336.79 kB、zip 120.42 / 120.29 kB | 完成 |
| M8-4 | 版本与 Release：归档 `[Unreleased]`、打 tag、挂 zip 与 sources | `docs/plan-2027-01.md` §4.2 | `## [0.1.0] - 2027-01-02` 归档；`v0.1.0` 双端 tag（`v0.1.0^{commit}` = `a43ff08`）；Release 三资产 + `--latest`（PR #72） | 完成 |
| M8-5 | 商店材料：隐私说明 / 商店文案 / zh+en 四页截图 | `docs/store/` | `privacy.md` + `listing.md` + 8 张截图全目视通过；`scripts/capture-store-shots.mjs` 可复现；`extDescription` 换真话（PR #73） | 完成 |
| M8-3 | 依赖许可证扫描（N-04）：`check-licenses.mjs` + `NOTICE` + gate 第十步 | `package.json` scripts | 270 包无强 copyleft；`NOTICE` 入库且随依赖漂移即红；负路（塞 GPL 假包）退出 1 并点名（PR #74） | 完成 |
| M8-5 补丁 | 商店提审批次：`bookmarks` 隐私误述改「纯只读」+ 版本定版 `0.1.1` | `docs/store/privacy.md` | 隐私说明与实现一致（全仓无 `bookmarks.create/remove/update`）；`package.json` / `package-lock.json` / `CHANGELOG` 三处 `0.1.1` 对齐；`npm run gate` 十步全绿（PR #75） | 完成 |
| M8-提交准备 | 补 AMO 强制的数据收集声明 + 版本 `0.1.2` + sources 口径 | `docs/store/listing.md` 第五节 / AMO 政策 | firefox 清单 `gecko.data_collection_permissions.required = ['none']`（Firefox 140 起读取，<140 忽略）；`check:artifacts` 新增断言；firefox 包体 335.14 kB（+0.05）、zip 119.92 kB；tag `v0.1.2` + Release 三资产；Firefox / Edge 两端包均可提交（Chrome 商店不上架） | 完成 |
| M8-提交 | 真实上架：AMO 控制台提交 `0.1.2` | `docs/store/listing.md` 第七节 | 登录 Mozilla 账号 → 接受分发协议 → listed → 上传 firefox zip（校验 0 error / 3 warning）→ 填表单（slug 改 `noah-desktop`，License=All Rights Reserved，分类 Appearance/Bookmarks/Tabs）→ 源码问答 Yes + 上传 sources.zip → Version Submitted；台账记实况（PR #80） | 完成（待审核） |

## 4. 暂缓边界

- 商店签名、自动发布与账号：**AMO 已真实提交**（`0.1.2`，listed，slug `noah-desktop`，待人工审核），材料与台账见 `docs/store/`；只剩 **Edge Add-ons 待微软账号 + Partner Center 免费开发者注册**（账号属用户侧）；`wxt submit` 自动化仍「明确不做」；自动发布按商业版节奏对齐。
- 暗色主题适配：已在 N-20 完成（macOS 语义色令牌 + 明暗两套 + `auto` 跟随系统）。
- content script / sidepanel：无匹配业务需求前不引入，避免增加权限面与审核成本；`newtab` 覆盖（N-24）与 options / 右键菜单（N-20）已引入，不再属于暂缓项；插件注入走 `scripting` + 可选 host 授权（M5-8）。
- 跨设备 / 云同步：涉及服务端，单独里程碑，不混入扩展切片验收。
- 卸载撤销改多格队列：**已定案不做**（ADR-0003，Issue #86）。撤销是手滑兜底而非回收站；5 秒内连卸两个插件时第一个的配置不可恢复，是有意识接受的代价。要补这个缺口，正路是给插件配置加导出/导入。

## 5. 仓库沿革

> **`0.1.3` 的沿革按定案在发版当天一次补四行**（上传包 / 产品页四段整段覆盖 / 台账与 notes 回填 / **双语言真机各 98/98** 证据行），在那之前本表**不留半行、不写占位**——`0.1.3` 尚未上线，提前记等于把「已发生」写成真的。第四行是 2027-01-02 定的：三条沿革是手写清单，漏一条没人拦；真机证据单独成行才能在下次被驳回时直接查到「当时 en 也跑过」，所以它与三行**同批写入、同样不许提前**。§1 里程碑表 M8 行的「版本定版 `0.1.2`」也**与这四行同批改成 `0.1.3`（已发）**，同样不在发版前动。四行模板见 `docs/checklists/release-0.1.3.md` 第 7 步。
>
> **证据行按版本各自带一行，不合并、不覆盖**（2027-01-02 定案）：将来若走驳回分支发出 `0.1.4` 之类修版，`0.1.3` 那行证据**留在原处不动**，`0.1.4` 另起一行记自己的真机结果。理由——「`0.1.3` 那次 en 跑过」是审核时间线上的一件事实，被后来版本的行覆盖掉就查不回来了；这一条与本表「只新增、不改旧行」的总原则一致。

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
| 2026-12-31 | 多目标固化（N-15） | `wxt.config.ts` 的 manifest 改函数形式，`firefox` 分支补 `browser_specific_settings.gecko`（固定 id 与 `strict_min_version: 115.0`，避免临时加载换 UUID 丢 `storage.local`）；`background.ts` 启动打出 `browser` / `manifestVersion` 指纹；CI 在 `build` 后追加 `build:firefox` 并分别上传 `chrome-mv3` / `firefox-mv2` artifact，`static gate` job 名不变。本地实测两目标均 154 kB，MV2 自动转换 `background.scripts` / `browser_action` |
| 2026-12-31 | 新标签页按 MacDock 重做（N-24） | `chrome_url_overrides.newtab: newtab.html`；整页 = 纯 CSS 山湖壁纸（夜空 / 两层雪山 / 湖面倒影 + 颗粒）+ 28px 玻璃菜单栏 + 聚焦（⌘/Ctrl+K、`/`）+ 启动台（1080×684、7 列）+ 两组桌面小组件（时钟表盘、25 分钟专注）+ 玻璃程序坞（图标 48、间距 8、悬停鱼眼 1.65、书签上限 12、`bookmarks` 增量刷新）；新增 `MacMenuBar` / `MacSpotlight` / `MacLaunchpad` / `MacDock` / `MacWidgetClock` / `MacWidgetFocus`；词条 83 条；gate 绿、65 单测、真机 zh-CN 31/31 与 en-US 31/31、产物 197 kB；`docs/ui-spec.md` v1.7 |
| 2027-01-01 | 插件体系收口（M5-0~M5-15） | 声明式清单 + 宿主执行四类能力（theme / command / inject / widget）、跨插件 API 与宿主服务端点、配置母版与消费通道；`docs/plugin-system.md` 同步；gate 九步、单测 241、真机 82、包体 316.30 / 315.84 kB |
| 2027-01-01 | 设置中心与插件管理面（M6-0 / M6-1） | 两栏设置中心（hash 深链 / 键盘循环）+ 完整插件管理面（四态徽章 / 动作条 / 补授权 / 停用保留）；`docs/ui-spec.md` v2.8 |
| 2027-01-01 | 方案 v2、观测补强与小组件收敛（M7-0 / M7-1 / M7-4） | 新增 `docs/plan-2027-01.md`（剩余功能清单 + M7/M8 编排）；修六处文档债；新增右键菜单结构单测与 `EXTENSION_BLOCKED` 错误码；包体与 zip 数值不变 |
| 2027-01-01 | 便签管理面与卸载撤销（M7-2 / M7-3） | 设置中心新增「便签」分区（逐条删 / 清空 / 5 秒撤销），协议补 `notes/list|remove|clear|restore`；卸载落 `local:noahPluginsTrash` 并给 5 秒撤销；单测 272、真机 90（zh/en）、词条 147、包体 327.86 / 327.41 kB、`TOTAL_GROWTH_LIMIT_KB` 86 → 96 |
| 2027-01-01 | 休眠行为接线（M7-5，手动版） | manifest 加 `tabs`（只为 `lastAccessed` 与 `discard`）；新增 `core/tab-suspender.ts` / `runtime/tab-suspender.ts` / `tabs/sweep` 协议；菜单动作改 `sweep-idle-tabs`；单测 283、真机 92（zh/en）、包体 329.51 / 329.06 kB、增长 95.91 / 95.46 kB（上限 336 / 100）；`notify` 仍留自动版 |
| 2027-01-01 | 提醒自动版与市场撤销对齐（M7-6） | manifest 再加 `alarms` / `notifications`（后者开关默认关）；`alarms` 5 分钟周期扫描 + 真的睡下才提醒，停用/卸载即清闹钟；市场详情页卸载接进与设置中心同一个 5 秒撤销窗口（`local:noahPluginsTrash` 单格）；单测 283 → 291、真机 92 → 97、词条 147 → 150、包体 329.51 → 333.86 / 333.41 kB（上限 336 → 340，增长 100 → 106，切片预算 119 → 124）；`M7 七片全部完成` |
| 2027-01-02 | 版本与 Release（M8-4） | `CHANGELOG.md` 的 `[Unreleased]` 归档为 `## [0.1.0] - 2027-01-02`；`v0.1.0` 注记 tag 双端推送；`gh release create v0.1.0` 挂三资产（chrome / firefox / sources zip），title「Noah v0.1.0 — 首发版」，`--latest` |
| 2027-01-02 | 商店材料（M8-5） | `docs/store/privacy.md`（不收集数据 / 无网络请求 / 权限逐条用途 / 留存与撤销）+ `listing.md`（zh/en 名称、短描述 ≤132、详细描述、分类、关键词、四页截图文案、提审表单对照）；新增 `scripts/capture-store-shots.mjs` 产出 8 张截图（popup 320×268、其余 1280×800 @2x）；`extDescription` 从占位话术换成产品一句话（`copy.ts` 回落表与 `_locales` 同源）；词条仍 151、包体 335.55 / 335.09 kB |
| 2027-01-02 | 依赖许可证扫描（M8-3） | `scripts/check-licenses.mjs` 直读 `node_modules` 的 `license`（SPDX 归一 + 白名单 + 拒强 copyleft），`--write` 生成并校验 `NOTICE`；`gate` 九步 → 十步，CI 自动覆盖；实测 270 包无强 copyleft；踩坑：`NOTICE` 若列平台专用二进制或用「另有 N 个」跨平台必漂，改为排除且不写数量 |
| 2027-01-02 | 商店提审批次（PR #77） | `docs/store/listing.md` 新增第五节「上传物与 Firefox sources 口径」（三 zip 体积、截图可复现方式、sources 仍含哪些源码）；`CHANGELOG` 的 `[0.1.1]` 补记 `zip.excludeSources` 与 6.09 MB → 524 kB |
| 2027-01-02 | 版本 `0.1.2`：补 AMO 强制的数据收集声明 | 对表提审时发现 Mozilla 自 2025-11-03 起要求新提交声明 `browser_specific_settings.gecko.data_collection_permissions`，缺则提交端点直接挡下——`v0.1.1` 的 Firefox 包因此还提交不了；firefox 清单补 `required: ['none']`（与 `privacy.md` 一致）、`check:artifacts` 新增断言钉住、版本抬到 `0.1.2` 并重发 tag/Release；firefox 包体 335.09 → 335.14 kB |
| 2027-01-02 | 版本定版 `0.1.1` + 隐私说明纠偏（PR #75） | `v0.1.0` 已发布，商店不接受重复版本号 → `package.json` / `package-lock.json` 抬到 `0.1.1`，`[Unreleased]` 归档为 `## [0.1.1] - 2027-01-02`；同时修掉隐私说明里 `bookmarks` 权限的误述（原称「按住 ⌘/Ctrl 点 Dock 会新建书签」，实际全仓无 `bookmarks.create/remove/update`，改为「纯只读」）；`docs/README.md` 索引与 `docs/ui-spec.md` 适用版本同步 |
| 2027-01-02 | 取消休眠、改标签守护（M7-7） | 用户叫停 `tabs.discard`：改对普通标签全量 `autoDiscardable=false`（阻止浏览器自动回收），内存只做只读盘点（标签数 + 闲置候选数，不加 `processes` 权限、不显示每标签内存）；协议 `tabs/sweep` → `tabs/guard` + `tabs/protect`；清单 `notify` → `protect`（默认开）、动作 `guard-tabs`；manifest 摘掉 `alarms` / `notifications`；单测 291 → 295、真机仍 97（zh/en 各 97/97）、词条 151、包体 335.29 / 334.84 kB、zip 上限 120 → 124（切片预算 127）；`M7 八片全部完成` |
| 2027-01-02 | AMO 真实上架（M8-提交） | 人工在 AMO 控制台提交 `0.1.2`：listed、slug `noah-desktop`（`noah` 被占）、License=All Rights Reserved、分类 Appearance/Bookmarks/Tabs、源码问答 Yes + sources.zip，校验 0 error / 3 warning；状态「待人工审核」。同时定案 **Chrome 商店不上架**（国内不可用），上架目标收窄为 AMO + Edge |
| 2027-01-02 | M8-1 看板建成 / M8-2 定案不做 | 剩余工作先开成 Issue #82~#89 并打 `stage: M8` 标签，再建 Projects v2 看板（四列、`#82`~`#89` 入列）；`project` scope 走不通——device flow 的 Authorize 按钮恒 `disabled`，改由网页会话建板。Gitee Go 流水线（#83）标 wontfix：镜像侧不承载 PR/Review，第二条门禁只是重复消耗额度，门禁只认 GitHub Actions 一条 |
| 2027-01-02 | 标签守护按窗口分组（M7-8 / #87） | 总数字只会往上走，看不出哪个窗口在堆积 → `windowDigestsOf` 按 `windowId` 分组（忽略 `WINDOW_ID_NONE`、按标签数降序），`GuardDigest.windows` 经 `tabs/guard` 透传，设置中心摘要下多窗口时逐行显示「窗口 N：X 个标签，Y 个闲置」；零新权限、零新配置；**一键手动关闭仍不做**（与 `privacy.md` 承诺冲突）。单测 295 → 300、真机 97 → 98（zh/en 各 98/98）、词条 152、包体 337.19 / 336.79 kB |
| 2027-01-02 | 弹窗 1280×800 合成图（#88） | Edge Add-ons 要求截图 1280×800 起、弹窗只有 320 宽：`capture-store-shots.mjs` 增 `composeWidePopup`，临时写合成页用浏览器自己画（不引图像库），弹窗原尺寸 1:1 贴上，产出 `01-popup-wide.png`（zh/en 各一张）。踩坑：弹窗页底色是品牌壁纸（`.md-wall` 四层渐变），整块直贴留矩形接缝、透明底也无效（壁纸是页面元素画的），最终单拍一张「小窗版」（只藏底部空撤销条）+ 18px 圆角与柔光投影收边 |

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
| `stage:` | `M0` / `M1` / `M2` / `M8`（对应里程碑） |
| `status:` | `blocked`（等外部条件）/ `needs-decision`（等口径拍板） |

另有 `deps` 标记依赖升级与许可证事项。

看板已建：`https://github.com/users/dukeJuniorYang/projects/3`「Noah 交付看板」，View 1 为表格、View 2 为看板，四列 **待办 / 在做 / 待审核（商店） / 已完成**（`Status` 字段的三个默认选项已改成中文，另加「待审核（商店）」）。一条 Issue 同一时刻只在一列；「待审核（商店）」留给「材料已交、等商店审核」一类事项，当前 AMO `0.1.2` 在审核中但未单开 Issue。建板走的是已登录网页会话——PAT 的 device flow 在 Authorize 页恒 `disabled`，`project` scope 拿不到。
