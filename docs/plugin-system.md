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
| `settings` | SettingSpec[] | 否 | 0~6 项，`key` 唯一且匹配 `^[a-z0-9]+(-[a-z0-9]+)*$`（≤24 字符） | 配置项声明：形状由母版四种控件封闭（见 §3.2），值由宿主存、宿主渲染 |

校验规则（`parseRegistry` 全部检查，任一失败整体拒绝并报错，不做「跳过坏条目」）：

1. `id` 唯一且匹配正则；`version` 严格三段数字。
2. `capabilities` 非空、`kind` 不重复、每类能力自身字段齐全。
3. `inject` 能力的 `scripts` / `styles` 路径必须以 `/` 开头（包内绝对路径），且 `matches` 非空、每项是合法 match pattern。
4. 权限声明与能力实际范围严格一致（`hostScopeOf`）：声明 inject 就必须恰有一项 host 声明且等于 `matches` 求出的范围；没有 inject 就不许有任何 host 声明；白名单外取值一律拒。
5. `apiVersion` 不等于宿主契约即拒；`provides` 内部不得重名、不得冒用别人命名空间；`consumes` 不得引用自己提供的 API；**注册表级**还要求每条 `consumes` 都能解析到某条 `provides`，断链不允许进包。
6. `settings` 逐项校验 `kind` 与字段是否配套（`switch` 带 `options` 直接拒），`default` 的类型 / 范围 / 步长必须与该项自洽（见 §3.2）。
7. 未知字段忽略（向前兼容），未知 `kind` 视为错误（避免旧宿主误执行新能力）。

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
| `noah.ext.quick-note` | `quick-note.capture` | `command`（open-options） | `noah.ext.reader-pro`、`noah.ext.read-later` |
| `noah.ext.palette` | `palette.theme` | `service`（theme.read） | `noah.ext.session-saver` |
| `noah.ext.quick-note` | `quick-note.append` | `service`（notes.append） | `noah.ext.reader-pro`，带 `input` |
| `noah.ext.read-later` | `read-later.push` | `service`（notes.append） | `noah.ext.digest`，带 `input` |

最后两行是 M5-9 / M5-10 新增的第 13、14 条内置插件：`noah.ext.read-later` 同时**消费**两条 `quick-note` 端点、**提供**一条 `read-later.push`；`noah.ext.digest` 反过来**消费** `read-later.push`，于是形成 `Digest → read-later.push → notes.append` 的两级链路。这两条插件一起覆盖了清单能表达的全部组合：消费 `command` 端点（菜单子项）、消费 `service` 端点（带声明的 `input`）、对外提供 `service` 端点、以及「提供方的提供方」被停用时的中间断链。

两级链路里有一处语义容易记错：**`input` 记在消费方**（谁发起调用、谁决定写什么），**便签的 `source` 记提供方**（谁真正把内容落库）。真机断言正是卡这两条——`text` 来自 `digest` 的 `input`，`source` 是 `read-later`。

#### 3.1.1 宿主服务与「入参只能声明」

服务是宿主自己的实现，一期三个，全部满足「纯读或只写宿主存储、结果可 JSON 序列化、不需要网页权限」：

| 服务 id | 效果 | 返回值 | 需要入参 |
| --- | --- | --- | --- |
| `settings.read` | 读当前设置 | `{ enabled, theme, greetingEnabled, greetingName, undoSeconds }` | 否 |
| `theme.read` | 读当前**生效**的主题（复用 `resolveThemeApplication`，与页面口径同一份） | `{ tokens, ids }` | 否 |
| `notes.append` | 往 `local:noahNotes` 追加一条便签（上限 20 条、单条 ≤200 字符，超出丢最旧） | `{ count, id }` | 是 |

**入参为什么写在 `consumes` 里**：插件不执行代码，宿主也没有界面去问用户「你要写什么」，所以入参只能随清单预先声明，由宿主按需喂给服务。这样入参同样可校验（限长 200 字符）、可单元测试、可复现。代价是调用方无法在运行期决定内容——这是声明式形态的固有边界，写进 §11 风险。

M5-15 起这条边界放宽了一格：入参可以是**模板**，用 `{<配置键>}` 引用消费方自己声明的配置项，宿主执行服务前按当前值展开（见 §3.4）。内容仍然不来自运行期代码，只来自用户改过的配置。

**M7-2 追加：便签的可见性与可逆性**。`notes.append` 之前只进不出——写进去的便签除了 note 小组件报「N 条 + 最新一条」之外，用户看不到全文、删不掉、被 20 条上限挤掉也毫无感知。M7-2 把这条服务补成完整的读写面：

- 协议加四型（不与 `plugins/*` 混用）：`notes/list` → `{ notes }`、`notes/remove{id}` → `{ removed, count }`、`notes/clear` → `{ removed: NoteRecord[], count }`、`notes/restore{records}` → `{ count }`；`restore` 走 `normalizeNotes` 收敛，脏记录进不来。
- 纯判定下沉到 `core/notes.ts`：`removeNote`（保序，未知 id 返回**同一引用**表示 no-op，避免无意义写盘）、`clearNotes`、`mergeNotes`（按 id 去重、按 `createdAt` 升序重排、超 `NOTE_LIMIT` 丢最旧）。
- 界面落在设置中心「便签」分区（`NotesPanel.vue`）：逐条「正文 + 来源插件名 + 时间 + 删除」，底部「清空全部」+ 5 秒本地撤销；条数与上限文案由 `notes/list` 派生，不用 note 小组件那套摘要。
- 出处把 `source`（providerId）翻成插件名，翻不出来就原样显示——服务是它写的，名字该认得。

**M7-3 追加：卸载的 5 秒反悔窗口**。卸载是唯一不可逆的动作，误点一次就丢安装时间与整段配置。现在 `plugins/action uninstall` 成功时把「被卸记录 + 该插件配置段」落进 `local:noahPluginsTrash`（`core/plugin-trash.ts`，`schemaVersion: 1`、单格 `entry`），5 秒内 `plugins/undo{id}` 可整批还回来（记录与配置一起写回，`trash` 清空）；任何**非 uninstall** 的动作都会 `dropTrash()` 让上一格失效——否则「卸载 A → 装 B → 撤销」会还回一个用户以为已经过去的状态。

- 不设后台定时器：MV3 的 service worker 会被回收，定时器不可靠；过期判定放在读取侧，`isTrashRestorable(state, pluginId, now)` 同时校验「同一插件」与「未超窗口」，超了就当没有。
- 窗口长度沿用设置页 `UndoBar` 的 5 秒口径（`UNDO_SECONDS`），不另立一套。
- 已知窄口径：~~撤销入口目前只在**设置中心**~~ **已对齐（M7-6）**：市场详情页的卸载也走同一个 `plugin-trash` 与 5 秒窗口，撤销条与设置中心同文案、同有效期；两处共用同一格 trash，本来就是「只留最后一格」的设计，跨页面同时卸载不同插件时后来者覆盖前者，属已知边界。

**M7-5 追加：休眠行为真的接线了（手动版）**。`tab-suspender` 的 `idle-minutes` 从 M5-13 起就声明着，却没有任何宿主行为读它——真休眠要 `discard`，而「多久算闲置」只能靠 `lastAccessed`，Chromium 又只在授了 `tabs` 权限时才填这个字段。于是这一版做了三处决定：

- **权限只加 `tabs` 一格**，用途写死在注释里：读 `lastAccessed` 与 `url`，`discard` 后台标签。不读历史、不做域名清单、不写任何浏览数据。`tabs` 的商店提示（「读取你的浏览记录」）比它实际用途重，这点在 PR 与本文都写明——不授就没有「闲置多久」，`idle-minutes` 只能是装饰。
- **判定在 `core/tab-suspender.ts`（纯函数）**：`isSuspendableTab` 的五条排除各对应一句用户能理解的话——正在看的、钉住的、放声音的、已经睡了的、没有可操作 id 的一律不动；此外 `lastAccessed` 缺失（拿不到闲置时长）与特权页（`chrome://` / `chrome-extension://` / `about:` / `devtools://` 等 `discard` 必失败）也跳过。`selectSuspensionCandidates` 保序、重复 id 只留第一条。
- **执行在 `runtime/tab-suspender.ts`**：`query({})` → 挑候选 → 逐个 `discard`，失败按标签计数（不整批抛）。触发点是右键菜单里那一条命令，清单里 `tab-suspender` 的命令动作从 `toggle-enabled`（「暂停休眠」，对一个休眠器毫无意义）改成 `sweep-idle-tabs`（「立即休眠闲置标签」）；`tabs/sweep` 协议让界面 / 真机也能主动触发一次，`idleMinutes` 显式传入时不写回配置。

