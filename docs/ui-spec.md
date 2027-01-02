# Noah 界面与交互规格（UI Spec）

> 状态：v3.3，2027-01-02 取消标签休眠、改标签守护（M7-7，见 §24）：`tabs.discard` 全部删除，普通标签全量 `autoDiscardable=false`（阻止浏览器自动回收），设置中心新增「专注剩余」只读摘要（标签总数 + 闲置候选数，**不显示每标签内存、不提供关闭按钮**）；`alarms` / `notifications` 两格权限随之摘除，权限面回到四格（`storage` / `contextMenus` / `bookmarks` / `tabs` + inject 门的 `scripting`）；包体 335.29 / 334.84 kB（上限 340），zip 119.83 / 119.68（上限 124），真机 97 / 单测 295。
> 适用版本：`0.1.3`；主方案见 `docs/project-plan.md`，分层事实见 `docs/architecture.md`。
> 本文是「界面长什么样、点下去发生什么、脚本怎么断言」的唯一口径，改界面先改这里。

## 1. 范围与已定决策

| 决策点 | 结论 | 理由 |
| --- | --- | --- |
| 界面范围 | popup + options 整页 + 插件市场整页 + 新标签页（接管默认新标签）+ 右键菜单 | popup 只放高频两项；设置项增长后必须另有整页承接；插件市场是独立橱窗（首页版式），从设置页「关于」开新标签打开；新标签页用 `chrome_url_overrides.newtab` 接管，做成 MacDock 式桌面（菜单栏 / 聚焦 / 启动台 / 小组件 / 程序坞），书签即"应用" |
| 新标签页版式 | 对齐 `wanghcongcong-lulu/MacDock`（C++ 原生 macOS 桌面套件）的视觉语汇 | 菜单栏 28 DIP / 玻璃 0.16 / 模糊 24；程序坞图标 48、间距 8、内边距 12×7、圆角 18、玻璃 0.22、模糊 30、悬停 1.65；小组件 280 宽、玻璃 0.36、圆角 14；启动台 1080×684、玻璃 0.22、模糊 15、圆角 14 |
| 视觉风格 | macOS 系统设计语言（系统语义色 + 22px 控件 + Apple 图标网格） | 与浏览器宿主环境（macOS / Windows 的 Edge、Safari 扩展弹窗）观感一致；取 `labelColor` / `separatorColor` / `systemBlue` / `systemRed` 等系统语义色，控件高度 22px、圆角 5/10、正文 13px / 辅助 11px |
| 保存交互 | 即改即存 + 可撤销 | 无「保存」按钮，降低一次多余点击；撤销窗口兜住误触 |
| 文案 | i18n 双语（`zh_CN` 默认 + `en`），词条在 `public/_locales/<locale>/messages.json`，代码经 `src/utils/copy.ts` 的 `t(key)` 查表 | 语言跟随浏览器 UI 语言；模板与组件只认 `copy`，新增语言只加词条不改代码；`default_locale: 'zh_CN'` 保证缺词条时回落中文 |
| 主题实现 | `html[data-theme]` + `prefers-color-scheme` | 不引入 CSS 框架；`auto` 交给系统媒体查询，两套令牌只写一次 |

明确不做（本轮）：content script、sidepanel、快捷键、通知、任何网络请求（插件市场页与书签数据都是本地来源）。新标签页只做「网页能做到的桌面比喻」——原生窗口管理（Stage Manager / 热区 / 最小化沙漏动效）、灵动岛（MacDock 4.3.1 已下线）、音乐与天气小组件（无网络）、启动台拖拽排序都不做，壁纸用纯 CSS 渐变与 `clip-path` 绘制、不加载图片。

## 2. 信息架构

| 入口 | 心智定位 | 内容 | 打开方式 |
| --- | --- | --- | --- |
| popup | 一眼看清状态、两步改最常用项 | 居中徽标 + 品牌 + 问候 + 「更多设置 · Noah 市场」双入口（头部卡）、启用开关与主题分段（图标行）、撤销条 | 点击工具栏图标 |
| options | 完整设置 | 两栏设置中心：跨栏 hero（图标 + 标题 + 副标题 + 「Noah 市场」按钮）+ 左栏搜索与竖向导航（项目四分区 + 已安装插件）+ 右面板（居中标题 + 关闭 × + 分组小标签 + 白底圆角卡片），每行 18px 线性图标 + 22px 方块图标 | popup「更多设置」、右键菜单「打开设置」、扩展详情页 |
| market | 插件橱窗 | 顶栏导航（可切分组）+ 搜索（实时过滤）、轮播 hero、三张入口卡、精选扩展 / 精选主题两组卡片网格、无结果空态 | popup「Noah 市场」、options hero 按钮与「关于 › 打开插件市场」、右键菜单「打开插件市场」（均 `browser.tabs.create` 打开 `market.html`） |
| newtab | 打开新标签就"进桌面" | 山湖壁纸 + 菜单栏（品牌 / 聚焦 / 启动台 / 市场 / 设置 / 状态图标 / 日期时间）、右上两枚小组件（时钟表盘、专注番茄钟）、底部玻璃程序坞（启动台 → 书签 → 专注宽卡 ‖ 市场 → 设置）、聚焦面板（动作 + 书签搜索）、启动台网格 | 浏览器新建标签、`chrome_url_overrides.newtab` |
| 右键菜单 | 不打开界面也能改 | 启用（勾选）、主题（子菜单单选）、打开设置、打开插件市场 | 工具栏图标右键、页面任意处右键 |

信息不重复：`greetingName`、`undoSeconds` 只在 options 出现；popup 不重复展示。newtab 只读设置（跟随主题），不提供任何设置控件。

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
- **母版可复现**：`scripts/make-icon-master.ps1` 用同一套配方（卡面 / 字形 / 光条三段）在 1024 画布重绘后降采样，`-Size 128` 产出的结果与仓库里的 `public/icon-128.png` 逐像素比对平均差 **1.3/255**（超过 40 的通道只占 0.6%，全在抗锯齿边缘），可视为同源。商店提审用的 300×300 徽标就是这样产出的：`docs/store/brand/icon-300.png`。
- 几何数值以实测为准：字形墨迹占卡面 **44% 宽 / 49% 高**（"约 56% 宽"是含字面留白的旧写法），字形中心在卡面中心上移 44（1024 坐标），光条 212×20、圆角 10、顶边 y=784。

明暗解析顺序（唯一来源）：

1. `html[data-theme="light|dark"]` → 用户显式选择，由 `useThemeMode` 写入；
2. 无该属性（`theme = auto`）→ `@media (prefers-color-scheme)` 决定。

焦点态统一 `:focus-visible` + `--noah-focus-ring`（`0 0 0 3px` 蓝色半透明外环，替代 outline，与 macOS 焦点环一致）。

## 4. 四入口交互细则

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

**两栏设置中心**（M6-0 导航，M6-1 起是完整插件管理面）：整页最大宽度 1000px、高 `100vh`，`244px minmax(0,1fr)` 两列。

跨栏的头部仍是 `.options__hero`（沉入层 `--noah-surface-sunken` + 0.5px 描边，10px 圆角）：48px 圆角应用图标（`--noah-radius-card`）+ 竖排「Noah 设置（22px/700）」与副标题（13px，secondary）+ 右侧 `.options__button`「Noah 市场」（开 `market.html`）。头部留在页顶而不是并进左栏——它是设置页的身份与对外出口，不随选中项变化。

左栏 `SettingsNav`：顶部是带放大镜的搜索框（`data-nav-search`，`::-webkit-search-cancel-button` 隐藏），下方两组竖向导航——「项目」五分区（通用 / 个性化 / 便签 / 撤销窗口 / 关于）与「已安装插件」（收所有 `state !== 'available'` 的插件：**已启用在前、已停用沉底**，组内沿用清单顺序；未安装的不出现，装它仍是市场的事）。每项一枚 22px 圆角方块图标（`SettingsIconChip`，白线描图标或插件首字母，五色渐变按分区/插件 tone 分配）、名称、`role="tab"` + `aria-selected`；插件项右侧一枚 10px 小字，按 `可更新 > 待授权 > 已停用 > 已自定义 N` 只显示最高优先的一条（`data-nav-badge`，`customized` 时另带 `data-nav-customized="N"`）。搜索按**当前语言**匹配分区标题与插件名/插件 id（大小写不敏感），无结果时出空态（`data-nav-empty`）。键盘 `ArrowDown/ArrowUp/Home/End` 在可见项间循环，搜索框 `Escape` 清空。

右面板：顶栏居中标题（`data-panel-title`）+ 右上圆形关闭 ×（`data-panel-close`，`window.close()`），主体 `hub__panel-body` 可滚动，底部 `UndoBar`。项目五分区在右面板是一组「分组小标签 + 白底圆角卡片」，行内左侧 22px 方块图标 + 标题 + 说明，右侧控件；插件则复用同一份 `PluginSettings` 母版（见 §14/§15 的 M5-13）。分区面板用 `v-show`（DOM 恒在），插件面板用 `v-if`（未选中不渲染）。

选中状态全部落在 hash：`#section=<id>` / `#plugin=<pluginId>`，用 `history.replaceState` 写、`hashchange` 读，深链、刷新、前进后退都走同一条路。当前项被搜索过滤掉、或插件被**卸载**（掉回 `available`）后，自动回落到首个可见项；**停用不再移动选中项**——项留在左栏标「已停用」，面板转只读，用户就地能再启用。两种动作都会在面板顶部留一条说明（`data-panel-notice`）：停用是「已停用 X，配置已保留，可随时重新启用」，卸载是「已卸载 X，5 秒内可撤销」并在同一行右侧多一枚 `data-plugin-undo` 撤销按钮（M7-3）。撤销成功后项回左栏、选中回到它、hash 一并写成 `#plugin=<id>`、配置值原样还在（`data-setting-customized` 仍是原来的数）；5 秒窗口一过按钮自行消失——过期在读取侧判（`isTrashRestorable`），不靠后台定时器，MV3 的 worker 会被回收。

项目五分区字段（卡片分组同理，仅列表形态从纵向卡片变为分区切换）：

| 分组 | 字段 | 控件 | 说明 |
| --- | --- | --- | --- |
| 通用 | 启用 Noah | 开关 | 关闭后界面操作与右键菜单不再生效 |
| | 主题 | 三段分段 | 跟随系统 / 浅色 / 深色 |
| 个性化 | 显示问候 | 开关 | 关闭后 popup hero 显示「问候已关闭」 |
| | 称呼 | 文本输入（≤32 字） | `change`（失焦/回车）才落库，避免逐字写盘；空值回落 `Noah` |
| 撤销窗口 | 可撤销时长 | 三个 radio（3/5/10 秒） | 改动后立即生效（下一次改动按新时长计时） |
| 关于 | 版本 / 权限 | 只读 | 版本取 `browser.runtime.getManifest().version`；权限说明与 `wxt.config.ts` 同步 |

**便签分区**（M7-2，`data-panel-section="notes"`）：卡片头一行条数 `data-notes-count`（「共 N 条，上限 20 条」，N 与 20 都从 `notes/list` 与 core 常量派生），下方逐条 `data-note-row` / `data-note-id`：正文 `data-note-text`、元信息 `data-note-meta`（来源插件名 · 月日时分）、右侧一枚「删除」`data-note-remove`；空列表时出 `data-notes-empty`「还没有便签，插件写入后会出现在这里」且「清空全部」`data-notes-clear` 转禁用。删除与清空都在卡片底部出一行 `data-notes-status` 状态 + `data-notes-undo` 撤销按钮（5 秒后自动收起），撤销按原次序整批还原。**刻意不复用 `UndoBar`**：它内部是固定 `#status` id，同页已经有一处（插件撤销条）时两处会撞。

底部同样有 `UndoBar`。整页以**独立标签页**打开（`<meta name="manifest.open_in_tab" content="true">`，WXT 从 entrypoint HTML 的 meta 生成 `options_ui`；在 `wxt.config.ts` 里写 `options_ui` 会被 entrypoint 生成逻辑覆盖，勿用）。窄窗（≤860px）退化为单栏：左栏变顶部横向滚动的导航条，右面板占满宽度。

