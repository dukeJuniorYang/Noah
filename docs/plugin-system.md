# Noah 插件体系与插件市场（方案）

> 状态：v1.0，2026-12-31 立项。本文是「插件是什么、怎么装、怎么启停、怎么卸、暴露什么 API」的唯一口径；`docs/ui-spec.md` 负责长什么样，本文负责发生什么。
> 关联：`docs/project-plan.md` §7（M5 台账）、`docs/architecture.md`（分层与协议）、`docs/ui-spec.md` §4.4（market 版式）。

## 1. 现状与缺口

2026-12-31 之前，`market` 页（N-22 / N-23）是一个**静态橱窗**：`src/entrypoints/market/App.vue` 里写死 `FEATURED`（4 项）与 `THEMES`（4 项）两组常量，字段只有 `name` / `author` / `users` / `tone` / `mark`，卡片不可点击，没有安装态，没有清单模型，没有 API，没有生命周期。

因此「插件市场全生命周期」不是补完，而是**从零建一套体系**。本文先定形态与契约，再按 M5 台账逐切片落地。

## 2. 形态判定：声明式清单 + 包内静态资源

三条硬约束决定了唯一可行解：

| 约束 | 出处 | 后果 |
| --- | --- | --- |
| MV3 禁止远程代码执行 | Chrome `script-src 'self'` | 「从市场下载 JS 再跑」走不通，插件不能是远程脚本 |
| 界面层零网络请求 | `docs/project-plan.md`、`docs/ui-spec.md` §1 | 清单与资源必须随扩展打包，不能有 registry 服务端调用 |
| 扩展无法静默安装另一个扩展 | 浏览器安全模型 | 「插件 = 第三方浏览器扩展」时只能做目录与跳转，做不出安装态 |

**结论**：Noah 的插件是一份**声明式清单**（JSON）加**随包发布的静态资源**（CSS 变量表、注入脚本文件、注入样式文件）。插件自己不执行任何代码，只声明能力与参数；**执行方永远是 Noah 宿主**。这样插件「安装」= 在本地注册表里登记 + 建立启用记录，「卸载」= 删除记录并撤销其能力，全程不下载任何字节。

术语区分：

- **可选插件（available）**：随包发布、清单里存在、但用户没装。资源已在包内但未生效。
- **已安装（installed）**：用户装过，有记录，能力可按启用态生效。
- **启用 / 停用（enabled / disabled）**：安装态之上的运行时开关，停用不丢记录。

## 3. 清单 schema

一份清单是一个 JSON 对象，放在 `src/data/plugins.json`（数组），由 `src/core/plugins.ts` 的 `parseRegistry()` 校验后使用。

| 字段 | 类型 | 必填 | 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | `^[a-z0-9]+(\.[a-z0-9-]+)+$`，全局唯一 | 反向域名式，如 `noah.theme.aqua`；存储键与消息载荷都用它 |
| `name` | string | 是 | 1~40 字符 | 展示名，**品牌名不翻译**（与现有 market 卡片口径一致） |
| `author` | string | 是 | 1~40 字符 | 作者 / 团队 |
| `version` | string | 是 | 严格 `x.y.z` | 语义化版本；更新检查靠它比对 |
| `category` | `'theme' \| 'extension'` | 是 | 枚举 | 对应市场页两个分组 |
| `summary` | `{ zh: string; en: string }` | 是 | 各 1~120 字符 | 双语简介。**数据自带双语**，不进 `_locales`（词条表只放界面文案） |
| `users` | number | 是 | ≥ 0 整数 | 展示用；本地清单下是静态数字 |
| `tone` | enum | 是 | `is-blue/is-green/is-violet/is-amber/is-ink` | 封面配色，复用现有 tone 类 |
| `mark` | string | 是 | 1 个字符或 1 个 emoji | 封面字标 |
| `capabilities` | Capability[] | 是 | 1~4 项，`kind` 不重复 | 见 §4 |
| `permissions` | string[] | 否 | 只能是 `host:all` / `host:https`，且必须与 `inject.matches` 严格一致 | 等级声明，**不是授权依据**；真实授权范围由 `matches` 求出（见 §8.1） |
| `apiVersion` | number | 否 | 缺省 = `1`，必须**恰好等于** `PLUGIN_API_VERSION` | 插件间 API 的契约版本；不等即拒绝，不做「尽力解释」（见 §3.1） |
| `provides` | ApiEndpoint[] | 否 | `api` 形如 `<命名空间>.<方法>`，命名空间**必须**是本插件 `id` 的最后一段；`kind` 为 `command`（带 `action`）或 `service`（带 `service`，且必须落在宿主服务白名单内） | 对外暴露的 API 端点（见 §3.1） |
| `consumes` | `{ api: string; input?: string }[]` | 否 | 每条都必须能在注册表里解析到某条 `provides`，且不能引用自己的；`input` 可选，给了就必须是 1~200 字符 | 本插件要调用的别人 API 的引用与**预先声明的入参**（见 §3.1） |

