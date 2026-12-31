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
| `permissions` | string[] | 否 | 只能是已知枚举 | 需要宿主额外授权的提示，如 `'host:all'`；安装时在详情页明示 |

校验规则（`parseRegistry` 全部检查，任一失败整体拒绝并报错，不做「跳过坏条目」）：

1. `id` 唯一且匹配正则；`version` 严格三段数字。
2. `capabilities` 非空、`kind` 不重复、每类能力自身字段齐全。
3. `inject` 能力的 `scripts` / `styles` 路径必须以 `/` 开头（包内绝对路径），且 `matches` 非空、每项是合法 match pattern。
4. 未知字段忽略（向前兼容），未知 `kind` 视为错误（避免旧宿主误执行新能力）。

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

| 能力 | 声明字段 | 宿主职责 | 生效位置 | 一期是否执行 |
| --- | --- | --- | --- | --- |
| `theme` 主题 | `tokens: Record<string,string>`（只允许 `--noah-*` 前缀） | 把 token 覆盖写到 `document.documentElement.style`（`html[data-plugin-theme="<id>"]` 便于撤销），启用时应用、停用或卸载时逐项移除 | popup / options / market / newtab 四页 | 否（二期） |
| `command` 命令 | `action`（`open-options` / `open-market` / `toggle-enabled` / `reset-settings`）+ 双语 `title` | 在 `contextMenus` 里注册一项 `noah:plugin:<id>`，点击后执行**预定义动作**（不是插件代码）；background 启动与安装态变化时重建菜单 | 右键菜单 | 否（二期） |
| `widget` 小组件 | `widget`（`clock` / `focus` / `note`）+ 双语 `title` | newtab 用**内置组件**渲染，不接受插件自带 HTML；`note` 复用现有陈列入场 | 新标签页右列 | 否（二期） |
| `inject` 页面注入 | `scripts` / `styles` / `matches` | 启用时 `scripting.registerContentScripts`（脚本必须是包内文件），停用或卸载时 `unregisterContentScripts`；注册前要求 `optional_host_permissions` 已授权，未授权则安装成功但能力挂起并在详情页标「待授权」 | 目标网页 | 否（二期，且需用户手势授权） |

**一期只做「装得进、看得见、启停得动、卸得干净」**：清单声明四类能力、校验四类能力、详情页展示四类能力与其权限提示，但执行层留到二期（M5-4 起）。这样一期没有任何新增运行期权限，`check-artifacts` 的权限断言仍可控。

## 5. 状态机

三个状态、四条转移，全部幂等：

```
            install                disable
available ──────────▶ enabled ──────────────▶ disabled
    ▲                    │  ▲                     │
    │                    │  └─────── enable ──────┘
    │                    │
    └──── uninstall ─────┴────────────────────────┘
```

| 当前 | 动作 | 结果 | 副作用 |
| --- | --- | --- | --- |
| `available` | `install` | `enabled` | 写记录（`version`、`installedAt`、`enabled: true`） |
| `enabled` | `disable` | `disabled` | 记录 `enabled: false`；撤销该插件全部能力 |
| `disabled` | `enable` | `enabled` | 记录 `enabled: true`；重新应用能力 |
| `enabled` / `disabled` | `uninstall` | `available` | 删除记录；撤销能力；清掉该插件的注入注册 |
| `available` | `disable` / `enable` / `uninstall` | 不变 | 返回 `no-op`，不写存储 |
| `enabled` | `install` / `enable` | 不变 | 幂等，不重复写入 |
| `disabled` | `install` | `enabled` | 视为重装并启用（保留 `installedAt`） |

状态推导是高纯度函数：`nextPluginState(current, action)` 与 `reduce(records, action)` 都在 `src/core/plugins.ts`，runtime 只负责 I/O。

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
| `plugins/action` | `{ id: string; action: 'install' \| 'enable' \| 'disable' \| 'uninstall' }` | `{ plugin: PluginView; applied: boolean }` | `id` 必须在注册表内，否则入站校验直接拒绝；`applied=false` 表示是 no-op |

`PluginView` = 清单字段 + `state`（`available` / `enabled` / `disabled`）+ `installedAt?`。**界面层拿不到原始 `records`**，避免 UI 自己拼状态。

### 7.2 core 纯函数（零宿主依赖）

```ts
parseRegistry(raw: unknown): { ok: true; plugins: PluginManifest[] } | { ok: false; errors: string[] }
pluginStateOf(manifest: PluginManifest, records: Record<string, PluginRecord>): PluginState
nextPluginState(current: PluginState, action: PluginAction): PluginState   // 纯状态转移，no-op 返回入参
applyAction(store: PluginStore, manifest: PluginManifest, action: PluginAction, now: number): PluginStore
toView(manifest: PluginManifest, store: PluginStore): PluginView
filterPlugins(views: PluginView[], opts: { tab?: 'discover' | 'extensions' | 'themes'; query?: string; installedOnly?: boolean }): PluginView[]
```

这套函数的约束：**不读存储、不发消息、不碰 DOM**。runtime/entrypoints 只做转接，因此全部可单测，也与 `src/core` 边界规则一致。

## 8. 权限与安全

| 项 | 一期 | 二期（能力执行） |
| --- | --- | --- |
| manifest `permissions` | 不变：`storage` / `contextMenus` / `bookmarks` | 新增 `scripting`（仅当 `inject` 能力落地） |
| `optional_host_permissions` | 不加 | 加 `"<all_urls>"`，由用户在启用注入型插件时手势授权；未授权则能力挂起 |
| 远程代码 | 永不：所有资源随包 | 永不 |
| 恶意清单防护 | `parseRegistry` 拒绝越界 token 前缀（只允许 `--noah-*`）、拒绝非包内路径、拒绝未知 `kind` | 注入脚本仅允许包内路径，且注册前校验 `matches` 合法性 |

