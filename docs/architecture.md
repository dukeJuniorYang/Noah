# 架构与分层

> 状态：框架层、界面层与插件体系均已落地并经真机验证（2027-01-02，`main` @ `eb49212`，版本 `0.1.1`）；界面口径见 `docs/ui-spec.md` v3.3，插件口径见 `docs/plugin-system.md`，剩余功能与切片编排见 `docs/plan-2027-01.md`。
> 决策依据：`docs/decisions/0001-技术栈与仓结构.md`；主方案见 `docs/project-plan.md`；门禁口径见 `docs/local-dev-general-plan.md` §3.2。

## 1. 分层与依赖方向

```text
src/entrypoints/      入口层：只做接线与渲染（Vue 组件在此），不写业务判断
      ↓ 依赖 src/runtime + src/core
src/runtime/          适配层：storage / messaging，唯一触碰 browser.* 的地方
      ↓ 依赖 src/core
src/core/             纯函数层：设置模型、消息协议、纯数据变换；零宿主依赖、零框架依赖
```

`src/` 下另有三个 WXT 约定目录，默认自动导入、不写 `import`：`components/`（展示组件）、`composables/`（组合式函数）、`utils/`（通用工具）。它们只能依赖 `vue`、`src/core` 与 `src/runtime` 的公开接口，不得直接读写裸存储键。`@/` 别名指向 `src/`（由 `wxt prepare` 写入 `.wxt/tsconfig.json`），跨层引用统一用别名。

依赖只能向下，不允许反向：

| 层 | 允许依赖 | 禁止 |
| --- | --- | --- |
| `src/entrypoints/` | `vue`、`src/runtime`、`src/core` | 直接调 `browser.storage`、写存业务校验 |
| `src/components/` `src/composables/` `src/utils/` | `vue`、`src/core`、`src/runtime` 公开接口 | 绕过端口直接操作存储键、承载业务决策 |
| `src/runtime/` | `src/core`，以及 `browser.*` | 写业务决策、解析界面、反向依赖入口层 |
| `src/core/` | 仅相对路径的 `src/core` 内部模块 | 任何 `wxt/*`、`vue`、`browser`、DOM、`src/runtime` |

边界由 `eslint.config.js` 的 `no-restricted-imports` 强制（`src/core/**` 规则块，`vue` 与 `wxt` 同列禁止），`npm run lint` 即会失败，不靠人记。界面框架选型见 ADR-0002。

## 2. 现有接缝