校验规则（`parseRegistry` 全部检查，任一失败整体拒绝并报错，不做「跳过坏条目」）：

1. `id` 唯一且匹配正则；`version` 严格三段数字。
2. `capabilities` 非空、`kind` 不重复、每类能力自身字段齐全。
3. `inject` 能力的 `scripts` / `styles` 路径必须以 `/` 开头（包内绝对路径），且 `matches` 非空、每项是合法 match pattern。
4. 权限声明与能力实际范围严格一致（`hostScopeOf`）：声明 inject 就必须恰有一项 host 声明且等于 `matches` 求出的范围；没有 inject 就不许有任何 host 声明；白名单外取值一律拒。
5. `apiVersion` 不等于宿主契约即拒；`provides` 内部不得重名、不得冒用别人命名空间；`consumes` 不得引用自己提供的 API；**注册表级**还要求每条 `consumes` 都能解析到某条 `provides`，断链不允许进包。
6. 未知字段忽略（向前兼容），未知 `kind` 视为错误（避免旧宿主误执行新能力）。

### 3.1 插件间 API：命名空间即所有权

插件不执行代码，所以「A 调用 B 的 API」在模型里只能是**宿主替 A 执行 B 声明的端点**。为了让这条关系可校验，命名空间被绑死到提供方：

- `noah.ext.tab-tidy` 只能提供 `tab-tidy.*`（`pluginNamespaceOf(id)` 取 id 最后一段），因此两个插件**无法合法地**声明同名 API，不需要额外的重名判重。
- 端点有两种 `kind`（M5-6 起）：
  - `command`：宿主执行 `action`（四个预定义动作之一），**没有返回值**，效果是「让宿主做一件事」。
  - `service`：宿主执行一个**内置服务**并回值，`service` 必须落在 `HOST_SERVICES` 白名单内，清单无法凭空造出第三种效果。
- 消费方只写 `{ "api": "tab-tidy.sweep" }`，**解析在运行期**：提供方必须 `enabled` 才有可执行项；提供方在但被停用（或根本没装）记为 `provider-disabled`（正常状态，详情用虚线标「现在调不通」）；提供方不存在则构建期就已拒绝。
- 解析全在 `src/core/plugin-api.ts`（纯函数）：`resolvePluginApis(views, locale)` → 绑定表，`buildPluginApiCommandChains()` → 右键菜单树，`resolvePluginApiMenuTarget()` → 点击落到谁的端点，`planApiCall(views, consumerId, api)` → 协议入口的准入判定。

内置的示例链条（真实数据，不是假想）：

| 提供方 | 端点 | kind | 消费方 |
| --- | --- | --- | --- |
| `noah.ext.tab-tidy` | `tab-tidy.sweep` | `command`（open-options） | `noah.ext.session-saver` |
| `noah.ext.quick-note` | `quick-note.capture` | `command`（open-options） | `noah.ext.reader-pro` |
| `noah.ext.palette` | `palette.theme` | `service`（theme.read） | `noah.ext.session-saver` |
| `noah.ext.quick-note` | `quick-note.append` | `service`（notes.append） | `noah.ext.reader-pro`，带 `input` |

#### 3.1.1 宿主服务与「入参只能声明」

服务是宿主自己的实现，一期三个，全部满足「纯读或只写宿主存储、结果可 JSON 序列化、不需要网页权限」：

| 服务 id | 效果 | 返回值 | 需要入参 |
| --- | --- | --- | --- |
| `settings.read` | 读当前设置 | `{ enabled, theme, greetingEnabled, greetingName, undoSeconds }` | 否 |
| `theme.read` | 读当前**生效**的主题（复用 `resolveThemeApplication`，与页面口径同一份） | `{ tokens, ids }` | 否 |
| `notes.append` | 往 `local:noahNotes` 追加一条便签（上限 20 条、单条 ≤200 字符，超出丢最旧） | `{ count, id }` | 是 |

**入参为什么写在 `consumes` 里**：插件不执行代码，宿主也没有界面去问用户「你要写什么」，所以入参只能随清单预先声明，由宿主按需喂给服务。这样入参同样可校验（限长 200 字符）、可单元测试、可复现。代价是调用方无法在运行期决定内容——这是声明式形态的固有边界，写进 §11 风险。

示例（一个主题插件 + 一个带注入的扩展插件）：