`check-artifacts` 相应口径：一期权限集合保持 `['storage','contextMenus','bookmarks']` 不变，新增的两条断言是「产物含 `plugins.json` 对应的内置清单数据」与「manifest 不含 `scripting` / `host_permissions`」（防止二期权限提前泄漏进产物）。

## 9. UI 落点

| 页 | 变化 | 稳定选择器 |
| --- | --- | --- |
| market | **已落地（M5-3）**：卡片由静态常量改为读 `plugins/get`（扩展 8 + 主题 4 共 12 张，发现页按清单原序分两组）；卡片右上角状态徽章（已安装 / 已停用，停用态降浓度）；顶栏搜索框右侧「只看已安装」胶囊带计数，激活态实心白底；点卡片开同页详情抽屉（封面 / 名称 / 作者与用户数 / 双语简介 / 版本与作者两格 / 四类能力各一行 / 权限提示 / 主按钮随状态在安装·启用·停用间切换 + 卸载 ghost），`Esc` / 遮罩 / 关闭按钮三条退出路径；无结果时按「是否开了已安装筛选」分两句空态 | 既有 `.market__*` / `.ext-card__*` 契约不变；新增 `.market__badge`、`.market__filter-installed`、`.market__filter-count`、`.market__detail*`、`.market__notice`；卡片加 `data-plugin` / `data-state` |
| popup | 不加入口（避免 popup 变重）；仅当有已启用插件且它声明了 command 时，右键菜单多出对应项 | — |
| options | **已落地（M5-3）**：「关于」组内一行「已安装插件 N 个」，计数与 `plugins/get` 同源，点击打开 `market.html?installed=1`（落进已安装筛选） | `#open-market` 不变，新增 `#installed-count` |
| newtab | 一期不动（二期小组件落在这里） | — |

## 10. 分期台账

| 切片 | 内容 | 验收 | 依赖 |
| --- | --- | --- | --- |
| ✅ M5-1 清单与模型 | `src/data/plugins.json`（12 条：8 扩展 + 4 主题，覆盖四类能力）、`src/core/plugins.ts`（`parseRegistry` / 状态机 / `applyAction` / `toView` / `filterPlugins`）、`tests/plugins.test.ts` | `parseRegistry` 正例 + 6 类反例；状态机 4 转移 × 幂等；`filterPlugins` 分组/搜索/已安装三态；gate 绿 | — |
| ✅ M5-2 存储与协议 | `local:noahPlugins` 仓储 + `normalizeStore`、`plugins/get`、`plugins/action`、background 接线 | fakeBrowser 覆盖安装/启停/卸载/孤儿清理；协议入站拒绝未知 id 与非法 action；旧用户升级后 `noahSettings` 不受影响 | M5-1 |
| ✅ M5-3 市场详情与装删 | market 卡片读真实视图、状态徽章、详情抽屉、四个动作按钮、已安装筛选、options 计数行 | 真机 31 → 37 项：市场段 6 项新增（基线无角标、点卡开详情、详情能力与权限、安装后角标与按钮翻转、停用/卸载回落、只看已安装筛选与空态），options 段 1 项新增（计数与 `plugins/get` 同源）；期望从 8 张卡改 12 张；zh/en 各一轮全绿 | M5-2 |
| M5-4 能力：主题 + 命令 | token 覆盖应用/撤销；右键菜单动态注册 | 启用主题插件后四页 accent 变化；停用即恢复；菜单项出现/消失与真机断言 | M5-3 |
| M5-5 能力：小组件 | newtab 渲染声明式小组件 | 启用后新标签页出现对应小组件；超出列宽时按现有溢出规则收起 | M5-4 |
| M5-6 能力：注入 | `scripting` + `optional_host_permissions`、启用时授权、注册/注销 | 授权前标「待授权」；授权后目标页生效；停用注销干净；`check-artifacts` 权限白名单同步收紧 | M5-5 |

每切片走既有 DoD：分支 → PR → `static gate` 绿 → 合并 → 三端同步；文档（`ui-spec` / `architecture` / 本文）与该切片同 PR 更新。

## 11. 风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 插件清单被当成「可执行代码」实现 | MV3 直接拒绝，或埋下远程代码隐患 | 能力表封闭为四类，`parseRegistry` 拒绝未知 `kind`；注入只允许包内路径 |
| 卸载留残：注入没注销、菜单没删、token 没撤 | 用户看到幽灵行为 | 卸载路径统一走 `revokePluginAbilities(id)`，单测覆盖「卸载后三处都干净」 |
| 孤儿记录（插件从包内移除但用户装过） | 界面出现空卡或动作报错 | `normalizeStore` 读时丢弃；`plugins/action` 对未知 id 直接拒绝 |
| 状态在 UI 与存储之间双写漂移 | 徽章与实际不符 | UI 只读 `PluginView`，写入一律经 `plugins/action`，响应里回带最新视图 |
| 注入能力的权限范围过大 | 用户信任受损 | 用 `optional_host_permissions`，默认不授权；详情页明确写「会读取并修改网页内容」 |

## 12. 与既有文档的关系

| 文件 | 关系 |
| --- | --- |
| `docs/ui-spec.md` | 本文定行为，那里定版式；M5-3 已落 `ui-spec` §14（版式、选择器与两条踩坑） |
| `docs/architecture.md` | M5-2 已补「插件仓储与协议」相关接缝；M5-3 补 `usePlugins` 组合式函数一行 |
| `docs/project-plan.md` | M5 台账写入 §7；§11-3 的 N-19 候选由本方向取代 |
| `docs/checklists/roadmap.md` | 按 M5 切片重排 |
