# Noah 项目方案（v2.5 · 2027-01-02）

> **文件定位**：本文件是 Noah 的唯一主方案，按 WXT 官方文档推荐的框架用法重制，覆盖需求梳理、目标架构、任务台账、门禁与验收。
> `docs/local-dev-general-plan.md` 退为「通用方法论基线」（跨项目模板，不描述 Noah 具体落点）；
> `docs/checklists/roadmap.md` 的任务台账按本文第 7 节重排，历史 M0 记录保留不改；
> M7 起的剩余功能与切片编排见 `docs/plan-2027-01.md`。
>
> **代码基线**：三端一致 `eb49212`（版本 `0.1.1`；GitHub `dukeJuniorYang/Noah` / Gitee `futbyte/Noah`）。
> **官方依据**：wxt.dev 12 个页面（project-structure、entrypoints、frontend-frameworks、config/manifest、config/browser-startup、config/auto-imports、storage、messaging、unit-testing、i18n、target-different-browsers、publishing），结论已与本地 `node_modules/wxt` 0.21.5 类型声明交叉核对。

---

## 1. 结论速览

1. **框架本身完整可用**：WXT 0.21.5 + Vue 3.5.48 的接入方式与官方推荐一致（`modules: ['@wxt-dev/module-vue']`），dev / build / build:firefox / zip 四条产线全部实测通过，真机 10/10 断言通过。**不存在「框架能力缺失」问题**。
2. **不存在「必须补的框架功能」**，存在 **6 处「未按官方推荐用法落地」**：图标缺失、无 `srcDir` 结构约定、单测未接 `WxtVitest`、存储未用 `wxt/utils/storage`、无 i18n、开发期无 Edge 浏览器接线（截至 2026-12-31：图标/结构/单测/存储/i18n 已补齐，Edge 回路已由 CDP 装载落地）。
3. 其中 **图标缺失是唯一的功能性缺陷**（产物 manifest 无 `icons`，商店与浏览器 UI 均无图标）；**单测未接 `WxtVitest` 是最大的工程缺陷**（`@/` 别名不可用、`browser` 靠手写替身而非内存实现）。
4. 存储换官方 API 会引入**键名迁移**（`noah:settings` → `local:noahSettings`），必须带迁移逻辑，不能直接替换，否则存量设置静默丢失。
5. 本方案给出 **M1~M4 共 4 个里程碑、16 个任务（N-08~N-23）**，全部为可独立合并的小 PR，每项都有可执行的验收口径。

---

## 2. 现状基线

### 2.1 版本矩阵（npm registry = npmmirror）

| 依赖 | 版本 | 性质 | 备注 |
| --- | --- | --- | --- |
| wxt | 0.21.5 | 直接依赖 | npm latest；peer 要求 vite `^8.0.0-0`、node `>=22` |
| vue | 3.5.48 | 直接依赖 | 3.6 仍 rc/beta，不升 |
| @wxt-dev/module-vue | 1.0.3 | 直接依赖 | latest |
| vue-tsc | 3.4.5 | 直接依赖 | latest |
| @vitejs/plugin-vue | 6.1.12 | 直接依赖 | module-vue 会注入，显式声明避免版本漂移 |
| typescript | 6.0.3 | 直接依赖 | strict 全开 |
| eslint / eslint-plugin-vue | 10.17.0 / 10.14.0 | 直接依赖 | flat/essential |
| vitest | 5.1.2 | 直接依赖 | **未接 `WxtVitest()`** |
| vite | 8.4.6 | WXT 内置 | 不单独声明 |
| Node / npm / git | 22.23.2 / 10.9.8 / 2.56.1 | 环境 | engines `>=22` |

### 2.2 目录与入口现状

```
Noah/
  entrypoints/            background.ts、popup/{index.html, main.ts, App.vue, style.css}
  src/core/               settings.ts protocol.ts guards.ts greeting.ts   零宿主零框架
  src/runtime/            storage.ts messaging.ts                          唯一碰 browser.*
  assets/ .gitkeep（空）   public/ .gitkeep（空）
  tests/                  4 个文件 18 例（node 环境 + 手写内存替身）
  scripts/                verify-extension.mjs
  docs/ .github/ .gitee/
```

- **未设 `srcDir`**：`src/` 是我们自建目录，不是 WXT 约定目录；官方约定的 `components/`、`composables/`、`hooks/`、`utils/` 一个都没建。
  → **N-08 已改**：`srcDir: 'src'`，`entrypoints/`、`assets/` 迁入 `src/`，三个约定目录与 `modules/` 已建（详见 §7 M1）。
- **无 `web-ext.config.ts`**（实测不存在），dev 只能手开浏览器。
- `public/` 与 `assets/` 只有 `.gitkeep`，**没有任何图标资源**。

### 2.3 已有能力与证据

| 能力 | 状态 | 证据 |
| --- | --- | --- |
| 分层架构 | 已落地 | `entrypoints → runtime → core`，ESLint `no-restricted-imports` 强制 core 零宿主零框架（含禁 `vue`） |
| 设置持久化 | 已落地 | 键 `noah:settings`；`DEFAULT_SETTINGS = { enabled: true, theme: 'auto', greetingName: 'Noah' }`；归一规则四态齐全 |
| 三型协议 | 已落地 | `ping` / `settings/get` / `settings/patch`，统一 `{ok, data 或 code+message}` 响应形状 |
| Vue 界面 | 已落地 | `App.vue` `<script setup lang="ts">`；`vue-tsc` 编译通过；保留 `#greeting/#enabled/#theme/#status` 四个 id |
| 单测 | 18 例通过 | settings 7 / protocol 5 / storage 3 / greeting 3 |
| 门禁 | 通过 | `gate = format:check && lint && compile && test`；CI job 名 `static gate` |
| 构建产物 | 通过 | `chrome-mv3` 67.2 kB、`firefox-mv2` 68.87 kB、`noah-0.1.0-chrome.zip` 27.77 kB |
| 真机验证 | 10/10 | CDP `Extensions.loadUnpacked` 装载，扩展 ID `khoeblkajgcfkknpigokfjepkkkloonh` |
| 自动导入 lint | 已修 | `.wxt/eslint-auto-imports.mjs` 已置于 flat config 首项 |

---

## 3. 官方推荐口径（逐条 → Noah 落点）

> 每条格式：**官方做法** ｜ **依据** ｜ **Noah 结论**