```json
[
  {
    "id": "noah.theme.aqua",
    "name": "Aqua",
    "author": "Noah Labs",
    "version": "1.2.0",
    "category": "theme",
    "summary": { "zh": "清透的水蓝配色，适合白天长时间使用。", "en": "A clear aqua palette for long daytime sessions." },
    "users": 31200,
    "tone": "is-green",
    "mark": "A",
    "capabilities": [{ "kind": "theme", "tokens": { "--noah-accent": "#2aa8a0", "--noah-bg": "#0f2a2c" } }]
  },
  {
    "id": "noah.ext.reader-pro",
    "name": "Reader Pro",
    "author": "Noah Labs",
    "version": "2.0.1",
    "category": "extension",
    "summary": { "zh": "把正文提出来，去掉广告与干扰。", "en": "Extracts the article body and strips clutter." },
    "users": 128000,
    "tone": "is-blue",
    "mark": "R",
    "permissions": ["host:all"],
    "capabilities": [
      { "kind": "command", "action": "open-options", "title": { "zh": "打开阅读器设置", "en": "Open reader settings" } },
      { "kind": "widget", "widget": "note", "title": { "zh": "稍后读", "en": "Read later" } },
      { "kind": "inject", "scripts": ["/plugins/reader-pro/reader.js"], "styles": ["/plugins/reader-pro/reader.css"], "matches": ["<all_urls>"] }
    ]
  }
]
```

## 4. 能力面（四类）

能力是插件的**全部**影响力。宿主按 `kind` 分派，插件无法声明第五种行为。

| 能力 | 声明字段 | 宿主职责 | 生效位置 | 执行状态 |
| --- | --- | --- | --- | --- |
| `theme` 主题 | `tokens: Record<string,string>`（只允许 `--noah-*` 前缀） | 把 token 覆盖写到 `document.documentElement.style`（`html[data-plugin-theme="<id>"]` 便于撤销），启用时应用、停用或卸载时逐项移除 | popup / options / market / newtab 四页 | ✅ 已执行（M5-4） |
| `command` 命令 | `action`（`open-options` / `open-market` / `toggle-enabled` / `reset-settings`）+ 双语 `title` | 在 `contextMenus` 里注册一项 `noah:plugin:<id>`，点击后执行**预定义动作**（不是插件代码）；background 启动与安装态变化时重建菜单 | 右键菜单 | ✅ 已执行（M5-4） |
| `widget` 小组件 | `widget`（`clock` / `focus` / `note`）+ 双语 `title` | newtab 用**内置组件**渲染，不接受插件自带 HTML；`note` 复用现有陈列入场 | 新标签页右列 | 待 M5-7 |
| `inject` 页面注入 | `scripts` / `styles` / `matches` | 启用时 `scripting.registerContentScripts`（脚本必须是包内文件），停用或卸载时 `unregisterContentScripts`；注册前要求 `optional_host_permissions` 已授权，未授权则安装成功但能力挂起并在详情页标「待授权」 | 目标网页 | 待 M5-8（需用户手势授权） |

**前两期只做「装得进、看得见、启停得动、卸得干净」**：清单声明四类能力、校验四类能力、详情页展示四类能力与其权限提示；`theme` 与 `command` 的执行层在 M5-4 落地（`src/core/plugin-abilities.ts` 翻译 + `src/runtime/plugin-theme.ts` 应用 + `src/runtime/context-menu.ts` 注册），`widget` 留 M5-7、`inject` 留 M5-8。已执行的两类**不新增任何运行期权限**，`check-artifacts` 的权限断言仍可控。

能力翻译是纯函数、DOM 应用与菜单注册在 runtime，界面只读视图——这条分工与 `widget` / `inject` 将来落地的分工一致：**判断在 core，副作用在 runtime，插件永远不提供代码**。

## 5. 状态机

三个状态、四条转移，全部幂等；`update` 是**第五条动作但不改状态**——它只把记录版本抬到清单版本：

```
            install                disable
available ──────────▶ enabled ──────────────▶ disabled
    ▲                    │  ▲                     │
    │                    │  └─────── enable ──────┘
    │                    │
    └──── uninstall ─────┴────────────────────────┘

update（仅 enabled / disabled）：version := 清单版本，enabled 与 installedAt 不变
```

| 当前 | 动作 | 结果 | 副作用 |
| --- | --- | --- | --- |
| `available` | `install` | `enabled` | 写记录（`version`、`installedAt`、`enabled: true`） |
| `enabled` | `disable` | `disabled` | 记录 `enabled: false`；撤销该插件全部能力 |
| `disabled` | `enable` | `enabled` | 记录 `enabled: true`；重新应用能力 |
| `enabled` / `disabled` | `uninstall` | `available` | 删除记录；撤销能力；清掉该插件的注入注册 |
| `enabled` / `disabled` | `update` | 不变 | 记录 `version` 抬到清单版本（`enabled` / `installedAt` 原样保留）；未安装、已最新、或清单版本更低时都是 no-op |
| `available` | `disable` / `enable` / `uninstall` / `update` | 不变 | 返回 `no-op`，不写存储 |
| `enabled` | `install` / `enable` | 不变 | 幂等，不重复写入 |
| `disabled` | `install` | `enabled` | 视为重装并启用（保留 `installedAt`） |

状态推导是高纯度函数：`nextPluginState(current, action)` 与 `reduce(records, action)` 都在 `src/core/plugins.ts`，runtime 只负责 I/O。

### 5.1 独立更新（版本线独立，分发仍随扩展）