**M7-6 追加：提醒自动版 + 市场撤销对齐**。`notify` 也从「声明着但没人读」变成了真消费方，`alarms` 与 `notifications` 两格权限随之上桌：
- **权限加 `alarms` + `notifications`**（`BASE_PERMISSIONS` 同步扩到六格，`check-artifacts` 也按这个断言）。`alarms` 用于周期唤醒，`notifications` 只在「休眠时提醒」开关打开时才会被调用——默认关，关着一次都不会发。
- **周期取 5 分钟**（`SUSPENSION_SWEEP_PERIOD_MIN`）：阈值下限本就是 5 分钟，再高的扫频只换来更多 MV3 冷启动；最坏晚 5 分钟睡下、每小时 12 次唤醒而不是 60 次。
- **一处实现两处触发**：`sweepIdleTabsWithNotice` 是手动菜单与闹钟共用的唯一入口，回带 `{candidates, discarded, failed, notified}`；`tabs/sweep` 协议带上 `notified`，真机据此断言「提醒真的发过」。
- **闹钟的四条命**：启动、插件装/启/停/卸、`runtime.onStartup`、`runtime.onInstalled` 都重注册一次；停用或卸载立即 `alarms.clear`。MV3 的 service worker 会被回收，闹钟不靠内存态存活，只靠 `syncSuspensionAlarm(enabled)` 的幂等重算。
- **提醒只在真睡下时才发**：`shouldNotifySweep` 要求开关严格为 `true` 且 `discarded > 0`；候选为零或全部失败都不打扰用户。文案走 `t('suspenderNoticeTitle')` 与 `renderSuspensionNotice(t('suspenderNoticeBody'), count)`，只替换 `{count}`。
**M7-7 追加：取消休眠，改「标签守护」**。用户 2027-01-02 明确叫停休眠——`discard` 的代价（重载、丢表单与滚动位置、音视频中断）大于省下的内存。这一版把 `tab-suspender` 从「省内存」整体改成「保可用 + 只读提示」，三处决定与三条边界：

- **一点：不再 discard，改成拦自动回收**。`tabs.update(id, { autoDiscardable: false })` 让浏览器在内存压力下也不回收这些页面；活动页、钉住页、出声页**照样守护**（旧逻辑里它们是被排除的），只排除 `isRestrictedUrl` 认得的特权页（`chrome://` / `chrome-extension://` / `about:` / `devtools://` 等）与拿不到 id 的格子。`tabs` 一格权限继续留着，用途从「`discard` 后台标签」改成「读 `lastAccessed` / `url`，写 `autoDiscardable`」。
- **二点：判定层换名 `core/tab-guard.ts`**。`guardSettingsOf` 缺视图时回落「30 分钟 + 守护开」，且**只有显式 `false` 才关**（与 M7-6 里 `notify` 的「只认 true」相反——守护默认该开，配置丢了更不能默默失效）；`isIdleTab` 保留原来的五条排除，但结论只用来「数候选」，不再用来「动手」；`digestOf` 给 `{total, idle, guarded}`，`total` 含特权页、`idle` 只数候选、`guarded` 数 `autoDiscardable === false` 的格子。
- **三点：协议拆成「只读」与「动手」两型**。`tabs/sweep` 删除，换成 `tabs/guard{idleMinutes?}`（只盘点，回 `{total, idle, guarded, idleMinutes}`）与 `tabs/protect{idleMinutes?}`（先守护再盘点，回 `{guard, digest}`）。界面只调前者，真机两型都断言——「读了不该动手」这件事必须在协议层就能验证。
- **边界一：没有定时器**。闹钟全段删除（`alarms` / `notifications` 两格权限一并摘掉），改由「启动、插件装/启/停/卸、`tabs.onCreated`、`tabs.onUpdated`（仅 `changeInfo.url` 为字符串时）」补设；新开的标签由浏览器默认允许丢弃，所以必须由事件补上这一格。
- **边界二：守护不可回滚**。`protect` 关掉后 `tabs/protect` 返回 `targets: 0` 即「一格都不碰」，但已经设成 `false` 的标签不会自动恢复成可回收——回滚要逐标签 update 一遍，M7-7 不做（用户拍板保护优先）。
- **边界三：内存只提示不动作**。设置中心「专注剩余」一行给 `{total}` / `{idle}` / `{minutes}` 三个数（`data-guard-digest`），文案是「共 N 个标签，M 个闲置超过 X 分钟」，**不显示每标签内存**（要 `processes` 权限，用户明确不加），也**不提供一键关闭**（关闭是用户的决定，不是守护的决定）。

**M7-8 追加：按窗口分组（Issue #87）**。总数只会往上走，用户看到「共 37 个标签」时无从判断是哪个窗口在堆积，所以在同一行摘要下面按窗口拆开：

- `core/tab-guard.ts` 新增 `windowDigestsOf(tabs, options)` → `{windowId, total, idle}[]`，`digestOf` 的返回值多一个 `windows` 字段（`GuardDigest` 同步扩，`EMPTY_GUARD_DIGEST` 带 `windows: []`）。`tabs/guard` 在 `background.ts` 里是整份 spread 透传，协议层与前端类型自动同步，无需另开字段。
- 只统计带合法 `windowId` 的标签：`WINDOW_ID_NONE`（-1）表示「不属于任何窗口」，塞进任何一组都会让合计对不上；排序固定「标签多的在前，同数按 `windowId` 升序」，避免每次刷新跳序。
- 界面只在 `windows.length > 1` 时才渲染列表（单窗口说「窗口 1」是噪音），序号用展示位次而不是 `windowId`——Chrome 的窗口 id 是内部自增值，可能从 700 多开始。零新权限、零新协议、零新配置项。
- 仍然**不做一键关闭**：与 `privacy.md`「从不关闭、丢弃、冻结或重载任何标签」的对外承诺冲突，用户 2027-01-02 复述保留该边界。

**已知边界**：提醒与自动扫描都只在插件启用时工作（停用即清闹钟），周期是 5 分钟而非实时——`idle-minutes` 落在 5~10 之间时最坏晚 5 分钟才睡；手动菜单始终即时。（以上为 M7-6 记录；M7-7 起不再有周期与休眠，`syncTabGuard` 只在上述事件点跑。）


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

### 3.2 配置项：一份母版承载所有插件（M5-13）

插件不执行代码，所以「插件自己的设置页」在这个形态里只能是**声明 + 宿主渲染**。每个插件只声明有哪些配置项、每项长什么样，页面永远是同一份：

| 环节 | 位置 | 职责 |
| --- | --- | --- |
| 声明 | 清单 `settings[]` | `key` / `kind` / 双语 `title`（+可选 `hint`）/ `default` / 该 kind 的附加约束 |
| 校验 | `core/plugin-settings.ts` `parseSettingSpecs` | 字段配套、类型、范围、步长、候选唯一性，任一不合规整条清单拒绝 |
| 读取 | `resolvePluginSettings` / `toSettingViews` | 按 `default` 补齐、丢弃未声明的键、类型不符回落默认 |
| 写入 | `writePluginSetting` | 只接受已声明的键与合规的值，否则返回 `null`（协议翻成 `bad_request`） |
| 渲染 | `components/PluginSettings.vue` | 四类控件固定：`switch` / `select`（胶囊组）/ `text` / `range`（滑块 + 数值） |

`kind` 是**封闭枚举**，新增一种要同时改清单校验、母版组件、真机断言——这正是「每个插件配置页风格与功能一致」的实现方式：插件无法自带样式或脚本，也就无法把配置页做成另一种样子。

字段约束（`kind` 之外的部分）：

| kind | `default` 类型 | 附加约束 |
| --- | --- | --- |
| `switch` | boolean | 不许带 `options` / `min` / `max` |
| `select` | string | `options` 2~6 项，`value` 匹配 `^[a-z0-9]+(-[a-z0-9]+)*$` 且唯一，`label` 双语 1~40 字符；`default` 必须是候选之一 |
| `text` | string | `maxLength` 1~120（缺省 60），`default` 长度不得超它 |
| `range` | number（整数） | `min < max`、`step ≥ 1`，`default` 在区间内且踩在步长上 |

配置值不进 `PluginView` 之外的地方：视图里的 `settings` 从「声明」升格成「声明 + 当前值」，界面不自己算默认值、也不判断该不该可编辑（可编辑性只看 `state === 'enabled'`）。

三条边界，避免配置变成第二条执行路径：

1. **配置只调参数，不创造行为**：能配的只有宿主已经实现的动作（休眠阈值、批量大小、文案），清单写不出「第五种 kind」。
2. **停用不清配置，卸载才清**：停用是能力撤销，用户重新启用要接着用同一套值；卸载是「连配置一起消失」（`clearPluginSettings`）。
3. **插件读不到自己的配置，但宿主在替它执行时读**：插件不执行代码，也就没有「运行期读设置」这回事；配置要真的生效，只能由宿主在自己已经实现的那条链路上读它。M5-15 把这条通道收敛成唯一一种：`consumes[].input` 的占位展开（§3.4）。

示例（同一份母版的四种控件，取自现有清单；`batch-size` 已迁到 Digest，见 §3.4）：

```json
"settings": [
  { "key": "idle-minutes", "kind": "range", "title": { "zh": "闲置多久后休眠", "en": "Sleep after" }, "hint": { "zh": "单位：分钟", "en": "In minutes" }, "default": 30, "min": 5, "max": 60, "step": 5 },
  { "key": "notify", "kind": "switch", "title": { "zh": "休眠时提醒", "en": "Notify on sleep" }, "default": false },
  { "key": "batch-size", "kind": "select", "title": { "zh": "每次汇总几条", "en": "Items per digest" }, "default": "5", "options": [{ "value": "3", "label": { "zh": "3 篇", "en": "3 items" } }, { "value": "5", "label": { "zh": "5 篇", "en": "5 items" } }] },
  { "key": "review-note", "kind": "text", "title": { "zh": "回顾便签文案", "en": "Review note" }, "default": "读完了，记一条稍后读回顾", "maxLength": 40 }
]
```

### 3.3 市场 ↔ 配置的交互骨架（M5-14）

母版只解决了「同一个插件怎么配」，剩下的问题是「用户怎么知道该去配什么、配过什么、配错了怎么退回去」。这一层的四个交互点都落在已有的两个页面上，**没有再开一个新页面**：