| # | 官方做法（要点） | 依据页 | Noah 结论 |
| --- | --- | --- | --- |
| O1 | 约定目录 `assets/ components/ composables/ entrypoints/ hooks/ modules/ public/ utils/`；用 `src/` 必须显式 `srcDir: 'src'` | project-structure | **未对齐**。需二选一：启用 `srcDir` 或退回官方扁平结构（见 §11-1） |
| O2 | `components/ composables/ hooks/ utils/` **默认自动导入**，无需手写 import | auto-imports | **未利用**。四个目录均不存在 |
| O3 | 每个入口一个目录，内含 `index.html` + 挂载脚本；**禁止把文件平铺在 `entrypoints/` 根** | entrypoints | **对齐**。`popup/` 已是目录形态；`background.ts` 是官方允许的文件形态 |
| O4 | 无 `manifest.json` 源文件；由 `wxt.config.ts` + 入口选项 + modules + hooks 合成；`version` 取 `package.json`；`manifest` 可写函数按 `browser`/`manifestVersion`/`mode` 分支 | config/manifest | **对齐**（当前静态对象），函数形式暂不需要 |
| O5 | 图标由 `public/icon-16.png` … 文件名**自动发现**，或 `manifest.icons` 手写，或 `@wxt-dev/auto-icons` 生成 | config/manifest | **未对齐（唯一功能缺陷）**。产物 manifest 无 `icons` |
| O6 | permissions **手动声明**；仅 dev 自动加 `tabs`/`scripting`；有 sidepanel 入口时自动加 `sidepanel` | config/manifest | **对齐**（`permissions: ['storage']`，最小集） |
| O7 | 前端框架用 `modules: ['@wxt-dev/module-vue']`；module 内部加 `@vitejs/plugin-vue` + `vue` unimport preset + sourcemap 修正 + `.vue` 启用自动导入；多 HTML 入口=多 app 实例；路由用 hash 模式 | frontend-frameworks | **对齐** |
| O8 | 存储推荐 `wxt/utils/storage`：`storage.defineItem('local:key', { fallback, init, version, migrations })`、`watch`、`getItems` 批量、meta；键必须带 `local:`/`session:`/`sync:`/`managed:` 前缀；**已有封装不必在迁移期替换** | storage | **未对齐但可暂缓**。手写 `browser.storage.local` 封装可用；若要做数据演进则官方 API 更划算 |
| O9 | 原生 messaging API「难用」，**不提供自研封装**，推荐 `@webext-core/messaging`、`webext-bridge`、`trpc-chrome`、`@webext-core/proxy-service` | messaging | **自研但合规**。三型协议 + 统一错误形状已测；等出现 content script / 多入口通信需求再评估换库 |
| O10 | 单测一等支持 Vitest：`vitest.config.ts` 加 `WxtVitest()`（`wxt/testing/vitest-plugin`），它做 5 件事——用 `@webext-core/fake-browser` 内存实现 `browser`、套用 `wxt.config.ts` 的 vite 配置与插件、启用 auto-imports、设置 `import.meta.env.*`、配置 `@/*` 别名；测试里 `fakeBrowser.reset()` | unit-testing | **未对齐（最大工程缺陷）**。当前只设 include + node 环境 |
| O11 | dev 用 `web-ext` 自动开浏览器；二进制路径配在 `web-ext.config.ts`（不入库）/ `wxt.config.ts` 的 `webExt` / `$HOME/web-ext.config.ts`；`disabled: true` 关自动打开；`chromiumProfile` + `keepProfileChanges` 做持久 profile | browser-startup | **未接**。本机无 Chrome，只有 Edge 159 |
| O12 | 多浏览器：`-b chrome/firefox/edge`；`--mv2/--mv3`；默认 Firefox/Safari 用 MV2，其余 MV3；运行时用 `import.meta.env.BROWSER` / `.MANIFEST_VERSION` 判断；入口可用 `include`/`exclude` 按浏览器过滤 | target-different-browsers | **部分对齐**。已能出 `chrome-mv3` 与 `firefox-mv2`，但代码内未用环境常量，入口未做过滤 |
| O13 | i18n：`manifest.default_locale` + `public/_locales/<lang>/messages.json` + `browser.i18n.getMessage()`；可本地化 manifest 与 CSS；同步加载、不重复打包；缺点=语言随系统；也可用 `@wxt-dev/i18n` | i18n | **已启用（N-13）**：`default_locale: 'zh_CN'`，`zh_CN`/`en` 两套词条，manifest `name`/`description` 走 `__MSG_*`，代码经 `copy.ts` 的 `t(key)` 查表并回落中文 |
| O14 | 发布：`wxt zip` / `wxt zip -b firefox`（自动附 sources zip）/ `wxt submit` + `.env.submit` + CI secrets；`zip.includeSources` 处理 `.env` | publishing | **部分对齐**。`zip` 已通，sources 与 submit 未接 |

---

## 4. 差距清单与处置

| 维度 | 官方推荐 | 现状 | 处置 | 优先级 |
| --- | --- | --- | --- | --- |
| 图标 | `public/icon-*.png` 自动发现 | 无任何图标，manifest 无 `icons` | **补 5 尺寸图标** + 产物断言 | P0 |
| 测试 | `WxtVitest()` + `fakeBrowser` | 手写内存替身，`@/` 不可用 | **接插件**，storage 测试改用 fakeBrowser 测真实实现 | P0 |
| 结构 | 约定目录 / `srcDir` | `src/core` `src/runtime` 非约定目录，无 `components/composables/utils` | **启用 `srcDir: 'src'`** 并建约定目录（§11-1 可改选扁平） | P1 |
| 存储 | `defineItem` + version/migrations/watch | 手写读写 + 手动归一 | **换 `wxt/utils/storage`** + 键迁移 | P1 |
| 开发回路 | web-ext 自动开 Edge | 已落地 `dev:edge` + `dev:browser`（Edge 159 无法自动侧载，改 CDP 装载），HMR 双向实测 | 完成（N-10） | — |
| i18n | `default_locale` + `_locales` | 已启用：`zh_CN`（默认）+ `en` 两套词条，代码经 `copy.ts` 的 `t(key)` 查表并回落中文 | 完成（N-13） | — |
| 协议 | 用社区封装 | 自研三型协议 | **保留**，写明切换触发条件 | — |
| 多浏览器 | `import.meta.env.BROWSER` 分支 | 未使用 | 在背景/初始化处按需引入，暂无分支需求 | P3 |
| 发布 | `zip -b firefox` sources、`wxt submit` | 已加 `zip:firefox`：`*-firefox.zip` + `*-sources.zip` | 完成（N-17）；`wxt submit` 待账号密钥 | — |
| 尺寸 | —（官方无门禁） | 154 kB 包体 / 68 kB zip，已由 `check:artifacts` 设阈值 | 完成（N-16） | — |

---

## 5. 需求梳理

### 5.1 功能域

| 域 | 内容 | 现状 |
| --- | --- | --- |
| F1 设置与状态 | 五字段设置（enabled/theme/greetingEnabled/greetingName/undoSeconds）+ 归一 + 持久化 + 旧键迁移 | 已实现 |
| F2 界面 | popup（320px）+ options 整页 + 右键菜单，macOS 系统设计（语义色 + 22px 控件规范 + Apple 图标网格），即改即存 + 可撤销 | 已实现，文案走 i18n（`zh_CN` 默认 + `en`） |
| F3 后台协议 | 三型消息 + 统一响应形状 | 已实现 |
| F4 存储演进 | 版本化、迁移、watch、批量读写 | **缺口** |
| F5 品牌与分发 | 图标、zip、sources、submit | **部分缺口** |
| F6 国际化 | manifest 与界面多语言 | 已实现（`zh_CN` / `en`，N-13） |
| F7 验证回路 | 单测、真机验证、尺寸基线 | 单测与真机已有，尺寸缺 |
| F8 开发体验 | dev 自动装扩展、HMR 实测 | **缺口** |
| F9 业务能力 | popup 之外的真实用户价值（待定） | **空**（N-03 从未定方向） |

### 5.2 需求台账

| 编号 | 需求 | 来源 | 里程碑 | 状态 |
| --- | --- | --- | --- | --- |
| R-01 | 设置三字段可持久化、可归一、坏值回落 | 用户 | M0 | 完成 |
| R-02 | popup 可读可改设置并即时反馈 | 用户 | M0 | 完成 |
| R-03 | 后台与界面通过明确协议通信，错误形状统一 | 用户 | M0 | 完成 |
| R-04 | core 层零宿主零框架，可 Node 下纯单测 | 用户 | M0 | 完成 |
| R-05 | 真机可装载并自动断言关键行为 | 用户 | M0 | 完成 |
| R-06 | 扩展有图标，商店与浏览器 UI 可识别 | 官方 O5 | M1 | 待办 |
| R-07 | 单测跑在官方推荐环境（fakeBrowser + 别名） | 官方 O10 | M1 | 待办 |
| R-08 | 目录结构贴官方约定，自动导入目录可用 | 官方 O1/O2 | M1 | 待办 |
| R-09 | dev 一键起 Edge 并装扩展，HMR 可交互验证 | 官方 O11 | M1 | 待办 |
| R-10 | 存储版本化与键迁移，未来字段演进不丢数据 | 官方 O8 | M2 | 待办 |
| R-11 | 界面与 manifest 支持多语言，默认中文 | 官方 O13 | M2 | 完成 |
| R-12 | MV2/MV3 双目标可持续构建且差异可控 | 官方 O12 | M2 | 完成（N-15） |
| R-13 | 产物尺寸与 manifest 关键字段有断言门禁 | 工程 | M3 | 待办 |
| R-14 | Firefox sources zip 与商店提交流程就绪 | 官方 O14 | M3 | 待办 |
| R-15 | 至少一个真实业务能力上线 | 用户 | M4 | 待定 |
| R-16 | 三入口界面（popup / options / 右键菜单）+ 即改即存与撤销窗口 | 用户（2026-12-31 界面决策） | M2 前置 | 完成 |

### 5.3 明确不做（本方案边界）