「每个插件都能独立更新」在「零网络 + MV3 禁远程代码」下只有一种自洽解：**版本线独立，分发仍随扩展**。

- 包内清单的 `version` 是**最新版**；存储记录的 `version` 是**用户装下的版本**。扩展整体发布时清单版本抬升，宿主下次读视图就发现「装着的旧于清单」，`isUpdateAvailable(view)` 为真。
- 用户点「更新」只发 `plugins/action { action: 'update' }`：把记录 `version` 改成清单版本，`enabled` 与 `installedAt` 都不动——更新不该顺手启用一个被用户停掉的插件，也不该改变主题叠放顺序。
- 不自动更新：抬版本是发布方的动作，落地是用户显式点击的动作，中间没有静默路径。
- 预览层：`PluginView.installedVersion` 暴露「装着的版本」，与 `version`（清单版本）并列，界面不自己比字符串。

## 6. 存储 schema 与迁移

单键 `local:noahPlugins`，与 `local:noahSettings` 并列，互不影响：

```ts
type PluginRecord = { version: string; enabled: boolean; installedAt: number }
type PluginStore = { schemaVersion: 1; records: Record<string, PluginRecord> }
```

- 空库 fallback：`{ schemaVersion: 1, records: {} }`。
- 读取时统一 `normalizeStore()`：丢弃 `id` 不在注册表里的孤儿记录（插件被移出包后的残留），`enabled` 非布尔回落 `false`，`version` 非字符串回落注册表版本。
- 卸载只删本插件记录，不动 `noahSettings`。
- 迁移：`schemaVersion` 小于当前时按版本号顺序升级；v1 是首版，暂无升级路径。

## 7. API 契约

### 7.1 消息协议（`src/core/protocol.ts` 扩展）

沿用现有「入站校验 + 出站异常收敛为失败响应」的结构，新增两型：

| 类型 | 请求 | 响应 | 说明 |
| --- | --- | --- | --- |
| `plugins/get` | `{}` | `{ plugins: PluginView[] }` | 注册表与安装态合并后的视图，市场页与 options 都读它 |
| `plugins/action` | `{ id: string; action: 'install' \| 'enable' \| 'disable' \| 'uninstall' \| 'update' }` | `{ plugin: PluginView; applied: boolean }` | `id` 必须在注册表内，否则入站校验直接拒绝；`applied=false` 表示是 no-op（`update` 的「已最新 / 未安装 / 版本更低」三种情况都走这里） |
| `plugins/commands` | `{}` | `{ commands: PluginApiCommandChain[] }` | 已启用插件当前应出现在右键菜单里的项（`menuId` / `pluginId` / `action` / `title` / `children`）。菜单本身不可枚举，这型消息是它的可观测代理；`children` 就是跨插件 API 子项 |
| `plugins/api` | `{ consumerId: string; api: string }` | `{ providerId: string; value: unknown }` | **服务端点专用**：由消费方名义调用某条 `service`。校验顺序见下表；`command` 类请走 `plugins/action`（回 `forbidden`）。入参不来自请求，只来自消费方清单里的 `consumes.input` |

`plugins/api` 的准入判定（`planApiCall`，纯函数）与错误码映射：

| 判定顺序 | 命中条件 | 拒绝原因 | 协议错误码 |
| --- | --- | --- | --- |
| 1 | 消费方未安装 / id 不在注册表 | `unknown-consumer` | `bad_request` |
| 2 | 消费方存在但停用 | `consumer-disabled` | `forbidden` |
| 3 | 消费方 `consumes` 里没有这条引用 | `not-consumed` | `forbidden` |
| 4 | 没有任何插件 `provides` 该 API | `unknown-provider` | `bad_request` |
| 5 | 提供方存在但未启用 | `provider-disabled` | `provider_disabled` |
| 6 | 端点不是 `service` | `not-service` | `forbidden` |
| 7 | 服务需要入参但消费方没声明 | `input-required` | `bad_request` |

第 1/4 与第 2/5 刻意分开：前者是「调错了对象」，后者是「对象现在不在线」——调用方该做的是修正清单 vs 等对方启用，混成一个码会让调用方无从修正。

`PluginView` = 清单字段 + `state`（`available` / `enabled` / `disabled`）+ `installedAt`（未装为 `null`）+ `installedVersion`（未装为 `null`）。**界面层拿不到原始 `records`**，避免 UI 自己拼状态；「是否可更新」也由 core 的 `isUpdateAvailable(view)` 判，界面不比版本字符串。

### 7.2 core 纯函数（零宿主依赖）

