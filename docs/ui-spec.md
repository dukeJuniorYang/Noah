# Noah 界面与交互规格（UI Spec）

> 状态：v1.7，2026-12-31 新标签页（N-24）：新增第 5 个入口 `src/entrypoints/newtab/`（`newtab.html`，`chrome_url_overrides.newtab` 接管默认新标签页），版式取 MacDock 的视觉语汇——顶部液态玻璃菜单栏（品牌 + 入口 + 日期时间）、中部灵动岛式聚焦搜索、底部鱼眼放大 Dock（读浏览器书签，`bookmarks` 权限）；真机扩到 29/29（中文、英文各一轮）。v1.6 为界面收口（N-23）：popup 头部加「插件市场」入口、options 换成沉入层 hero + 每行 18px 图标、右键菜单加「打开插件市场」、市场页导航与搜索从占位改为真实筛选 + 空态（真机 26/26）。v1.5 为插件市场整页（`market.html`，版式对齐 Edge 扩展市场首页：顶栏导航 + 搜索、轮播 hero、三张入口卡、两组四列卡片网格）。v1.4 为 popup 改「个人资料面板」版式（居中圆形徽标卡 + 图标列表行 + 底部状态条）；v1.3 为 i18n 接入（`_locales` 双语 + `browser.i18n` 查表 + manifest `__MSG_*`，默认 `zh_CN`）；v1.2 为全面切换到 macOS 系统设计（语义色 + 22px 控件规范 + Apple 图标网格）。
> 适用版本：`0.1.0`；主方案见 `docs/project-plan.md`，分层事实见 `docs/architecture.md`。
> 本文是「界面长什么样、点下去发生什么、脚本怎么断言」的唯一口径，改界面先改这里。

## 1. 范围与已定决策

| 决策点 | 结论 | 理由 |
| --- | --- | --- |
| 界面范围 | popup + options 整页 + 插件市场整页 + 新标签页 + 右键菜单 | popup 只放高频两项；设置项增长后必须另有整页承接；插件市场是独立橱窗（首页版式），从设置页「关于」开新标签打开；新标签页接管浏览器默认新标签（Dock 读书签，是"每次开新标签都会看到"的界面）；右键菜单覆盖"不打开弹窗"的快捷改主题诉求 |
| 视觉风格 | macOS 系统设计语言（系统语义色 + 22px 控件 + Apple 图标网格） | 与浏览器宿主环境（macOS / Windows 的 Edge、Safari 扩展弹窗）观感一致；取 `labelColor` / `separatorColor` / `systemBlue` / `systemRed` 等系统语义色，控件高度 22px、圆角 5/10、正文 13px / 辅助 11px |
| 保存交互 | 即改即存 + 可撤销 | 无「保存」按钮，降低一次多余点击；撤销窗口兜住误触 |
| 文案 | i18n 双语（`zh_CN` 默认 + `en`），词条在 `public/_locales/<locale>/messages.json`，代码经 `src/utils/copy.ts` 的 `t(key)` 查表 | 语言跟随浏览器 UI 语言；模板与组件只认 `copy`，新增语言只加词条不改代码；`default_locale: 'zh_CN'` 保证缺词条时回落中文 |
| 主题实现 | `html[data-theme]` + `prefers-color-scheme` | 不引入 CSS 框架；`auto` 交给系统媒体查询，两套令牌只写一次 |

明确不做（本轮）：content script、sidepanel、快捷键、通知、任何网络请求（插件市场与新标签页都是纯本地：橱窗是静态数据、Dock 图标不用在线 favicon 服务）。

## 2. 信息架构

| 入口 | 心智定位 | 内容 | 打开方式 |
| --- | --- | --- | --- |
| popup | 一眼看清状态、两步改最常用项 | 居中徽标 + 品牌 + 问候 + 「更多设置 · Noah 市场」双入口（头部卡）、启用开关与主题分段（图标行）、撤销条 | 点击工具栏图标 |
| options | 完整设置 | 沉入层 hero（图标 + 标题 + 副标题 + 「Noah 市场」按钮）、通用 / 个性化 / 撤销窗口 / 关于（含「打开插件市场」）四组卡，每行 18px 线性图标 | popup「更多设置」、右键菜单「打开设置」、扩展详情页 |
| market | 插件橱窗 | 顶栏导航（可切分组）+ 搜索（实时过滤）、轮播 hero、三张入口卡、精选扩展 / 精选主题两组卡片网格、无结果空态 | popup「Noah 市场」、options hero 按钮与「关于 › 打开插件市场」、右键菜单「打开插件市场」（均 `browser.tabs.create` 打开 `market.html`） |
| newtab | 新标签页仪表 | 液态玻璃菜单栏（品牌 + 「Noah 市场」+「设置」+ 日期时间）、灵动岛式聚焦搜索、鱼眼放大 Dock（书签即图标）、空态提示 | 浏览器默认新标签页（`chrome_url_overrides.newtab` → `newtab.html`），也可按 URL 直接打开 |
| 右键菜单 | 不打开界面也能改 | 启用（勾选）、主题（子菜单单选）、打开设置、打开插件市场 | 工具栏图标右键、页面任意处右键 |