- 不引入 content script / sidepanel：无匹配业务需求，加了只是增加攻击面与审核成本（`newtab` 覆盖已在 N-24 引入，不再属于范围外；插件注入走 `scripting` + 可选 host 授权，见 M5-8）。
- options 与右键菜单已按 2026-12-31 界面决策引入（见 `docs/ui-spec.md`），不再视为范围外。
- 不引入 router / Pinia / UI 组件库：popup / options / market / newtab 四页 + 右键菜单，Vue 原生 + CSS 变量足够，多余依赖会推高包体（当前 335.29 kB / zip 119.83 kB，含图标 13 kB 与随包插件清单）。
- 不替换自研 messaging：三型协议已测，换库收益不抵迁移成本；触发条件见 §6.4。
- 不做 `wxt submit` 真实提交：需 Chrome/Edge/Firefox 开发者账号与密钥，先只做 zip 与 dry-run 骨架。
- 不改 `enforce_admins`、不启用 required reviews（单人仓无法自审），维持现网保护口径。

---

## 6. 目标架构

### 6.1 目录（M1 完成后，方案 A：启用 `srcDir`）

```
Noah/
  wxt.config.ts            srcDir: 'src' + modules + manifest（permissions: storage, contextMenus）
  web-ext.config.ts        本机 Edge 路径（gitignore，不入库）
  src/
    entrypoints/
      background.ts        迁移 + 右键菜单 + 协议分发
      popup/{index.html, main.ts, App.vue, style.css}
      options/{index.html, main.ts, App.vue, style.css}   独立标签页设置页
    components/            ToggleSwitch / ThemeSegmented / UndoBar / SettingRow
    composables/           useSettings（即改即存+撤销）、useThemeMode
    utils/                 copy.ts：i18n 查表（t(key) + 中文回落）
    core/                  纯函数领域层（显式 import，禁框架禁宿主）
    runtime/               storage / messaging / context-menu，唯一碰 browser.* 的适配层
    assets/                tokens.css（明暗两套设计令牌）
  public/
    icon-{16,32,48,96,128}.png
    _locales/zh_CN/messages.json
    _locales/en/messages.json
  modules/                 本地 WXT 模块（暂时空，保留 .gitkeep）
  tests/  scripts/  docs/  .github/  .gitee/
```

> 方案 B（不加 `srcDir`）：`entrypoints/` 留在根，`components/composables/utils` 建在根，`src/` 仅放 `core/runtime`。两者都能跑，差别是「贴官方默认」vs「源码集中」。见 §11-1。

### 6.2 分层与依赖规则（不变，收紧一条）

| 层 | 允许依赖 | 禁止 |
| --- | --- | --- |
| `core/` | 标准库、`core` 内部 | `wxt`、`browser`、`vue`、`runtime`、`entrypoints`（ESLint 已强制） |
| `runtime/` | `core`、`wxt`、`browser`、`wxt/utils/storage` | `vue`、`entrypoints` |
| `components/` `composables/` | `vue`、`core`（纯函数）、`runtime`（仅通过消息/存储接口） | 直接 `browser.*` 以外的宿主 API、直接读 `storage.local` 裸键 |
| `entrypoints/` | 全部 | 承载业务逻辑（只接线） |

**新增约束**：`core/` 不得直接调用 `browser.i18n`（i18n 属宿主能力）。文案模板由调用方注入，`buildGreeting(name, t?)` 保持纯函数——否则 core 的单测会需要 mock 宿主，破坏现有零依赖优势。

### 6.3 存储设计（已落地 2026-12-31）

**实现**（`src/runtime/storage.ts`）：

- 用 `import { storage } from 'wxt/utils/storage'`（re-export `@wxt-dev/storage`）。
- `settingsItem = storage.defineItem<Settings>('local:noahSettings', { fallback: DEFAULT_SETTINGS })`，落盘名去前缀为 `noahSettings`。
- 归一仍在 `core/settings.ts`，由 repository 调用，保持「存储不决定语义」。
- 键迁移（已实现，幂等）：`noah:settings` → `local:noahSettings`；**仅当新键未写入**（`storage.getItem` 返回 `null`）时回填归一值，随后始终 `browser.storage.local.remove(LEGACY_SETTINGS_KEY)`；返回 `migrated｜noop`。

```ts
export async function migrateLegacySettings(): Promise<'migrated' | 'noop'> {
  const legacy = await browser.storage.local.get(LEGACY_SETTINGS_KEY)
  if (legacy[LEGACY_SETTINGS_KEY] === undefined) return 'noop'

  const current = await storage.getItem<Settings>(SETTINGS_STORAGE_KEY)
  if (current == null) await settingsItem.setValue(normalizeSettings(legacy[LEGACY_SETTINGS_KEY]))

  await browser.storage.local.remove(LEGACY_SETTINGS_KEY)
  return 'migrated'
}
```

- `background.ts` 启动时先迁移再装右键菜单，失败不阻断；`settingsItem.watch()` 用于联动菜单勾选态。
- 单测（fakeBrowser 7 例）：空存储回默认、脏数据归一、写入归一落库、迁移三态、幂等。
- 旧实现的 `StorageAreaLike` 端口与 `createBrowserSettingsRepository` 已删除，文档与代码同步。

### 6.4 协议设计（保留自研）

- 三型不变：`ping` → `{pong}`、`settings/get` → `Settings`、`settings/patch` → 归一后完整 `Settings`。
- 响应形状不变：`{ok: true, data}` 或 `{ok: false, code, message}`。
- **切换触发条件（写死，避免无谓迁移）**：出现 ① content script 与 background 双向通信；② 三个以上入口共享调用；③ 需要 Promise 语义的 RPC 错误透传 —— 任一成立则评估 `@webext-core/messaging` / `@webext-core/proxy-service`。

### 6.5 国际化设计（M2，已落地 N-13）

- `manifest.default_locale: 'zh_CN'`；`name`/`description` 改 `__MSG_extName__` / `__MSG_extDescription__`。
- 词条表 `public/_locales/{zh_CN,en}/messages.json` 各 43 条，键集合与占位符必须一致（`tests/copy.test.ts` 与真机脚本都会校验）。
- 代码侧只有 `src/utils/copy.ts` 一个入口：`t(key)` → `browser.i18n.getMessage(key)`，取不到回落内置中文；模板、组件、组合式函数只读 `copy.*`。
- 占位符保持 `{name}` / `{seconds}` 字面量（由 `replace` 填充），不用 Chrome 的 `$name$` + `placeholders`，这样 core 的 `buildGreeting` 仍是纯函数。
- 词条分组（节选，完整表见 `public/_locales/*/messages.json`）：

| key 组 | 示例 key | zh_CN | en |
| --- | --- | --- | --- |
| 品牌 | extName / extDescription | Noah / 基于 WXT 的浏览器扩展 | Noah / A browser extension built with WXT |
| 问候 | greetingEmpty / greetingWithName / greetingDisabled | 你好，欢迎使用 Noah / 你好，{name} / 问候已关闭 | Hello, welcome to Noah / Hello, {name} / Greeting is off |
| 高频繁 | popupToggle / popupTheme / popupMore | 启用 Noah / 主题 / 更多设置 | Enable Noah / Theme / More settings |
| 主题 | themeAuto / themeLight / themeDark | 跟随系统 / 浅色 / 深色 | System / Light / Dark |
| 状态 | statusSaving / statusSaved / statusUndone / statusSaveFailed / statusLoadFailed | 保存中… / 已保存 / 已撤销 / 保存失败 / 读取失败 | Saving… / Saved / Undone / Save failed / Load failed |
| 设置页 | optionsTitle / section* / options* | Noah 设置 / 通用…关于 | Noah Settings / General…About |
| 右键菜单 | menuToggle / menuOpenOptions | 启用 Noah / 打开设置 | Enable Noah / Open settings |

- 主题选择是**三段按钮**（`#theme` 容器 `data-value` + 子项 `[data-mode]`），不是 `<select>`；按钮文案走 `copy.popup.themeAuto|themeLight|themeDark`，`data-mode` 值不变，保证验证脚本与存储值不受影响。
- 验证脚本 `verify-extension.mjs` 不硬编码文案：按 `chrome.i18n.getUILanguage()` 选词条表，用同一份 `messages.json` 断言，因此「切 en 后文案变化、断言不变」可直接实测（2026-12-31 已在 `en-US` 实例跑通 20/20）。
- `buildGreeting(name, templates)` 的模板由调用方注入，core 不碰 i18n。

### 6.6 manifest / 图标 / 权限（M1）