| 交互 | 落点 | 口径 |
| --- | --- | --- |
| 状态归因 | 配置段标题行右侧胶囊 | `data-setting-state` 取 `available` / `disabled` / `enabled`，文案分别是「安装后可配置」/「已停用 · 配置已保留」/「可修改」。只读不再是一句笼统的「启用后可修改」——未安装与已停用对用户是两件事 |
| 改过什么 | 同上，标题行右侧 | `data-setting-customized="N"` 是**当前值 ≠ 声明默认值**的条数；`N > 0` 才额外渲染「已自定义 N 项」文字。计数、设置页统计、真机断言共用 `countCustomizedSettings()`，不各写一份比较 |
| 退回默认 | 配置列表下方胶囊 | 「恢复默认」只在「可编辑且 N > 0」时出现；走 `plugins/settings/reset`，整段清掉、值回 `default`、`applied=false` 表示本来没改过（不写盘）。它在语义上是重置而非卸载清段，因此单独命名 `resetPluginSettings()` 复用同一实现 |
| 直达 | `market.html?plugin=<id>` | 设置页「插件配置」行 → 深链直接打开该插件详情并落在配置段。有且只有一条插件被改过时带 id，否则退回「只看已安装」列表——省一步，但不替用户猜该配哪一个 |

两个聚合信号让「配置」在市场侧可见：详情标题行的 `data-setting-customized`，以及设置页「关于」组里新增的「插件配置」行（hint 形如「可配置的插件 1 个 · 已自定义 2 项」，全部从 `plugins/get` 的视图派生，设置页不自己读配置存储）。市场**列表卡片不发配置角标**：角标位已经被「已安装 / 已停用 / 可更新」占住，再塞一个计数会让卡片状态语义混淆，改过配置的信号留在详情与设置页两处。

状态机联动在这一层是恒等式：`install → available 变 disabled（段可读不可写）`、`enable → 可写`、`disable → 值保留 + 回只读`、`uninstall → 段随配置整段消失`。界面不维护自己的「是否改过」标志位，全部由后台回带的 `PluginView` 重算——所以卸载后重装，计数自然回到 0，不需要额外清理钩子。

### 3.4 配置消费通道：占位展开（M5-15）

M5-13 把「配什么」做成了母版，M5-14 让「配过什么」看得见，但值本身仍只是存起来——改 `idle-minutes` 不改变任何行为。M5-15 接上第一个真实消费点，并且只开**一条**通道：

**`consumes[].input` 支持 `{<配置键>}` 占位，展开用该消费方自己的配置值。**

| 环节 | 位置 | 口径 |
| --- | --- | --- |
| 语法 | 清单 `consumes[].input` | 占位键字符集与 `PLUGIN_SETTING_KEY_PATTERN` 同一套（`^[a-z0-9]+(-[a-z0-9]+)*$`），所以 `{Review Note}`、`{a.b}` 只是文案，不算引用 |
| 校验 | `parseManifest` → `missingTemplateKeys` | 占位键必须在本插件 `settings[]` 里声明，写错即拒（`… 的 input 引用了未声明的配置项：x`）。与运行期展开共用同一函数，不各写一份正则 |
| 展开 | `core/plugin-api.ts` `expandApiInput` | 四种 kind 一律 `String()`：`text` 原样、`select` 出候选值、`range` 出数字、`switch` 出 `true`/`false`；结果 `trim()` 后为空 → 视为无入参（交给 `notes.append` 回 `input-required`）；超过 `PLUGIN_API_INPUT_LIMIT` 截断 |
| 执行 | `planApiCall` | 准入判定通过后**就地展开**，返回的 `input` 已是最终文案——服务层与协议层看不到模板语法 |
| 展示 | `resolvePluginApis` / `buildPluginApiCommandChains` | 详情的能力行与右键子项显示展开后的文案，不把花括号给用户看 |

两个真实消费方（都在现有清单里，不新增权限）：

- `noah.ext.read-later`：`consumes` → `quick-note.append`，`input: "{review-note}"`。改「回顾便签文案」这一项，下一次推便签写进 `local:noahNotes` 的正文就是新文案。
- `noah.ext.digest`：`settings` 承接 `batch-size`（3 / 5 / 10），`input: "本周攒了 {batch-size} 篇，挑一篇先读"`。改篇数，Digest 调 `read-later.push` 时写进便签的数字跟着变。

`batch-size` 从 read-later 迁到 digest，是因为「每次打开几条」原本就没有对应的宿主行为（宿主没有「批量打开」这件事），放在 read-later 上是「声明了却不通」的配置；Digest 才是那条链路上真正会用数字的一方。**判断标准：一个配置项要么有一个宿主已实现的行为在消费它，要么就不该被声明。**

~~仍未接行为的一对是 tab-suspender 的 `idle-minutes` / `notify`~~ **M7-5 / M7-6 已收口，M7-7 又改了口径**：`tabs` 一格换来 `lastAccessed`（盘点阈值），`idle-minutes` 现在决定「谁被算成闲置候选」，`notify` 改名 `protect`（默认开）决定「要不要拦住浏览器自动回收」；不再有任何 `discard` 路径，`alarms` / `notifications` 已摘除。清单里仍没有「声明了但没人读」的配置项。

## 4. 能力面（四类）

能力是插件的**全部**影响力。宿主按 `kind` 分派，插件无法声明第五种行为。

| 能力 | 声明字段 | 宿主职责 | 生效位置 | 执行状态 |
| --- | --- | --- | --- | --- |
| `theme` 主题 | `tokens: Record<string,string>`（只允许 `--noah-*` 前缀） | 把 token 覆盖写到 `document.documentElement.style`（`html[data-plugin-theme="<id>"]` 便于撤销），启用时应用、停用或卸载时逐项移除 | popup / options / market / newtab 四页 | ✅ 已执行（M5-4） |
| `command` 命令 | `action`（`open-options` / `open-market` / `toggle-enabled` / `reset-settings` / `guard-tabs`） | 启用时建右键菜单项，停用时清空；`guard-tabs` 调 `runTabGuard`（守护全部普通标签 + 只读盘点，**不关闭、丢弃、冻结或重载任何标签**） | popup / options / market / newtab 右键菜单 | ✅ 已执行（M5-4，M7-7 改动作） |
| `widget` 小组件 | `widget`（`focus` / `note`）+ 双语 `title` | newtab 用**内置组件**渲染（`MacWidgetPlugin.vue`），不接受插件自带 HTML；插件只选「种类 + 标题」，**内容由宿主按 kind 提供**（`focus` 只读镜像本页专注剩余、`note` 读 `local:noahNotes`） | 新标签页右列（叠加在内置时钟/专注之后） | ✅ 已执行（M5-7，M7-4 收敛为两种） |
| `inject` 页面注入 | `scripts` / `styles` / `matches` | 启用时 `scripting.registerContentScripts`（脚本必须是包内文件），停用或卸载时 `unregisterContentScripts`；注册前要求 `optional_host_permissions` 已授权，未授权则安装成功但能力挂起并在详情页标「待授权」 | 目标网页 | ✅ 已执行（M5-8，仅 MV3） |

**前两期只做「装得进、看得见、启停得动、卸得干净」**：清单声明四类能力、校验四类能力、详情页展示四类能力与其权限提示；`theme` / `command` 的执行层在 M5-4 落地（`src/core/plugin-abilities.ts` 翻译 + `src/runtime/plugin-theme.ts` 应用 + `src/runtime/context-menu.ts` 注册），`inject` 在 M5-8 落地（`src/core/plugin-inject.ts` 翻译 + `src/runtime/plugin-inject.ts` 注册），`widget` 在 M5-7 落地（`src/core/plugin-widgets.ts` 解析 + `src/components/newtab/MacWidgetPlugin.vue` 渲染）。已执行的 `theme` / `command` **不新增任何运行期权限**；`inject` 是唯一需要新增权限的能力，且新增的 `scripting` 与 `optional_host_permissions` 都在 `check-artifacts` 的断言里按目标分化校验（见 §8.1）。

### 4.0 小组件的「谁给内容」（M5-7）

清单里的 `widget` 只回答两件事：**哪一枚**（`focus` / `note`）和**叫什么**（双语 `title`）。内容一律由宿主提供，插件既不写 HTML 也不执行代码：

| kind | 内容从哪来 | 停用/无数据时 |
| --- | --- | --- |
| `focus` | 只读镜像本页专注剩余（`formatRemaining(remaining)`），控制仍在内置那枚小组件 | 无 |
| `note` | 宿主便签存储 `local:noahNotes`：条数 + 最新一条正文 | 条数 0 → 「还没有便签」 |

> M7-4 收敛：`clock` 曾是第三种 kind（与本页时钟同源的 20px 时间 + 11px 日期），但 14 条内置清单里没有任何条目声明它——属于「宿主能画、清单不用、单测不覆盖」的死分支。内置时钟已占右列第一格，补一条同内容的插件只是重复，故从 `WIDGET_KINDS` 删掉：现在清单里写 `clock` 会在解析期被拒（`widget 需要合法 widget 与双语 title`），单测 `widget 种类只认清单真用得上的两种` 钉住这条边界。

`resolvePluginWidgets(views, locale)` 是唯一的判定入口：只收 `state === 'enabled'`、按**清单顺序**输出（不按安装时间，避免装一次就换位）、`title` 走 `localizedText`、渲染 key 拼成 `<pluginId>:<kind>`。新标签页只做两件事：`plugins/get` 取视图 → 渲染；`storage.onChanged` 命中安装态或便签键时重算（不订阅仓储，避免把随包清单拖进这个 chunk）。