插件面板（`data-panel-plugin` + `data-plugin-id`）由「信息卡 → API 区块 → 配置卡 → 动作条」四段组成（M6-1）：
- **信息卡**（`data-plugin-info`）：顶部一行插件简介 + 用户数（`data-plugin-summary`，清单原文，不自造摘要）；其后是状态 `data-plugin-state`（绿胶囊「已启用」/ 降浓度的「已停用」）、版本 `data-plugin-version`（落后于清单时另挂强调色胶囊 `data-plugin-update`，行说明写「已装 vX」）、能力 `data-plugin-capabilities`、权限 `data-plugin-permissions`（无 host 声明时写「不需要额外权限」）、以及**仅注入型插件才有**的「页面注入」行 `data-inject-state`（`pending` 橙胶囊「待授权」/ `ready` / `unsupported`；停用中显示「已停用」）。
- **API 区块**：只有声明了 `provides` / `consumes` 才出现（`data-plugin-provides` / `data-plugin-consumes`），每行 API 名 + 说明，服务端点带「服务」小标签；断链项 `data-api-reason` 用虚线并在右侧标「已停用」——它不是错误，是提供方当前不可用。
- **配置卡**（`data-plugin-settings`）：卡头三枚小胶囊——状态 `data-setting-state`（`enabled` / `disabled`）「已自定义 N」`data-setting-customized`、「恢复默认」`data-setting-reset`（无自定义或不可编辑时禁用而非隐藏，位置不跳）；卡体是 `PluginSettings` 母版，停用时整段只读并出 `data-setting-locked` 说明，插件未声明 `settings` 时出空态 `data-setting-empty`。
- **动作条**（`data-plugin-actions`）：顺序「先做事、再破坏、最后外跳」——主按钮 `data-plugin-primary`（文案与 `data-action` 由 `pluginManagementOf()` 定：可更新时是「更新」，否则启用的给「停用」、停用的给「启用」）、更新占主按钮时退成的次要启停按钮（`data-plugin-toggle` 始终指向启停那枚）、注入待授权时的「允许访问网页」`data-plugin-grant`（`permissions.request()` 必须是这次点击的第一条 `await`，否则丢手势）、破坏性的「卸载」`data-plugin-uninstall`、以及外跳「在市场中管理」`data-plugin-market`（开 `market.html?plugin=<id>`）。卸载/启停都走同一条 `plugins/action`，与市场详情同一份实现。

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

整页桌面，版式对齐 MacDock 桌面套件（1512×945 参考；`html[data-noah-ready="1"]` 表示首屏数据就绪）。自上而下四层：

1. **壁纸（`.newtab__wallpaper`，纯 CSS，无图片）**：`sky` 夜空→暖橙地平线→湖绿渐变、`glow` 地平线径向暖光、`peaks--far` 淡蓝紫远山、`peaks--near` 深色近山（带一层暖色山脊光）、`reflection` 湖面倒影（峰尖朝下、`blur(2.6px)`、`opacity .45`）、`lake` 横向水面条纹、`grain` 3px 点阵颗粒。两组山体都用 `clip-path: polygon()` 画峰线、`mask-image` 让山脚雾化淡出。
2. **菜单栏（`.newtab__menubar`，28px 高、玻璃 0.16、`blur(24px)`）**：左 `18px` 圆角品牌标 `N` + 品牌字 + 4 个菜单项（聚焦 / 启动台 / `Noah 市场` / 设置，20px 高、悬停浮一层玻璃）；右放大镜按钮（点开聚焦）+ Wi-Fi / 音量 / 电池 + 「日期 + 24 小时制时间」（`.newtab__clock-date` / `.newtab__clock-time`）。市场与设置直接从菜单栏打开（`browser.tabs.create` / `openOptionsPage`），不经过 popup。
3. **桌面小组件（`.newtab__widgets`，右上，280px 宽，玻璃 0.36、圆角 14）**：时钟卡（64px SVG 表盘，12 刻度、时分秒三针按秒/分偏移 + 26px 时间 + 11px 日期）与专注卡（60px 进度环 `stroke-dasharray` + 22px 倒计时 + 开始/暂停、+1 分钟、重置三按钮）。专注默认 25 分钟、可加到 180 分钟，只在本页内存里走（刷新即重置）。**M5-7 起**在这两枚之后追加**插件小组件**（见下方「插件小组件」）。
4. **程序坞（`.newtab__dock-area` 固定底部 10px 居中）**：玻璃底托（圆角 18、`blur(30px) saturate(180%)`、上浅下深两段白）内按 `启动台 → 书签（首项前一条分隔线）→ 专注宽卡 ‖ 市场 → 设置` 排列；每格图标 48px、间距 8px、内边距 12×7，悬停按高斯鱼眼放大到 1.65 倍（真实改宽高把邻居推开）、`110ms` 后浮出胶囊 tooltip；书签格下方 4px 运行指示点；点击触发 520ms 弹跳。空书签时在程序坞上方显示 `.newtab__empty-title` + `.newtab__dock-hint`。

两个浮层（同一时刻只开一个，`Esc` 关闭，点遮罩关闭）：

- **聚焦（`.newtab__spotlight`）**：居中 620px 玻璃面板、56px 输入行（20px 字号 + `esc` 键帽提示），结果是一条扁平表——4 个动作（市场 / 设置 / 启动台 / 专注）在前、书签在后；↑↓ 环绕移动、`Enter` 执行、输入即筛选，无匹配显示 `.newtab__hint`（`newtabNoMatch`），书签为空显示 `newtabEmptyHint`。快捷键：`⌘/Ctrl + K` 与 `/` 打开。
- **启动台（`.newtab__launchpad`）**：`min(1080px, 92vw) × min(684px, 82vh)` 玻璃面板，7 列网格（窄屏 4 列），图标 56px、圆角 14、下方 11px 名称、最多两行；书签在前、动作在后，右上「关闭」。

数据与交互约束：

- 书签走 `bookmarks` 权限：`readDockItems()` 深度优先摊平、去重（忽略尾斜杠）、上限 12 项，只接受 `http(s)` / `file:`，`bookmarks` 事件增量刷新；图标首字母与底色相由主机名 FNV-1a 推导，同一站点在程序坞与启动台一致。
- 页面不发任何网络请求，也不写任何存储（专注计时只在内存）；`theme` 只读，用来切 `html[data-theme]`，暗色与亮色各有一套壁纸/玻璃参数。
- 打开行为：普通点击在当前标签打开（等同新标签页语义），`⌘/Ctrl/Shift` 点击或鼠标中键开新标签。

#### 插件小组件（M5-7，M7-4 收敛为两种）

清单声明了就渲染，插件本身不执行任何代码——它只回答「哪一枚（`focus` / `note`）+ 叫什么（双语 `title`）」，**内容一律由宿主给**：

| kind | 卡内两行 | 数据来源 |
| --- | --- | --- |
| `focus` | 20px 剩余 + 11px「开始 / 暂停」 | 只读镜像本页专注计时（控制仍在内置专注卡） |
| `note` | 20px「N 条便签」+ 11px 最新一条正文（无便签时写「还没有便签」） | 宿主便签存储 `local:noahNotes`（`notes.append` 的落点，最多 20 条） |

结构与视觉：同一张玻璃卡（`.newtab__widget--plugin`）+ 头部一行 20px 圆角方块 `mark`（五 tone：blue / green / violet / amber / ink，与设置中心左栏图标同源）+ 12px 标题，底部一行 11px 降浓度的插件名（说清「这枚是谁的」）。顺序沿用清单顺序而不是安装时间，装一次不会换位。

更新时机：`plugins/get` 取首屏，之后由原生 `storage.onChanged` 就地重算——安装态键（`noahPlugins` / `local:noahPlugins`）命中即重算小组件列表，便签键命中即重算 note 卡内容，两种情况都不刷新页面。真机断言挂在 `data-plugin-widget`（`<pluginId>:<kind>`）/ `data-plugin-id` / `data-widget-kind` / `data-widget-note-count` / `data-widget-note-latest` 上，卡片总数按「内置 2 + 已启用 widget 数」派生，不写死数字。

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
| `.options__hero` / `.options__hero .options__button` / `.setting-row__icon svg` | options | 跨栏头部 / 头部「Noah 市场」按钮 / 每行 18px 图标（10 个，含「已安装」行；M6-0 后排图标包在 `SettingsIconChip` 里，但计数口径不变） | hero 存在 + 按钮文案 = `marketName` + 图标数 10 |
| `#installed-count` | options | 「关于 → 已安装」右侧按钮，文案 = `已安装插件 {count} 个` | 计数与 `plugins/get` 的同源记录数一致；点击开 `market.html?installed=1` |
| `.settings-nav__item`（`data-nav-id` / `data-nav-kind` / `aria-selected`）、`[data-nav-group]`、`[data-nav-search]`、`[data-nav-empty]`、`[data-nav-badge]`、`[data-nav-customized]` | options | 左栏导航项 / 分组（`project` 或 `plugin`）/ 搜索框 / 空态 / 插件项小字（`update`·`pending`·`disabled`·`customized`）/ 其中「已自定义 N」的计数 | 项数 = 四分区 + 已安装插件（启用在前、停用沉底）；当前项 `aria-selected="true"`；一枚小字只出最高优先的一条；搜索后项集与空态如实变化 |
| `[data-panel-title]` / `[data-panel-close]` / `[data-panel-section]` / `[data-panel-notice]` | options | 面板标题 / 关闭 × / 四个分区面板（`v-show`）/ 停用·卸载后的去向说明 | 标题与当前项同源；可见面板恰好一个；说明只在停用或卸载后出现 |
| `[data-panel-plugin]`（`data-plugin-id`）、`[data-plugin-info]`、`[data-plugin-summary]`、`[data-plugin-state]`、`[data-plugin-version]`、`[data-plugin-update]`、`[data-plugin-capabilities]`、`[data-plugin-permissions]`、`[data-inject-state]`、`[data-plugin-provides]` / `[data-plugin-consumes]` / `[data-api-role]` / `[data-api-reason]`、`[data-plugin-settings]`、`[data-setting-state]`、`[data-setting-customized]`、`[data-setting-reset]`、`[data-setting-locked]`、`[data-setting-empty]` | options | 插件面板 / 信息卡 / 简介 / 状态 / 版本 / 「可更新」胶囊 / 能力 / 权限 / 注入行 / API 区块与断链原因 / 配置卡与卡头胶囊 / 只读说明 / 空态 | 面板 id = 当前插件；版本 = 记录版本；配置行数 = 清单 `settings` 长度；「已自定义」随改值变化；停用时 `data-setting-state="disabled"` 且出现 `data-setting-locked` |
| `[data-plugin-actions]` / `[data-plugin-primary]` / `[data-plugin-toggle]` / `[data-plugin-grant]` / `[data-plugin-uninstall]` / `[data-plugin-market]` | options | 动作条 / 主按钮（`data-action` 取 `update|enable|disable`）/ 启停按钮 / 授权按钮 / 卸载 / 「在市场中管理」 | 主按钮随版本与状态在更新·停用·启用间切换；`data-plugin-toggle` 始终指向启停那枚；授权只在「已启用 + 声明注入 + 未授全」时出现；卸载后项消失并回落 |
| `.market__brand-name` | market | 品牌字（`Noah 市场` / `Noah Market`） | 页面已渲染 + 文案取自当前 locale（与 `marketName` 比对） |
| `.market__tab` | market | 导航三项（顺序：发现 → 扩展 → 主题），当前项带 `.market__tab--active` | 文案取自当前 locale + 点击后分组切换 |
| `.market__search-input` | market | 搜索框（`v-model`） | 读 `placeholder`（`marketSearchPlaceholder`）+ 输入后过滤生效 |
| `.market__empty` | market | 无结果提示（仅筛选为空时存在） | 常规文案 = `marketEmpty`；「只看已安装」且无记录时 = `marketInstalledEmpty`；清空筛选后消失 |
| `.hero-card__title` / `.hero-card__cta` | market | 轮播卡标题（5 个）/ 「查看详情」按钮 | 数量与文案断言 |
| `.market__dot` | market | 圆点指示器（5 个），选中项带 `.market__dot--active` | 数量 + 首屏选中索引 0 |
| `.shortcut__title` | market | 入口卡标题（3 个） | 数量断言 |
| `.market__section-title` / `.market__grid` / `.market__section[data-section]` | market | 分组标题（2 个）/ 卡片网格容器 / 分组容器（`extensions` 或 `themes`） | 分组文案 + 每组卡片数（扩展 8 / 主题 4，发现页 `8,4`）+ 导航切换后的分组 id |
| `.ext-card__name` / `.ext-card__sub` | market | 卡片名称（12 个）/ 「作者 · 用户数」副行 | 数量 + 用户数模板取自文案表 |
| `.ext-card[data-plugin][data-state]` | market | 卡片本体，数据属性给出清单 id 与 `available|enabled|disabled` | 读安装态；卡片 `role=button`，点击/回车/空格开详情 |
| `.market__badge`（停用态追加 `.market__badge--off`） | market | 卡片右上角安装态角标，仅在装过时渲染 | 数量等于已安装数；文案 = `marketBadgeInstalled` / `marketBadgeDisabled` |
| `.market__filter-installed` / `.market__filter-count` | market | 顶栏「只看已安装」胶囊 + 计数徽标，激活态追加 `--on` | 点击后卡片集合只剩已安装项；`--on` 类表示当前是否激活 |
| `.market__detail` / `.market__detail-scrim` / `.market__detail-panel` | market | 详情抽屉（同页固定层）/ 遮罩 / 玻璃面板 | 点卡片后出现；`Esc`、遮罩点击、`.market__detail-close` 三条关闭路径 |
| `.market__detail-name` / `.market__detail-fact dd` | market | 详情标题 / 版本与作者的取值 | 标题 = 被点卡片名；版本形如 `v2.0.1` |
| `.market__detail-capability[data-kind]` / `.market__detail-permission` | market | 能力四行（`theme|command|widget|inject`）/ 权限提示行 | 能力 kind 顺序取自清单；`host:*` 显示为 `marketPermissionHostAll` |
| `.market__detail-action`（带 `data-action`，卸载为 `--ghost`） | market | 详情主按钮 + 卸载按钮 | `data-action` 随状态在 `install|enable|disable` 间切换；点击后角标与按钮同步翻转 |
| `.market__notice` | market | 后台或存储失败时的红色提示条 | 失败原因可见（读文案非空） |
| `.newtab__brand` / `.newtab__menu-item` | newtab | 菜单栏品牌字 / 4 个菜单项（顺序：聚焦 → 启动台 → 市场 → 设置） | 页面已渲染 + 文案取自当前 locale（`newtabSpotlight` / `newtabSettings`） |
| `.newtab__clock-date` / `.newtab__clock-time` | newtab | 菜单栏日期 / 时间 | 时间为 `hh:mm`、日期非空 |
| `.newtab__widget` | newtab | 桌面小组件（2 个：时钟、专注） | 数量断言 |
| `.newtab__dock-item` | newtab | 程序坞格子（固定 4 个 + 至多 12 个书签） | 数量 ≥ 4；与书签数差值为固定项 |
| `.newtab__dock-tile` / `.newtab__dock-dot` | newtab | 图标本体 / 书签运行指示点 | 悬停后读宽高验证鱼眼放大 |
| `.newtab__empty-title` / `.newtab__dock-hint` | newtab | 空书签标题 / 提示 | 只在书签为 0 时出现 |
| `#newtab-search` | newtab | 聚焦面板输入框（**面板打开后才存在**） | 先点菜单项「聚焦」再读 `placeholder`（`newtabSearchPlaceholder`）、再输入关键词断言结果 |
| `.newtab__spotlight-row` | newtab | 聚焦结果行（动作 + 书签） | 数量断言：有匹配 > 0、无匹配 = 0 |
| `.newtab__hint` | newtab | 聚焦面板内的空态/无匹配提示 | 文案 = `newtabNoMatch` |
| `.newtab__launchpad-tile` / `.newtab__launchpad-title` | newtab | 启动台格子 / 面板标题 | 点菜单项「启动台」后断言格子数 ≥ 4 与标题 = `newtabLaunchpad` |
| `html[data-noah-ready="1"]` | popup / options / market / newtab | 首屏数据就绪标记 | 脚本轮询，避免与默认值比较造成假失败 |