信息不重复：`greetingName`、`undoSeconds` 只在 options 出现；popup 不重复展示。

## 3. 视觉令牌（`src/assets/tokens.css`）

组件只引用 `--noah-*` 变量，不写死颜色与尺寸。

| 令牌 | 暗色（默认） | 亮色 | 用途 |
| --- | --- | --- | --- |
| `--noah-bg` | `#1e1e1e` | `#ececec` | 窗口底色 |
| `--noah-surface` | `#2c2c2e` | `#ffffff` | 分组卡片、输入框 |
| `--noah-surface-sunken` | `#232325` | `#f2f2f7` | 沉入层：popup 头部卡 |
| `--noah-surface-hover` | `#3a3a3c` | `#f2f2f4` | 浮起层、hover 面 |
| `--noah-glass` | 白 6% | 黑 4% | 次级填充 |
| `--noah-glass-hover` | 白 10% | 黑 7% | 次级填充 hover |
| `--noah-text` | 白 85% | 黑 85% | `labelColor` 主文本 |
| `--noah-text-dim` | `rgba(235,235,245,.6)` | `rgba(60,60,67,.6)` | `secondaryLabelColor` 说明、状态 |
| `--noah-text-muted` | `rgba(235,235,245,.3)` | `rgba(60,60,67,.36)` | `tertiaryLabelColor` |
| `--noah-line` | 白 10% | 黑 10% | `separatorColor` 分隔线、控件描边 |
| `--noah-line-strong` | 白 18% | 黑 18% | hover 描边、图标描边 |
| `--noah-fill` | `rgba(120,120,128,.32)` | `rgba(120,120,128,.2)` | 开关关闭轨道、分段控件底 |
| `--noah-accent` | `#0a84ff` | `#007aff` | `systemBlue`：开关开启、链接、单选 |
| `--noah-accent-hover` | `#409cff` | `#0071e3` | 主色 hover |
| `--noah-accent-strong` | `#409cff` | `#007aff` | 强调文本 |
| `--noah-accent-soft` | 蓝 16% | 蓝 12% | 淡蓝底 |
| `--noah-switch-on` / `--noah-switch-knob` | `#0a84ff` / `#ffffff` | `#007aff` / `#ffffff` | 开关轨道与滑块 |
| `--noah-seg-active-bg` | `#636366` | `#ffffff` | **分段控件选中段**（浅灰/白，不铺蓝） |
| `--noah-button-bg` / `-hover` / `-active` | 白 8% / 14% / 20% | `#ffffff` / `#f5f5f7` / `#ececef` | 按下式按钮 |
| `--noah-danger` | `#ff453a` | `#ff3b30` | `systemRed` 失败态 |

### 3.1 尺寸与间距（macOS 控件规范）

| 令牌 | 值 | 依据 |
| --- | --- | --- |
| `--noah-control-h` | 22px | 文本框 / 按钮 / 分段控件标准高度 |
| `--noah-switch-w` × `--noah-switch-h` | 38 × 22px | NSSwitch 尺寸，滑块 18px、内边距 2px、位移 16px |
| `--noah-row-min-h` | 32px | 设置行最小高（含说明行自然增到约 44px） |
| `--noah-radius-control` | 5px | 控件圆角（文本框、按钮） |
| `--noah-radius-card` | 10px | 分组卡片圆角 |
| `--noah-font-title` / `heading` / `body` / `caption` | 22 / 17 / 13 / 11px | 页标题 / 弹窗问候 / 正文 / 辅助说明 |
| `--noah-space-1…5` | 4 / 8 / 12 / 16 / 24px | 间距节奏 |
| 单选按钮 | 14px | 系统 radio 直径 |
| 应用图标（界面内） | popup 64px（圆形头像位，内留 5px surface 环）/ options 48px（圆角 10） | 弹窗徽标与设置页标题徽标 |
| `--noah-shadow-card` | 暗 `0 1px 3px rgba(0,0,0,.4)` / 亮 `0 1px 2px rgba(0,0,0,.06)` | 分组卡片弱阴影 |
| `--noah-shadow-control` | `0 0 0 .5px` 描边 + 1–2px 投影 | 分段选中段、开关滑块 |
| `--noah-focus-ring` | `0 0 0 3px` 蓝 35% | 键盘焦点环（替代 outline） |

字体栈：`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "Segoe UI", "PingFang SC", …`；等宽 `ui-monospace`。

### 3.2 图标

`public/icon-{16,32,48,96,128}.png` 按 Apple 图标网格绘制（PowerShell + GDI+ 的 1024 母版降采样）：