> 体积上的教训：第一版让 newtab 直接 `import … from '@/core/plugins'` 与 `@/runtime/note-storage'`，newtab chunk 从 ~19 kB 涨到 33.7 kB（整份清单解析 + WXT 存储实现）。把「键名命中」拆成 `src/core/plugin-keys.ts`、「便签纯判定」拆成 `src/core/notes.ts` 后回到 22.5 kB，本切片实际只涨 4.8 kB。

能力翻译是纯函数、DOM 应用与注册在 runtime，界面只读视图——这条分工在 `theme` / `command` / `inject` 三处已经一致：**判断在 core，副作用在 runtime，插件永远不提供代码**。

### 4.1 注入的四态与三个函数（M5-8）

注入比前两类多一层「授权」，所以不只有「开 / 关」，而是四态；判据全部落在 `src/core/plugin-inject.ts` 的纯函数里：

| 状态 | 判据 | 界面 | 注册行为 |
| --- | --- | --- | --- |
| `none` | 没声明 inject，或当前**没启用** | 不显示状态（非注入型插件也不会出现这一行） | 不注册 |
| `pending` | 已启用但 `matches` 没授全 | 详情「页面注入」行右侧橙色「待授权」胶囊 | **不注册**（能力挂起，绝不静默注入） |
| `ready` | 已启用且授权到位 | 「已授权」胶囊 | 注册 |
| `unsupported` | 目标不支持（MV2 无 `scripting`） | 「此浏览器不支持」胶囊 | 不注册 |

三个函数定住这条链路：

- `injectStateOf(view, grantedOrigins, supportsInject)` — 四态判定。**停用刻意回 `none` 而不是 `pending`**：给一个用户主动停掉的插件标「待授权」等于误导他去授权。
- `buildInjectRegistrations(views, grantedOrigins, supportsInject)` — 只输出「已启用 + 授权到位」的注册项，**一个插件一条**（脚本与样式合在同一条、共用同一组 `matches`），停用即整条消失。
- `originsGranted(granted, required)` — 只有两条规则：`<all_urls>` 授予即全覆盖；其余要求 pattern **完全相同**。不做后缀推导，因为宿主只会按清单 `matches` 原样申请，推导会造出「显示已授权、实际没授」的假绿。

注册项 id 用 `noah:plugin:<插件 id>`（`INJECT_REGISTRATION_PREFIX`，与右键菜单 id 同源），`pluginIdOfRegistration()` 成对反解——注销时只删带这个前缀的项，绝不碰别的扩展或静态注册。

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

配置值单独一个键 `local:noahPluginSettings`（M5-13），与安装态分写：

```ts
type PluginSettingsStore = {
  schemaVersion: 1
  values: Record<pluginId, Record<settingKey, boolean | string | number>>
}
```

- 分开的理由是写频不同：装 / 启 / 停是低频状态迁移，改配置是高频交互；分开写让卸载清理不必碰状态机。
- `normalizePluginSettingsStore(raw, plugins)` 读时收敛：丢弃不在注册表内的插件段、丢弃该插件已不再声明的键、类型或范围不符回落 `default`。
- 卸载清该插件整段配置；停用保留；两者都由 `runtime/plugin-storage.ts` 的 `apply()` 一处落地。
- 「恢复默认」（M5-14）走 `resetSettings(id)`：同一份 `resetPluginSettings()` 清段实现，但回 `applied=false` 表示本来就没有自定义值、不写盘——界面据此不提示「已恢复」。

## 7. API 契约

### 7.1 消息协议（`src/core/protocol.ts` 扩展）

沿用现有「入站校验 + 出站异常收敛为失败响应」的结构，新增两型：

| 类型 | 请求 | 响应 | 说明 |
| --- | --- | --- | --- |
| `plugins/get` | `{}` | `{ plugins: PluginView[] }` | 注册表与安装态合并后的视图，市场页与 options 都读它 |
| `plugins/action` | `{ id: string; action: 'install' \| 'enable' \| 'disable' \| 'uninstall' \| 'update' }` | `{ plugin: PluginView; applied: boolean }` | `id` 必须在注册表内，否则入站校验直接拒绝；`applied=false` 表示是 no-op（`update` 的「已最新 / 未安装 / 版本更低」三种情况都走这里） |
| `plugins/commands` | `{}` | `{ commands: PluginApiCommandChain[] }` | 已启用插件当前应出现在右键菜单里的项（`menuId` / `pluginId` / `action` / `title` / `children`）。菜单本身不可枚举，这型消息是它的可观测代理；`children` 就是跨插件 API 子项 |
| `plugins/api` | `{ consumerId: string; api: string }` | `{ providerId: string; value: unknown }` | **服务端点专用**：由消费方名义调用某条 `service`。校验顺序见下表；`command` 类请走 `plugins/action`（回 `forbidden`）。入参不来自请求，只来自消费方清单里的 `consumes.input` |
| `plugins/settings/set` | `{ id: string; key: string; value: boolean \| string \| number }` | `{ plugin: PluginView; applied: boolean }` | 插件配置写入（M5-13）。协议层只收敛形状（`key` 正则、`string` ≤120、`number` 必须整数），「键是否被该插件声明」「值是否符合该项类型与范围」由仓储用清单判定；不合法一律 `bad_request`，合法则回带写后的完整视图 |
| `plugins/settings/reset` | `{ id: string }` | `{ plugin: PluginView; applied: boolean }` | 整段配置回默认（M5-14）。`applied=false` 表示本来就没有自定义值（不写盘）；未知 id 回 `bad_request`。入站只校验 `id` 非空，键不需要——重置的是整段 |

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

`PluginView` = 清单字段 + `state`（`available` / `enabled` / `disabled`）+ `installedAt`（未装为 `null`）+ `installedVersion`（未装为 `null`）+ `settings`（声明 + 当前值，`PluginSettingView[]`）。**界面层拿不到原始 `records`**，避免 UI 自己拼状态；「是否可更新」也由 core 的 `isUpdateAvailable(view)` 判，界面不比版本字符串。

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
// §4.1 的注入翻译（src/core/plugin-inject.ts）
injectRegistrationId(pluginId) / pluginIdOfRegistration(id)                 // 注册项 id 与插件 id 成对互转
hasInjectCapability(view) / injectOriginsOf(view)                           // 是否声明 / 需要哪些 origin
originsGranted(granted, required)                                           // <all_urls> 即全覆盖，其余要求 pattern 完全相同
injectStateOf(view, grantedOrigins, supportsInject): InjectState            // none | pending | ready | unsupported
pendingInjectPluginIds(views, grantedOrigins, supportsInject)               // 已启用且待授权的 id
buildInjectRegistrations(views, grantedOrigins, supportsInject)             // 一插件一条，脚本与样式合在同一条
// §3.2 的配置项（src/core/plugin-settings.ts）
parseSettingSpecs(raw, pluginId): { ok: true; specs } | { ok: false; error } // 声明校验（kind 与附加字段配套）
isValidSettingValue(spec, value) / normalizeSettingValue(spec, value)        // 值合规判定 / 回落默认
resolvePluginSettings(specs, stored) / toSettingViews(specs, stored)         // 读侧收敛（补默认、丢未知键）
normalizePluginSettingsStore(raw, plugins): PluginSettingsStore              // 整份存储收敛
writePluginSetting(store, pluginId, specs, key, value): PluginSettingsStore | null  // 写侧收敛
clearPluginSettings(store, pluginId): PluginSettingsStore                    // 卸载清段（无该段返回原对象）
// §3.3 的配置交互（M5-14）
isSettingCustomized(setting) / countCustomizedSettings(settings)             // 当前值 ≠ 默认值 / 计条数（详情、设置页、断言共用）
resetPluginSettings(store, pluginId): PluginSettingsStore                    // 「恢复默认」：与清段同实现、不同语义
// §3.4 的配置消费（M5-15）
PLUGIN_SETTING_PLACEHOLDER_PATTERN / settingKeysInTemplate(template)         // 模板占位正则 / 模板里出现的配置键（去重保序）
missingTemplateKeys(template, specs): string[]                              // 引用了却没声明的键（清单校验与运行期展开同一判据）
expandApiInput(template, settings): ExpandedApiInput                        // 四种 kind 一律 String() 展开；空 → null；超长截断；缺键 → missing
```

这套函数的约束：**不读存储、不发消息、不碰 DOM**。runtime/entrypoints 只做转接，因此全部可单测，也与 `src/core` 边界规则一致。

## 8. 权限与安全

### 8.1 两道口径（M5-0 定案，2027-01-01）

**口径一：权限集合是「基础 + 已开门能力」，不是写死的常量。**

`check-artifacts.mjs` 里只有一个开关 `PLUGIN_ABILITY_GATES = { inject: 'mv3' }`，权限断言由它和**目标**一起推出（M5-8 起 `inject` 从布尔改为三态 `'mv3' | true | false`，`gateOpen(gate, target)` 判定 `'mv3'` 只在 MV3 目标开门）：

| 门 | 目标 | 断言结果 |
| --- | --- | --- |
| `inject: 'mv3'`（现在） | chrome-mv3 | `permissions` 恰为 `['storage','contextMenus','bookmarks','tabs','scripting']`（M7-7 起 `alarms` / `notifications` 已摘除）；且 `optional_host_permissions` 恰为 `['<all_urls>']` |
| `inject: 'mv3'`（现在） | firefox-mv2 | `permissions` 为 `['storage','contextMenus','bookmarks','tabs']`；不含 `scripting` 与 `optional_host_permissions` |
| `inject: false` | 任意 | 同 firefox 那一栏（两条禁令都生效） |

这样开门不需要「改写禁令」，只需改变门的值，断言自动从「禁止」翻成「必须有」，且不允许半开（有 `scripting` 却没有 host 授权等于能注入但无处注入，直接判失败）。已实测：门临时全开时 MV2 目标会立即报 2 项失败（多出 `scripting` 与 `optional_host_permissions`），这就是当初把它做成三态而不是布尔的原因——**Firefox 目标是 MV2，没有 `scripting` API 可用**。当前两端实测输出：

```
✓ chrome-mv3  permissions 恰为 [bookmarks, contextMenus, scripting, storage, tabs]
✓ chrome-mv3  optional_host_permissions 恰为 [<all_urls>]（inject 门已开）
✓ firefox-mv2 permissions 恰为 [bookmarks, contextMenus, storage, tabs]
✓ firefox-mv2 不含 scripting 权限（inject 门对本目标未开）
✓ firefox-mv2 不含 optional_host_permissions（inject 门对本目标未开）
```

`host_permissions`（必授）与静态 `content_scripts`（无法按启用态注销）**任何阶段都禁止**。

**口径二：授权范围以 `matches` 为准，`permissions` 只是等级声明。**

清单里的 `permissions: ['host:all']` 不会被宿主当作授权依据。真实范围由 inject 能力的 `matches` 并集求出（`hostScopeOf`），`permissions` 必须与之**严格相等**——少报（声称只碰 https、实际全站）、多报（不碰网页却申请 all）都在 `parseRegistry` 阶段拒绝。

- `hostScopeOf`：全部 pattern 都是 `https://` 开头才算 `host:https`；出现 `http` / `file` / `ftp` / `*://` / `<all_urls>` 任何一项即升到 `host:all`。
- 现状：`reader-pro` 声明 `host:all` 对应 `["<all_urls>"]`；`link-cleaner` 声明 `host:https` 对应 `["https://*/*"]`；其余 10 条无 host 声明。
- 六类反例已进单测：少报、多报、漏声明、非白名单取值（`tabs` / `host:<all_urls>` / `host:file`）、`hostScopeOf` 七种 pattern 归类。`tabs` 本身仍是白名单取值，只是现在由宿主在 `BASE_PERMISSIONS` 里声明（M7-7 用途为守护标签）。