主题读取口径变化（相对旧版）：旧脚本读 `#theme` 的 `<select>.value`；现在读 `#theme.dataset.value`，改动用点击 `[data-mode]`，**不再派发 `change` 事件**。

## 8. 文案策略

- 文案唯一来源是词条表 `public/_locales/<locale>/messages.json`（当前 `zh_CN` 与 `en`，各 83 条，键集合与占位符必须一致）。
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
| `src/core/newtab.ts` | 书签摊平与去重、鱼眼放大（峰值 1.65 / σ 1.45）、聚焦筛选、时钟与倒计时、番茄钟时长与推进、图标首字母与色相、`DOCK_METRICS` |
| `src/runtime/bookmarks.ts` | `readDockItems()` 读书签树、`watchBookmarks` 订阅增删改事件 |
| `src/core/greeting.ts` | `buildGreeting(name, templates)` 纯函数 |
| `src/runtime/storage.ts` | `settingsItem`、`createSettingsRepository`、`migrateLegacySettings` |
| `src/runtime/context-menu.ts` | 菜单树纯函数、安装、点击处理 |
| `src/composables/useSettings.ts` | 即改即存 + 撤销状态机、状态文案 |
| `src/composables/useDock.ts` | 书签项状态 + 打开行为（`query` 可选，聚焦面板自己持有搜索词） |
| `src/composables/useThemeMode.ts` | `theme` → `html[data-theme]` |
| `src/components/ToggleSwitch.vue` | 开关（id 透传到内部 input） |
| `src/components/ThemeSegmented.vue` | 三段主题控件（容器 `data-value`、子项 `data-mode`） |
| `src/components/UndoBar.vue` | `#status` + `#undo` |
| `src/components/SettingRow.vue` | options 行布局（可选 `icon` 插槽，`deep(svg)` 统一 18px / 1.4 描边） |
| `src/assets/tokens.css` | 明暗两套令牌 |
| `src/utils/copy.ts` | i18n 查表（`t(key)` + 中文回落），`copy` 为组件/组合式唯一入口 |
| `public/_locales/zh_CN/messages.json` | 默认语言词条（70 条） |
| `public/_locales/en/messages.json` | 英文词条（与中文键集合、占位符一一对应） |
| `src/entrypoints/popup/` | 弹窗页（320px） |
| `src/entrypoints/options/` | 设置整页（640px，独立标签页） |
| `src/entrypoints/market/` | 插件市场整页（`market.html`，1080px 内容区，读 `plugins/get` 真实视图 + 导航分组 / 搜索筛选 / 空态 / 详情抽屉） |
| `src/entrypoints/newtab/` (+ `src/components/newtab/`) | 新标签页整页：`App.vue` 组合 + `style.css` 壁纸与玻璃；`MacMenuBar` / `MacSpotlight` / `MacLaunchpad` / `MacDock` / `MacWidgetClock` / `MacWidgetFocus` 六个组件 |
| `src/runtime/plugin-theme.ts` | 四页入口在 mount 前调 `mountPluginTheme()`：应用启用中的主题 token、监听 `storage.onChanged` 重算 |
| `src/entrypoints/background.ts` | 启动迁移、菜单安装与监听（设置 + 插件安装态双订阅）、协议分发 |

## 10. 验收

| 层 | 命令 | 结果（2026-12-31） |
| --- | --- | --- |
| 静态 | `npm run gate` | 通过（format / lint / vue-tsc / vitest / build / zip / check:artifacts） |
| 产物断言 | `npm run check:artifacts` | 通过：chrome-mv3 与 firefox-mv2 双目标结构、权限六格（`storage` / `contextMenus` / `bookmarks` / `tabs` / `alarms` / `notifications`，inject 门开时再加 `scripting`）、五尺寸图标、双语键集一致、`chrome_url_overrides.newtab: newtab.html` |
| 单测 | `npm test` | 65 例（newtab 22、settings 17、storage 7、copy 6、greeting 6、protocol 5、env 2） |
| 真机 | `npm run verify:extension`（9333，zh-CN） / `node scripts/verify-extension.mjs --port 9335`（en-US） | 31/31、31/31（Edge 159 / 4402.78） |
| 产物 | `.output/chrome-mv3` | 333.86 kB / zip 119.47 kB，`permissions: ['storage','contextMenus','bookmarks','tabs','alarms','notifications','scripting']`，词条 150 条 × 2 |

真机 31 项覆盖：双语文案表 key/占位符/译文一致（静态）、新界面结构、popup 文案取自当前 locale、popup 有插件市场入口、初始值与存储一致、ping 通、改主题即存、不清空其他字段、撤销入口出现、撤销回滚、撤销状态文案、改开关即存、开关界面一致、重开回读、无读取失败、options 渲染完整、options 标题取自当前 locale、options 头部 hero 与行图标齐备、popup/options 同源、options 改时长即存、旧键清理、market 页渲染完整、market 文案取自当前 locale、market 导航切换分组生效、market 搜索过滤与空态、newtab 页渲染完整（菜单栏 4 项 + 时钟 + 4 格固定项 + 2 枚小组件）、newtab 空态只跟书签数量走、newtab 聚焦面板可打开、newtab 搜索无匹配提示、newtab 启动台可打开、存储复原。

语言切换的实际口径（2026-12-31 实测）：同一份产物在 `zh-CN` 与 `en-US` 两个 Edge 实例下，界面文案由「聚焦 / 启动台 / 专注 / 开始 / 暂停 / 重置 / 关闭 / 时钟 / 还没有可用的书签 / 搜索书签，回车打开 / 没有匹配的书签」变为「Spotlight / Launchpad / Focus / Start / Pause / Reset / Close / Clock / No bookmarks yet / Search bookmarks, press Enter / No matching bookmarks」，而 31 项断言全部通过。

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
| 新标签页原生桌面能力 | 窗口管理（Stage Manager / 热区 / 沙漏最小化动效）、灵动岛、音乐与天气小组件、启动台拖拽排序都超出网页能力边界（且 MacDock 4.3.1 已下线灵动岛） | 不做（能力边界） |
| 新标签页开机自启 / 壁纸自定义 | 无网络与无存储写入约束下不做；壁纸为纯 CSS 绘制 | 观察项 |
| 动画令牌 | 未引入过渡曲线/时长令牌；仅开关与分段有 120ms 过渡 | 后续动效任务一并收口 |

## 12. MacDock 玻璃层全局化（v1.8）

新标签页定稿后，把它的「山湖壁纸 + 液态玻璃」下沉成一份共享样式 `src/assets/macdock.css`，四个入口（`newtab` / `popup` / `options` / `market`）都在 `main.ts` 里 `import '@/assets/macdock.css'`，于是四页共用同一张底片与同一套材质。

**栈序固定**：`tokens.css`（语义色与控件尺寸）→ `macdock.css`（玻璃与壁纸）→ 各入口 `style.css`（版式）。变量在 `:root` 定义，`macdock.css` 只覆盖材质相关的那几个，入口样式不需要知道玻璃怎么画。