```ts
parseRegistry(raw: unknown): { ok: true; plugins: PluginManifest[] } | { ok: false; errors: string[] }
pluginStateOf(manifest: PluginManifest, records: Record<string, PluginRecord>): PluginState
nextPluginState(current: PluginState, action: PluginAction): PluginState   // 纯状态转移，no-op 返回入参
applyAction(store: PluginStore, manifest: PluginManifest, action: PluginAction, now: number): PluginStore
toView(manifest: PluginManifest, store: PluginStore): PluginView
filterPlugins(views: PluginView[], opts: { tab?: 'discover' | 'extensions' | 'themes'; query?: string; installedOnly?: boolean }): PluginView[]
comparePluginVersion(left: string, right: string): -1 | 0 | 1               // 三段数字比较
isUpdateAvailable(view: PluginView): boolean                                // 装着的旧于清单版本
// §3.1 的 API 解析（src/core/plugin-api.ts）
resolvePluginApis(views, locale): PluginApiBinding[]                        // 解析 + 断链分类（含 kind / service / input）
buildPluginApiCommandChains(views, locale): PluginApiCommandChain[]         // 顶层项 + 子项
resolvePluginApiMenuTarget(menuId, chains): PluginApiMenuTarget | null      // 子项 → 谁的端点（Action | HostService | null）
planApiCall(views, consumerId, api): ApiCallPlan                            // 服务端点准入判定（七种拒绝原因）
// 宿主服务的投影（src/core/plugin-host-services.ts）
HOST_SERVICE_SPECS / hostServiceSpec(id)                                     // 白名单规格（是否要入参、结果说明）
settingsSnapshot(settings) / themeSnapshot(views)                           // 纯投影，零 I/O
```

这套函数的约束：**不读存储、不发消息、不碰 DOM**。runtime/entrypoints 只做转接，因此全部可单测，也与 `src/core` 边界规则一致。

## 8. 权限与安全

### 8.1 两道口径（M5-0 定案，2027-01-01）

**口径一：权限集合是「基础 + 已开门能力」，不是写死的常量。**

`check-artifacts.mjs` 里只有一个开关 `PLUGIN_ABILITY_GATES = { inject: false }`，权限断言由它推出：

| 门 | 状态 | 断言结果 |
| --- | --- | --- |
| `inject: false` | 现在 | `permissions` 恰为 `['storage','contextMenus','bookmarks']`；不含 `scripting`；不含 `optional_host_permissions` |
| `inject: true` | M5-6 落地时翻开关 | `permissions` 恰为 `[...,'scripting']`；且**必须**有 `optional_host_permissions === ['<all_urls>']` |

这样 M5-6 不需要「改写禁令」，只需翻一个布尔值，断言自动从「禁止」变「必须有」，且不允许半开（有 `scripting` 却没有 host 授权等于能注入但无处注入，直接判失败）。已实测：把门临时打开跑 `check-artifacts`，两个目标各报 2 项失败（`scripting` 缺失、`optional_host_permissions` 缺失），退出码 1；改回即恢复全绿。

`host_permissions`（必授）与静态 `content_scripts`（无法按启用态注销）**任何阶段都禁止**。

**口径二：授权范围以 `matches` 为准，`permissions` 只是等级声明。**

清单里的 `permissions: ['host:all']` 不会被宿主当作授权依据。真实范围由 inject 能力的 `matches` 并集求出（`hostScopeOf`），`permissions` 必须与之**严格相等**——少报（声称只碰 https、实际全站）、多报（不碰网页却申请 all）都在 `parseRegistry` 阶段拒绝。

- `hostScopeOf`：全部 pattern 都是 `https://` 开头才算 `host:https`；出现 `http` / `file` / `ftp` / `*://` / `<all_urls>` 任何一项即升到 `host:all`。
- 现状：`reader-pro` 声明 `host:all` 对应 `["<all_urls>"]`；`link-cleaner` 声明 `host:https` 对应 `["https://*/*"]`；其余 10 条无 host 声明。
- 六类反例已进单测：少报、多报、漏声明、非白名单取值（`tabs` / `host:<all_urls>` / `host:file`）、`hostScopeOf` 七种 pattern 归类。

### 8.2 分阶段权限表

| 项 | 一期（现况） | 二期（能力执行，M5-4 起） |
| --- | --- | --- |
| manifest `permissions` | `storage` / `contextMenus` / `bookmarks` | 仅在 `inject` 门打开后追加 `scripting` |
| `optional_host_permissions` | 不加 | 门开后加 `["<all_urls>"]`，由用户在启用注入型插件时手势授权；未授权则能力挂起 |
| 远程代码 | 永不：所有资源随包 | 永不 |
| 恶意清单防护 | `parseRegistry` 拒绝越界 token 前缀、非包内路径、未知 `kind`、权限与 matches 不一致 | 注入脚本仅允许包内路径，注册前按 `matches` 复核 |
| 主题 / 命令 / 小组件所需权限 | 无（走 DOM 与既有 `contextMenus`） | 无 |

**三类能力零新增权限**这一点是刻意设计的：`theme` 只改 `html` 上的 `--noah-*` 变量、`command` 复用一期已声明的 `contextMenus`、`widget` 只渲染在扩展自己的 newtab 里。因此 M5-4 / M5-5 不会触碰任何授权弹窗，只有 M5-6 会。