- 卡面：1024 画布内 824×824（80.5%）圆角方块，圆角 185（22.5%），`#1e1e1e` 底 + 白 22% 内描边 + 白 14% 外描边；
- 字形：`Segoe UI Bold` 的 `N` 取字体路径，垂直渐变 `#ffffff → #98a3b4`，外加 `systemBlue` 20% 细描边；字形占卡面约 56% 宽 / 49% 高；
- 底部光条：212×20 圆角条，水平渐变 白 82% → `#0a84ff` 37%，与 macOS 图标的「底光」语汇一致；
- 五尺寸合计约 13 kB，`manifest.icons` 由 WXT 按文件名自动生成。

明暗解析顺序（唯一来源）：

1. `html[data-theme="light|dark"]` → 用户显式选择，由 `useThemeMode` 写入；
2. 无该属性（`theme = auto`）→ `@media (prefers-color-scheme)` 决定。

焦点态统一 `:focus-visible` + `--noah-focus-ring`（`0 0 0 3px` 蓝色半透明外环，替代 outline，与 macOS 焦点环一致）。

## 4. 五入口交互细则

### 4.1 popup（`src/entrypoints/popup/`）

结构自上而下（版式参照 macOS / Edge 的「个人资料面板」：居中头像卡 + 图标列表行）：

1. **hero（沉入层卡片，`--noah-surface-sunken`，10px 圆角，16px 内边距，居中）**：64px 圆形应用图标（`icon-128.png` 裁圆 + 5px `--noah-surface` 圆环 + 0.5px 描边）→ 品牌名 `Noah`（17px/600）→ `#greeting` 问候（13px，secondary，最多两行）→ `.popup__links` 一行：`更多设置`（`.popup__link`，`browser.runtime.openOptionsPage()`）· `Noah 市场`（`.popup__market`，`browser.tabs.create` 打开 `market.html`），两者同为 13px 系统蓝、中间 6px 间距的 `.popup__links-dot` 分隔，hover 一起下划线。
2. **card（`--noah-surface`，10px 圆角，16px 左右内边距）**：两行 18px 线性图标 + 13px 标签 + 右侧控件 —— `启用 Noah` 行（`ToggleSwitch`）与 `主题` 行（三段 `ThemeSegmented`）；行高 40px、行间 1px `separatorColor`。
3. **footer**：`UndoBar`（`#status` 11px secondary + `#undo` 22px push button）。

参考图里的「主按钮 + Or + 双次按钮」是登录场景的 CTA，Noah popup 没有等价动作（主操作是开关与主题），因此只保留一处蓝色强调：`更多设置 · Noah 市场` 两条文字链；开关与分段仍是系统控件语义。

交互规则：

- 任何控件改动 → 立即发 `settings/patch` → 成功后状态文案「已保存」并出现「撤销」；失败显示「保存失败：<原因>」并回读真实值。
- 无「保存」按钮、无 modal、无 loading 骨架；首屏先渲染默认值，数据回来后覆盖。
- 宽度固定 320px，高度随内容自适应。

### 4.2 options（`src/entrypoints/options/`）

单列 640px 居中。头部是 `.options__hero`（沉入层 `--noah-surface-sunken` + 0.5px 描边，10px 圆角）：48px 圆角应用图标（`--noah-radius-card`）+ 竖排「Noah 设置（22px/700）」与副标题（13px，secondary）+ 右侧 `.options__button`「Noah 市场」（开 `market.html`）。下方四张 10px 圆角分组卡片，卡内水平内边距 12px，每行左侧一枚 18px 线性图标（1.4 描边、`--noah-text-dim`，经 `SettingRow` 的 `icon` 插槽注入）：

| 分组 | 字段 | 控件 | 说明 |
| --- | --- | --- | --- |
| 通用 | 启用 Noah | 开关 | 关闭后界面操作与右键菜单不再生效 |
| | 主题 | 三段分段 | 跟随系统 / 浅色 / 深色 |
| 个性化 | 显示问候 | 开关 | 关闭后 popup hero 显示「问候已关闭」 |
| | 称呼 | 文本输入（≤32 字） | `change`（失焦/回车）才落库，避免逐字写盘；空值回落 `Noah` |
| 撤销窗口 | 可撤销时长 | 三个 radio（3/5/10 秒） | 改动后立即生效（下一次改动按新时长计时） |
| 关于 | 版本 / 权限 | 只读 | 版本取 `browser.runtime.getManifest().version`；权限说明与 `wxt.config.ts` 同步 |

底部同样有 `UndoBar`。整页以**独立标签页**打开（`<meta name="manifest.open_in_tab" content="true">`，WXT 从 entrypoint HTML 的 meta 生成 `options_ui`；在 `wxt.config.ts` 里写 `options_ui` 会被 entrypoint 生成逻辑覆盖，勿用）。

### 4.3 右键菜单（`src/runtime/context-menu.ts`）

| id | 类型 | 标题 | 动作 |
| --- | --- | --- | --- |
| `noah:toggle` | checkbox | 启用 Noah | 取反 `enabled` |
| `noah:theme` | 父项 | 主题 | — |
| `noah:theme:auto` | radio | 跟随系统 | `theme = auto` |
| `noah:theme:light` | radio | 浅色 | `theme = light` |
| `noah:theme:dark` | radio | 深色 | `theme = dark` |
| `noah:separator` | separator | — | — |
| `noah:options` | normal | 打开设置 | `openOptionsPage()` |
| `noah:market` | normal | 打开插件市场 | `browser.tabs.create` 打开 `market.html` |