| 层 | 内容 | 口径 |
| --- | --- | --- |
| `--md-*` 令牌 | 玻璃浓度 `.16/.22/.36`、模糊 `.15/24/30`px、两段白 `--md-fill-top/bottom`、壁纸文字 `--md-ink[-dim/-muted]`、描边 `--md-line[-soft]`、`--md-thin-veil`、`--md-radius 14`、`--md-shadow[-sm]`、`--md-inner-light`、`--md-ease` | 数值对齐 `MacDock/src/app/Config.h` 的 `DockConfig` 与菜单栏 / 小组件 / 启动台默认值；暗色 / 亮色 / `prefers-color-scheme` 各一套 |
| `.md-wall` | `sky / glow / peaks--far / peaks--near / reflection / lake / grain` 七层 span，纯 CSS 渐变 + `clip-path` + `mask`，零图片请求 | 山体两层、左右 12% 渐隐、山脚 `.md-wall__lake::before` 雾带，地平线暖光集中在 48%~53%；亮色是同一构图的「清晨」配色 |
| `.md-glass` | 两段白玻璃 + `backdrop-filter: blur() saturate(180%) brightness(1.04)` + `inset 0 1px 0` 内高光 | `.md-glass--thin` 用于底栏（多一层 `--md-thin-veil` 暗衬，避免透出暖光发橙）；`.md-glass--widget` 给桌面小组件 |
| `.md-control` | 薄玻璃按钮 / 输入框 | 玻璃卡内的系统控件只换材质，尺寸与 `--noah-control-h 22px` 不变 |
| 玻璃上下文控件调色 | 在 `.md-glass*` 上覆盖 `--noah-fill` / `--noah-line` / `--noah-button-bg*` / `--noah-seg-active-bg` / `--noah-accent` / `--segmented-active-ink` | 选中段变白后文字自动转深色；深色玻璃上的链接提到 `#6fb8ff`（亮色 `#007aff`） |
| `.md-rise` | 入场 `md-rise 320ms var(--md-ease)` | `prefers-reduced-motion` 下整体停用 |

各页落点：

- **newtab**：`newtab/style.css` 里原来的 `.newtab__wallpaper*` 七层样式已删除，模板改用 `.md-wall` 的七层 span，四页壁纸因此完全一致；菜单栏新增 `.newtab__island`（黑色胶囊，`聚焦 · 25:00`，运行中绿点脉动，点击开聚焦），由 `MacMenuBar` 的 `focus` / `focusRunning` 两个可选 prop 驱动，缺省不渲染。
- **popup**：徽标 64px → 56px、`gap` 10 → 8、hero padding 15/12，`body` 高度交回内容并隐藏滚动条（`scrollbar-width: none`），玻璃卡由 `.md-glass` / `.md-glass--thin` 提供。
- **options**：单列 640 宽不变，hero 与四张分组卡换 `.md-glass md-rise`，输入框与按钮为薄玻璃；`--noah-text*` 接到 `--md-ink*`，SettingRow / UndoBar 自动跟随。
- **market**：sticky 顶栏改成全宽玻璃（不加圆角以免切边），搜索框 / 头像 / 箭钮玻璃化，轮播卡保留五种 tone 的半透明渐变，`.shortcut` 与 `.ext-card` 换玻璃卡。

稳定选择器与断言点全部保留（`docs/ui-spec.md` §7 的清单不变），新增的只有 `.md-wall*` / `.md-glass*` / `.md-control` / `.newtab__island*`；真机 31 项断言与 `check-artifacts` 全部沿用，本轮无新增断言。

## 13. MacDock 观感打磨（v1.9）

§12 把玻璃与壁纸铺满四页之后，本轮只调观感，不动结构与选择器；改动集中在 `src/assets/macdock.css` 与 `src/entrypoints/newtab/style.css` 两个文件（+28/−11）。

| 落点 | 改法 | 依据 |
| --- | --- | --- |
| `.md-wall__glow` 云带 | 叠两条近水平极淡暖带：`transparent 21% → rgba(255,236,226,.1) 24% → transparent 28%`、`transparent 31% → rgba(255,232,214,.07) 34% → transparent 39%`，在 `mix-blend-mode: screen` 下工作 | 雪峰与地平线之间原本是一条干净的渐变过渡，加带后出现「空气层」，与 MacDock 壁纸里云带的层次一致 |
| `.md-wall__peaks--near` 迎光面 | 叠 `linear-gradient(104deg, rgba(255,236,214,.08) 0%, transparent 46%)` | 近山原为纯剪影；光源侧给一点受光面，山体因此有明暗两段 |
| `.newtab__dock-label` 玻璃胶囊 | 底色改两段白 `linear-gradient(180deg, rgba(40,46,60,.82), rgba(26,30,40,.8))` + `backdrop-filter: blur(10px) saturate(170%)` + `inset 0 1px 0 rgba(255,255,255,.16)` + `0.5px` 描边 + `0 6px 18px rgba(0,0,0,.32)`；尺寸 `3px 9px`、`11px/1.35`、底距 9px；出入态 `translate(-50%, 5px) scale(.96)`，`90ms/140ms var(--nt-ease)` | 原为单色 `rgba(26,30,40,.8)`，铺在亮壁纸与湖面上发灰，与胶囊形制的程序坞不搭 |
| 标签出现延迟 | `transition-delay: 110ms` **只写在 `:hover` / `:focus-visible` 的显示侧**，移开立即收 | 对齐 `MacDock/src/app/Config.h` 的 `DockConfig::tooltipDelayMs = 110` |
| `.newtab__spotlight-row--active` | `background: rgba(255,255,255,.16)` + `inset 2px 0 0 var(--noah-accent, #0a84ff)` + `inset 0 1px 0 rgba(255,255,255,.14)` + `0 6px 16px rgba(0,0,0,.18)` | 原来的 `--nt-hover` 在玻璃面板上与普通行区分不开；左侧 2px 强调条给出「系统选中」的锚点 |

悬停行为口径（2026-12-31 实测，取脚本 stdout）：基准 48px，悬停项 79px（≈1.65 峰值），邻居依次被推开 49 / 52 / 60 / 73px，标签 `Gitee` 宽 118px，Dock 右缘 1214、视口 1512。截图里的鱼眼放大在 CDP 设过 `Emulation.setDeviceMetricsOverride` 后会被状态重置吃掉，**验证程序坞悬停看脚本打印的 `hover {...}` 行，不要只看 PNG**。

稳定选择器不变：`.newtab__dock-label` / `.newtab__spotlight-row` / `.md-wall*` 的名字与层级都没改，`check-artifacts` 与真机 31 项断言沿用，本轮无新增断言。popup / options / market 只受壁纸云带影响（三页同样读 `.md-wall`），版式与玻璃浓度未动，复拍确认无回归。

## 14. 插件市场详情与装删（v2.0）

M5-1 / M5-2 落地了清单模型与存储协议，但市场页仍是写死的静态橱窗（`FEATURED` 4 项 + `THEMES` 4 项，字段只有 `name` / `author` / `users` / `tone` / `mark`，不可点击）。§14 记录 M5-3 把它换成 `plugins/get` 的真实视图，并补齐详情抽屉与装删回路。

| 落点 | 改法 | 依据 |
| --- | --- | --- |
| 数据源 | `market/App.vue` 删掉两组写死数据，改 `usePlugins()`（`src/composables/usePlugins.ts`）+ `filterPlugins` | 界面不许自己拼 records（`docs/plugin-system.md` §7），单一数据源在后台 |
| 分组 | 发现页两组都出（扩展 8 + 主题 4），扩展 / 主题页只出本组，组内保持清单原序 | 清单原序即策展序，不再人工排序 |
| 安装态角标 `.market__badge` | 卡片右上角胶囊，`state !== 'available'` 才渲染：启用态 `rgba(255,255,255,.3)`，停用态 `.market__badge--off` 降到 `.14` + `--md-ink-dim` | 角标只做「装过没有」的二值提示，形态不变只变深浅，卡片上不再出现第二种形状 |
| 已安装筛选 | 顶栏搜索框右侧胶囊 `.market__filter-installed`（计数徽标 `.market__filter-count`）；激活态 `.market__filter-installed--on` 换实心白底 + 深字 + `0 2px 8px rgba(0,0,0,.2)`，徽标同步反色为 `rgba(0,0,0,.1)` | 首版激活态只把白底从 `.16` 提到 `.34`，暗色截图对比几乎看不出差异；改实心后未激活/激活是明确的二值 |
| 详情抽屉 `.market__detail` | 同页 `position: fixed` 覆盖层：`.market__detail-scrim`（`rgba(8,10,14,.46)` + `blur(8px)`）+ `.market__detail-panel`（560 宽 / 22 圆角 / `max-height: calc(100vh - 72px)` 内部滚动） | 市场是整页入口，导航到详情页会丢掉搜索词与滚动位置；抽屉留在同页 |
| 面板双层底 | `background: linear-gradient(180deg, var(--md-fill-top), var(--md-fill-bottom)), rgba(20,22,28,.46)` + `backdrop-filter: blur(30px) saturate(130%) brightness(1.02)` | 单层玻璃渐变时，背后四张彩色封面会把能力列表染成绿/紫渐变（实测第一版就是这样）；压一层中性底并降饱和后回到灰玻璃 |
| 详情内容 | 封面（复用 `.ext-card__cover` 的 tone 渐变）+ 名称 / 「作者 · 用户数」+ 双语简介 + 版本与作者两格 + 能力四行（`.market__detail-capability[data-kind]`，command/widget 右侧给本地化标题）+ 权限提示 + 主按钮 `.market__detail-action` + 卸载 ghost | 一期四类能力只声明不执行（`docs/plugin-system.md` §4），详情负责把「声明了什么」讲清楚 |
| 主按钮状态机 | `primaryActionOf()`：`available → install` / `disabled → enable` / `enabled → disable`；装过才出现卸载 | 与 `applyPluginAction` 的转移表一一对应，界面不自己判状态 |
| 深链 | 设置页「已安装插件 N 个」（`#installed-count`）用 `market.html?installed=1` 打开，market 侧 `onMounted` 读 `location.search` 置 `installedOnly` | 少一次点击；参数只做一次性意图，不进 URL 状态机 |
| 键位与关闭 | `Esc`（window keydown）、遮罩点击、`.market__detail-close` 三条路径 | 详情是模态层，三种关闭都要有 |
| 失败提示 | `.market__notice` 红条显示后台 / 存储返回的原因，成功后自动清空 | 失败时保留旧视图，避免界面与存储不一致 |

选择器：新增 `.market__badge` / `--off`、`.market__filter-installed` / `--on` / `.market__filter-count`、`.market__detail*`（`scrim` / `panel` / `name` / `fact` / `capability` / `permission` / `action` / `close`）、`.market__notice`、`#installed-count`，全部记进 §7；既有 `.ext-card__name` / `.ext-card__sub` / `.market__grid` / `.market__section` 名字与层级不变，只多 `data-plugin` / `data-state` 两个数据属性供脚本读状态。

真机断言 31 → 37 项：市场段新增 6 项（基线无角标、点卡开详情、详情能力与权限、安装后角标与按钮翻转、停用 / 卸载回落、只看已安装筛选与空态），options 段新增 1 项（已安装计数与 `plugins/get` 同源）。同时把市场期望从 8 张卡改成 12 张（`gridSizes` `4,4` → `8,4`，扩展页 `4` → `8`）。zh（9333）与 en（9335）各一轮全绿。

两条踩坑记：

- **搜索命中集合含双语简介**，所以拿首卡名前三个字符搜 `Reader Pro` 会同时命中简介里含 `read` 的 `Sunset`（2 张）。断言因此写成「命中数在 1..11 且包含被搜那张」，而不是「全部命中项都含关键字」。
- **插件存储的真实键会掉 `local:` 前缀**（WXT `defineItem('local:noahPlugins')` 落到 `chrome.storage.local` 是 `noahPlugins`），脚本里按 `['noahPlugins', 'local:noahPlugins']` 两个候选探测，否则「卸载后记录清空」这类断言会恒真式通过。

## 15. 插件能力执行层（v2.1，M5-4）

一期只「装得进、看得见」，这一版把 `theme` 与 `command` 两类能力真正执行起来；`widget` 与 `inject` 留在 M5-5 / M5-6。

### 15.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/plugin-abilities.ts`（新） | 纯函数翻译层：`resolveThemeApplication()` 合并所有启用主题的 token，`buildPluginCommands()` 产出已启用插件的命令项，`pluginMenuId()` / `pluginIdOfMenu()` 成对反解 |
| `src/runtime/plugin-theme.ts`（新） | `applyThemeToRoot()` 把 token 写到 `<html>` 的 inline style 并打 `data-plugin-theme`；`mountPluginTheme()` 在页面入口调一次 |
| 四页 `main.ts` | 统一在 `createApp(...).mount('#app')` 之前调 `mountPluginTheme()`（popup / options / market / newtab） |
| `src/runtime/context-menu.ts` | `buildContextMenus(settings, commands)` 在「打开插件市场」之后多一段分隔符 + 插件命令项；`runPluginCommand()` 执行清单里的预定义动作 |
| `src/utils/locale.ts`（新） | `prefersChinese()` / `currentPluginLocale()`：清单双语字段只判中英，市场页与 background 共用同一处 |