## 9. UI 落点

| 页 | 变化 | 稳定选择器 |
| --- | --- | --- |
| market | **已落地（M5-3）**：卡片由静态常量改为读 `plugins/get`（扩展 8 + 主题 4 共 12 张，发现页按清单原序分两组）；卡片右上角状态徽章（已安装 / 已停用，停用态降浓度）；顶栏搜索框右侧「只看已安装」胶囊带计数，激活态实心白底；点卡片开同页详情抽屉（封面 / 名称 / 作者与用户数 / 双语简介 / 版本与作者两格 / 四类能力各一行 / 权限提示 / 主按钮随状态在安装·启用·停用间切换 + 卸载 ghost），`Esc` / 遮罩 / 关闭按钮三条退出路径；无结果时按「是否开了已安装筛选」分两句空态。**M5-5 追加**：可更新时角标改强调色「可更新」（`data-update="1"`）、「只看已安装」胶囊后跟 `↑N`、详情多一行「v新 · 已装 v旧」、主按钮优先变「更新」（启用/停用退成 ghost）、详情新增「对外提供的 API」与「调用的其他插件」两段（断链项虚线 + `data-api-role` / `data-api-reason`）。**M5-6 追加**：`service` 端点与 `command` 端点在同一列表里靠胶囊标签区分（`data-api-kind` + 「服务」/「Service」），让用户看得出「这个 API 会回值」而不只是「会触发一个动作」 | 既有 `.market__*` / `.ext-card__*` 契约不变；新增 `.market__badge`、`.market__filter-installed`、`.market__filter-count`、`.market__detail*`、`.market__detail-apis`、`.market__detail-api-kind`、`.market__notice`；卡片加 `data-plugin` / `data-state` / `data-update`，API 行加 `data-api-kind` |
| popup | 不加入口（避免 popup 变重）；仅当有已启用插件且它声明了 command 时，右键菜单多出对应项 | **已落地（M5-4）**：右键菜单「打开插件市场」之后多一段分隔符 + 每个已启用命令插件一项，标题取自清单双语 `title`，点击执行预定义动作 | — |
| options | **已落地（M5-3）**：「关于」组内一行「已安装插件 N 个」，计数与 `plugins/get` 同源，点击打开 `market.html?installed=1`（落进已安装筛选） | `#open-market` 不变，新增 `#installed-count` |
| newtab | 一期不动（二期小组件落在这里） | — |

## 10. 分期台账