### 8.2 分阶段权限表

| 项 | 一期（现况） | 二期（能力执行，M5-4 起） |
| --- | --- | --- |
| manifest `permissions` | `storage` / `contextMenus` / `bookmarks`（M7-5 起再加 `tabs` 判闲置；M7-7 起同 `tabs` 改为读 `lastAccessed` / `url` 并写 `autoDiscardable`，`discard` 已删除，`alarms` / `notifications` 摘除） | **已落地**：`BASE_PERMISSIONS` 四格（+ MV3 的 `scripting`），`check-artifacts` 按目标逐格断言，多一格少一格都失败 |
| `optional_host_permissions` | 不加 | **已落地（M5-8）**：MV3 目标加 `["<all_urls>"]`，由用户在启用注入型插件时手势授权；未授权则能力挂起 |
| 远程代码 | 永不：所有资源随包 | 永不 |
| 恶意清单防护 | `parseRegistry` 拒绝越界 token 前缀、非包内路径、未知 `kind`、权限与 matches 不一致 | 注入脚本仅允许包内路径，注册前按 `matches` 复核 |
| 主题 / 命令 / 小组件所需权限 | 无（走 DOM 与既有 `contextMenus`） | 无 |

**三类能力零新增权限**这一点是刻意设计的：`theme` 只改 `html` 上的 `--noah-*` 变量、`command` 复用一期已声明的 `contextMenus`、`widget` 只渲染在扩展自己的 newtab 里。因此只有 `inject`（M5-8）会触碰授权弹窗，而且只碰一次：用户首次启用注入型插件时弹一次，日后装了别的注入型插件、且 `matches` 落在同一个 `<all_urls>` 下就不会再弹。

### 8.3 授权流的三条硬约束（M5-8 实测）

1. **必须用户手势**：`permissions.request()` 在 `usePlugins.apply()` 里是最前面的一条 `await`，之前不插入任何其它异步动作。理由：手势窗口一旦被别的 await 打断，浏览器会静默拒绝弹窗，表现就是「点了按钮没反应」，而且没有任何错误可看。
2. **拒绝授权不阻断安装**：用户点「不允许」，插件照常 `enabled`，能力挂起为 `pending`。把授权当成安装的前置条件会造出「想装但装不上，又不知道去哪开」的死路；正确姿势是「先给装，再在详情页告诉他还缺什么」。
3. **注册在 background、授权在页面**：所以 background 除了启动与 `pluginItem.watch`，还监听 `permissions.onAdded` / `onRemoved` 双向重建注册表——用户从浏览器设置里手动收回授权时也能立即注销，不留「已撤销但仍在注入」的窗口。

## 9. UI 落点

| 页 | 变化 | 稳定选择器 |
| --- | --- | --- |
| market | **已落地（M5-3）**：卡片由静态常量改为读 `plugins/get`（扩展 10 + 主题 4 共 14 张，发现页按清单原序分两组；M5-9 起条数由清单派生，界面与断言都不写死）；卡片右上角状态徽章（已安装 / 已停用，停用态降浓度）；顶栏搜索框右侧「只看已安装」胶囊带计数，激活态实心白底；点卡片开同页详情抽屉（封面 / 名称 / 作者与用户数 / 双语简介 / 版本与作者两格 / 四类能力各一行 / 权限提示 / 主按钮随状态在安装·启用·停用间切换 + 卸载 ghost），`Esc` / 遮罩 / 关闭按钮三条退出路径；无结果时按「是否开了已安装筛选」分两句空态。**M5-5 追加**：可更新时角标改强调色「可更新」（`data-update="1"`）、「只看已安装」胶囊后跟 `↑N`、详情多一行「v新 · 已装 v旧」、主按钮优先变「更新」（启用/停用退成 ghost）、详情新增「对外提供的 API」与「调用的其他插件」两段（断链项虚线 + `data-api-role` / `data-api-reason`）。**M5-6 追加**：`service` 端点与 `command` 端点在同一列表里靠胶囊标签区分（`data-api-kind` + 「服务」/「Service」），让用户看得出「这个 API 会回值」而不只是「会触发一个动作」。**M5-8 追加**：能力行的「页面注入」在已启用时按授权状态显示胶囊（`data-inject-state` + `data-inject-flag`，待授权 / 已授权 / 此浏览器不支持）；授权弹窗只在点「安装 / 启用」的那次手势里弹一次，拒绝后按钮不会卡住，插件照常安装、能力以「待授权」挂起 | 既有 `.market__*` / `.ext-card__*` 契约不变；新增 `.market__badge`、`.market__filter-installed`、`.market__filter-count`、`.market__detail*`、`.market__detail-apis`、`.market__detail-api-kind`、`.market__detail-capability-state`、`.market__notice`；卡片加 `data-plugin` / `data-state` / `data-update`，API 行加 `data-api-kind`，注入能力行加 `data-inject-state` / `data-inject-flag` |
| popup | 不加入口（避免 popup 变重）；仅当有已启用插件且它声明了 command 时，右键菜单多出对应项 | **已落地（M5-4）**：右键菜单「打开插件市场」之后多一段分隔符 + 每个已启用命令插件一项，标题取自清单双语 `title`，点击执行预定义动作 | — |
| options | **已落地（M5-3）**：「关于」组内一行「已安装插件 N 个」，计数与 `plugins/get` 同源，点击打开 `market.html?installed=1`（落进已安装筛选）。**M5-14 追加**：同一组内再加一行「插件配置」，hint 形如「可配置的插件 1 个 · 已自定义 2 项」（两个数都从视图派生），按钮打开 `market.html?installed=1&plugin=<id>`——只有一条插件被改过配置时才带 id 直达，否则退回已安装列表。**M6-1 追加（完整插件管理面）**：设置页不再是「只配不管」——左栏列出所有已安装插件（启用在前、停用沉底），右面板给出信息面（简介 / 状态 / 版本 / 能力 / 权限 / 注入四态 / 提供与调用的 API）与动作条（更新 · 启停 · 补授权 · 卸载 · 外跳市场），停用后项留在左栏、面板转只读、配置值保留，卸载才回落 | `#open-market` 不变，新增 `#installed-count` / `#open-plugin-settings`；插件面板新增 `data-plugin-info` / `data-plugin-summary` / `data-plugin-state` / `data-plugin-version` / `data-plugin-update` / `data-plugin-permissions` / `data-inject-state` / `data-plugin-provides` / `data-plugin-consumes` / `data-plugin-actions` / `data-plugin-primary` / `data-plugin-toggle` / `data-plugin-grant` / `data-plugin-uninstall` / `data-plugin-market` |
| newtab | 一期不动；**M5-7 落地**：右列在内置时钟 + 专注之后，为每个「已启用且声明 `widget`」的插件追加一枚玻璃卡（`MacWidgetPlugin.vue`），标题与出处取清单，内容按 kind 由宿主给（`focus` 只读镜像专注剩余 / `note` 读宿主便签；`clock` 已随 M7-4 收敛）；装/卸/启/停与便签写入由 `storage.onChanged` 就地重算，页面不必刷新 | 新增 `.newtab__widget--plugin` / `-plugin-head` / `-plugin-mark`（五 tone）/ `-plugin-title` / `-plugin-body` / `-plugin-value` / `-plugin-meta`；卡片加 `data-plugin-widget`（`<pluginId>:<kind>`）/ `data-plugin-id` / `data-widget-kind`，note 型另有 `data-widget-note-count` / `data-widget-note-latest` |