| 接缝 | 文件 | 职责 |
| --- | --- | --- |
| 设置模型 | `src/core/settings.ts` | 五字段 `Settings`、`DEFAULT_SETTINGS`、`normalizeSettings`、`applySettingsPatch`、`buildUndoPatch`、`isDefaultSettings` |
| 问候文案 | `src/core/greeting.ts` | `buildGreeting(name, templates)`：模板由调用方注入，core 不碰 i18n |
| 界面文案 | `src/utils/copy.ts` + `public/_locales/*/messages.json` | `t(key)` 查 `browser.i18n.getMessage` 并回落中文；`copy.*` 是组件/组合式唯一文案入口；两套词条 key 与占位符必须一致（`tests/copy.test.ts` 守） |
| 通用守卫 | `src/core/guards.ts` | `isRecord` 等结构判定 |
| 消息协议 | `src/core/protocol.ts` | `RequestMessage` / `ResponseMessage`、`parseRequest`、`okResponse` / `errorResponse` |
| 插件模型 | `src/core/plugins.ts` | 清单校验（`parseManifest` / `parseRegistry`，含 `hostScopeOf` 与「授权范围以 `matches` 为准」的严格一致校验）、安装状态机（`pluginStateOf` / `nextPluginState` / `applyPluginAction`）、视图投影（`toPluginView(s)`）、过滤与计数；纯函数，零宿主依赖 |
| 插件清单 | `src/data/plugins.json` | 随包发布的声明式清单（12 条：8 扩展 + 4 主题），四类能力 `theme` / `command` / `widget` / `inject`；注入资源在 `public/plugins/<id>/` |
| 插件仓储 | `src/runtime/plugin-storage.ts` | `pluginItem`（`storage.defineItem(PLUGIN_STORAGE_KEY)`）+ `pluginSettingsItem`（`PLUGIN_SETTINGS_STORAGE_KEY`）+ `createPluginRepository`（`list` / `apply` / `setSetting` / `resetSettings`）；`list()` 把安装态与配置值一起投影进视图，`apply()` 在卸载时清掉该插件配置段（停用保留），`setSetting()` 对未声明键与非法值返回 `null`，`resetSettings()` 整段回默认且 `applied=false` 表示本来没改过（不写盘）；清单解析失败直接抛，未知 id 返回 `null` 交消息层转 `bad_request`；键名常量在 core，这里只 re-export |
| 插件配置项 | `src/core/plugin-settings.ts` | 纯函数：`parseSettingSpecs`（四种 `kind` 的声明校验，kind 与附加字段错位即拒）、`isValidSettingValue` / `normalizeSettingValue`、`resolvePluginSettings` / `toSettingViews`（读侧补默认、丢未知键、坏值回落）、`normalizePluginSettingsStore`、`writePluginSetting`（写侧只收已声明键与合规值）、`clearPluginSettings` / `resetPluginSettings`、`isSettingCustomized` / `countCustomizedSettings`（「改过几项」的唯一判据，详情、设置页与真机断言共用）、`PLUGIN_SETTING_PLACEHOLDER_PATTERN` / `settingKeysInTemplate` / `missingTemplateKeys`（入参模板里的配置占位，清单校验与运行期展开同一判据）；零 I/O |
| 插件能力翻译 | `src/core/plugin-abilities.ts` | 纯函数：`resolveThemeApplication`（按 `installedAt` 升序合并启用主题的 token，后装的赢）、`buildPluginCommands`（已启用插件的菜单项）、`pluginMenuId` / `pluginIdOfMenu` 成对反解、`localizedText` 取双语一侧 |
| 跨插件 API 解析 | `src/core/plugin-api.ts` | 纯函数：`resolvePluginApis`（把 `consumes` 解析到提供方端点，断链分 `provider-disabled` / `missing-provider`，结果带 `kind` / `service` / 展开后的 `input`）、`buildPluginApiCommandChains`（顶层项 + API 子项）、`resolvePluginApiMenuTarget`（子项 id → 该执行谁的端点）、`pluginApiMenuId`、`planApiCall`（服务端点的八种准入判定，含 `missing-setting`）、`expandApiInput`（`consumes[].input` 的 `{<配置键>}` 按消费方自己的配置值展开，四种 kind 一律 `String()`） |
| 宿主服务投影 | `src/core/plugin-host-services.ts` | 纯函数：`HOST_SERVICE_SPECS` / `hostServiceSpec`（白名单规格）、`settingsSnapshot`、`themeSnapshot`（复用 `resolveThemeApplication`，与页面生效口径同一份）；零 I/O |
| 宿主服务执行 | `src/runtime/plugin-host-services.ts` | `runHostService(service, ctx)`：把投影与真实 I/O（设置、插件视图、便签仓储）拼起来，`notes.append` 缺入参回 `input-required` |
| 便签存储 | `src/runtime/note-storage.ts` | `noteItem`（`storage.defineItem('local:noahNotes')`）+ `createNoteRepository`（`list` / `append`）；上限 20 条、单条 ≤200 字符，超过丢最旧；`normalizeNotes` 读时过滤脏数据 |
| 注入翻译 | `src/core/plugin-inject.ts` | 纯函数：`injectRegistrationId` / `pluginIdOfRegistration`（注册项 id 与插件 id 成对反解，前缀 `noah:plugin:`）、`hasInjectCapability` / `injectOriginsOf`、`originsGranted`（`<all_urls>` 即全覆盖，其余要求 pattern 完全相同）、`injectStateOf` 四态、`pendingInjectPluginIds`、`buildInjectRegistrations`（只看已启用 + 已授权，一插件一条）；零 I/O |
| 注入注册 | `src/runtime/plugin-inject.ts` | `ContentScriptRegistry` 三动作接口（`list` / `unregister` / `register`，便于测试替身）+ `createScriptingRegistry()`（`browser.scripting`，MV2 返回 null）+ `syncPluginInjections()`（先按前缀删旧、再注册新，幂等）+ `readGrantedOrigins()` / `requestHostPermission()`；`SUPPORTS_INJECT` 由 `import.meta.env.MANIFEST_VERSION` 判定 |
| 主题应用 | `src/runtime/plugin-theme.ts` | `applyThemeToRoot` 写 `<html>` 的 inline token 与 `data-plugin-theme` 并逐项撤销上一轮；`mountPluginTheme` 在四页入口调一次，变更走原生 `storage.onChanged` + `isPluginStoreChange` |
| 界面语言 | `src/utils/locale.ts` | `prefersChinese` / `currentPluginLocale`：清单双语字段只判中英，市场页与 background 共用 |
| 插件配置母版 | `src/components/PluginSettings.vue` | 所有插件的配置段共用一份：按清单 `kind` 出四种控件（`ToggleSwitch` / 胶囊组 / 文本框 / 滑块+数值），行结构复用 `SettingRow`；`locked` 只由插件状态决定（非 `enabled` 即只读），`change` 事件把 `(key, value)` 交给页面发 `plugins/settings/set`，组件自己不做校验也不写存储 |
| 插件界面状态 | `src/composables/usePlugins.ts` | 读 `plugins/get` 的 `PluginView[]`、`tab` / `query` / `installedOnly` 三态过滤、`apply()` 走 `plugins/action` 并按 `applied` 决定是否刷新；`primaryActionOf()` 把状态映射成 `update` / `install` / `enable` / `disable` 文案（**可更新优先**），`canUpdate` / `toggleActionOf` / `apiBindingOf` 供详情用，`summaryOf` / `localizedText` 做 zh-en 投影；`grantedOrigins` / `injectState()` / `needsHostPermission()` 供注入能力行，`grantHostPermission()` 给设置中心「单独补授权」用（只申请 host 权限 + 刷新快照，不重装插件），`apply()` 在发消息前先申请 host 授权（手势窗口内，拒绝也继续）；`setSetting()` 发 `plugins/settings/set` 并用回带的完整视图替换本地项（不做乐观更新、不占 `busyId`）；`resetSettings()` 同一条口径走 `plugins/settings/reset`，`customizedCountOf()` 转成「已改过几项」 |
| 设置持久化 | `src/runtime/storage.ts` | `settingsItem`（`storage.defineItem('local:noahSettings')`）+ `createSettingsRepository` + `migrateLegacySettings`（旧键 `noah:settings` 一次性迁移） |
| 消息通道 | `src/runtime/messaging.ts` | `request`（出站）与 `onRequest`（入站），异常收敛为失败响应 |
| 右键菜单 | `src/runtime/context-menu.ts` | `buildContextMenus(settings, chains)` 纯函数（既有四组 + 插件命令段，链上有 API 子项时多挂 `parentId` 子菜单）、`installContextMenus(settings, plugins)`、`registerContextMenuHandlers` / `handleContextMenuClick`（先按 API 子项 id 分流并按 `kind` 走动作或宿主服务，再按插件 id，最后才是宿主自己的项）、`runPluginCommand` 与 `executeCommandAction`（四个预定义动作的唯一执行点，跨插件 API 的 `command` 子项也走它） |
| 后台接线 | `src/entrypoints/background.ts` | 启动迁移 + 安装菜单 + 重建注入注册 + 订阅（`settingsItem` / `pluginItem` / `permissions.onAdded` / `permissions.onRemoved`）；分发 `ping` / `settings/get` / `settings/patch` / `plugins/get` / `plugins/action` / `plugins/commands` / `plugins/api` |
| 界面状态机 | `src/composables/useSettings.ts` | 即改即存、撤销窗口、状态文案；`useThemeMode.ts` 把 `theme` 落到 `html[data-theme]` |
| 展示组件 | `src/components/` | `ToggleSwitch` / `ThemeSegmented` / `UndoBar` / `SettingRow`；设置中心另有 `SettingsNav`（左栏：搜索 + 分组 + 导航项 + 键盘循环 + 空态）与 `SettingsIconChip`（22/28px 圆角方块图标，五色 tone 渐变，无图标时落首字母） |
| 弹窗 | `src/entrypoints/popup/` | 320px 单页：hero + 两项设置 + 更多设置 + 撤销条 |
| 设置导航与插件管理面 | `src/core/settings-nav.ts` | 纯函数：`SETTINGS_SECTIONS` / `SettingsNavTarget`（`{kind:'section',section}` 或 `{kind:'plugin',pluginId}`）、`buildSettingsNav`（项目四分区 + 所有已安装插件：启用在前、停用沉底，未安装不进左栏；搜索按当前语言匹配标题与插件名/id、空组省略；可选 `inject` 快照派生 `pendingAuth`）、`flattenSettingsNav` / `targetOfEntry` / `isSameTarget` / `resolveVisibleTarget`（停用仍可见，卸载后回 `null`）、`firstTargetOf` / `nextTargetOf`（键盘循环取模）、`resolveSettingsHash` / `settingsHashOf`（`#section=<id>` 与 `#plugin=<id>` 互转，脏输入回 `null`）、`sectionTitleOf` / `settingsSectionTone`、`settingsNavBadgeOf`（`update > pending > disabled > customized` 四选一）、`pluginManagementOf`（主按钮先更新后启停 / 次要开关 / 能否卸载 / 能否授权，与市场详情同源）；零 I/O，选项页与测试共用 |
| 设置页 | `src/entrypoints/options/` | 两栏设置中心：跨栏 hero + 左栏 `SettingsNav`（搜索 + 「项目四分区 / 已安装插件」，插件项带状态小字）+ 右面板（分区卡片 / 插件面板：信息 + API + 配置母版 + 动作条：更新·启停·补授权·卸载·外跳市场），选中状态落在 hash，独立标签页打开 |
| 插件市场 | `src/entrypoints/market/` | 1080px 整页橱窗（`market.html`）：静态数据 + `copy.market.*` + 导航分组 / 搜索筛选（无空结果时显示空态），只读设置以跟随主题；从 popup、设置页 hero / 「关于」、右键菜单开新标签打开 |