约束：

- `contexts: ['action', 'page']`；需要 manifest 权限 `contextMenus`。
- MV3 service worker 随时可能重启，安装逻辑为 `removeAll()` + 逐条 `create()`（单条失败只 warn），因此天然幂等。
- 勾选态同步：`settingsItem.watch()` 触发重建——popup/options 改了设置，菜单跟着变。
- 菜单改动**不提供撤销**（没有可点 toast 的界面），直接落库。

### 4.4 market（`src/entrypoints/market/`，`market.html`）

整页橱窗，版式对齐 Edge 扩展市场首页（1440 宽参考，内容区 `max-width: 1080px` 居中，左右 24px 内边距；窄于 900px 隐藏导航、入口卡与网格降列）：

1. **顶栏（sticky，56px 高，`--noah-bg` + 0.5px 分隔线）**：左「24px 应用图标 + `Noah 市场`（17px/600）」；导航三项 `发现 / 扩展 / 主题`（13px，当前项 `.market__tab--active` 提亮 + 2px 系统蓝下划线 + `aria-current`，三项都可点）；右侧 30px 搜索框（0.5px 描边、5px 圆角、放大镜 12px）、26px 圆形头像（`accent-soft` 底 + 单字母）、26px `⋯`。
2. **轮播 hero**：横向 `scroll-snap` 轨道，卡片 `flex-basis: 88%`、最小高 232px、10px 圆角、彩色渐变底，卡内左侧 22px/600 标题 + 13px 副标题（限宽 60%）+ 白色「查看详情」胶囊，右侧 150px 半透明首字母大字；轨道两侧 30px 圆形箭头（0.5px 描边 + 控件阴影，压在露出卡的边缘），下方居中 5 个 6px 圆点（选中放大 1.2 倍）。
3. **三张入口卡（`repeat(3, 1fr)`，16px 间距）**：38px 圆角渐变图标块（emoji `🔥 / 🎨 / 🚀`）+ 13px/600 标题 + 11px secondary 副标题。
4. **两组卡片网格（`repeat(4, 1fr)`，16px 间距）**：分组标题 17px/600 + 11px 灰色 `›`；每张卡 = 116px 渐变封面（居中 34px 首字母）+ 白/深底信息区（13px/600 名称、11px secondary「作者 · 用户数」）。

数据与交互约束：

- 卡片与轮播全部是**本地静态数据**（`App.vue` 里的 `SLIDES / FEATURED / THEMES`），不发网络请求；文案（含用户数模板 `{count}`）走 `copy.market.*`，产品名/作者名属数据本身不翻译。
- 页面只读设置（跟随 `theme`），不提供任何设置控件，也没有撤销链路。
- 导航与搜索**都已生效**：`activeTab` 为 `discover | extensions | themes`，`discover` 显示两组、另两项只显示对应组；`query` 对卡片名称与作者做不区分大小写包含匹配，与导航叠加；两者叠加后为空显示 `.market__empty`（`copy.market.empty`），清空搜索即恢复。分组容器带 `data-section` 供断言。
- `⋯` 与头像仍是版式占位；圆点/箭头控制轮播，`scroll` 事件反向同步圆点（手动横滚不会与实际画面脱节）。

### 4.5 newtab（`src/entrypoints/newtab/`，`newtab.html`）

版式取 MacDock（Windows 原生桌面套件）的视觉语汇，**只移植网页能做到的三件套：菜单栏 + 聚焦搜索 + Dock**；其灵动岛通知接管、Stage Manager、桌面小组件属原生窗口能力，不移植（见 §11）。