- 图标：`public/icon-16/32/48/96/128.png`（WXT 按文件名自动生成 `manifest.icons`，MV2 额外生成 `browser_action.default_icon`）。
- 权限 `['storage', 'contextMenus']`（2026-12-31 因界面重设计新增 `contextMenus`），新增须在 PR 说明用途（`wxt.config.ts` 已有注释约定）。
- 设置页以独立标签页打开：在 `src/entrypoints/options/index.html` 写 `<meta name="manifest.open_in_tab" content="true" />`，WXT 据此生成 `options_ui`；直接写在 `wxt.config.ts` 的 `manifest.options_ui` 会被 entrypoint 生成逻辑覆盖。
- `version` 继续取 `package.json`（现为 `0.1.1`）；升版只在发布任务里做，日常 PR 不动。
- manifest 在 N-15 改为函数形式（`({ browser }) => ({...})`）：只有 `browser === 'firefox'` 时才补 `browser_specific_settings.gecko`，chrome 分支不出现该键。固定 gecko id 是必须的——Firefox 临时加载若没有 id，每次给新 UUID，`storage.local` 随之丢失，双目标回归无从谈起。
- MV2 差异由 WXT 自动转换，实测（2026-12-31）：`background.service_worker` → `background.scripts`、`action` → `browser_action`，`options_ui` 与 `_locales` 原样保留；两目标体积一致（154 kB）。

### 6.7 开发回路（M1）

`web-ext.config.ts`（**加入 `.gitignore`**，本机路径不入库）：

```ts
import { defineWebExtConfig } from 'wxt'

export default defineWebExtConfig({
  binaries: { edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
  chromiumProfile: '.wxt/chrome-data',
  keepProfileChanges: true,
})
```

- `package.json` 加 `"dev:edge": "wxt -b edge"` 与 `"dev:browser": "node scripts/open-dev-browser.mjs"`。
- **实测结论（2026-12-31）**：Edge 159 忽略 `--load-extension`，web-ext 无法自动侧载扩展——`dev:edge` 只起 dev server（`localhost:3000`）与 `edge-mv3-dev` 产物，控制台提示「手动加载已解压的扩展」。因此回路改为两步：`dev:edge` 起服务，`dev:browser` 用 CDP `Extensions.loadUnpacked` 装载 dev 产物并打开 popup（浏览器未启动时脚本自行拉起，profile `.wxt/dev-profile`、端口 9334）。
- HMR 已双向实测：改 `App.vue` 的 `h1` 文案 → 4 秒内 popup DOM 变为新值；回滚 → 同步复原，无需刷新。

---

## 7. 里程碑与任务台账

> 历史 M0（N-01~N-07）已完成，记录见 `docs/checklists/roadmap.md`，本节不重复。
> **当前进度（2026-12-31）**：M1 已全部合入——N-08（`srcDir` + `@/` 别名 + 约定目录）、N-09（5 尺寸图标）、N-10（`dev:edge` + `dev:browser` 两步回路，HMR 双向实测）、N-11（`WxtVitest` + `fakeBrowser`）。
> **M2 前置的界面重设计已合入**（N-20，规格见 `docs/ui-spec.md`）：popup 重做 + options 新建 + 右键菜单、五字段设置、即改即存与撤销窗口；存储换 `wxt/utils/storage` 与旧键迁移随同落地（即原 N-12），`useSettings` 拆分（原 N-14）。
> **N-13 i18n 已合入（2026-12-31）**：`zh_CN`（默认）+ `en` 两套词条 43 条，manifest 走 `__MSG_*`，`copy.ts` 改 `t(key)` 查表并回落中文，验证脚本按 locale 读期望值。gate 全绿、43 单测、真机 zh-CN 20/20 与 en-US 20/20、产物 128 kB。
> **N-21 popup 版式改造已合入（2026-12-31）**：头部改「个人资料面板」式居中圆形徽标卡（64px 徽标 + 17px 标题 + 13px 问候 + 更多设置蓝链），设置区改 18px 图标列表行；稳定 id 与脚本选择器不变，产物 129 kB。
>
> **N-22 插件市场整页已合入（2026-12-31）**：新增 `market.html`，版式对齐 Edge 扩展市场首页（sticky 顶栏 + 搜索、横向轮播 hero、三张入口卡、两组四列卡片网格），数据为本地静态橱窗、文案走 `copy.market.*`；设置页「关于」组加「打开插件市场」入口，真机扩到 22/22，产物 150 kB。
> **N-23 界面收口已合入（2026-12-31）**：四入口版式统一并去掉占位——popup 头部并列「更多设置 · Noah 市场」、options 换沉入层 hero（含市场按钮）且每行加 18px 图标、右键菜单加「打开插件市场」、市场页导航与搜索改真实筛选并带空态；真机扩到 26/26、词条 70 条、产物 154 kB。
> **N-15 多目标固化已合入（2026-12-31）**：manifest 改函数形式，`firefox` 分支补 `browser_specific_settings.gecko`（`noah@futbyte.dev`、`strict_min_version: 115.0`）；`background.ts` 启动日志打出 `browser` / `manifestVersion` 指纹；CI 在 `build` 后追加 `build:firefox` 并各上传一份 artifact（`chrome-mv3` / `firefox-mv2`）。M2 五项至此全部完成，下一步 M3（N-16~N-18）。
> **M3 验证与分发已合入（2026-12-31）**：N-16 新增 `scripts/check-artifacts.mjs`（双目标 manifest 结构、权限集合、五尺寸图标、双语键集、包体与 zip 阈值，自写中央目录解析顺带核对 zip 内容）；N-17 加 `zip:firefox`（产出 `noah-x.y.z-firefox.zip` + `noah-x.y.z-sources.zip`，sources 断言不含 `.env` / `node_modules` / `.git` / `.output` / `.wxt`）；N-18 把 build/zips/断言串进 `npm run gate`，CI 只跑 gate 并上传 `chrome-mv3` / `firefox-mv2` / `zips`。M3 三项全部完成。

### M1 结构对齐与开发回路（R-06 ~ R-09）

| 编号 | 任务 | 动作 | 验收 | 依赖 |
| --- | --- | --- | --- | --- |
| N-08 | 目录结构对齐 | 启用 `srcDir: 'src'`；`git mv entrypoints src/entrypoints`、`git mv assets src/assets`；建 `src/{components,composables,utils}` 与 `modules/` 占位 | `wxt prepare` 通过；`npm run gate` 全绿；`npm run verify:extension` 10/10；产物路径不变 | — |
| N-09 | 图标落地 | 生成 5 尺寸 png 放 `public/`；必要时压缩到 < 10 kB/张 | `.output/chrome-mv3/manifest.json` 含 5 个尺寸的 `icons`；真机 Edge 扩展管理页显示图标 | — |
| N-10 | Edge 开发回路 | 加 `web-ext.config.ts` + `.gitignore` 条目 + `dev:edge` 脚本 | `npm run dev:edge` 能起 Edge 并装扩展；改 `App.vue` 后 popup 内容即时更新（截图留证） | — |
| N-11 | 单测接官方环境 | `vitest.config.ts` 加 `plugins: [WxtVitest()]`；`tests/storage.test.ts` 改用 `fakeBrowser.reset()` 测真实 repository；删手写内存替身 | 18 例仍全绿；新增"用 `@/` 别名 import"的用例通过；`gate` 无新增告警 | — |

### M2 官方能力落地（R-10 ~ R-12）