## 3. 消息协议

| type | 入参 | 返回 data |
| --- | --- | --- |
| `ping` | — | `{ pong: number }` |
| `settings/get` | — | `Settings` |
| `settings/patch` | `patch: Record<string, unknown>` | 归一后的完整 `Settings` |
| `plugins/get` | — | `{ plugins: PluginView[] }`（清单 + 安装态合并视图，12 条全量） |
| `plugins/action` | `id: string`、`action: 'install' \| 'enable' \| 'disable' \| 'uninstall'` | `{ plugin: PluginView; applied: boolean }`；未知 id 回 `bad_request` |

约定：

- 入站消息一律经 `parseRequest` 校验，结构不合法直接回 `{ ok: false, code: 'bad_request' }`，不进业务分支。
- 出站统一 `request<T>`，后台无响应 / 抛错收敛为 `code: 'internal'`，不向上抛异常。
- 新增能力时：先在 `src/core/protocol.ts` 加类型与解析分支，再在 `background.ts` 加 case，最后在调用侧用 `request`。

## 4. 设置归一规则

- `enabled` / `greetingEnabled`：非布尔回落 `true`。
- `theme`：仅 `auto` / `light` / `dark`，其余回落 `auto`。
- `greetingName`：去首尾空白；空串或超过 32 字符回落 `Noah`。
- `undoSeconds`：仅 `3` / `5` / `10`，其余回落 `5`。
- patch 只覆盖出现的字段，非法字段保持当前值，不做「清零」。
- 撤销用的反向 patch 由 `buildUndoPatch(previous, patch)` 生成：只取 patch 里出现且是合法键的旧值。