1. **菜单栏（顶层，30px 高，液态玻璃：`--noah-glass` + `backdrop-filter: blur(24px) saturate(180%)` + 0.5px 底分隔线）**：左侧 18px 应用图标 + `Noah`（13px/600）+ 两个文字菜单项「Noah 市场」（`browser.tabs.create` 开 `market.html`）与「设置」（`openOptionsPage()`），右侧 `.newtab__clock` 日期 + 24 小时制时间（`--noah-font-caption`，等宽数字），每秒刷新。
2. **聚焦搜索（居中，`.newtab__spotlight`）**：灵动岛胶囊（`min(520px, 72vw)` × 46px、`--noah-radius-pill`、玻璃底 + 内侧高光），放大镜 18px + 输入框（15px）+ `kbd /` 提示；`:focus-within` 换成 `--noah-glass-hover` 并叠 `--noah-focus-ring`。输入即过滤 Dock（标题 / 主机名 / URL 不区分大小写包含匹配），**回车打开首个匹配项**，无匹配只显示 `.newtab__hint` 提示（不跳搜索页，避免任何外网请求）；`/` 聚焦、`Esc` 清空。
3. **Dock（底部，`.newtab__dock`）**：`--noah-glass-hover` 玻璃底 + `blur(30px)`，22px 圆角，向上 8px / 左右 12px 内边距；图标基准 52px（窄屏 ≤720px 降 40px），圆角 14px，卡面是主机名色相的双段渐变（内容色，见 §3 说明）+ 白字首字母，字母与图标同比例缩放。
   - **鱼眼放大**：鼠标进入某一格时，该项按 `fisheyeScaleDock` 放大到 1.9 倍，左右相邻按高斯衰减（σ≈1.6 格），缩放通过**真实宽高**（不是 `transform`）实现，所以邻居会被推开，排布与 MacDock 一致；未悬停时全部 1 倍；`transition` 120ms，`prefers-reduced-motion` 关闭动画。
   - **悬停标题**：图标上方 `.newtab__dock-label` 小胶囊（11px、`--noah-surface`、限宽 180px 省略），仅 `:hover` / `:focus-visible` 显示。
   - **打开行为**：普通点击在当前标签打开书签（与浏览器自带新标签页一致），⌘/Ctrl/Shift 点击与鼠标中键开新标签；键盘 Tab 可逐格聚焦，`Enter` 打开。
   - **数据**：读 `browser.bookmarks.getTree()`，深度优先摊平（书签栏在前），只保留 `http(s)://` 与 `file://`（`javascript:` / `data:` 不进 Dock），同一 URL 去重（忽略尾斜杠），上限 12 项；`onCreated/onRemoved/onChanged/onMoved` 后自动重读，权限缺失或接口失败时回落空态而不是白屏。
4. **空态**：无书签时 Dock 位置显示 `.newtab__empty-title`（`copy.newtab.empty`），搜索区下方显示 `.newtab__hint`（`copy.newtab.emptyHint`）；有搜索词且无匹配时同一位置换成 `.newtab__hint` 的 `copy.newtab.noMatch` 文案。
5. **配色**：只读 `settings.theme`（`useThemeMode`），不提供设置控件；背景由 `--noah-accent-soft` / `--noah-glass-hover` / `--noah-fill` 叠出壁纸纵深，让上下玻璃有可模糊的层次。

权限与 manifest：`permissions` 增加 `bookmarks`（只读，不写书签）；`chrome_url_overrides.newtab = 'newtab.html'` 接管默认新标签页（只想按 URL 打开时删掉该项）。

## 5. 撤销状态机

```
            patch()                成功
  idle ───────────────► saving ───────────► saved ──(undoSeconds 到)──► idle
   ▲                     │                  │
   │                     │失败              │undo()
   │                     ▼                  ▼
   └──────────────── failed（回读真实值）  undone ──(1.5s)──► idle
```

规则：

1. `patch` 成功才生成反向 patch：`buildUndoPatch(previous, patch)` 只取「patch 里出现且是合法设置键」的旧值（纯函数，`src/core/settings.ts`）。
2. 窗口长度取**服务端返回的最新** `undoSeconds`；改时长本身也走同一流程，下一次改动立即按新时长计时。
3. 任何新改动都会重置窗口并覆盖反向 patch（只保留最后一次改动可撤销）。
4. 撤销执行后清空反向 patch（不产生"撤销的撤销"），状态显示「已撤销」1.5 秒。
5. 失败（消息异常/结构非法）→ 回读一次真实设置，界面以库为准。
6. 页面卸载时清理计时器。

## 6. 数据模型

`src/core/settings.ts`：

| 字段 | 类型 | 默认 | 归一规则 |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | 非布尔 → 默认 |
| `theme` | `auto｜light｜dark` | `auto` | 不在白名单 → `auto` |
| `greetingEnabled` | boolean | `true` | 非布尔 → 默认 |
| `greetingName` | string（≤32） | `Noah` | 去首尾空白；空串或超长 → `Noah` |
| `undoSeconds` | `3｜5｜10` | `5` | 不在集合 → `5` |

存储（`src/runtime/storage.ts`）：

- 键：`local:noahSettings`（`storage.defineItem` 去掉前缀后落盘名 `noahSettings`），`fallback: DEFAULT_SETTINGS`。
- 迁移：`noah:settings` → `local:noahSettings`，仅在"新键未写入"（`getItem` 返回 `null`）时回填，随后始终删除旧键；返回 `migrated｜noop`，background 启动时执行并留痕。
- 读写都过 `normalizeSettings`：存储不决定语义。

协议（`src/core/protocol.ts`）：`ping`、`settings/get`、`settings/patch` 三型不变；`settings/patch` 返回**归一后的完整 Settings**，供界面直接覆盖本地状态。

## 7. 稳定 id 契约

真机脚本（`scripts/verify-extension.mjs`）与未来的 E2E 都依赖这些选择器，改动需同步脚本与本文。