**M5-13 追加（配置母版）**：详情抽屉在「调用的其他插件」之后、动作按钮之前多一段「插件设置」（`PLUGIN SETTINGS`），由 `components/PluginSettings.vue` 统一渲染——四种控件（开关 / 胶囊组 / 文本框 / 滑块+数值）按清单 `kind` 出，行结构复用设置页的 `SettingRow`（同 13px 正文 / 11px 辅助 / 分隔线），所以插件配置与宿主设置是同一套视觉。**不加新页面**：没有独立「插件配置页」，入口就是详情抽屉，用户不必先跳一次再找配置。锁定规则只有一条：`state !== 'enabled'` 时整段只读（值仍显示 + 顶部一行「启用后可修改」），未安装与已停用走同一条路径。稳定选择器：`setting-row[data-setting-key]` / `[data-setting-kind]` / `[data-setting-locked]` / `[data-setting-value]` / `[data-setting-option]` / `[data-setting-input]`。

**M5-14 追加（配置交互）**：配置段标题行变成「标题 + 状态胶囊 + 已自定义计数」的一行（`data-setting-state` / `data-setting-customized`），列表下方在「可编辑且改过值」时多一个「恢复默认」胶囊（`data-setting-reset`）；详情面板容器带 `data-plugin-id`，让 `market.html?plugin=<id>` 深链有可断言的落点。状态胶囊三态配色沿用能力胶囊那一套（启用实心、停用琥珀、未安装中性），不引入第四种视觉。

**M6-1 追加（设置中心的完整插件管理面）**：M5-3～M5-15 一直守着「设置页只配、装删只在市场」这条边界，代价是用户想更新、想补授权、想卸载都得先跳到市场。M6-1 把这条边界改成**两侧都能管**：设置中心收所有已安装插件（未安装仍只在市场，因为那里才有「安装」这个动作），面板给全生命周期动作。三条口径：

- **左栏是「装了什么」**：已启用在前、已停用沉底，组内沿用清单顺序；停用不再移除导航项，用户就地能再启用。只有卸载会让插件掉回 `available`、从「已安装」消失（此时才回落选中项）。
- **一枚小字只回答一件事**：`可更新 > 待授权 > 已停用 > 已自定义 N`。停用项不显示自定义计数——「已停用」比「改过 2 项」更该先看见；值保留这件事写进面板的配置段。
- **动作面只有一个主按钮**：`pluginManagementOf()` 与市场详情同源（能更新就先更新，否则启用的给停用、停用的给启用），并额外给出「能否单独授权」——`permissions.request()` 必须是那次点击的第一条 `await`，所以设置页的授权按钮不做任何前置异步。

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
| ✅ M5-7 能力：小组件 | 新增 `src/core/plugin-widgets.ts`（`resolvePluginWidgets` 只收 `state === 'enabled'`、按清单顺序、`title` 走 `localizedText`、key 拼 `<pluginId>:<kind>`；`noteWidgetFacts` 给条数与最新一条）与 `src/components/newtab/MacWidgetPlugin.vue`（三种 kind 分支渲染，插件不执行代码、内容由宿主给）；newtab 接 `plugins/get` + `storage.onChanged` 重算（`isPluginStoreChange` 与便签键别名两路）；词条 134 → 136（`newtabNoteCount` / `newtabNoteEmpty`）。体积上顺手拆出 `src/core/plugin-keys.ts`（键名命中）与 `src/core/notes.ts`（便签纯判定），把整份清单解析与 WXT 存储实现挡在新标签页 chunk 之外 | 单测 231 → 241 例（`tests/plugin-widgets.test.ts` 10 例：未装为空 / 只收已启用且顺序=清单 / 停用不贡献 / 双语标题 / key·tone·mark 与清单一致 / 无 widget 能力不出现 / 两类 kind 都在 / note 事实三例）；真机 78 → 82 项（清空插件存储后只剩内置两枚且无插件小组件、装 quick-note 后出现且标题·出处·mark 取自清单与总数派生、便签空态文案、写入后条数与正文就地更新、停用后不再渲染），zh 82/82、en 82/82；包体 chrome 316.30 / firefox 315.84 kB（+4.77 / +4.31，切片预算 4 → 6 kB，上限 330 / 86 不抬）；zip 114.44 / 114.27 kB | M5-6 |
| ✅ M5-8 能力：注入 | **门从布尔改三态**：`PLUGIN_ABILITY_GATES.inject = 'mv3'` + `gateOpen(gate, target)`，权限断言按 `target.manifestVersion === 3` 分化；`src/core/plugin-inject.ts`（`injectRegistrationId` / `pluginIdOfRegistration` / `hasInjectCapability` / `injectOriginsOf` / `originsGranted` / `injectStateOf` / `pendingInjectPluginIds` / `buildInjectRegistrations`）；`src/runtime/plugin-inject.ts`（`ContentScriptRegistry` 三动作接口 + `createScriptingRegistry()` + `syncPluginInjections()` 先删后建幂等重建 + `readGrantedOrigins` / `requestHostPermission`）；`wxt.config.ts` 按目标分化 manifest；`usePlugins` 加 `grantedOrigins` / `injectState` / `needsHostPermission` 并把授权请求放在 `apply()` 最前；background 在启动、`pluginItem.watch`、`permissions.onAdded` / `onRemoved` 四处重建注册；market 详情注入行状态胶囊 | 单测 163 → 180 例（`tests/plugin-inject.test.ts` 17 例：注册项 id 反解 2 / 清单侧读取 2 / 授权判定 4 / 四态 4 / 注册构建 5）；真机 47 → 50 项（未授权时详情标「待授权」且 `permissions.contains(<all_urls>)` 为 false、已启用但未授权不注册 content script、非注入型插件不出现注入状态行）；zh / en 各两轮全绿；`check-artifacts` 两端权限断言按目标分化全部通过 | M5-6 |

| ✅ M5-9 内置插件端到端验证 + 断言派生 | **新增第 13 条内置插件 `noah.ext.read-later`**（消费 `quick-note.capture`（command）与 `quick-note.append`（service，带 `input`），并提供 `read-later.push`（service，暂无消费方）），用于一次走通「清单 → 市场卡 → 安装启用 → 命令菜单子项 → 服务端点调用 → 详情 API 区块」；同时把 `tests/plugin-storage.test.ts`、`tests/plugins.test.ts`、`scripts/check-artifacts.mjs`、`scripts/verify-extension.mjs` 里按条数/按 id 写死的断言改成从源数据派生 | 加插件零改断言：`REGISTRY_COUNT` / `countOfCategory()` 派生条数；`check-artifacts` 改为「清单全部 id 都要在产物里命中」+「清单每份注入资源都落包（含 zip）」；真机期望 `9,4` / 13 张卡从 `plugins/get` 派生；真机 50 → 53 项（新插件装完即启用且菜单两条子项、服务端点调通且正文取自己的 `input`、详情一条 provide + 两条已解析 consume）；zh 53/53、en 53/53；单测仍 180 例全绿 | M5-8 |

| ✅ M5-10 提供方被真实消费 | 新增第 14 条内置插件 `noah.ext.digest`，`consumes: ['read-later.push']`（带 `input`），使 M5-9 里「提供了但没人调」的端点第一次被真实消费，形成 `Digest → read-later.push → notes.append` 两级链路；清单条数与分组计数、市场卡片数、`gridSizes` 全部沿用 M5-9 的派生口径，**加这条插件零改任何断言** | 单测 180 例零改全绿（14 条清单）；真机 53 → 56 项（Digest 菜单挂出 `read-later.push` 子项 / 正文取消费者 `input` 而 `source` 记提供方 / 停用中间提供方后子项消失且调用回 `provider_disabled`）；zh 56/56、en 56/56；`check-artifacts` 报「14 条全部命中」 | M5-9 |
| ✅ M5-11 断言派生收尾 | 把真机脚本里剩下的「数量 / 条目 / 文案」硬编码也改成从清单派生：详情能力种类与权限条数、命令菜单 id、消费方子项集合（按「提供方此刻启用」过滤）、详情 API 区块的 provide/consume 行数与名称、主题 token 色值、服务端点落库正文（`consumes[].input`）。新增读取助手 `manifestOf` / `capabilitiesOf` / `consumesOf` / `providesOf` / `consumedApisOf` / `inputOf` / `permissionsOf` / `menuIdOf` / `apiMenuIdOf` / `themeTokensOf` 与 `resolvedConsumesOf()` 快照函数 | 基线 zh 56/56、en 56/56 不变；**变异验证**两次：① 临时把 `aqua` 三个 token 换成别的色值 → theme 断言自动跟随、全绿；② 临时给 `digest` 多加一条 `consumes` → 两条子项断言自动跟随、全绿（第一次变异时暴露「停用提供方后子项数写死 0」这一处漏派生，已改为按剩余可解析集合比对）；另有两条与便签 20 条上限相关的断言从「长度 +1」改为「按服务返回的 id 认领这一条」，满上限裁剪时不再误红 | M5-10 |