## 5. 扩展新能力的落点

1. 纯决策（校验、归一、状态机）→ `src/core/`，配单测。
2. 外部依赖（storage、消息、网络、菜单）→ 先定端口接口，再在 `src/runtime/` 写适配器，替身放 `tests/`。
3. 界面与接线 → `src/entrypoints/`，可用 Vue 组件（`<script setup lang="ts">`），不写业务判断；可复用的展示件与组合式函数分别放 `src/components/`、`src/composables/`。
4. 界面文案一律经 `src/utils/copy.ts`（`t(key)` → `browser.i18n.getMessage`，缺词条回落中文）；新增文案要同时在 `public/_locales/{zh_CN,en}/messages.json` 加词条并进 `MESSAGE_KEYS`，不在模板里写中文常量。
5. 每层改动都要过 `npm run gate`；新增依赖需过许可证口径（宽松许可）。

## 6. 真机验证

单元层证据（`npm run test`）只覆盖纯函数与内存替身，跨进程的 `popup → background → chrome.storage` 必须另证。该验证由 `scripts/verify-extension.mjs` 承担，入口 `npm run verify:extension`。

流程与判定：

| 环节 | 做法 | 判定依据 |
| --- | --- | --- |
| 装载 | CDP `Extensions.loadUnpacked` 指向 `.output/chrome-mv3` | 返回扩展 ID 即装载成功 |
| 打开 | `Target.createTarget` 打开 `chrome-extension://<id>/popup.html` | 页面里 `#greeting` / `#theme` 存在 |
| 就绪 | 轮询 `html[data-noah-ready="1"]` | 首屏数据已加载，避免与默认值比较造成假失败 |
| 初始值 | 读 DOM 与 `chrome.storage.local` 快照 | 渲染与已有存储一致；存储为空时走默认值 |
| 出站链路 | 页内 `chrome.runtime.sendMessage({ type: 'ping' })` | 收到 `{ ok: true, data: { pong } }` |
| 写链路 | 点击 `#theme [data-mode="…"]`、`#enabled` | 状态栏「已保存」且存储字段随之变化 |
| 撤销 | 点 `#undo` | 存储与界面回到改动前的值，状态「已撤销」 |
| i18n | 读 `chrome.i18n.getUILanguage()` 选 `public/_locales/<locale>/messages.json`，断言界面文案取自该表；再静态校验两语 key/占位符/译文一致 | 同一份产物在 `zh-CN` 与 `en-US` 实例下文案变化而结构、`data-value`、稳定 id 不变 |
| 设置页 | 打开 `options.html`，断言四组控件 + 改撤销时长 | 与 popup 共享同一份设置，改动即时落库 |
| 插件市场 | 打开 `market.html`，断言轮播 / 入口卡 / 网格数量与分组文案，并点导航 + 输入搜索验证筛选与空态 | 页面只读设置，静态数据不依赖后台状态 |
| 迁移 | 读全量 `chrome.storage.local` | `noah:settings` 无残留 |
| 重开回读 | 关闭目标后重开 popup | 渲染值等于存储值，状态栏无「读取失败」 |
| 收尾 | 按运行前快照写回或删除存储键 | 可反复执行，不污染环境 |