| 编号 | 任务 | 动作 | 验收 | 依赖 | 状态 |
| --- | --- | --- | --- | --- | --- |
| N-12 | 存储换官方 API | `runtime/storage.ts` 改 `storage.defineItem('local:noahSettings', { fallback })`；加 `migrateLegacySettings()`；background 启动调用 | 新装写入 `local:noahSettings`；**旧键存在时自动迁移并删除旧键**（fakeBrowser 三例覆盖）；真机验证脚本存储快照仍复原 | N-11 | 完成（随 N-20） |
| N-13 | i18n 启用 | `default_locale: 'zh_CN'` + `public/_locales/{zh_CN,en}/messages.json`（43 条）；`src/utils/copy.ts` 换成 `t(key)` → `browser.i18n.getMessage` 并回落中文；manifest 走 `__MSG_*`；右键菜单标题改由词条组装；验证脚本按 locale 读期望值 | 中文界面文案与改版前一致；`en-US` 实例下文案变化且 `#theme` 的 `data-value` 仍是 `auto/light/dark`；真机 zh/en 各 20/20（原有 17 项 + i18n 3 项）；单测 43 例（新增 copy 6 例） | N-11 | 完成 |
| N-14 | 组件拆分与自动导入 | `composables/useSettings.ts`（封装 get/patch + 撤销）、`components/{ToggleSwitch,ThemeSegmented,UndoBar,SettingRow}.vue`；`App.vue` 改为组合使用 | 不再手写 `onMounted` 取数；`gate` 通过；视觉与 id 契约不变 | N-08 | 完成（随 N-20） |
| N-15 | 多目标固化 | `background.ts` 启动日志打出构建指纹（`import.meta.env.BROWSER` / `MANIFEST_VERSION`）；`wxt.config.ts` 的 manifest 改为函数形式，`firefox` 分支补 `browser_specific_settings.gecko`（固定 id `noah@futbyte.dev`、`strict_min_version: 115.0`）；CI 在 `npm run build` 后追加 `npm run build:firefox`，并分别上传 `chrome-mv3` / `firefox-mv2` 两份 artifact | `.output/chrome-mv3`（MV3，`service_worker`、`action`）与 `.output/firefox-mv2`（MV2，`background.scripts`、`browser_action`、含 gecko id）均构建成功且体积一致；CI 同一 `static gate` job 产出两份 artifact；job 名不变，分支保护 context 不动 | N-08 | 完成 |
| N-20 | 界面重设计 | popup 重做（32px 图标 + hero + 两项 + 更多设置 + 撤销条）、options 整页四组（48px 图标 + 四卡）、右键菜单（启用/主题/打开设置）、macOS 系统设计令牌与尺寸规范（明暗两套）、五字段设置与撤销窗口 | `docs/ui-spec.md` §10：gate 绿、37 单测、真机 17/17、manifest 含 `contextMenus` 与 `options_ui.open_in_tab` | N-08 | 完成 |
| N-21 | popup 版式改造（个人资料面板式） | 头部改居中圆形徽标卡（64px 圆形图标 + 17px 标题 + 13px 问候 + 「更多设置」蓝链），设置区改 18px 线性图标 + 标签 + 右侧控件（行高 40、hairline 分隔），新增令牌 `--noah-surface-sunken` | 稳定 id 与 `.popup__brand` / `.popup__label` / `.popup__link` 选择器不变；gate 绿、43 单测；真机 zh-CN 20/20 与 en-US 20/20；`docs/ui-spec.md` v1.4 | N-20 | 完成 |
| N-22 | 插件市场整页（Edge 扩展市场版式） | 新增 entrypoint `src/entrypoints/market/`（产物 `market.html`）：sticky 顶栏（品牌 + 发现/扩展/主题导航 + 搜索 + 头像）、横向 scroll-snap 轮播 hero（5 卡 + 圆形箭头 + 5 圆点）、三张入口卡、两组四列卡片网格；数据为本地静态橱窗，文案全部走 `copy.market.*`（新增 26 条词条，用户数模板 `{count}`）；options「关于」组加「打开插件市场」入口 | gate 绿、43 单测；真机 zh-CN 22/22 与 en-US 22/22（新增「market 页渲染完整」「market 文案取自当前 locale」）；原有稳定 id 与 `#theme` 的 `data-value` 不变；`docs/ui-spec.md` v1.5 | N-20 / N-13 | 完成 |
| N-23 | 界面收口（占位改真实、版式统一） | 四处补齐：popup 头部加「插件市场」文字链（与「更多设置」并列）、options 头部改沉入层 `.options__hero`（含「Noah 市场」按钮）且每行加 18px 图标（`SettingRow` 新增 `icon` 插槽）、右键菜单加 `noah:market`、市场页导航与搜索由占位改真实筛选（`activeTab` + `query` + `.market__empty` 空态） | gate 绿、43 单测；真机 zh-CN 26/26 与 en-US 26/26（新增 4 项）；`#theme` 的 `data-value` 与全部稳定 id 不变；`docs/ui-spec.md` v1.6 | N-20 / N-21 / N-22 | 完成 |

### M3 验证与分发（R-13 ~ R-14）

| 编号 | 任务 | 动作 | 验收 | 依赖 | 状态 |
| --- | --- | --- | --- | --- | --- |
| N-16 | 产物断言脚本 | `scripts/check-artifacts.mjs`：断言 `manifest_version`（chrome 3 / firefox 2）、`name` 走 `__MSG_extName__` 且与 `package.json` name 对应、`version` 与 `package.json` 一致、`permissions` 恰为 `['storage','contextMenus']`（N-20 加 `contextMenus`，原口径 `['storage']` 已过时）、`icons` 五尺寸齐且单张 < 10 kB / 合计 < 50 kB、双目标结构差异（MV3 `service_worker`+`action` / MV2 `background.scripts`+`browser_action`+gecko id）、双语词条键集一致、最大单文件 < 100 kB、包体 < 200 kB、zip < 100 kB（实测 68 kB，原口径 40 kB 不可达）；另加两条回归守卫：不含 `bookmarks` 权限、不含 `chrome_url_overrides` | `npm run check:artifacts` 在 gate 中通过；人为删 `public/icon-48.png` 后重建，脚本报「icons 为五尺寸 … 实际 16,32,96,128」并退出码 1（已实测） | N-09 | 完成 |
| N-17 | Firefox sources 与 zip 矩阵 | 加 `zip:firefox`；核对 sources zip 内容不含 `.env` / `node_modules` / `.git` / `.output` / `.wxt`，且含 `package.json` 与 `src/` | `noah-0.1.0-firefox.zip`（66.14 kB）与 `noah-0.1.0-sources.zip`（175.67 kB）均生成；sources 断言全通过 | N-16 | 完成 |
| N-18 | CI 增强 | `ci.yml` 改为 `npm ci → npm run prepare → npm run gate`（gate 内已含双目标构建、zip 与 `check:artifacts`），artifact 扩到三份（`chrome-mv3` / `firefox-mv2` / `zips`） | CI 绿且上传三份 artifact；job 名与保护规则 context 仍为 `static gate` | N-16 | 完成 |

### M4 业务能力（R-15，待定方向）

| 编号 | 任务 | 说明 |
| --- | --- | --- |
| N-19 | 首个业务切片 | 候选见 §11-3；选定后按「纯函数→runtime→接线→单测→真机」模板拆成 N-19a/b/c |

### M5 插件体系与插件市场（R-16，方案见 `docs/plugin-system.md`）

> 形态定案：插件 = **随包发布的声明式清单 + 包内静态资源**，插件不执行代码，能力由宿主执行。依据是三条硬约束——MV3 禁远程代码、界面层零网络、扩展无法静默装扩展。