| 切片 | 内容 | 验收 | 依赖 |
| --- | --- | --- | --- |
| ✅ M5-0 包体与权限口径 | 把两个前置问题定案落地：权限集合改为「基础 + 已开门能力」（`PLUGIN_ABILITY_GATES`）、授权范围以 `matches` 为准（`hostScopeOf` + 严格一致校验）、包体上限 240 → 260 kB 并增设增长预算与切片预算 | 门开/门关各跑一次 `check-artifacts` 验证断言自动收紧（门开 4 项失败、门关全绿）；`tests/plugins.test.ts` 30 → 36 例（少报 / 多报 / 漏声明 / 白名单外 / `hostScopeOf` 归类 / 内置两条对齐） | — |
| ✅ M5-1 清单与模型 | `src/data/plugins.json`（12 条：8 扩展 + 4 主题，覆盖四类能力）、`src/core/plugins.ts`（`parseRegistry` / 状态机 / `applyAction` / `toView` / `filterPlugins`）、`tests/plugins.test.ts` | `parseRegistry` 正例 + 6 类反例；状态机 4 转移 × 幂等；`filterPlugins` 分组/搜索/已安装三态；gate 绿 | M5-0 |
| ✅ M5-2 存储与协议 | `local:noahPlugins` 仓储 + `normalizeStore`、`plugins/get`、`plugins/action`、background 接线 | fakeBrowser 覆盖安装/启停/卸载/孤儿清理；协议入站拒绝未知 id 与非法 action；旧用户升级后 `noahSettings` 不受影响 | M5-1 |
| ✅ M5-3 市场详情与装删 | market 卡片读真实视图、状态徽章、详情抽屉、四个动作按钮、已安装筛选、options 计数行 | 真机 31 → 37 项：市场段 6 项新增（基线无角标、点卡开详情、详情能力与权限、安装后角标与按钮翻转、停用/卸载回落、只看已安装筛选与空态），options 段 1 项新增（计数与 `plugins/get` 同源）；期望从 8 张卡改 12 张；zh/en 各一轮全绿 | M5-2 |
| M5-4 能力：主题 + 命令 | token 覆盖应用/撤销；右键菜单动态注册 | 启用主题插件后四页 accent 变化；停用即恢复；菜单项出现/消失与真机断言 | M5-3 |
| ✅ M5-4 能力：主题 + 命令 | `src/core/plugin-abilities.ts`（token 合并 / 命令项翻译 / 菜单 id 反解）、`src/runtime/plugin-theme.ts`（`applyThemeToRoot` + `mountPluginTheme`，四页入口调一次）、`context-menu.ts` 扩出插件命令段与 `runPluginCommand`、`plugins/commands` 消息、`src/utils/locale.ts` | 真机 37 → 41 项：主题基线 / 启用生效（`data-plugin-theme` + 内联三 token）/ 停用撤销 / 命令启用即出项·停用即消失；`tests/plugin-abilities.test.ts` 11 例；zh / en 各一轮全绿；包体 +3.09 kB（切片预算 6 kB 内） | M5-3 |
| ✅ M5-5 独立更新 + 插件间 API | **独立更新**：`PLUGIN_ACTIONS` 加 `update`、`comparePluginVersion` / `isUpdateAvailable`、`PluginView.installedVersion`、`applyPluginUpdate`（只抬版本、保 `enabled` / `installedAt`）、市场卡片「可更新」角标与详情「更新」主按钮 | 单测 125 → 147 例（+`update` 三种 no-op、版本比较 4 例、API 声明 4 例反例、跨插件解析 9 例）；真机 41 → 44 项（API 子项随提供方启停、卡片标可更新、`update` 只抬版本保停用态）；包体 +12.59 kB（切片预算 14 kB 内） | M5-4 |
| ✅ M5-6 宿主服务端点 | **端点扩出 `kind: 'service'`**：`HOST_SERVICES`（`settings.read` / `theme.read` / `notes.append`）白名单、`parseEndpoint` 按 kind 分支、`PluginApiReference.input`（≤200 字符，消费方预先声明）、`planApiCall` 七种准入判定、`plugins/api` 协议（新增 `forbidden` / `provider_disabled` 两个错误码）、`core/plugin-host-services.ts`（纯投影）+ `runtime/plugin-host-services.ts`（拼 I/O）+ `runtime/note-storage.ts`（`local:noahNotes`，20 条上限）、右键菜单子项按 kind 分流、市场详情 service 胶囊 | 单测 147 → 163 例（服务端点解析 / `planApiCall` 六态 / 便签落库与裁剪 / `settingsSnapshot` / `themeSnapshot` 空应用）；真机 44 → 47 项（`provider_disabled` → 启用后返回 `--noah-accent`、未声明引用即 `forbidden`、写便签正文等于声明的 `input`）；zh / en 各两轮全绿；包体 +11.38 kB（切片预算 12 kB 内） | M5-5 |
| M5-7 能力：小组件 | newtab 渲染声明式小组件 | 启用后新标签页出现对应小组件；超出列宽时按现有溢出规则收起 | M5-6 |
| M5-8 能力：注入 | `scripting` + `optional_host_permissions`、启用时授权、注册/注销 | 授权前标「待授权」；授权后目标页生效；停用注销干净；**只需把 `PLUGIN_ABILITY_GATES.inject` 翻成 `true`**，`check-artifacts` 的权限断言自动由「禁 scripting」变「必须有 scripting + optional_host 恰为 `<all_urls>`」 | M5-7 |

每切片走既有 DoD：分支 → PR → `static gate` 绿 → 合并 → 三端同步；文档（`ui-spec` / `architecture` / 本文）与该切片同 PR 更新。

## 11. 风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 插件清单被当成「可执行代码」实现 | MV3 直接拒绝，或埋下远程代码隐患 | 能力表封闭为四类，`parseRegistry` 拒绝未知 `kind`；注入只允许包内路径 |
| 卸载留残：注入没注销、菜单没删、token 没撤 | 用户看到幽灵行为 | 卸载路径统一走 `revokePluginAbilities(id)`，单测覆盖「卸载后三处都干净」 |
| 孤儿记录（插件从包内移除但用户装过） | 界面出现空卡或动作报错 | `normalizeStore` 读时丢弃；`plugins/action` 对未知 id 直接拒绝 |
| 状态在 UI 与存储之间双写漂移 | 徽章与实际不符 | UI 只读 `PluginView`，写入一律经 `plugins/action`，响应里回带最新视图 |
| 注入能力的权限范围过大 | 用户信任受损 | 用 `optional_host_permissions`，默认不授权；详情页明确写「会读取并修改网页内容」 |
| 清单 `permissions` 与 `matches` 不一致（少报或虚报） | 授权范围失真，详情页提示与实际不符 | **授权范围以 `matches` 为准**，`hostScopeOf` 严格比对，`parseRegistry` 直接拒绝（M5-0 已落地 + 6 例单测） |
| 包体在二期逐切片膨胀，上限永远够用 | 无意识胖化，加载变慢 | 除总上限外增设「相对基线增长」断言与切片预算表（§13），gate 每次打印余量 |
| 跨插件 API 的消费方假定提供方一定在跑 | 用户看到点了没反应的菜单项 | 子项只给「提供方 `enabled`」的解析成功项；提供方停用即摘掉子项（真机断言覆盖），断链在 `parseRegistry` 就拒绝 |
| 更新被误当成「静默热更新」 | 用户以为插件会在后台自己变 | 口径写死为「版本线独立、分发随扩展」（§5.1）：抬版本是发布方动作，落地必须用户点「更新」，没有任何自动路径 |
| 服务端点的入参只能来自清单（`consumes.input`） | 调用方无法在运行期决定内容，「写入」类服务的表达力受限 | 这是声明式形态的固有边界（插件无代码、宿主无提问界面）；不为此引入运行期自由入参——那等于把「谁能写什么」交给清单外的输入。需要动态内容时，应当是新的宿主服务（例如「把当前选中文本记进便签」）而不是放开入参 |
| 服务端点的副作用无限增长 | 插件以「调 API」为名把宿主存储写满 | 服务必须在 `HOST_SERVICES` 白名单内，每个服务自带上限（便签 20 条 / 单条 ≤200 字符），新增服务要同时改 core 常量与本文档 |
| 每次调用都读全量插件视图 | 服务调用变成读放大 | `planApiCall` 与执行复用同一个 `views` 快照，一次调用只读一次设置与一次视图；视图本身已是纯投影，无隐藏 I/O |