### 15.2 三条口径

- **多主题叠加是确定结果**：按 `installedAt` 升序依次覆盖（后安装的赢），同时间值按注册表顺序。不额外存「当前主题是哪个」——状态永远能从 `PluginView[]` 推出来，停用后自然回落到下一个。
- **撤销逐项做**：只 `removeProperty` 上一轮设置过的名字，不整表重置（否则会把 `tokens.css` 的默认值一起删掉）；`data-plugin-theme` 同时移除。
- **菜单不可枚举，用消息代理观测**：`contextMenus` 没有查询接口，因此新增 `plugins/commands` 返回「当前应注册的命令项」（`menuId` / `pluginId` / `action` / `title`）。它既是给将来界面用的只读接口，也让「停用即消失」可断言。

### 15.3 断言与实测

真机 37 → 41 项，market 段新增 4 项（读 `--noah-accent` / `--noah-bg` / `--noah-surface` 与 `data-plugin-theme`）：

1. 基线：`attr=null`、三个 token 的内联值为空、computed accent 为 `#0a84ff`；
2. 启用 `noah.theme.aqua`：`attr="noah.theme.aqua"`、内联三值恰为 `#2aa8a0` / `#0f2a2c` / `#17383a`；
3. 停用：`attr=null`、内联清空、computed accent 回到基线值；
4. 启用 `noah.ext.tab-tidy` 后 `plugins/commands` 恰为 `noah:plugin:noah.ext.tab-tidy`，标题取自清单（zh「整理标签规则」/ en「Tab tidy rules」），停用后为空。

zh（9333）与 en（9335）各一轮 41/41 全绿。包体 233.6 → 236.69 kB（+3.09 kB，在 M5-4 的 6 kB 切片预算内）。

### 15.4 两条踩坑

- **别在页面里用仓储的 `watch()`**：`plugin-theme` 最初引 `pluginItem.watch`，把随包清单（7.8 kB）连同 `core/plugins` 一起链进四个页面 chunk，`Σ Total size` 一次涨到 263 kB（+23 kB，超切片预算）。改成原生 `storage.onChanged` + `isPluginStoreChange()` 只判键名后回到 242 kB。键名常量因此从 `runtime/plugin-storage.ts` 上移到 `core/plugins.ts`（`PLUGIN_STORAGE_KEY` / `PLUGIN_STORAGE_KEY_ALIASES`），仓储只做 re-export。
- **扩展刷新后第一次跑脚本可能仍旧版**：新构建的 background 若没被重新加载，`plugins/commands` 会回 `未知的消息类型`，表现为命令断言拿到空数组。先跑一次 `node scripts/verify-extension.mjs --port <port>` 触发 `Extensions.loadUnpacked`，再跑第二轮即为最终结果（本版即如此：第一轮 40/41、第二轮 41/41）。

## 16. 独立更新与插件间 API（v2.2，M5-5）

这一版给市场补上「更新」这一动作，并把「插件调用别的插件」落成宿主中介的声明式协作；`widget` 与 `inject` 仍在后续切片。

### 16.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/plugins.ts` | `PLUGIN_ACTIONS` 加 `update`；新增 `comparePluginVersion()` / `isUpdateAvailable()` / `applyPluginUpdate()`；`PluginView` 加 `installedVersion`；清单接受 `apiVersion` / `provides` / `consumes` 并在 `parseRegistry` 做注册表级断链校验 |
| `src/core/plugin-api.ts`（新） | `resolvePluginApis()` 把 `consumes` 解析到提供方端点（断链分 `provider-disabled` / `missing-provider`）、`buildPluginApiCommandChains()` 出「顶层项 + 子项」、`resolvePluginApiMenuTarget()` 反查该执行谁的动作 |
| `src/runtime/context-menu.ts` | `buildContextMenus(settings, chains)`；有 API 子项的插件项变成父项，子项 id 为 `noah:plugin:<消费方>:api:<api>`；点击先按子项 id 分流，再落回插件 id；动作执行收敛到 `executeCommandAction()` |
| `src/composables/usePlugins.ts` | `updatableCount` / `canUpdate()` / `toggleActionOf()` / `apiBindingOf()`；`primaryActionOf()` 改为**可更新优先**（更新占主按钮，启用/停用退成 ghost） |
| `market/App.vue` + `style.css` | 卡片角标可更新时改强调色实心胶囊（`data-update="1"`）；「只看已安装」后跟 `↑N`；详情多一行「v新 · 已装 v旧」与两段 API 列表（断链项虚线框） |

### 16.2 三条口径

- **更新只抬版本线**：`update` 不是状态转移，只把记录 `version` 改成清单版本；`enabled` 与 `installedAt` 原样保留——更新不该顺手启用被停掉的插件，也不该改变主题叠放顺序。未安装、已最新、清单版本更低三种情况都是 no-op（`applied=false`，不写存储）。
- **可更新由 core 判定**：界面不比版本字符串，只用 `isUpdateAvailable(view)`；`installedVersion` 与 `version` 并列暴露，前者是装下的、后者是包内的。
- **子项只在提供方 enabled 时出现**：提供方停用即从菜单摘掉子项（顶层项留着，它自己的动作还能用）；断链（引用无人提供的 API）在构建期就被 `parseRegistry` 拒绝，不会等到用户点空菜单。

### 16.3 断言与实测

真机 41 → 44 项，market 段新增 3 项：

1. **API 子项随提供方启停**：装 `tab-tidy`（提供 `tab-tidy.sweep`）+ 装 `session-saver`（消费它）→ `plugins/commands` 里 `session-saver` 的 `children` 恰一项、`api === 'tab-tidy.sweep'`、`menuId === noah:plugin:noah.ext.session-saver:api:tab-tidy.sweep`；停用 `tab-tidy` → `children` 为空数组。
2. **卡片标可更新**：把 `tab-tidy` 记录版本改写成 `0.0.1` 后刷新市场页 → 视图 `installedVersion === '0.0.1'`、`version` 仍是清单版本、卡片 `data-update === '1'`、角标文案为「可更新」。
3. **更新只抬版本**：发 `plugins/action { action: 'update' }` → `applied === true`，再读视图 `installedVersion` 等于清单版本且 `state` 仍是 `disabled`。

包体 236.69 → 246.19 kB（+12.59 kB，在 M5-5 的 14 kB 切片预算内）；单测 125 → 147 例。

### 16.4 一条踩坑

- **改写安装记录要落在真实 storage 键上**：真机脚本模拟「旧版本记录」时，必须先探测 `noahPlugins` / `local:noahPlugins` 两个键名再写（WXT 的 `defineItem('local:…')` 在真实 storage 里会去掉 `local:` 前缀），并且沿用原有 `enabled` / `installedAt`——直接写 `{ version }` 会丢掉启用态，让「更新不动启用态」这条断言失效。

## 17. 插件 API 的服务端点（v2.3，M5-6）

这一版把「被别的插件调用」从「触发一个菜单动作」扩出第二种形态：**服务端点**——宿主执行一件内置的事并回值。界面侧的变化很小（市场详情多一个胶囊），主要工作在校验、协议与宿主服务层。

### 17.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/plugins.ts` | `PLUGIN_API_KINDS = ['command','service']`、`HOST_SERVICES = ['settings.read','theme.read','notes.append']`、`PLUGIN_API_INPUT_LIMIT = 200`；端点收成 `PluginCommandEndpoint \| PluginServiceEndpoint` 联合；`PluginApiReference` 加 `input?`；`parseEndpoint` 按 `kind` 分支（未知 kind 拒绝、service 必须在白名单内）、`parseReference` 校验 `input` 长度 |
| `src/core/plugin-api.ts` | 解析结果带 `kind` / `service` / `input`（`action` 与 `service` 互斥，未用到的一侧为 `null`）；菜单子项与点击目标同样带三字段；新增 `planApiCall(views, consumerId, api)` 做准入判定 |
| `src/core/plugin-host-services.ts`（新） | `HOST_SERVICE_SPECS` / `settingsSnapshot()` / `themeSnapshot()`：纯投影，`theme.read` 直接复用 `resolveThemeApplication` 保证与页面生效口径一致 |
| `src/runtime/plugin-host-services.ts`（新） | `runHostService(service, ctx)`：把投影与 I/O 拼起来，`notes.append` 缺入参回 `input-required` |
| `src/runtime/note-storage.ts`（新） | `local:noahNotes`（`createNoteRepository()`），上限 20 条 / 单条 ≤200 字符，带 `source` 与 `createdAt` |
| `src/core/protocol.ts` | 新增 `plugins/api { consumerId, api }`；`ErrorCode` 扩出 `forbidden` / `provider_disabled` |
| `background.ts` / `context-menu.ts` | background 分发 `plugins/api`（准入失败翻错误码，成功回 `{ providerId, value }`）；菜单子项按 `kind` 分流——`command` 走动作、`service` 走服务（失败只 warn，不弹窗） |
| `market/App.vue` + `style.css` | API 行加 `data-api-kind`；`service` 端点名称后跟一枚「服务」胶囊（`.market__detail-api-kind`），与只触发动作的 `command` 区分 |

### 17.2 三条口径

- **服务实现只能是宿主的**：`service` 值必须落在 `HOST_SERVICES` 白名单，清单无法声明任意效果；新增服务要同时改常量、执行层与文档。
- **入参只能由消费方预先声明**：写在 `consumes[].input`（≤200 字符），宿主按需喂给服务。这不是任意输入通道——插件无代码、宿主无提问界面，运行期自由入参等于把「写什么」交给清单之外的来源。`notes.append` 缺 `input` 时明确回 `input-required`，绝不替调用方编文案。
- **拒绝要分得清**：`unknown-consumer` / `unknown-provider` 是「调错对象」（`bad_request`），`consumer-disabled` / `not-consumed` / `not-service` 是「没资格」（`forbidden`），`provider-disabled` 是「对方不在线」（`provider_disabled`）。混成一个码，调用方无从修正。

### 17.3 断言与实测

真机 44 → 47 项，market 段新增 3 项：

1. **停用 → 启用后回值**：`session-saver` 调 `palette.theme`，`palette` 未启用时回 `{ ok: false, code: 'provider_disabled' }`；装 `palette` 后回 `{ providerId: 'noah.ext.palette', value: { tokens: { '--noah-accent': '#8b5cf6' }, ids: ['noah.ext.palette'] } }`。
2. **没声明引用即 forbidden**：先 `enable` `tab-tidy`（排除「停用」这个变量），再用它调 `palette.theme` → `code === 'forbidden'`、`message` 点明「未声明调用」。
3. **写便签真的落库**：`reader-pro` 调 `quick-note.append` → 回 `{ providerId: 'noah.ext.quick-note', value: { count, id } }`；从真实 storage 读 `noahNotes`，最新一条 `text === '读到好句子，先存一条便签'`（清单里声明的 `input`）、`source === 'noah.ext.quick-note'`。

包体 246.19 → 257.57 kB（+11.38 kB，在 M5-6 的 12 kB 切片预算内）；单测 147 → 163 例；zh / en 各两轮 47/47。

### 17.4 一条踩坑

- **服务调用在首轮真机里一定失败**：新 profile 首轮加载的是上一次的产物（`Extensions.loadUnpacked` 落地后才生效），`plugins/api` 会回 `bad_request 未知的消息类型`。三条断言在首轮报 FAIL、第二轮全 PASS——这不是实现问题，别去改协议。判定方法：报错文案是「未知的消息类型」（连分支都没进去）而不是 `forbidden` / `provider_disabled`。

## 18. 页面注入的授权与状态（v2.4，M5-8）

这一版给第四类能力「页面注入」落执行层。界面侧的增量只有一处：详情里「页面注入」行的右侧，从显示 `matches` 摘要变成**按授权状态显示的胶囊**。真正的工作在权限门、授权流与注册表重建。