| 编号 | 任务 | 动作 | 验收 | 依赖 | 状态 |
| --- | --- | --- | --- | --- | --- |
| M5-0 | 包体与权限口径 | 权限断言由「基础 + 已开门能力」推出（`PLUGIN_ABILITY_GATES`），只留一个 `inject` 开关；授权范围以 `matches` 为准，`permissions` 与 `matches` 严格一致（`hostScopeOf`）；包体上限 240 → 260 kB + 相对基线增长守卫（基线 233.6 kB，上限 +16 kB）+ 切片预算表 | 门开/门关各跑一次 `check-artifacts`（门开 4 项失败、门关全绿）；`plugins.test.ts` 30 → 36 例 | — | 完成 |
| M5-1 | 清单与模型 | 新增 `src/core/plugins.ts`（清单校验 + 状态机 + 视图投影 + 过滤）与 `src/data/plugins.json`（12 条，四类能力全覆盖）；注入资源落 `public/plugins/` | `tests/plugins.test.ts` 30 例：内置清单 12 条全合法、8 类反例、4 转移 × 幂等、no-op 不写、孤儿记录丢弃、三态过滤；gate 绿 | M5-0 | 完成 |
| M5-2 | 存储与协议 | `local:noahPlugins` 仓储（`createPluginRepository`）+ `plugins/get` / `plugins/action` 两型消息 + background 分发；`check-artifacts` 加四条守卫（清单已内联、注入资源落包、不含 `scripting` / host 权限 / `content_scripts`），包体上限 220 → 240 kB | `tests/plugin-storage.test.ts` 11 例（空库全 available、安装落库、重复安装 no-op 不重写 installedAt、停启、卸载清记录、未知 id 不写、孤儿丢弃、不影响 `noahSettings`、列表顺序稳定、多插件互不干扰）+ `tests/protocol.test.ts` 新增 2 例；负例实测：移走注入资源、往 manifest 塞 `scripting` 各报 1/2 项失败 | M5-1 | 完成 |
| M5-3 | 市场详情与装删 | market 卡片读真实视图（12 张，扩展 8 + 主题 4）+ 右上角状态徽章 + 详情抽屉（版本 / 作者 / 双语简介 / 四类能力 / 权限提示 / 主按钮随状态切换 + 卸载）+ 「只看已安装」筛选与双空态；options 加「已安装插件 N 个」并深链 `market.html?installed=1` | 真机 31 → 37 项（市场段 6 项 + options 1 项），zh/en 各一轮全绿；词条 83 → 101；包体 233.5 kB ≤ 240（余量 6.5 kB） | M5-2 | 完成 |
| M5-4 | 能力：主题 + 命令 | 新增 `src/core/plugin-abilities.ts`（token 合并 / 命令项翻译 / 菜单 id 反解）与 `src/runtime/plugin-theme.ts`（写 `<html>` inline token + `data-plugin-theme`，四页入口调 `mountPluginTheme()`）；`context-menu.ts` 加插件命令段与 `runPluginCommand`；协议加 `plugins/commands` | 真机 37 → 41 项（主题基线 / 启用生效 / 停用撤销 / 命令出项与消失），zh/en 各一轮全绿；`plugin-abilities.test.ts` 11 例；包体 +3.09 kB ≤ 6 kB 预算 | M5-3 | 完成 |
| M5-5 | 独立更新 + 插件间 API | `PLUGIN_ACTIONS` 加 `update` + `applyPluginUpdate`（只抬版本、保启用态与安装时间）+ `comparePluginVersion` / `isUpdateAvailable` / `PluginView.installedVersion`；清单加 `apiVersion` / `provides` / `consumes` 与注册表级断链校验；新增 `src/core/plugin-api.ts` 解析层，右键菜单把消费方渲染成父项、提供方 API 挂成子项；市场卡「可更新」角标 + 详情「更新」主按钮 + 两段 API 列表 | 单测 125 → 147；真机 41 → 44 项（API 子项随提供方启停 / 卡片标可更新 / 更新只抬版本保停用态），zh/en 各一轮全绿；包体 +12.59 kB ≤ 14 kB 预算 | M5-4 | 完成 |
| M5-6 | 插件 API 服务端点 | 端点扩出 `kind: 'service'`：`HOST_SERVICES`（`settings.read` / `theme.read` / `notes.append`）白名单 + `parseEndpoint` 按 kind 分支 + `consumes[].input`（≤200 字符）+ `planApiCall` 准入判定 + `plugins/api` 协议（新增 `forbidden` / `provider_disabled`）+ `core/plugin-host-services.ts`（纯投影）+ `runtime/plugin-host-services.ts` + `runtime/note-storage.ts`（`local:noahNotes`）；菜单子项按 kind 分流；市场详情 service 胶囊 | 单测 147 → 163；真机 44 → 47 项（停用→启用后返回 `--noah-accent` / 未声明引用即 `forbidden` / 写便签正文等于声明的 `input`），zh/en 各两轮全绿；包体 +11.38 kB ≤ 12 kB 预算 | M5-5 | 完成 |
| M5-7 | 能力：小组件 | 新增 `src/core/plugin-widgets.ts`（`resolvePluginWidgets` 只收 `state === 'enabled'`、按清单顺序、`title` 走 `localizedText`、key 拼 `<pluginId>:<kind>`）+ `src/components/newtab/MacWidgetPlugin.vue`（`clock` / `focus` / `note` 三种 kind 分支渲染，插件不执行代码、内容由宿主给：时间同源、专注只读镜像、便签读 `local:noahNotes`）+ newtab 接 `plugins/get` 与 `storage.onChanged` 重算 + 样式五 tone + 词条 134 → 136；顺带拆出 `src/core/plugin-keys.ts`（键名命中）与 `src/core/notes.ts`（便签纯判定），把清单解析与 WXT 存储实现挡在新标签页 chunk 之外 | 单测 231 → 241 例（`tests/plugin-widgets.test.ts` 10 例）；真机 78 → 82 项（清空插件存储后仅内置两枚且无插件小组件、装 quick-note 后出现且标题/出处/mark 取自清单与总数派生、便签空态文案、写入后条数与正文就地更新、停用后不再渲染），zh 82/82、en 82/82；包体 chrome 316.30 / firefox 315.84 kB（+4.77 / +4.31，切片预算 4 → 6 kB，330 / 86 不抬；zip 114.44 / 114.27 上限 120） | M5-6 | 完成 |
| M5-8 | 能力：注入 | 权限门由布尔改三态 `'mv3'`（`gateOpen(gate, target)` 按 `manifestVersion === 3` 开门）+ `wxt.config.ts` 按目标分化 manifest + `core/plugin-inject.ts`（四态判定与注册项构建）+ `runtime/plugin-inject.ts`（`ContentScriptRegistry` + 先删后建幂等重建）+ `usePlugins` 手势内授权（拒绝不阻断安装）+ background 四处重建（启动 / `pluginItem.watch` / `permissions.onAdded` / `onRemoved`）+ 市场详情「待授权」胶囊 | 单测 163 → 180（`tests/plugin-inject.test.ts` 17 例）；真机 47 → 50 项（未授权标「待授权」且 `permissions.contains` 为 false / 已启用未授权不注册 content script / 非注入型插件不出现该行），zh/en 各两轮全绿；`check-artifacts` 两端权限断言按目标分化全绿 | M5-6 | 完成 |
| M5-9 | 内置插件端到端验证 + 断言派生 | 清单新增第 13 条 `noah.ext.read-later`（消费 `quick-note.capture` + `quick-note.append`（带 `input`）、提供 `read-later.push`，无 inject 故无 `permissions`）；把单测、`check-artifacts`、真机的条数与 id 硬编码改成从 `src/data/plugins.json` / `plugins/get` 派生（`REGISTRY_COUNT` / `countOfCategory` / `pluginTotal` / `PLUGIN_INJECT_ASSETS`） | 加插件零改断言：单测仍 180 例全绿；`check-artifacts` 报「13 条全部命中」「注入资源 2 份全部落包」；真机 50 → 53 项（新插件装完即启用且菜单两条子项 / 服务端点调通且正文取自己的 `input` / 详情一条 provide 与两条已解析 consume），zh 53/53、en 53/53；包体 256.6 / 256.15 kB（+0.62 kB） | M5-8 | 完成 |
| M5-10 | 提供方被真实消费 | 清单新增第 14 条 `noah.ext.digest`，`consumes` 指向 M5-9 提供的 `read-later.push`（带 `input`），形成 `Digest → read-later.push → notes.append` 两级链路；不动任何断言（继续验证派生口径） | 单测 180 例零改全绿（14 条）；真机 53 → 56 项（Digest 菜单挂子项 / 正文取消费者 `input` 而 `source` 记提供方 / 停用中间提供方后子项消失且回 `provider_disabled`），zh 56/56、en 56/56；包体 257.72 / 257.26 kB（+1.12 kB） | M5-9 | 完成 |
| M5-11 | 断言派生收尾 | 真机脚本新增 `manifestOf` / `capabilitiesOf` / `consumesOf` / `providesOf` / `consumedApisOf` / `inputOf` / `permissionsOf` / `menuIdOf` / `apiMenuIdOf` / `themeTokensOf` 与 `resolvedConsumesOf()`；详情能力与权限条数、命令菜单 id、消费方子项集合、详情 API 行数与名称、主题 token 色值、落库正文全部改为从清单派生；便签断言从「长度 +1」改为「按服务返回的 id 认领这一条」以兼容 20 条上限裁剪 | 基线 zh 56/56、en 56/56；变异验证两次（改 `aqua` 色值、给 `digest` 多加一条 `consumes`）均全绿，说明断言真跟随清单；第一次变异暴露的「停用后子项数写死 0」已修 | M5-10 | 完成 |
| M5-12 | 断言派生守卫（变异验证脚本） | 新增 `scripts/mutation-check.mjs`（`npm run mutation:check`）：每条变异改一处清单事实 → 重建 → 跑整轮真机，期望零改断言仍全绿；内置 `add-plugin` / `theme-tokens` / `extra-consume` / `command-title` / `service-input` 五条（M5-13 追加第 6 条 `setting-default`）；用哨兵版本号 `9.9.<n>` 区分「变异没生效（stale）」与「断言写死（brittle）」；收尾与 `SIGINT` 一律还原清单并重建 | 五条变异在 en（9335）全部 ok、各轮真机 56/56（M5-13 补的第 6 条 `setting-default` 亦 ok、60/60）；脚本不入包，包体与 zip 数值不变；产物级变异方案实测会假红（期望与运行时不同源）已废弃 | M5-11 | 完成 |
| M5-13 | 插件配置母版 | 清单加可选 `settings[]`（`key` / `kind` 四类 `switch`·`select`·`text`·`range` / 双语 `title`+`hint` / `default` / kind 附加约束）+ `core/plugin-settings.ts`（声明校验、读侧收敛、写侧收敛、卸载清段）+ 新存储键 `local:noahPluginSettings` + `plugins/settings/set` 协议 + `PluginView.settings`（声明+值）+ 共享组件 `components/PluginSettings.vue` 复用 `SettingRow` / `ToggleSwitch` + 市场详情「插件设置」段（`state !== 'enabled'` 整段只读）+ 清单给 tab-suspender（range+switch）与 read-later（select+text）各两项 | 单测 180 → 202（`tests/plugin-settings.test.ts` 22 例）；真机 56 → 60 项（未安装时行数与清单一致且只读 / 无 settings 不出段 / 启用后四类控件都能写且视图与存储同步 / 停用后值保留并回只读），en 60/60；包体 270.62 / 270.16 kB（+12.9 kB，`TOTAL_SIZE_LIMIT_KB` 284 → 292、`TOTAL_GROWTH_LIMIT_KB` 30 → 42） | M5-12 | 完成 |
| M5-14 | 市场 ↔ 配置交互 | 配置段标题行加状态胶囊（`data-setting-state` 三态）与「已自定义 N 项」（`data-setting-customized`，`countCustomizedSettings` 唯一判据）+ 列表下方「恢复默认」胶囊（`data-setting-reset`）+ `plugins/settings/reset` 协议与仓储 `resetSettings()` + core `isSettingCustomized` / `resetPluginSettings` + 设置页「关于」组「插件配置」聚合行（`#open-plugin-settings`）+ `market.html?plugin=<id>` 深链直达详情（面板加 `data-plugin-id`） | 单测 202 → 206 例（计数三态、重置回默认/无自定义 no-op 不写盘/未知 id 返回 null）；真机 60 → 64 项（未安装时状态 available 且计数 0 无按钮 / 改过值后出现恢复默认且重置后回清单默认并计数归零 / `?plugin=` 深链直达并落在配置段 / 设置页入口与统计派生渲染），zh 64/64、en 64/64；包体 277.69 / 277.22 kB（+6.9 kB，`TOTAL_SIZE_LIMIT_KB` 292 → 298、`TOTAL_GROWTH_LIMIT_KB` 42 → 50、切片预算补 `M5-14 8`，合计 66 kB） | M5-13 | 完成 |
| M5-15 | 配置消费通道 | `consumes[].input` 支持 `{<配置键>}` 占位（`core/plugin-settings.ts` 加 `PLUGIN_SETTING_PLACEHOLDER_PATTERN` / `settingKeysInTemplate` / `missingTemplateKeys`，清单校验与运行期展开同一判据；`core/plugin-api.ts` 加 `ExpandedApiInput` / `expandApiInput`，`ApiCallRejection` 加 `missing-setting`，`planApiCall` 与 `resolvePluginApis` 就地展开）+ `background` 分发 `missing-setting` → `bad_request` + 清单接线：read-later 的 input 改 `{review-note}` 并删 `batch-size`，digest 新增 `batch-size`（select 3/5/10）并改 input 为模板 | 单测 206 → 215 例（模板语法七例、占位必须已声明一例）；真机 64 → 67 项（默认值展开与模板化前一致 / 改配置后同一链路正文变化 / 另一链路被驱动且菜单子项展示展开值），en 67/67、zh 67/67；包体 279.21 / 278.76 kB（+45.61 / +45.16，`TOTAL_SIZE_LIMIT_KB` 298 → 302、`TOTAL_GROWTH_LIMIT_KB` 50 → 54、切片预算补 `M5-15 4`，合计 70 kB；zip 104.64 / 104.49 上限 120）；tab-suspender 的 `idle-minutes` / `notify` 仍无消费方（休眠需 `tabs` 权限，推迟） | M5-14 | 完成 |
| M6-0 | 设置中心（左导航 + 右面板） | options 从「单列 640 + 四张卡」改造成两栏设置中心：新增 `core/settings-nav.ts`（`buildSettingsNav` 只收已启用插件、按当前语言搜索、`#section=`/`#plugin=` 互转、`nextTargetOf` 键盘次序、`settingsSectionTone`）+ `components/SettingsNav.vue`（搜索 + 分组 + 导航项 + 空态）+ `components/SettingsIconChip.vue`（22/28px 方块图标、五色 tone）+ `options/App.vue` 与 `style.css` 重写（跨栏 hero + `244px : 1fr` 两栏 + 分区 `v-show` + 插件面板 `v-if` + 面板标题/关闭 × + `#section=`/`#plugin=` hash 状态）+ 插件面板两张卡（信息 / 设置，复用 `PluginSettings`）+ 词条 120 → 131 | 单测 215 → 227 例（`tests/settings-nav.test.ts` 12 例：只有已启用进左栏、tone/mark/计数、双语搜索、脏 hash 回 null、停用后目标失效、键盘循环）；真机 67 → 72 项（左栏构成与默认项 / `#section=` 深链 / 搜索过滤与回落 / 插件面板配置计数随改值变化 / 停用后项消失并回落到首个分区，en 72/72、zh 72/72）；包体 chrome 301.25 / firefox 300.79 kB（+67.19 / +66.73，`TOTAL_SIZE_LIMIT_KB` 302 → 320、`TOTAL_GROWTH_LIMIT_KB` 54 → 74、切片预算补 `M6-0 22`，合计 92 kB；zip 110.44 上限 120）；旧断言零改动（分区面板 `v-show` 保 DOM，行图标仍 10 枚） | M5-15 | 完成 |
| M6-1 | 设置中心补成完整插件管理面 | 左栏由「只列已启用」改成「列所有已安装」（`buildSettingsNav` 收 `state !== 'available'`、启用在前停用沉底、可选 `inject` 快照派生 `pendingAuth`）+ 新增 `settingsNavBadgeOf()`（`update > pending > disabled > customized` 四选一）与 `pluginManagementOf()`（主按钮先更新后启停 / 次要开关 / 能否卸载 / 能否授权）+ `usePlugins.grantHostPermission()`（手势内 `permissions.request()` + 刷新授权快照，不重装）+ 插件面板从两张卡扩成四段（信息：简介/状态/版本/能力/权限/注入；API 区块含断链原因；配置母版含 `locked`；动作条：更新·启停·补授权·卸载·外跳市场）+ 停用改为「项保留 + 面板只读 + 配置值保留」+ 词条 131 → 134 | 单测 227 → 231 例（`tests/settings-nav.test.ts` 重写为 16 例：已装即进左栏与排序、四态徽章优先级、待授权三种前提、动作面主按钮先更新后启停、授权只看启用+注入+未授全、停用可见卸载失效）；真机 72 → 78 项（四态徽章同框 / 信息面与动作面完整 / 停用保留项与只读 / 就地启用复原 / 版本压旧→可更新→更新抬回 / 注入未授权标待授权 / 卸载项消失回落到首个分区），zh 78/78、en 78/78；包体 chrome 311.45 / firefox 310.99 kB（+77.85 / +77.39，`TOTAL_SIZE_LIMIT_KB` 320 → 330、`TOTAL_GROWTH_LIMIT_KB` 74 → 86、切片预算补 `M6-1 12`，合计 104 kB；zip 112.95 / 112.79 上限 120）；改写旧断言 1 项（停用「项消失」口径被推翻）；mutation:check 追加 plugin-users / plugin-name 两条变异（共 8 条，整轮 zh 78/78 全 ok），顺带把面板摘要与权限文案、面板标题与停用提示从清单派生；service-input 变异改成保留 {review-note} 占位 | M6-0 | 完成 |