| 选择器 | 页面 | 元素 | 断言用途 |
| --- | --- | --- | --- |
| `.popup__brand` | popup | 品牌字 `Noah` | 界面已渲染 |
| `.popup__label` | popup | 两行设置的标签（顺序固定：启用 → 主题） | 文案取自当前 locale（与 `popupToggle` / `popupTheme` 比对） |
| `.popup__link` | popup | 「更多设置」入口（现位于头部卡内） | 文案取自当前 locale（与 `popupMore` 比对） |
| `.popup__market` / `.popup__links-dot` | popup | 「Noah 市场」入口 / 两条链接之间的 `·` 分隔 | 市场入口文案 = `marketName`；入口行存在 |
| `#greeting` | popup | 问候文本 | 文案随设置变化、不被其他 patch 清空 |
| `#enabled` | popup / options | `input[type=checkbox]`（`ToggleSwitch` 透传 id 到内部 input） | 读 `.checked`、`click()` 切换 |
| `#theme` | popup / options | 分段容器，`data-value` = 当前值 | 读 `dataset.value`；子按钮 `[data-mode="auto|light|dark"]` 可点 |
| `#status` | popup / options | 状态文本（`role=status`） | 成功时以「已保存」开头；失败以「保存失败」开头 |
| `#undo` | popup / options | 撤销按钮（仅窗口内存在） | 存在性 + `click()` |
| `#greeting-name` | options | 称呼输入框 | 可读写 |
| `#greeting-enabled` | options | 显示问候开关 | 可切换 |
| `#undo-seconds` | options | 时长 radio 容器，内部 `input[value="3|5|10"]` | 读选中值、点击切换 |
| `#version` | options | 版本文本 | 非空且等于 `package.json` 版本 |
| `#open-market` | options | 「打开插件市场」按钮 | 可点，开新标签加载 `market.html` |
| `.options__hero` / `.options__hero .options__button` / `.setting-row__icon svg` | options | 沉入层头部 / 头部「Noah 市场」按钮 / 每行 18px 图标（8 个） | hero 存在 + 按钮文案 = `marketName` + 图标数 8 |
| `.market__brand-name` | market | 品牌字（`Noah 市场` / `Noah Market`） | 页面已渲染 + 文案取自当前 locale（与 `marketName` 比对） |
| `.market__tab` | market | 导航三项（顺序：发现 → 扩展 → 主题），当前项带 `.market__tab--active` | 文案取自当前 locale + 点击后分组切换 |
| `.market__search-input` | market | 搜索框（`v-model`） | 读 `placeholder`（`marketSearchPlaceholder`）+ 输入后过滤生效 |
| `.market__empty` | market | 无结果提示（仅筛选为空时存在） | 文案 = `marketEmpty`，清空搜索后消失 |
| `.hero-card__title` / `.hero-card__cta` | market | 轮播卡标题（5 个）/ 「查看详情」按钮 | 数量与文案断言 |
| `.market__dot` | market | 圆点指示器（5 个），选中项带 `.market__dot--active` | 数量 + 首屏选中索引 0 |
| `.shortcut__title` | market | 入口卡标题（3 个） | 数量断言 |
| `.market__section-title` / `.market__grid` / `.market__section[data-section]` | market | 分组标题（2 个）/ 卡片网格容器 / 分组容器（`extensions` 或 `themes`） | 分组文案 + 每组卡片数（4,4）+ 导航切换后的分组 id |
| `.ext-card__name` / `.ext-card__sub` | market | 卡片名称（8 个）/ 「作者 · 用户数」副行 | 数量 + 用户数模板取自文案表 |
| `html[data-noah-ready="1"]` | popup / options / market / newtab | 首屏数据就绪标记 | 脚本轮询，避免与默认值比较造成假失败 |
| `.newtab__brand` / `.newtab__menu-item` | newtab | 品牌字 `Noah` / 两个菜单项（顺序：`Noah 市场`、`设置`） | 渲染完成 + 菜单项文案取自当前 locale |
| `.newtab__clock-time` / `.newtab__clock-date` | newtab | 24 小时制时间（`HH:mm`）/ 日期（`12月31日周四`、`Thu, Dec 31`） | 时间匹配 `^\d{2}:\d{2}$`，日期非空 |
| `#newtab-search` | newtab | 聚焦搜索输入框 | 读 `placeholder`（`newtabSearchPlaceholder`）+ 输入后过滤 Dock |
| `.newtab__dock-item` / `.newtab__dock-tile` | newtab | Dock 图标按钮 / 卡面字 | 数量断言；无书签时为 0 |
| `.newtab__empty-title` | newtab | 无书签空态标题（`copy.newtab.empty`） | 与 Dock 数量互斥 |
| `.newtab__hint` | newtab | 搜索区提示（空态提示或无匹配） | 文案 = `newtabEmptyHint` / `newtabNoMatch` |

主题读取口径变化（相对旧版）：旧脚本读 `#theme` 的 `<select>.value`；现在读 `#theme.dataset.value`，改动用点击 `[data-mode]`，**不再派发 `change` 事件**。

## 8. 文案策略