### 18.1 改法

| 位置 | 改动 |
| --- | --- |
| `scripts/check-artifacts.mjs` | `PLUGIN_ABILITY_GATES` 的 `inject` 由布尔改三态 `'mv3' \| true \| false`；新增 `gateOpen(gate, target)`（`'mv3'` 只在 `target.manifestVersion === 3` 开门），权限与 `optional_host_permissions` 四支断言全部改调它 |
| `wxt.config.ts` | MV3 目标（非 firefox）`permissions` 追加 `scripting`、并加 `optional_host_permissions: ['<all_urls>']`；MV2 目标两项都不加 |
| `src/core/plugin-inject.ts`（新） | 纯翻译层：注册项 id 与插件 id 互转、`originsGranted`、四态 `injectStateOf`、`pendingInjectPluginIds`、`buildInjectRegistrations` |
| `src/runtime/plugin-inject.ts`（新） | `ContentScriptRegistry` 三动作接口 + `createScriptingRegistry()`（MV2 返回 null）+ `syncPluginInjections()`（先按前缀删旧、再注册新）+ `readGrantedOrigins()` / `requestHostPermission()` |
| `src/composables/usePlugins.ts` | 新增 `grantedOrigins` / `injectState(view)` / `needsHostPermission(view)`；`apply()` 在发 `plugins/action` 之前**先**申请 host 授权（手势），拒绝也继续 |
| `background.ts` | 启动、`pluginItem.watch`、`permissions.onAdded`、`permissions.onRemoved` 四处调 `syncPluginInjections()` |
| `market/App.vue` + `style.css` | 注入能力行加 `data-inject-state`；状态胶囊 `.market__detail-capability-state` 带 `data-inject-flag`，三态文案「待授权 / 已授权 / 此浏览器不支持」，亮色另给一套深琥珀前景 |
| `copy.ts` + 两份 `messages.json` | 新增 `marketDetailInjectReady` / `marketDetailInjectPending` / `marketDetailInjectUnsupported`（词条 107 → 110） |

### 18.2 三条口径

- **停用不标「待授权」**：`injectStateOf` 对未启用的插件直接回 `none`。给用户自己停掉的插件标「待授权」等于催他去授权一个他不想要的能力。
- **拒绝授权不阻断安装**：`apply()` 里授权与状态变更解耦，`requestHostPermission()` 的结果只影响后续 `injectState`，不影响 `plugins/action` 是否发出。宁可「装上了但能力挂着」，也不要「装不上且不知道去哪开」。
- **先删后建、只删自己的**：`syncPluginInjections()` 每次先列出现有注册、按 `noah:plugin:` 前缀筛出我们的、全部注销，再注册新的一批。这样 `matches` / `js` / `css` 永远与清单一致，也不会误删别的来源的注册项。

### 18.3 断言与实测

真机 47 → 50 项，market 段新增 3 项：

1. **未授权挂起**：`reader-pro` 已启用，详情「页面注入」行 `data-inject-state="pending"`、胶囊 `data-inject-flag="pending"` 且文案等于 `marketDetailInjectPending`（zh「待授权」/ en「Needs permission」），同时 `chrome.permissions.contains({ origins: ['<all_urls>'] })` 为 `false`。
2. **未授权不注册**：`chrome.scripting.getRegisteredContentScripts()` 里没有任何 `noah:plugin:` 项——能力挂起是「真的没注入」，不是「注入了但不显示」。
3. **非注入型插件不出现该行**：`palette` 已安装，详情里 `[data-kind="inject"]` 为 `null`，避免给每个插件都标一枚「待授权」。

单测 163 → 180 例（`tests/plugin-inject.test.ts` 17 例）；包体 chrome 255.97 / firefox 255.52 kB；zh / en 各两轮 50/50。

### 18.4 两条踩坑

- **CDP 点不了浏览器的权限弹窗**：`permissions.request()` 弹出的原生授权框不在页面 DOM 里，`Runtime.evaluate` 与鼠标事件都碰不到它。所以真机只能覆盖「未授权挂起」这一支；「点允许之后注册真的生效」靠 `tests/plugin-inject.test.ts` 的 fake registry 覆盖 + 人工点一次确认。不要为了让它「自动通过」去把 `request` 换成绕过授权的写法。
- **扩 CSS 后必须重启浏览器，reload 页面不够**：unpacked 扩展的静态资源在扩展重载前会被缓存，只 `location.reload()` 页面时 computed style 还是旧值（表现为「明明白白改了亮色规则，截图上还是暗色」）。判定方法：读 `getComputedStyle` 拿到的仍是旧颜色，而产物 CSS 里新规则确实存在。修法：杀进程重启浏览器（或让真机脚本走一次 `Extensions.loadUnpacked`）。

## 19. 插件配置母版（v2.5，M5-13）

这一版回答「插件启用后在哪配置、配置长什么样」。结论是**不加新页面**：配置就在市场详情抽屉里，形如第五个区块，但它不是「每个插件自己画一张配置页」，而是**一份宿主母版**——插件只声明配置项的形状，控件、间距、锁定规则、存储与协议全部由宿主提供。

### 19.1 版式

详情抽屉的段序固定为：能力 → 权限 → 对外提供 → 调用其他 → **插件设置** → 动作按钮。设置段沿用其它段的 `market__detail-block` 外壳（同一组标题字号与上边距），内部行复用设置页的 `SettingRow`：

| 控件 | 触发条件 | 形态 | 与设置页的关系 |
| --- | --- | --- | --- |
| 开关 | `kind: 'switch'` | `ToggleSwitch`（38×22，NSSwitch 口径） | 同一个组件，同一套 `--noah-switch-*` 令牌 |
| 胶囊组 | `kind: 'select'` | 2~6 段，22 高、2px 内边距、选中段浅底 | 与主题三段控件同尺寸同配色（`--noah-seg-active-bg`） |
| 文本框 | `kind: 'text'` | 180px 宽、22 高、0.5px 描边 + 玻璃底 | 与「称呼」输入框同参数 |
| 滑块 | `kind: 'range'` | 120px 滑块 + 右侧等宽数值 | `accent-color` 取 `--noah-accent` |

行内左标题 / 右侧控件 / 标题下 11px 辅助说明，行间 1px 分隔线，首行去掉上边线——与设置页逐像素同源，所以「插件的配置」和「扩展自己的配置」在视觉上是一套东西。

### 19.2 锁定规则

只有一条：`state !== 'enabled'` 时整段只读。

- **不隐藏控件**：用户需要看见当前值（尤其停用态），所以控件保留、置灰，并在段首加一行 11px 说明「启用后可修改」。
- 未安装与已停用走同一条路径，不做两套文案——两者对用户的意义都是「现在改不了」。
- 停用**不清值**：重新启用后接着用；只有卸载才把整段配置删掉。

### 19.3 断言的读法

真机读属性不读文案：`setting-row[data-setting-key]` / `[data-setting-kind]` 给结构与类型，`[data-setting-locked]` 给锁定态，`[data-setting-value]` / `[data-setting-option]` 给值，`[data-setting-input]` 定位真正被操作的 input。判定项全部从清单派生（行数、行顺序、kind、默认值、探针值），加一个配置项不需要改断言——与本项目既有的「断言派生」口径一致。

### 19.4 三条踩坑

- **母版不能放进 `market/style.css`**：market 的样式是按页面组织的全局 CSS，把控件写进去会让「组件」退化成「页面片段」，options 页想复用就只能复制。做法是把控件封成 `components/PluginSettings.vue`（scoped），页面只负责放一个 `<PluginSettings>`；代价是组件样式只能用 `--noah-*` 令牌，不能用 market 的 `--md-*` 玻璃变量——正好也是我们想要的（组件不绑页面）。
- **文本与滑块必须走 `change` 而不是 `input`**：`input` 每敲一个字符就发一条 `plugins/settings/set`，既会让后台反复写存储，也会让「值以存储为准」的回填与光标位置打架。开关与胶囊是离散值，点击即提交没有这个问题。
- **`data-setting-value` 与 `[data-setting-option]` 是两套**：胶囊组的当前值在容器上（`data-setting-value`）、每段的值在自己身上（`data-setting-option`）。真机按 kind 分支读，别用一个选择器套四种控件——滑块没有 option、开关没有 value 文本。

### 19.5 市场 ↔ 配置的四个交互点（v2.6，M5-14）

| 交互 | 版式 | 选择器 / 断言读法 |
| --- | --- | --- |
| 状态归因 | 配置段标题行：标题（11px 大写）+ 右侧状态胶囊 + 「已自定义 N 项」 | `[data-setting-state]` 取 `available` / `disabled` / `enabled`；胶囊配色沿用能力胶囊（启用实心白、停用琥珀、未安装中性灰），不新增第四种视觉 |
| 改过什么 | 同上，胶囊左侧的小字计数 | `[data-setting-customized]` 是**属性**（数值），「已自定义 N 项」文字只在 N > 0 时渲染；断言读属性，不读文案 |
| 退回默认 | 配置列表下方的胶囊按钮，左对齐 | `[data-setting-reset]` 只在「可编辑且 N > 0」时存在；做成胶囊而不是纯文字——11px 纯文字与上一行 hint 同字号同色，会看着像说明 |
| 直达 | 设置页「关于」组新增一行，按钮「打开」 | `#open-plugin-settings`；hint 形如「可配置的插件 1 个 · 已自定义 2 项」。落地页是 `market.html?installed=1[&plugin=<id>]`，详情面板带 `data-plugin-id` 供断言认人 |

**一条踩坑（M5-14）**：`?plugin=` 深链必须在 `load()` 之后才解析——首屏还没拿到视图时 `visible` 是空数组，按 id 找不到目标，详情不会打开。顺序写成「先 `await Promise.all([loadSettings(), load()])`，再读 query 并 `open()`」，否则会得到「深链进了市场但停在列表」的静默失败（不报错，所以很容易被当成浏览器没带参数）。

## 20. 设置中心的完整插件管理面（v2.7，M6-1）

M6-0 把设置页改成了两栏，但左栏只收「已启用」插件，右面板只有「停用 + 配置」两件事——用户想更新、想补授权、想卸载，还是得回市场。这一版把设置中心补成**真正的管理面**：一个插件从装进来那天起，启停、更新、授权、卸载、看它能做什么、改它的配置，都在同一页完成。

### 20.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/settings-nav.ts` | `SettingsPluginEntry` 扩出 `state` / `update` / `pendingAuth`；`buildSettingsNav` 收所有 `state !== 'available'` 的插件（启用在前、停用沉底），新增可选 `inject` 快照；新增 `settingsNavBadgeOf()`（四选一徽章）与 `pluginManagementOf()`（主按钮 / 次要开关 / 能否卸载 / 能否授权） |
| `src/composables/usePlugins.ts` | 新增 `grantHostPermission(view)`：`requestHostPermission()` + 刷新授权快照，不重装插件；注册表由 background 监听 `permissions.onAdded` 重建 |
| `src/components/SettingsNav.vue` | 插件项小字改读 `data-nav-badge`（`update` / `pending` / `disabled` / `customized`），`customized` 仍带 `data-nav-customized="N"` |
| `src/entrypoints/options/App.vue` | 插件面板从两张卡扩成四段：信息卡（简介 / 状态 / 版本 / 能力 / 权限 / 注入）+ API 区块 + 配置卡 + 动作条；新增 `runPluginAction()`、`grantCurrentPermission()`，停用不再挪走选中项 |
| `src/entrypoints/options/style.css` | 新增 `--off` / `--warn` 胶囊、动作条三档按钮（primary / danger / ghost）、API 行与简介行 |
| `src/utils/copy.ts` + 两份 `_locales` | 词条 131 → 134：`optionsPluginGrant`（允许访问网页）、`optionsPluginUninstalled`（卸载去向）、`optionsPluginNoPermissions`（不需要额外权限）；「已启用插件」组名改「已安装插件」，停用提示改成「配置已保留，可随时重新启用」 |

### 20.2 四条口径