---

### 8.1 本地 gate（M3 后）

```
format:check → lint → compile(vue-tsc) → test(vitest+WxtVitest)
  → build → build:firefox → zip → zip:firefox → check:artifacts
```

- 全部十步都进 `npm run gate`：构建与 zip 放在断言之前，断言才有真实产物可查（原计划把 `check:artifacts` 排在 build 前，实际无法成立，已按此顺序固化）。
- CI 只跑 `npm run gate` 一个入口，随后上传 `chrome-mv3` / `firefox-mv2` / `zips` 三份 artifact；不再单列 build 步骤。
- 任一检查失败即视为阻塞合并，不改保护规则 context 名 `static gate`。

### 8.2 真机验证（每任务必跑，不可只看单测）

- 命令：`node scripts/verify-extension.mjs --port <端口>`（CDP 装载 + **97 项**断言 + 存储快照复原；单测 295 例在此之前已跑）。
- 覆盖：双语词条表一致（静态）、popup 结构与文案、popup 市场入口、初始值与存储一致、ping、改主题即存、不清空其他字段、撤销入口与回滚、撤销文案、改开关即存、重开回读、options 渲染与标题 locale、options hero 与行图标、options 同源、options 改撤销时长、旧键清理、market 页结构与文案、market 导航切换、market 搜索与空态、market 卡片与详情（能力 / 权限 / API / 配置 / 更新 / 卸载）、设置中心左栏与插件面板（四态徽章 / 停用保留 / 就地启用 / 待授权 / 卸载回落 / 标签守护摘要）、newtab（菜单栏 / 时钟 / 聚焦 / 启动台 / Dock 与空态 / 插件小组件）、标签守护（全量 `autoDiscardable=false` / 盘点只读 / 阈值 0 只数不关 / `protect` 关即不动作）。
- 双语实测：`--port 9373`（zh-CN）与 `--port 9375`（en-US，另加 `--lang=en-US`）各跑一轮，两轮各自 97/97。
- 环境前提：Edge 路径、调试端口 9373（en 用 9375）、**每次都用带时间戳的全新 profile**（同一 profile 二次侧载会被 Edge 判 `ERR_BLOCKED_BY_CLIENT`，页面变 `chrome-error://chromewebdata/`、`chrome.i18n` 为 undefined）。启动形态：`--remote-debugging-port=9373 --user-data-dir=%TEMP%\noah-verify-<时间戳> --load-extension=<绝对路径>\.output\chrome-mv3 --disable-extensions-except=<同路径>`；跑完清理后台 Edge。