两条硬约束：

- Edge 159 起忽略 `--load-extension`（配置文件的 `extensions.settings` 为空即证据），必须用 `--enable-unsafe-extension-debugging` 走 CDP 装载。
- 默认值口径不在脚本里重复断言，只认 `src/core/settings.ts` 的 `DEFAULT_SETTINGS` 与 `tests/settings.test.ts`；界面层 id 契约见 `docs/ui-spec.md` §7。
- 右键菜单无法经 CDP 列举菜单项，目前靠「background 启动无异常 + 人工目视」覆盖，登记在 ui-spec §11。

`src/core` 仍是纯函数层：验证脚本放在 `scripts/`，属 Node 侧工具，不进入扩展运行时，也不参与 `src/**` 的边界规则。

## 7. 多目标构建（N-15）

同一份源码出两个产物，差异只由 WXT 与 manifest 函数分支决定，业务代码零分叉：

| 目标 | 命令 | 产物 | manifest 关键差异 |
| --- | --- | --- | --- |
| Chrome / Edge | `npm run build` | `.output/chrome-mv3` | `manifest_version: 3`、`background.service_worker`、`action` |
| Firefox | `npm run build:firefox` | `.output/firefox-mv2` | `manifest_version: 2`、`background.scripts`、`browser_action`、`browser_specific_settings.gecko`（`noah@futbyte.dev`、`strict_min_version: 115.0`） |

- 两目标共用 `_locales`、图标与三个页面（`popup.html` / `options.html` / `market.html`），体积实测一致（154 kB）。
- 运行时指纹：`background.ts` 启动打印 `[Noah] build target browser=<chrome|firefox> manifest=v<2|3>`，控制台即可分辨当前产物。
- gecko id 固定是必需项：Firefox 临时加载若没有 id 每次换 UUID，`storage.local` 随之丢失。
- CI 在 `static gate` job 内先 `build` 后 `build:firefox`，分别上传 `chrome-mv3` / `firefox-mv2` artifact；job 名不变，分支保护 context 不动。