- **左栏是「装了什么」，不是「什么能用」**：未安装的插件没有可管的东西，仍只在市场里；已停用的留在左栏并标「已停用」——它的配置还在，用户要能就地再启用。停用因此**不再移动选中项**（M6-0 的「项消失 + 回落」口径在这一版被推翻），只有卸载会让它掉回 `available`。
- **一枚小字只回答一个「现在最该知道的事」**：优先级 `可更新 > 待授权 > 已停用 > 已自定义 N`。停用项不显示自定义计数（值保留这件事写进面板），因为「已停用」比「改过 2 项」更该先看见。
- **动作面只有一个主按钮**：`pluginManagementOf()` 给结论——能更新就先更新（`update` 只抬记录版本、保留启用态），否则启用的给「停用」、停用的给「启用」；被更新占走时启停退成次要按钮。界面不出现第二个「什么状态下显示哪个按钮」的 `if`。
- **授权可以单独补**：`pending`（已启用、声明 inject、host 没授全）时动作条多一枚「允许访问网页」。`permissions.request()` 必须是这次点击的第一条 `await`，任何前置异步都会丢用户手势；成功后只刷新授权快照，不重装插件。

### 20.3 断言的读法

真机 72 → 78 项，设置中心段新增 7 项、改写 1 项：

1. 左栏小字四态同框：`reader-pro` = `pending`（装而未授权）、`digest` = `customized` 且 `data-nav-customized="1"`、`aqua` = `disabled`（前面被停用的主题）、`palette` = 无徽章；
2. 信息面：状态 / 版本 = 清单版本 / 权限 = 「不需要额外权限」/ API 消费行数 = 清单 `consumes` 长度、断链 0 / 非注入型无注入行 / 无新版无更新胶囊 / 摘要非空；动作面：主按钮 `disable`、卸载与市场入口都在、无授权按钮；
3. 停用 → 项**保留**、徽章 `disabled`、选中项不动、`data-setting-state="disabled"`、出现 `data-setting-locked`、主按钮 `enable`、提示含插件名、hash 仍是 `#plugin=…`；
4. 就地启用 → 回可编辑、徽章与提示一起清掉；
5. 版本压回 `0.0.1` → 徽章 `update`、版本行只有「已装 v0.0.1」、主按钮 `update` + 次要 `disable`；点更新后版本抬回清单值、徽章消失；
6. 注入型未授权 → 徽章 `pending`、`data-inject-state="pending"`、授权按钮在、权限行是 host 说明；
7. ~~卸载 `palette` → 项消失、回落「通用」、提示等于 `optionsPluginUninstalled` 模板。~~ 该条已由 M7-3 改写：卸载 `digest` → 项消失、回落「通用」、提示等于 `optionsPluginUninstallUndo` 模板、出现撤销入口（见 §21.3）。

### 20.4 两条踩坑

- **权限文本要放在控件里而不是 `hint` 里**：`hint` 渲染在 `SettingRow` 内部固定的 `.setting-row__hint` 上，没有稳定 `data-*` 钩子；真机断言要么按文案读要么加选择器，两者都脆。做法是复用能力行的 `.hub__capabilities` + `data-plugin-permissions`，与「能力」同一种右对齐可换行文本。
- **停用态不等于「不支持注入」**：`injectStateOf()` 对 `state !== 'enabled'` 刻意回 `none`。如果面板把 `none` 当成 `unsupported` 渲染，用户会看到「此浏览器不支持」这种跟事实相反的话；实现里 `none` 直接写「已停用」，且不出现授权按钮。


## 21. 便签管理面与卸载撤销（v3.0，M7-2 / M7-3）

到 M6-1 为止，设置中心能管住插件的「装 / 启 / 停 / 更 / 卸」，但两件事仍是黑箱：插件写进去的便签用户看不到也删不掉（20 条上限挤掉最旧一条时无感知），卸载一次就丢掉安装时间与整段配置且无法反悔。这一节把这两件事补成可见、可逆。

### 21.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/notes.ts` | 新增 `removeNote`（保序，未知 id 返回同一引用）/ `clearNotes` / `mergeNotes`（按 id 去重、按 `createdAt` 升序、超 `NOTE_LIMIT` 丢最旧、无新增返回同一引用） |
| `src/runtime/note-storage.ts` | `NoteRepository` 扩 `remove` / `clear`（回带 `removed`）/ `restore`（走 `mergeNotes` + `normalizeNotes`），无变化不写盘 |
| `src/core/plugin-trash.ts`（新） | `PLUGIN_TRASH_STORAGE_KEY = 'local:noahPluginsTrash'`、`PLUGIN_TRASH_UNDO_MS = 5000`、`normalizePluginTrash`、`isTrashRestorable(state, pluginId, now)`；单格 `entry`，过期靠读取侧判 |
| `src/runtime/plugin-storage.ts` | 卸载成功时落「记录 + 该插件配置段」进 trash；非 uninstall 动作 `dropTrash()`；新增 `canRestore` / `restore` |
| `src/core/protocol.ts` + `background.ts` | 新增 `notes/list|remove|clear|restore` 与 `plugins/undo{id}` 五型消息 |
| `src/components/options/NotesPanel.vue`（新） | 便签分区：条数 / 逐条 / 清空 / 状态行 + 5 秒撤销（不复用 `UndoBar`，它固定 `#status` id 会撞） |
| `src/core/settings-nav.ts` | `SETTINGS_SECTIONS` 五分区（`notes` 插在 `personal` 与 `undo` 之间），`settingsSectionTone('notes') = 'is-violet'` |
| `src/entrypoints/options/App.vue` / `style.css` | 便签分区接线；卸载提示改 `optionsPluginUninstallUndo` 并多一枚撤销按钮（提示正文包进 `data-panel-notice-text`）；`undoUninstall()` 撤销后 `loadPlugins()` + 设回选中 + `writeHash()` |
| `src/utils/copy.ts` + 两份 `_locales` | 词条 136 → 147 |

### 21.2 三条口径

- **便签的价值在「可删」而不只是「可看」**：note 小组件只报「N 条 + 最新一条」，20 条上限一到就静默丢最旧的，用户既没法清理也没法找回。所以面板的第一等动作是删除与清空，两者都带 5 秒撤销，撤销按原次序整批还原（`clear` 回带整批记录就是为这个）。
- **卸载的撤销是「记录 + 配置」一起还**：只还记录会让用户看到一个「配置莫名全丢」的已装插件，比不撤销更坏。所以 trash 里存两样，`restore` 一次写回。
- **撤销窗口在读取侧判，不设后台定时器**：MV3 的 service worker 随时被回收，`setTimeout` 不可靠；`isTrashRestorable` 同时校验插件 id 与时间窗，过期就当没有，按钮也随之消失，不留一个点了没反应的入口。窗口长度沿用设置页 `UNDO_SECONDS` 的 5 秒。

### 21.3 断言的读法

真机 84 → 90 项（便签 +4、卸载撤销净 +2）：

1. 便签分区可打开，条数与上限文案与存储一致、出处翻成插件名（种两条探针：`probe-a` / `probe-b`）；
2. 删一条 → 只剩一条，撤销后按原次序还原两条；
3. 清空 → 空态文案 + 条数归零 + 清空按钮禁用；
4. 撤销清空 → 整批按次序还原；
5. 卸载 `digest`（先把 `batch-size` 改成非默认值）→ 项消失、回落「通用」、提示等于 `optionsPluginUninstallUndo` 模板、撤销入口在；
6. 撤销 → 项回左栏、选中回到它、hash = `#plugin=noah.ext.digest`、`data-setting-customized="1"`（配置真的跟着回来了）、撤销入口消失；
7. 再卸一次并等 5.2 秒 → 撤销按钮自行消失。

### 21.4 两条踩坑

- **同页两个 `UndoBar` 会撞 id**：`UndoBar` 内部是固定 `#status`，M6-0 时同页只有一处所以没暴露；便签面板与插件撤销条现在会同时在场，于是便签面板自建状态行（`data-notes-status` / `data-notes-undo`）。
- **撤销后必须补写 hash**：第一版 `undoUninstall()` 只改了 `current`，地址还停在 `#section=general`——面板显示插件页、深链却是分区页，真机直接读到 `hash="#section=general"` 判红。补一行 `writeHash()` 后一致。

## 22. 休眠行为接线（v3.1，M7-5，手动版）

`tab-suspender` 从 M5-13 起就有 `idle-minutes`（5~60 分钟）与 `notify` 两项配置，但两行都是纯记录：能改、能存、能回读，没有任何宿主行为读它们。这一版把 `idle-minutes` 接成真实行为，`notify` 仍留给自动版。

### 22.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/tab-suspender.ts`（新） | `TabFacts` / `SuspensionOptions` / `clampIdleMinutes` / `idleCutoffOf` / `isRestrictedUrl` / `isSuspendableTab` / `selectSuspensionCandidates` / `SweepResult`；`SUSPENSION_PLUGIN_ID` 与 `SUSPENSION_IDLE_SETTING_KEY` 指回清单里那一条 |
| `src/runtime/tab-suspender.ts`（新） | `canSweepTabs()` 能力探测 + `sweepIdleTabs(idleMinutes, now, windowId?)`：`query({})` → 挑候选 → 逐个 `discard`，失败按标签计数 |
| `src/core/protocol.ts` + `background.ts` | 新增 `tabs/sweep{idleMinutes?}`：不带阈值时读 `tab-suspender` 自己的配置并 `clampIdleMinutes` 夹紧，带了就只用这一次（真机 / 单测钉时间用） |
| `src/core/plugins.ts` | `COMMAND_ACTIONS` 加 `sweep-idle-tabs` |
| `src/runtime/context-menu.ts` | 预定义动作用 `pluginId` 区分发起者：`sweep-idle-tabs` 取**发起那条插件**的 `idle-minutes` 再调执行层 |
| `src/data/plugins.json` | `tab-suspender` 的命令动作 `toggle-enabled`（「暂停休眠」）→ `sweep-idle-tabs`（「立即休眠闲置标签」 / 「Sleep idle tabs now」） |
| `wxt.config.ts` + `scripts/check-artifacts.mjs` | 新增 `tabs` 权限（两端都加），`BASE_PERMISSIONS` 同步 |

### 22.2 三条口径

- **为什么非要 `tabs`**：`query` 与 `discard` 本身不要权限，但 Chromium 只在授了 `tabs` 时才填 `lastAccessed`——没有它，「5 分钟还是 60 分钟」根本无法判断，`idle-minutes` 只能继续当装饰。所以这一版是「用一个权限换一个真配置项生效」，用途写死在 `wxt.config.ts` 注释里：读 `lastAccessed` 与 `url`、`discard` 后台标签，不读历史、不做域名白名单。
- **宁可不睡，也不误伤**：五条排除（正在看 / 钉住 / 有声音 / 已休眠 / 无合法 id）之外，还挡掉 `lastAccessed` 缺失与特权页（`chrome://`、`chrome-extension://`、`about:`、`devtools://` 等 `discard` 必失败）。手动动作只在用户点命令时发生一次，没有周期性打扰。
- **`notify` 不假装生效**：它要 `notifications` 权限，且有意义的位置是「后台周期扫描睡掉一批之后」，属自动版（`alarms` + `notifications`）。当前文档与清单都保留这一项，但明确写「暂仅记录」，不再暗示它会弹通知。

### 22.3 断言的读法

真机 90 → 92 项，两条都放在脚本最末（整理会卸掉后台标签，必须在其它断言之后）：

1. 阈值 60 分钟 → `candidates === 0`、`discarded === 0`，且此刻没有任何标签已休眠（零误伤）；
2. 阈值 0（脚本专开一枚 `data:` 探针标签）→ `candidates === 1`、`discarded === 1`、`failed === 0`，唯一睡下的就是那枚普通网页标签，活动标签与 `chrome-extension://` 页一律不动。

单测 272 → 283（`tests/tab-suspender.test.ts` 11 例：阈值夹紧 / 截止时刻 / 五条排除 / 特权页 / 缺 `lastAccessed` / 窗口过滤 / 保序去重 / 放宽阈值候选变多 / 常量与清单同名）。

### 22.4 两条踩坑