| ✅ M5-12 断言派生守卫（变异验证脚本） | 把 M5-11 手做的变异验证固化成脚本 `scripts/mutation-check.mjs`（`npm run mutation:check`）：每条变异只改一处清单事实 → 重建 → 跑整轮真机，期望**零改断言仍全绿**。内置五条覆盖最容易回退的派生：`add-plugin`（条数与分组计数，顺便证明「加插件零改断言」这条目标真的守得住）、`theme-tokens`（Aqua 三个 token 色值）、`extra-consume`（Digest 多一条 `consumes`）、`command-title`（Tab Tidy 命令标题双语）、`service-input`（Read Later 的 `quick-note.append` 入参），M5-13 追加第 6 条 `setting-default`（把 Tab Suspender 的 `idle-minutes` 默认值从 30 改成 20，验证配置行数与默认值也是清单派生） | **判定分两个维度**：变异时把目标插件版本改成哨兵号 `9.9.<n>`，重建后产物里必须找得到（否则记 `stale`，结论不可信）；哨兵在而真机红才记 `brittle`（真·硬编码），并直接列出失败项。**关键口径**：变异必须改源清单再重建——真机期望值一半来自 `src/data/plugins.json`，只改产物里内联的清单会让两边不同源，红的就不是「断言写死」而是「期望与运行时不一致」（先写的产物级版本五条变异全部假红，已废弃）。验收：五条变异在 en（9335）全部 `ok`、各轮 56/56（M5-13 追加的 `setting-default` 亦 `ok`、60/60）；脚本不入包，包体 257.72 / 257.26 kB 与 zip 数值不变 | M5-11 |

| ✅ M5-13 插件配置母版 | 新增清单可选字段 `settings[]` 与 `src/core/plugin-settings.ts`（`parseSettingSpecs` / `isValidSettingValue` / `normalizeSettingValue` / `resolvePluginSettings` / `toSettingViews` / `normalizePluginSettingsStore` / `writePluginSetting` / `clearPluginSettings`），四种 `kind` 封闭为 `switch` / `select` / `text` / `range`；新存储键 `local:noahPluginSettings`（`runtime/plugin-storage.ts` 的 `pluginSettingsItem` + `pluginRepository.setSetting`，卸载清段、停用保留）；新协议 `plugins/settings/set`；`PluginView.settings` 从声明升格为「声明 + 值」；**新增共享组件 `src/components/PluginSettings.vue`** 复用 `SettingRow` / `ToggleSwitch`，市场详情加「插件设置」段（`state !== 'enabled'` 整段只读）；清单给 `noah.ext.tab-suspender`（`range` + `switch`）与 `noah.ext.read-later`（`select` + `text`）各加两项——四种控件都有真实数据 | 单测 180 → 202 例（`tests/plugin-settings.test.ts` 22 例：四类声明正例 / 缺省 / 键非法与重复 / select 候选与 default / range 区间与步长 / text 超长 / kind 错位 / 坏声明整条拒绝 / 读侧补齐与回落 / 写侧拒绝 / 存储收敛与清段 / 仓储读写与启停卸载）；真机 56 → 60 项（未安装时行数与清单一致且整段只读、无 settings 的插件不出配置段、启用后四类控件都能写且视图与存储同步、停用后值保留并回到只读）；包体 257.72 → 277.12 / 276.65 kB（+12.9 kB，`TOTAL_GROWTH_LIMIT_KB` 30 → 42、`TOTAL_SIZE_LIMIT_KB` 284 → 292 同步上调并在此记账） | M5-12 |

| ✅ M5-14 市场 ↔ 配置交互 | 配置段的状态归因与聚合信号：标题行加状态胶囊（`data-setting-state`，三态 `available` / `disabled` / `enabled`）与「已自定义 N 项」（`data-setting-customized`）、列表下方「恢复默认」胶囊（`data-setting-reset`）、`plugins/settings/reset` 协议 + 仓储 `resetSettings()` + core `isSettingCustomized` / `countCustomizedSettings` / `resetPluginSettings`；设置页「关于」组加「插件配置」聚合行（`#open-plugin-settings`，hint 由视图派生）；`market.html?plugin=<id>` 深链直达详情，面板带 `data-plugin-id` | 单测 202 → 206 例（`countCustomizedSettings` 默认不算 / 改一项算一条 / 全改等于声明条数、`resetSettings` 回默认且计数归零 / 无自定义值时 no-op 不写盘 / 未知 id 返回 null）；真机 60 → 64 项（未安装时段状态为 available 且计数 0 无按钮、改过值后出现恢复默认且重置后回清单默认与计数归零、`?plugin=` 深链直接打开该插件详情并落在配置段、设置页入口存在且统计已派生渲染）；zh 64/64、en 64/64；包体 270.62 → 277.69 / 277.22 kB（+6.9 kB（实测 +44.09 / +43.62），`TOTAL_GROWTH_LIMIT_KB` 42 → 50、`TOTAL_SIZE_LIMIT_KB` 292 → 298、切片预算补 `M5-14 配置交互 8`） | M5-13 |

| ✅ M5-15 配置消费通道 | `consumes[].input` 支持 `{<配置键>}` 占位，由**消费方自己**的配置值展开：`core/plugin-settings.ts` 加 `PLUGIN_SETTING_PLACEHOLDER_PATTERN` / `settingKeysInTemplate` / `missingTemplateKeys`，`core/plugin-api.ts` 加 `expandApiInput`（四种 kind 一律 `String()`、空 → 无入参、超长截断、缺键 → `missing`），`parseManifest` 在 `settings` 解析后校验占位键必须已声明（错位即拒），`planApiCall` 就地展开（新增拒绝原因 `missing-setting` → `bad_request`），`resolvePluginApis` / 命令链展示展开后的文案；清单里两个真实消费方：read-later 的 `quick-note.append` 改 `input: "{review-note}"`（改文案 → 便签正文变）、digest 承接 `batch-size`（`select` 3/5/10）+ `input: "本周攒了 {batch-size} 篇，挑一篇先读"`，`batch-size` 从 read-later 迁出（原处没有消费它的行为） | 单测 206 → 215 例（`tests/plugin-api.test.ts` 加 7 例：无模板原样、四 kind 展开、缺键报缺失、展开后空视为无入参、超长截断、内置清单两条声明同源、`planApiCall` 与详情/菜单都是展开值；`tests/plugins.test.ts` 加 1 例：占位键必须已声明、大小写与点号花括号不算引用）；真机 64 → 67 项（未改配置时行为与模板化之前一致、改配置后同一链路正文随之变化、digest 的 select 决定另一条链路正文且菜单子项展示展开值）；zh 67/67、en 67/67；包体 277.69 → 279.21 / 278.76 kB（+1.52 / +1.54 kB，`TOTAL_SIZE_LIMIT_KB` 298 → 302、`TOTAL_GROWTH_LIMIT_KB` 50 → 54、切片预算补 `M5-15 配置消费 4` 合计 70 kB） | M5-14 |

| ✅ M6-1 设置中心补成完整插件管理面 | 设置页从「只负责配」升级为「管得住」：`core/settings-nav.ts` 的 `buildSettingsNav` 收所有已安装插件（启用在前、停用沉底，可选 `inject` 快照派生 `pendingAuth`）+ 新增 `settingsNavBadgeOf()`（`update > pending > disabled > customized` 一枚小字）与 `pluginManagementOf()`（主按钮先更新后启停 / 次要开关 / 能否卸载 / 能否授权）；`usePlugins.grantHostPermission()` 提供「单独补授权」（手势内 `permissions.request()` + 刷新快照，不重装）；`options/App.vue` 插件面板扩成信息 + API + 配置 + 动作条四段，停用改为「项保留 + 面板只读 + 配置值保留」；词条 131 → 134 | 单测 227 → 231 例（`tests/settings-nav.test.ts` 16 例：已装即进左栏与排序、四态徽章优先级、待授权三种前提、动作面主按钮先更新、授权只在启用+注入+未授全、停用可见卸载失效）；真机 72 → 78 项（左栏四态徽章同框 / 信息面与动作面完整 / 停用保留项且只读 / 就地启用复原 / 版本压旧→可更新→更新抬回 / 注入未授权标待授权 / 卸载后项消失并回落）；zh 78/78、en 78/78；包体 chrome 311.45 / firefox 310.99 kB（+77.85 / +77.39，`TOTAL_SIZE_LIMIT_KB` 320 → 330、`TOTAL_GROWTH_LIMIT_KB` 74 → 86、切片预算补 `M6-1 12` 合计 104 kB）；zip 112.95 / 112.79 上限 120；mutation:check 追加 plugin-users / plugin-name 两条（共 8 条，整轮 zh 78/78 全 ok），面板摘要与权限文案、面板标题与停用提示改从清单派生；service-input 变异保留 {review-note} 占位 | M6-0 |

每切片走既有 DoD：分支 → PR → `static gate` 绿 → 合并 → 三端同步；文档（`ui-spec` / `architecture` / 本文）与该切片同 PR 更新。