- 文案唯一来源是词条表 `public/_locales/<locale>/messages.json`（当前 `zh_CN` 与 `en`，各 75 条，键集合与占位符必须一致）。
- 代码侧只经 `src/utils/copy.ts`：`t(key)` 调 `browser.i18n.getMessage`，取不到（单测 fakeBrowser、非扩展上下文、词条缺失）回落内置中文，因此模板与组件不感知语言。
- 占位符用 `{name}` / `{seconds}` / `{count}` 字面量，由调用方 `replace` 填充；不用 Chrome 的 `$name$` + `placeholders`，避免同一词条在 core 纯函数里二次翻译。
- `buildGreeting(name, templates)` 仍是纯函数：模板由调用方注入（`copy.greeting.*`），core 不碰 i18n。
- 右键菜单标题同样走 `copy.menu.*` / `copy.popup.*`（`src/runtime/context-menu.ts` 的 `MENU_TITLES` 由词条组装），菜单结构、`id` 与 `data-mode` 不随语言变化。
- manifest 的 `name` / `description` 走 `__MSG_extName__` / `__MSG_extDescription__`，`default_locale: 'zh_CN'`。
- 验证脚本不硬编码任何界面文案：按 `chrome.i18n.getUILanguage()` 选词条表，再用同一份 `messages.json` 里的期望值断言。

## 9. 落点清单

| 文件 | 职责 |
| --- | --- |
| `src/core/settings.ts` | 五字段模型、`normalizeSettings`、`applySettingsPatch`、`buildUndoPatch`、`isDefaultSettings` |
| `src/core/greeting.ts` | `buildGreeting(name, templates)` 纯函数 |
| `src/core/newtab.ts` | 书签摊平（`flattenBookmarks`）、鱼眼缩放（`fisheyeScaleDock` / `dockScales`）、筛选（`filterDockItems`）、时钟（`formatClock`）、图标首字母与色相（`tileInitial` / `tileHue`） |
| `src/runtime/bookmarks.ts` | `readDockItems`（容错读书签树）、`watchBookmarks`（增删改移动订阅） |
| `src/runtime/storage.ts` | `settingsItem`、`createSettingsRepository`、`migrateLegacySettings` |
| `src/runtime/context-menu.ts` | 菜单树纯函数、安装、点击处理 |
| `src/composables/useSettings.ts` | 即改即存 + 撤销状态机、状态文案 |
| `src/composables/useDock.ts` | 书签读取 + 搜索筛选 + 打开行为（当前标签 / 新标签） |
| `src/composables/useThemeMode.ts` | `theme` → `html[data-theme]` |
| `src/components/ToggleSwitch.vue` | 开关（id 透传到内部 input） |
| `src/components/ThemeSegmented.vue` | 三段主题控件（容器 `data-value`、子项 `data-mode`） |
| `src/components/UndoBar.vue` | `#status` + `#undo` |
| `src/components/SettingRow.vue` | options 行布局（可选 `icon` 插槽，`deep(svg)` 统一 18px / 1.4 描边） |
| `src/assets/tokens.css` | 明暗两套令牌 |
| `src/utils/copy.ts` | i18n 查表（`t(key)` + 中文回落），`copy` 为组件/组合式唯一入口 |
| `public/_locales/zh_CN/messages.json` | 默认语言词条（75 条） |
| `public/_locales/en/messages.json` | 英文词条（与中文键集合、占位符一一对应） |
| `src/entrypoints/popup/` | 弹窗页（320px） |
| `src/entrypoints/options/` | 设置整页（640px，独立标签页） |
| `src/entrypoints/market/` | 插件市场整页（`market.html`，1080px 内容区，本地静态数据 + 导航分组 / 搜索筛选 / 空态） |
| `src/entrypoints/newtab/` | 新标签页（`newtab.html`，接管默认新标签：菜单栏 + 聚焦搜索 + 书签 Dock） |
| `src/entrypoints/background.ts` | 启动迁移、菜单安装与监听、协议分发 |

## 10. 验收

| 层 | 命令 | 结果（2026-12-31） |
| --- | --- | --- |
| 静态 | `npm run gate` | 通过（format / lint / vue-tsc / vitest） |
| 单测 | `npm test` | 58 例（settings 17、storage 7、greeting 6、copy 6、protocol 5、env 2、newtab 15） |
| 真机 | `npm run verify:extension`（9333/9337，zh-CN） / `node scripts/verify-extension.mjs --port 9338`（en-US） | 29/29、29/29（Edge 159 / 4402.78） |
| 产物 | `.output/chrome-mv3` | 168 kB（图标 13 kB + 两套 `_locales` 10.2 kB + `market.html` 与 `newtab.html` 及切片 20 kB），`name/description` 为 `__MSG_*`、`default_locale: zh_CN`，`permissions: ['storage','contextMenus','bookmarks']`，含 `options_ui.open_in_tab: true`、`market.html` 与 `chrome_url_overrides.newtab: newtab.html` |