- **真机上全是扩展页，测不到副作用**：脚本自带的标签都是 `about:blank` 与 `chrome-extension://`，两类都被判定层挡掉，于是 `discarded` 永远是 0——不额外开一枚普通网页探针标签，这条断言等于没测。
- **`Target.createTarget` 返回的是 CDP targetId，不是 tab id**：第一版拿它去比对 `tab.id` 恒不相等；改成「只看睡下的那一枚的 `url` 前缀」才稳定。

## 23. 提醒自动版与市场撤销对齐（v3.2，M7-6）

> **§23.1 的休眠与闹钟部分已被 §24 取代（2027-01-02）**：`alarms` / `notifications` / `discard` 全部删除，`notify` 改名 `protect`。§23 现在只剩「市场卸载撤销对齐」仍然有效，其余作为历史记录保留。下文「23.3 断言的读法」里的三条闹钟/提醒断言也已换成 §24.3 的守护断言。

M7-5 把 `idle-minutes` 接成了「点一下才发生」的手动行为，`notify` 仍是记录。这一版补上自动侧，并把市场详情页的卸down也接进与设置中心同一个 5 秒撤销窗口——M7-5 留下的两处「文档说没做」至此清零。

### 23.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/tab-suspender.ts` | 加 `SUSPENSION_NOTIFY_SETTING_KEY` / `SUSPENSION_SWEEP_ALARM` / `SUSPENSION_SWEEP_PERIOD_MIN=5`；加 `suspensionSettingsOf`（缺视图回落「5 分钟 + 不提醒」）/ `shouldNotifySweep`（只认严格 `true` 且 `discarded > 0`）/ `renderSuspensionNotice`（只展开 `{count}`） |
| `src/runtime/tab-suspender.ts` | `sweepIdleTabsWithNotice(settings, now?)` 成为手动与自动共用入口，回带 `notified`；`notifySuspended(count)` 走 `browser.notifications.create`，失败只让 `notified=false`；`syncSuspensionAlarm(enabled)` 启用即 `alarms.create` 带 `periodInMinutes`、停用即 `alarms.clear` |
| `src/entrypoints/background.ts` | `alarms.onAlarm`（只认 `noah.tab-suspender.sweep`）+ 启动时 + `runtime.onStartup` + `runtime.onInstalled` 四处重注册；`pluginItem.watch` 里插件装/启/停/卸也重算一次 |
| `src/runtime/context-menu.ts` | `sweep-idle-tabs` 改走 `sweepIdleTabsWithNotice`，与自动侧同一份实现 |
| `src/composables/usePlugins.ts` + `market/App.vue` + `market/style.css` | 市场侧 `undoPlugin` / `armUndo` / `undoUninstall` / `closeUndo`；详情页底部 `[data-market-undo]` 一行（文案 + 撤销按钮），关详情或离开页面即收回 |
| `wxt.config.ts` + `check-artifacts.mjs` | 权限加 `alarms` / `notifications`（`BASE_PERMISSIONS` 六格） |
| `public/_locales/{zh_CN,en}` + `src/utils/copy.ts` | 词条 +3：`suspenderNoticeTitle` / `suspenderNoticeBody` / `marketUninstallUndo`；`optionsPermissionsValue` 扩成六格完整说明 |

### 23.2 三条口径

- **周期 5 分钟而不是 1 分钟**：阈值下限本身就是 5 分钟，扫得再密也不会更早睡；1 分钟意味着每小时 60 次 service worker 冷启动，MV3 下这笔代价明显不划算。最坏情况是「阈值到点后晚 5 分钟才睡」，这一点在文档里写明，不假装实时。
- **提醒宁可不发**：`shouldNotifySweep` 要求开关严格为 `true` 且真的睡下至少一个标签。候选为零、全部失败、开关关着，一律不弹——休眠是后台动作，打扰用户的成本比少发一条高。
- **撤销窗口只有一格**：市场与设置中心共用 `local:noahPluginsTrash`（M7-3 的「只留最后一格」设计），所以「在市场卸 A、又在设置中心卸 B」时，撤销还回的是 B。这是已知边界，不在这一版改成多格队列。

### 23.3 断言的读法

真机 92 → 97 项，五条都在脚本最末（自动扫描会动后台标签，必须排在其它断言之后）：

1. 装并启用 `tab-suspender` 后 `chrome.alarms.getAll()` 恰为 `[{name:'noah.tab-suspender.sweep', period:5}]`；
2. 阈值 15 + `notify=true`，开一枚 `data:` 探针标签 → `tabs/sweep{0}` 回 `discarded:1 / notified:true`，`chrome.notifications.getAll()` 有 1 条；
3. `notify` 关回默认、停用插件 → 闹钟被清空（`alarms.length === 0`）；
4. 市场详情页卸载 → 出现 `[data-market-undo]`，文案等于模板展开值、按钮文案是「撤销」，主按钮转「安装」，且卸载前设的 `customized` / `idle` 值仍在；
5. 点撤销 → 撤销条消失、主按钮回「停用」、插件状态回 `enabled`，`customized='1'` 与 `idle='15'` 一起回来（证明配置跟着记录一起还原）。

单测 283 → 291（`tests/tab-suspender.test.ts` 11 → 19 例：闹钟名与周期常量、`suspensionSettingsOf` 三态、`shouldNotifySweep` 五态、`renderSuspensionNotice` 两种模板）。

### 23.4 三条踩坑

- **`discard` 之后别拿 `url` 或 tab id 认人**：睡下的那枚标签 `url` 可能变成空串，实测同一轮的 tab id 也会换新（1588785704 → 1588785705）。最终断言改成「候选恰 1、睡下恰 1、活动标签与所有非普通页一格没动」。
- **开关没关回默认会污染后面的断言**：先跑提醒那条时把 `notify` 设成 `true`，忘了关回去，市场撤销两条读到的 `customized` 是 `2` 而不是 `1`，白红一轮。任何改配置的断言末尾都要显式复位。
- **同页两个撤销条会撞 id**：`UndoBar` 的 `#status` 是固定 id，市场详情页因此自写一行 `[data-market-undo]` 而不是复用组件——这条在 M7-2 的便签面已经踩过一次。

## 24. 取消休眠，改标签守护（v3.3，M7-7）

用户 2027-01-02 的指令是「取消标签休眠，但增加一套完整逻辑，保护所有功能长时间可用，又减少内存占用」。三个口径先问后做：闲置标签**只提示不动作**（永不自动关闭）、普通标签**全量 `autoDiscardable=false`**（阻止浏览器在内存压力下自动丢弃）、内存只显示**标签数 + 闲置候选数**（不显示每标签内存，因此不加 `processes` 权限）。

### 24.1 改法

| 位置 | 改动 |
| --- | --- |
| `src/core/tab-guard.ts`（新，取代 `tab-suspender.ts`） | `guardSettingsOf`（缺视图回落「30 分钟 + 守护开」，**只有显式 `false` 才关**）/ `clampIdleMinutes` / `idleCutoffOf` / `isGuardableTab`（活动、钉住、出声照样守护）/ `isIdleTab`（五条排除 + 特权页 + 缺 `lastAccessed`）/ `selectGuardTargets` / `digestOf{total,idle,guarded}` / `renderIdleHint` |
| `src/runtime/tab-guard.ts`（新） | `guardTabs` 逐个 `tabs.update(id,{autoDiscardable:false})`、失败按标签计数；`guardTabById` 给新开/改址的单格补设；`digestTabs` 只读；`runTabGuard` = 先守护再盘点，回 `{guard,digest}`。**没有任何 `discard` 调用** |
| `src/core/protocol.ts` | `tabs/sweep` 删除，改 `tabs/guard{idleMinutes?}`（只读盘点，回 `{total,idle,guarded,idleMinutes}`）与 `tabs/protect{idleMinutes?}`（动手，回 `{guard,digest}`） |
| `src/entrypoints/background.ts` | 闹钟全段删除；`syncTabGuard()` 在启动 / 插件装启停卸 / `onStartup` / `onInstalled` 处调用；新增 `tabs.onCreated` 与 `tabs.onUpdated`（仅 `changeInfo.url` 为字符串时）补设 |
| `src/runtime/context-menu.ts` + `src/core/plugins.ts` + `src/data/plugins.json` | 命令动作 `sweep-idle-tabs` → `guard-tabs`（「立即守护所有标签」）；`notify` → `protect`（「阻止浏览器自动丢弃标签」，**默认 true**）；`idle-minutes` 标题改「闲置多久算闲置」；小组件标题「休眠数量」→「专注剩余」；版本 0.6.2 → 0.7.0 |
| `src/entrypoints/options/App.vue` | 插件面板在「权限」之后插一行 `[data-guard-digest]`：「专注剩余」+「共 {total} 个标签，{idle} 个闲置超过 {minutes} 分钟」，数字挂 `data-guard-total/-idle/-guarded/-minutes`，只读、无按钮 |
| `wxt.config.ts` + `scripts/check-artifacts.mjs` | 权限收回到 `['storage','contextMenus','bookmarks','tabs']`（+ MV3 的 `scripting`）；`ZIP_LIMIT_KB` 120 → 124、切片预算 +3 |
| `public/_locales/{zh_CN,en}` + `src/utils/copy.ts` | 删 `suspenderNoticeTitle/Body` 两条与整段 `copy.notifications`，加 `optionsGuardTitle/Hint/Value` 三条；`optionsPermissionsValue` 从六格改回四格（「…tabs：判断标签闲置时长，并阻止浏览器自动丢弃标签」） |

### 24.2 三条口径

- **保护优先，内存只提示**：`autoDiscardable=false` 是主动放弃浏览器的回收权，代价是极端情况下内存更紧。用户拍板接受；降内存的入口只有「知道哪几个标签闲置最久」，关不关由用户决定——不做一键关闭、不做自动 discard。
- **默认开，且配置丢了也不失效**：`guardSettingsOf` 与 M7-6 的 `notify` 相反，**只有显式 `false` 才关**。守护是「保护」类行为，配置段缺失时应该继续守着，而不是默默退化成不保护。
- **守护不可回滚**：关掉 `protect` 后 `tabs/protect` 回 `targets: 0`（一格都不碰），但已经设上的标签不会自动恢复成可回收——回滚要逐标签 update 一遍，这一版不做。

### 24.3 断言的读法

真机仍 **97 项**（五条替换旧的三条闹钟/提醒断言），都在脚本最末：

1. 启用 `tab-suspender` 后，所有普通网页标签（含脚本专开的 `data:` 探针）`autoDiscardable === false`；
2. `tabs/guard{60}` 只读盘点：`idle === 0`、`guarded` 等于普通页数、`total` 不小于当前标签数，且盘点之后**没有任何标签 `discarded === true`**；
3. `tabs/guard{0}`：`idle` 升到 1（探针进候选），但标签数不变、仍无 `discarded` —— 这是与 M7-5 的分界；
4. `protect=false` 后 `tabs/protect` 回 `guard.targets === 0 && guard.guarded === 0 && guard.failed === 0`；
5. 设置中心 `[data-guard-digest]` 的 `data-guard-total` / `-idle` / `-minutes` 与同阈值 `tabs/guard` 完全一致，文案等于模板展开值（zh：「共 6 个标签，0 个闲置超过 15 分钟」）。

单测 291 → 295（删 `tests/tab-suspender.test.ts` 19 例，加 `tests/tab-guard.test.ts` 23 例）。

### 24.4 三条踩坑

- **`about:blank` 不等于普通页**：断言里「普通页」按 `/^(https?|data):/` 判，`about:blank` 与 `chrome-extension://` 都排除。脚本自带的 `about:blank` 至今 `autoDiscardable === true`，把它算进「普通页」会立刻红。
- **盘点别顺手把探针当副作用**：`tabs/guard` 是只读的，断言必须在 `tabs/guard{0}` 之后重新读一遍标签，证明「候选 1 个、真睡 0 个」；只读协议如果写错了，这一步能抓到。
- **`tabs/guard` 的 `idle` 与 `guarded` 是两个口径**：`idle` 只数「闲置够久且可守护」的候选，`guarded` 数「当前 `autoDiscardable === false`」的格子（扩展自己的页面天然是 `false`，但不算 guardable）。混用会让断言在扩展页数量变化时假红。