### 8.3 每任务 DoD

1. 分支 → PR（模板三型之一）→ `static gate` 绿 → PUT 合并 → 本地快进 → `git push gitee main`。
2. 单测覆盖新增分支（纯函数必测；存储迁移必测）。
3. 真机验证通过（涉及界面/manifest 的任务）。
4. 文档同步：`docs/architecture.md`、`docs/checklists/roadmap.md`、ADR（有取舍时）。
5. 三端提交一致（GitHub `origin` + Gitee `gitee`）。

---

## 9. 执行顺序（可直接照做）

```powershell
# 0. 起点确认
cd C:\programWorkStation\Noah
git status --short; git log --oneline -1; npm run gate
```

```powershell
# 1. N-11 单测接官方环境（风险最低，先做）
npm i -D @webext-core/fake-browser
# vitest.config.ts: plugins: [WxtVitest()]，environment 先保 node
npm run test
```

```powershell
# 2. N-09 图标（无代码风险，纯资源）
# 放入 public/icon-16.png … icon-128.png 后
npm run build; Get-Content .output\chrome-mv3\manifest.json | Select-String icons
```

```powershell
# 3. N-08 目录迁移（已完成，2026-12-31；保留命令以便复核）
git mv entrypoints src/entrypoints
git mv assets src/assets
New-Item -ItemType Directory -Force src\components, src\composables, src\utils, modules | Out-Null
# wxt.config.ts 加 srcDir: 'src' 后
npx wxt prepare; npm run gate; npm run verify:extension
```

```powershell
# 4. N-10 Edge 回路
# 新建 web-ext.config.ts（见 §6.7），并在 .gitignore 追加 web-ext.config.ts
npm run dev:edge
```

```powershell
# 5. N-12 存储迁移（最高风险，单独 PR）
# runtime/storage.ts 换 defineItem + migrateLegacyKey()，background 启动调用
npx vitest run tests/storage.test.ts; npm run verify:extension
```

```powershell
# 6. N-13 i18n（已完成，2026-12-31；保留命令以便复核）
npm run gate; npm run build
node scripts/verify-extension.mjs              # zh-CN，9333
node scripts/verify-extension.mjs --port 9335  # en-US，9335
```

> 每步完成即走 §8.3 的 PR 流程；**不要一次 PR 里混两个里程碑**，回滚粒度会失效。

---

## 10. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 存储键迁移写错，覆盖用户数据 | 设置静默重置 | 迁移只在新键仍为默认时才回填；三例单测；真机跑前后快照对比 |
| `srcDir` 迁移打断 `tsconfig` 路径与 ESLint 规则 | 编译/lint 假失败 | 迁移后立刻 `wxt prepare` 再 gate；`src/core/**` 规则路径不变，逐项核对 |
| `WxtVitest()` 与 node 环境不兼容 | 单测全红 | 先保 node 试跑；不行切 `happy-dom`；再不行只对 storage 用例启用 |
| i18n 改动使真机断言假失败 | 验证误报 | 已按此落地：断言从 `public/_locales/<locale>/messages.json` 读期望值并按 `getUILanguage()` 选表，不硬编码任何界面文案 |
| 词条表漂移（两语 key 或占位符不一致） | 某语言下出现空白文案 | `tests/copy.test.ts` 静态校验 key 集合、占位符、译文差异；真机脚本再校验一次 |
| 图标未压缩 | 包体超阈值 | 5 张合计 < 50 kB；N-16 设阈值拦截 |
| Edge 版本继续收紧扩展调试 | dev 自动装载失效 | 以 `verify:extension` 为最终真相；web-ext 只做便捷层 |

---

## 11. 待拍板（3 项）

**11-1 目录方案 A / B —— 已拍板：选 A**
- A（已采用，N-08 落地）：`srcDir: 'src'`，全部源码收 `src/`，贴官方语义、层次集中。
- B（不再采用，留档）：不加 `srcDir`，`entrypoints/` 留根，`components/composables/utils` 建根，`src/` 只放 core/runtime。

**11-2 i18n 默认语言 —— 已拍板：`zh_CN`（N-13 已落地）**
- `manifest.default_locale: 'zh_CN'`（现有文案即中文，切换面最小）；`en` 作为第二语言同步提供，二者键表必须一致。
- 验证脚本的期望文案从 `public/_locales/<locale>/messages.json` 读取并按 `getUILanguage()` 选表，不硬编码中文，避免加 en 后假失败；2026-12-31 在 `zh-CN` 与 `en-US` 两个实例各跑 26/26。

**11-3 业务方向（N-19）—— 已由 M5 插件体系取代**

市场页原本是静态橱窗，用户要求「插件市场全生命周期 + 插件全生命周期 + API」，于是 N-19 不再从「页面标注 / 新标签页仪表 / 纯设置型工具」里挑，而是升级成 M5 一整条线（方案见 `docs/plugin-system.md`，台账见 §7 M5 表）。原三个候选留档：① 页面标注/便签；② 新标签页仪表 + 稍后读；③ 纯设置型工具增强。三者若要做，都排在 M5 之后，且②③的部分能力会被 M5 的 `widget` / `command` 能力覆盖。

---

## 附：与既有文档的关系

| 文件 | 关系 |
| --- | --- |
| `docs/local-dev-general-plan.md` | 通用方法论基线，保留；不再描述 Noah 具体任务 |
| `docs/architecture.md` | 分层/协议/归一的事实描述，M1/M2 后需同步 §6.1、§6.3 |
| `docs/checklists/roadmap.md` | 任务台账按本文第 7 节重排，M0 历史保留 |
| `docs/decisions/0001`、`0002` | 技术栈与 Vue 选型，继续有效 |
| `docs/decisions/0003`（待建） | 存储 API 迁移决策（N-12 时补） |