真机 29 项覆盖：双语文案表 key/占位符/译文一致（静态）、新界面结构、popup 文案取自当前 locale、popup 有插件市场入口、初始值与存储一致、ping 通、改主题即存、不清空其他字段、撤销入口出现、撤销回滚、撤销状态文案、改开关即存、开关界面一致、重开回读、无读取失败、options 渲染完整、options 标题取自当前 locale、options 头部 hero 与行图标齐备、popup/options 同源、options 改时长即存、旧键清理、market 页渲染完整（5 卡轮播 + 5 圆点 + 3 入口卡 + 4×2 网格 + 用户数模板）、market 文案取自当前 locale、market 导航切换分组生效、market 搜索过滤与空态、newtab 页渲染完整（品牌 + `HH:mm` 时钟 + 搜索占位符 + 菜单项）、newtab Dock 与空态互斥、newtab 搜索无匹配提示、存储复原。

新标签页目视核对（2026-12-31，1440×900，独立验证 profile 塞入 8 条书签）：暗色下菜单栏与 Dock 的玻璃底可辨、悬停第 4 格放大到 1.9 倍且左右邻居被推开、Dock 容器不被内容顶出边界；亮色下同样成立；搜索「git」只剩 GitHub 一格。书签为 0 时 Dock 位置显示空态文案而不是空白。

语言切换的实际口径（2026-12-31 实测）：同一份产物在 `zh-CN` 与 `en-US` 两个 Edge 实例下，界面文案由「启用 Noah / 主题 / 更多设置 · Noah 市场 / 已保存 / 已撤销 / 你好，Noah / Noah 设置 / 发现 / 精选扩展 / 查看详情 / 没有匹配的扩展或主题 / 搜索书签，回车打开 / 还没有可用的书签 / 没有匹配的书签 / 设置」变为「Enable Noah / Theme / More settings · Noah Market / Saved / Undone / Hello, Noah / Noah Settings / Discover / Featured extensions / See more / No matching extensions or themes / Search bookmarks, press Enter / No bookmarks yet / No matching bookmarks / Settings」，新标签页时钟随语言变为 `12月31日周四` / `Thu, Dec 31`，而 29 项断言全部通过、`#theme` 的 `data-value`（`auto`/`light`/`dark`）与所有稳定 id 不变。

真机脚本侧配套（2026-12-31 实测踩到并修掉）：装了 `chrome_url_overrides.newtab` 之后，`Target.createTarget` 打开 `market.html` / `options.html` / `newtab.html` 时可能先落到 `newtab.html` 再导航到目标，只等 `data-noah-ready` 会读到「已就绪但错页」（表现为 `brand=null`、`dots=0`）。`openPage` 改为同时校验 `location.pathname`，超时再补一次 `Page.navigate` 兜底。

## 11. 未做与后续

| 项 | 说明 | 归属 |
| --- | --- | --- |
| 更多语言 | 当前只有 `zh_CN` / `en`；新增语言只需加 `public/_locales/<locale>/messages.json`（键集合一致）+ 真机跑一轮该语言 | 按需 |
| 市场页真实数据 | 当前是本地静态橱窗（无网络请求约束）；接真实市场清单时只换 `App.vue` 的数据源，版式、`data-section` 与稳定选择器不变 | 市场业务切片 |
| 市场页头像 / `⋯` | 仍是版式占位（导航与搜索已生效）；接账号或菜单后再补行为 | 市场业务切片 |
| `action.default_title` | 仍是 WXT 由 entrypoint 生成的 `Noah`，未接 `__MSG_*`（品牌名两语同形，暂不影响） | 观察项 |
| 主题 system 监听 | `auto` 已能跟随 `prefers-color-scheme`，但扩展内不监听变化事件（浏览器渲染时自然更新） | 观察项 |
| 快捷键 | 未加 `commands`，避免新增权限与冲突 | 业务切片定后在 N-19 |
| 右键菜单真机断言 | CDP 无法列菜单项，当前靠 background 启动无异常 + 人工目视 | R2 真机目视 |
| 动画令牌 | 未引入过渡曲线/时长令牌；仅开关、分段与 Dock 有 120–160ms 过渡 | 后续动效任务一并收口 |
| Dock 真实站点图标 | 当前是「主机名色相 + 首字母」的内容色卡面（零权限、零网络）；改用站点图标要么加 `favicon` 权限走 `_favicon` 内置端点，要么走在线 favicon 服务（违反无网络约束），落地前先定权限口径 | 新标签页后续切片 |
| MacDock 原生能力 | 灵动岛通知接管、Stage Manager 台前调度、控制中心、桌面小组件（时钟/天气/CPU/便签等）、VSync Genie 最小化、60–240Hz 动画，均为原生窗口能力，扩展页无法等价实现 | 不移植（只在视觉语汇上对齐） |
| newtab 排序与分组 | Dock 目前固定「书签树深度优先 + 上限 12」，不支持手动排序、拖拽、置顶常用站点 | 业务切片定后 |
| newtab 搜索范围 | 只搜书签，不搜历史、不搜标签页（各自需要 `history` / `tabs` 权限），也不做实时计算器 | 业务切片定后 |