编号是交付顺序的意图，不是硬约束：M5-8（注入）先于 M5-7（小组件）交付，因为注入要翻权限门、连带改 `check-artifacts` 与 manifest，越早落越不容易与后续切片互相踩；小组件只动 newtab 渲染，独立性更强，放在最后不影响其它切片。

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
| 注入授权弹窗被当成「装了就会自己注入」 | 用户授权前以为功能在生效，或授权后以为要重新安装 | 四态显式化：`pending` 在详情页亮橙标「待授权」，且 `buildInjectRegistrations` 在未授权时**返回空**——宁可不动，也不悄悄注入 |
| 手势窗口中插入其它 await 导致授权弹窗被浏览器静默拒绝 | 「点了没反应」，且无任何报错 | `apply()` 里 `requestHostPermission()` 是第一条 await（§8.3 第 1 条）；拒绝后继续安装而不是中断 |
| 用户从浏览器设置里手动收回 host 授权 | 已撤销但注册仍在跑，出现幽灵注入 | background 监听 `permissions.onRemoved` 重建注册表（§8.3 第 3 条），注销只按 `noah:plugin:` 前缀删自己的项 |
| MV2（Firefox）没有 `scripting` API | 同一份注入能力在两端行为不同，容易被当成 bug | 门做成三态 `'mv3'`，MV2 侧 manifest 不带 `scripting` 与 optional host；`SUPPORTS_INJECT` 为假时 `injectStateOf` 回 `unsupported`、`buildInjectRegistrations` 返回空。MV2 要做到等价需要「`tabs.executeScript` + 导航期注入」另一套实现，属独立切片，当前明确不做 |
| 配置值存下来了却不驱动行为 | 用户改了配置以为功能变了，实际只是记了个数 | M5 期只承诺「母版 + 通道」，消费侧逐项另开切片；M7-5/M7-6 把清单里最后两行（`idle-minutes` / `notify`）接成真行为，M7-7 又把它们改口径为「盘点阈值 / 守护开关」，清单内仍不存在「声明了但没人读」的配置 |
| 守护标签会让内存只升不降 | 极端情况下内存比默认策略更紧张（后台页不能被回收） | 用户 2027-01-02 拍板「可用性优先」：`autoDiscardable=false` 是主动放弃浏览器的回收权。降内存只走「提示」——设置中心给标签总数与闲置候选数，关不关由用户决定；不引入 `processes` 权限、不做自动关闭。M7-8（#87）按这个方向落地了「按窗口分组统计」，**一键手动关闭仍不做**——它与 `privacy.md` 的对外承诺冲突 |
| 声明的配置项没有任何消费方 | 「能改但没用」的配置越积越多，用户改了没反应等于骗人 | 判断标准写进 §3.4：一个配置项要么有一个宿主已实现的行为在消费它，要么就不该被声明。`batch-size` 因此从 read-later 迁到 digest——它原本在 read-later 上就属于「声明了却不通」 |
| 入参模板把配置展开成不可控的长文案 | 便签被撑大、存储压力 | 展开结果受 `PLUGIN_API_INPUT_LIMIT`（200 字符）截断，且 `text` 自身另有 `maxLength` 上限；`notes.append` 落库再按 `NOTE_TEXT_LIMIT` 收一次 |
| 「已自定义」被当成「配置生效了」 | 用户看到「已自定义 2 项」以为功能已经按新值跑 | 计数只描述「当前值 ≠ 声明默认值」这件事实，文案不带「生效」字样；设置页 hint 也只用「已自定义」而不是「已应用」 |
| 恢复默认做成一次点击就清空，却没有任何撤销 | 用户误点后丢失自己调过的值 | 「恢复默认」只在可编辑且确有自定义值时出现，且只回滚到清单默认（可预测）；不做「重置全部插件」这类批量入口 |

## 12. 与既有文档的关系

| 文件 | 关系 |
| --- | --- |
| `docs/ui-spec.md` | 本文定行为，那里定版式；M5-3 已落 `ui-spec` §14（版式、选择器与两条踩坑），M5-4 已落 §15（能力执行层、断言与两条踩坑），M5-13 已落 §19（配置母版），M5-14 补 §19.5（状态胶囊 / 计数 / 恢复默认 / 深链） |
| `docs/architecture.md` | M5-2 已补「插件仓储与协议」相关接缝；M5-3 补 `usePlugins` 组合式函数一行；M5-4 补 `plugin-abilities` / `plugin-theme` / `locale` 三行并改写 `context-menu`；M5-5 补 `plugin-api` 一行并改写 `context-menu` 的菜单树；M5-6 补「宿主服务投影 / 宿主服务执行 / 便签存储」三行；M5-8 补 `plugin-inject`（翻译）与 `plugin-inject`（注册）两行并改写 `background` 接缝 |
| `docs/project-plan.md` | M5 台账写入 §7；§11-3 的 N-19 候选由本方向取代 |
| `docs/checklists/roadmap.md` | 按 M5 切片重排 |

## 13. 包体预算（M5-0 定案）

> **当前生效口径以 `docs/plan-2027-01.md` §2（基线表）与 §4.1（余量表）为准**，本节记录的是 M5-0 的定案过程与 M5/M6 的切片记账；下表数值已刷新到 2027-01-02（`main` @ `eb49212`，v0.1.1），M7 与 M8 期间的逐次抬升（增长 86 → 96 → 100 → 106、总包体 336 → 340、zip 120 → 124）写在那两节里，不在本节重复。

**决策：不压文案，改为「总上限留余量 + 相对基线增长守卫 + 切片预算表」。**

压 `summary` 的理由本来就不成立：14 条双语简介源码里共约 1.4 kB，压缩一半也只省 0.6 kB，而详情页恰恰靠它承载插件说明——省小钱伤体验。真正会吃包体的是 M5-4 / M5-5 / M5-6 的执行层代码。

| 项 | 数值 | 说明 |
| --- | --- | --- |
| 当前包体 | chrome **335.55 kB** / firefox **335.09 kB**（33 文件，`check-artifacts` 口径） | 含随包清单约 10.6 kB、注入样式约 1.3 kB；M5-4 执行层 +3.09 kB、M5-5 独立更新 + 插件 API +12.59 kB、M5-6 宿主服务端点 +11.38 kB、M5-8 注入翻译层 + 注册层 + 词条 + 状态胶囊样式、M5-9/M5-10 新增第 13、14 条清单 +1.12 / +0.5 kB、**M5-13 配置母版 +12.9 kB**、**M5-14 配置交互 +6.9 kB**、**M5-15 配置消费 +1.52 / +1.54 kB**、**M6-0 设置中心 +21.5 kB**、**M6-1 插件管理面 +10.2 kB**、**M5-7 小组件 +4.77 / +4.31 kB**（拆出 `core/plugin-keys.ts` 与 `core/notes.ts` 后的实际增量）；M7 / M8 的增量见 `docs/plan-2027-01.md` §4.1 |
| 总上限 `TOTAL_SIZE_LIMIT_KB` | 284 → 292 → 298 → 302 → 320 → 330 → **340 kB** | 余量 **4.45 / 4.91 kB** |
| 增长基线 `TOTAL_BASELINE_KB` | **233.6 kB**（M5-3 交付值） | 增长超过 `TOTAL_GROWTH_LIMIT_KB` 即失败；**上限 30 → 42 → 50 → 54 → 74 → 86 → 96 → 100 → 106 kB**，当前 **+101.95 / +101.49 kB**（余量 4.05 / 4.51 kB） |
| 切片预算 | M5-4 主题+命令 6 kB（已用 3.09）、M5-5 独立更新 + 插件 API 14 kB（已用 12.59）、M5-6 宿主服务端点 12 kB（已用 11.38）、**M5-7 小组件 6 kB（已用 4.77）**、M5-8 注入 4 kB、M5-9~M5-12 各 1~3 kB、**M5-13 配置母版 12 kB（已用 12.9）**、**M5-14 配置交互 8 kB**、**M5-15 配置消费 4 kB（已用 0.9）**、**M6-0 设置中心 22 kB（已用 21.5）**、**M6-1 插件管理面 12 kB（已用 10.2）**、M7-2 便签面 8、M7-3 撤销 3、M7-5 休眠接线 2、M7-6 提醒与市场撤销 5、M7-7 标签守护 3 | 合计 **127 kB** ≥ 增长上限 106 kB（软预算，超出即在报告里点名，便于定位是哪层吃掉的） |
| zip 上限 `ZIP_LIMIT_KB` | 100 → 120 → **124 kB** | 当前两端 zip **120.04 / 119.89 kB**，余量 3.96 / 4.11 kB |

M5-13 让「增长上限」第二次成为显式决策：母版 + 协议 + 存储一次进包 12.9 kB，把 30 kB 的旧上限顶穿，于是按「切片预算合计 ≥ 增长上限」的既有口径把上限抬到 42 kB 并把切片预算补齐到 58 kB——不是默默抬上限，而是让每 kB 都能对到某个切片上。M5-14 同理：再涨 6.9 kB 把 42 kB 顶穿（43.96 > 42），上限抬到 50、切片预算补到 66 kB。两次都遵循同一条规则——**先记账再抬线**。

为什么是「增长守卫」而不是单纯上限：只设上限时，每个切片涨几 kB 都能过，累积到某一轮突然撞墙才被动返工。把基线写进脚本后，任何一轮都能看到「相对交付基线涨了多少」，膨胀变成显式决策。

代价与不做的事：暂不做按路由拆包或运行时懒加载（MV3 下收益低、复杂度高）；若将来真需再涨，先调基线并写明是哪一期吃掉的，而不是默默抬上限。

一条实测教训（M5-4）：页面侧要感知插件安装态变化时，**不要引 `pluginItem.watch`**——那会把随包清单连同 `core/plugins` 一起链进每个页面 chunk，实测四页共多 23 kB，直接顶穿切片预算。改用原生 `storage.onChanged` + `isPluginStoreChange()` 只判键名后回到 +3 kB。同样的坑在 M5-7 又踩了一次：newtab 引 `@/core/plugins` 与 `@/runtime/note-storage` 让该 chunk 从 ~19 kB 涨到 33.7 kB，把「键名命中」拆成 `core/plugin-keys.ts`、「便签纯判定」拆成 `core/notes.ts` 后回到 22.5 kB。结论：**页面侧只许引纯常量与纯判定模块**，仓储与清单解析留在 runtime / background。