## 12. 与既有文档的关系

| 文件 | 关系 |
| --- | --- |
| `docs/ui-spec.md` | 本文定行为，那里定版式；M5-3 已落 `ui-spec` §14（版式、选择器与两条踩坑），M5-4 已落 §15（能力执行层、断言与两条踩坑） |
| `docs/architecture.md` | M5-2 已补「插件仓储与协议」相关接缝；M5-3 补 `usePlugins` 组合式函数一行；M5-4 补 `plugin-abilities` / `plugin-theme` / `locale` 三行并改写 `context-menu`；M5-5 补 `plugin-api` 一行并改写 `context-menu` 的菜单树 |
| `docs/project-plan.md` | M5 台账写入 §7；§11-3 的 N-19 候选由本方向取代 |
| `docs/checklists/roadmap.md` | 按 M5 切片重排 |

## 13. 包体预算（M5-0 定案）

**决策：不压文案，改为「总上限留余量 + 相对基线增长守卫 + 切片预算表」。**

压 `summary` 的理由本来就不成立：12 条双语简介源码里共 1236 B（中文 606 + 英文 630），压缩一半也只省 0.6 kB，而详情页恰恰靠它承载插件说明——省小钱伤体验。真正会吃包体的是 M5-4 / M5-5 / M5-6 的执行层代码。

| 项 | 数值 | 说明 |
| --- | --- | --- |
| 当前包体 | chrome 257.57 kB / firefox 257.67 kB（27 文件） | 含随包清单约 9 kB、注入样式约 1.3 kB；M5-4 执行层 +3.09 kB、M5-5 独立更新 + 插件 API +12.59 kB、M5-6 宿主服务端点 +11.38 kB |
| 总上限 `TOTAL_SIZE_LIMIT_KB` | 272 → **284 kB** | 余量 26.33 kB（留给 M5-7 小组件与 M5-8 注入） |
| 增长基线 `TOTAL_BASELINE_KB` | **233.6 kB**（M5-3 交付值） | 增长超过 `TOTAL_GROWTH_LIMIT_KB = 30 kB` 即失败；当前 +23.97 kB |
| 切片预算 | M5-4 主题+命令 6 kB（已用 3.09）、M5-5 独立更新 + 插件 API 14 kB（已用 12.59）、M5-6 宿主服务端点 12 kB（**已用 11.38**）、M5-7 小组件 4 kB、M5-8 注入 4 kB | 合计 40 kB ≥ 增长上限 30 kB（软预算，超出即在报告里点名，便于定位是哪层吃掉的） |
| zip 上限 `ZIP_LIMIT_KB` | 100 → **120 kB** | 当前两端 zip 96.3 kB；原 100 kB 只剩 3.7 kB，M5-7/M5-8 必然越线，按「下一刀预留」抬高 |

为什么是「增长守卫」而不是单纯上限：只设上限时，每个切片涨几 kB 都能过，累积到某一轮突然撞墙才被动返工。把基线写进脚本后，任何一轮都能看到「相对交付基线涨了多少」，膨胀变成显式决策。

代价与不做的事：暂不做按路由拆包或运行时懒加载（MV3 下收益低、复杂度高）；若将来真需再涨，先调基线并写明是哪一期吃掉的，而不是默默抬上限。

一条实测教训（M5-4）：页面侧要感知插件安装态变化时，**不要引 `pluginItem.watch`**——那会把随包清单连同 `core/plugins` 一起链进每个页面 chunk，实测四页共多 23 kB，直接顶穿切片预算。改用原生 `storage.onChanged` + `isPluginStoreChange()` 只判键名后回到 +3 kB。键名常量因此上移到 `core/plugins.ts`（`PLUGIN_STORAGE_KEY` / `PLUGIN_STORAGE_KEY_ALIASES`），仓储只做 re-export。
