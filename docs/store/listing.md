# Noah 商店文案（listing）

> 版本：v0.1.3（2027-01-02）｜上架目标：**Firefox AMO（已提交，待审核）/ Edge Add-ons（待账号）**；**Chrome Web Store 不上架**（国内无法使用该商店，`chrome` 包只作为 Edge 的上传物）
> 两套文案：`zh-CN` 与 `en`。字段长度上限仍按 Chrome 商店表单取值（名称 ≤ 45、短描述 ≤ 132、详细描述 ≤ 16000），比 AMO / Edge 更严，一套字稿两边都能用。
> 截图脚本：`scripts/capture-store-shots.mjs`，产出 `docs/store/screenshots/<locale>/0*.png`；隐私说明见 [`privacy.md`](privacy.md)。

## 一、zh-CN

**名称**：`Noah`

**短描述**（≤132，商店卡片那行）：
`标签守护 + 桌面式新标签页 + 便签与专注计时 + 插件市场：四件事一个扩展，全部本地存储。`

**分类**：`效率（Productivity）`｜次选 `工具（Tools）`
**语言**：`中文（简体）`、`English`
**关键词**：`新标签页`、`标签管理`、`标签守护`、`便签`、`专注计时`、`书签程序坞`、`插件市场`、`撤销`

**详细描述**：

```
Noah 是一个「管住浏览器日常」的扩展：把新标签页做成桌面、把标签守住不被回收、随手记便签、
按番茄钟专注，并且用一套插件市场把能力装进来。所有数据都存在本机，不上传、不统计。

■ 四个入口
· 弹窗：一眼看清当前状态，一键启用/停用，主题三态（跟随系统 / 浅色 / 深色）。
· 新标签页：桌面版式——菜单栏、时钟、专注计时、桌面小组件与玻璃程序坞；书签即应用，点开就走。
· 插件市场：发现 / 扩展 / 主题三个频道，支持搜索、只看已安装、详情页能力与权限说明，安装可撤销。
· 设置中心：通用、个性化、便签、撤销窗口、关于，左侧项目栏与搜索直达；插件配置用同一套母版。

■ 重点功能
· 标签守护：把所有普通标签标记成「浏览器别自动回收」，长时间挂着也不怕丢；同时只读盘点标签数
  与闲置最久的那几个。Noah 从不关闭、丢弃、冻结或重载你的标签。
· 即改即存 + 5 秒撤销：任何开关落地即写入；误点卸载插件或清空便签，5 秒内一键还原。
· 便签：右键菜单随手加一条，设置中心统一管理，新标签页小组件同步显示。
· 专注计时：番茄钟 + 一键顺延，专注期间顶部状态条常驻提醒。
· 插件体系：能力（小组件 / 右键命令 / 服务）、权限与配置全部声明式；插件停用即消失，不残留。

■ 数据与隐私
不收集任何数据、不发任何网络请求、不使用远程代码。设置与便签只写在浏览器本地的扩展私有区，
卸载即清除。权限只申请四个基础项（存储、右键菜单、书签、标签），注入类插件的站点权限是可选项，
默认不授予、随时可撤销。详见商店页的隐私说明。

■ 关于本版
v0.1.3：标签守护的摘要开始按窗口分组——开了多个窗口时，设置中心逐窗显示「N 个标签、M 个闲置」，
一眼能看出是哪个窗口在堆积。守护仍然只提示——不关闭、丢弃、冻结或重载任何标签，权限面与上一版一致。
首个上架版本 v0.1.2 带来的中文/英文双语界面、Chrome / Edge（MV3）与 Firefox（MV2）单源码双目标不变。
```

## 二、en

**Name**：`Noah`

**Short description**（≤132）：
`Tab guard, desktop-style new tab, notes and focus timer, plus a plugin market — all stored locally.`

**Category**：`Productivity`｜alt `Tools`
**Languages**：`English`, `Chinese (Simplified)`
**Keywords**：`new tab`, `tab manager`, `tab guard`, `notes`, `focus timer`, `bookmark dock`, `plugin market`, `undo`

**Detailed description**：

```
Noah keeps the everyday parts of browsing in one place: a new tab that feels like a desktop,
tabs that are protected from being reclaimed, quick notes, a focus timer, and a plugin market
that adds capabilities on demand. Everything is stored locally — no uploads, no analytics.

■ Four surfaces
· Popup: current state at a glance, one switch to enable or pause, theme in three modes
  (System / Light / Dark).
· New tab: a desktop layout — menu bar, clock, focus timer, widgets and a glass dock where
  bookmarks act as apps.
· Market: Discover / Extensions / Themes, with search, "installed only", detail pages that spell
  out capabilities and permissions, and an undo window for installs.
· Settings: General, Personalization, Notes, Undo window, About — with a sidebar and search that
  jump straight to a pane; plugin settings use one shared template.

■ Highlights
· Tab guard: marks every ordinary tab as "don't auto-discard", so long-lived tabs stay put, and
  reports a read-only digest of how many tabs you have and which ones idled longest. Noah never
  closes, discards, freezes or reloads your pages.
· Save instantly, undo in 5 seconds: every switch takes effect immediately; an accidental plugin
  uninstall or a cleared note list can be restored within five seconds.
· Notes: add one from the context menu, manage them all in Settings, see them in a new-tab widget.
· Focus timer: a pomodoro with a one-tap extension, plus a status pill while it runs.
· Plugin system: capabilities (widget / command / service), permissions and settings are all
  declarative; a disabled plugin leaves nothing behind.

■ Data and privacy
No data collected, no network requests, no remote code. Settings and notes live only in the
extension's private local storage and disappear when you uninstall. Noah asks for four basic
permissions (storage, context menus, bookmarks, tabs); site access for injecting plugins is
optional, off by default and revocable at any time. See the privacy notice on this page.

■ About this release
v0.1.3: the tab guard digest is now grouped by window. With several windows open, Settings lists
"N open, M idle" per window, so you can see which window is piling up. The guard still only reports —
it never closes, discards, freezes or reloads tabs, and the permission set is unchanged. The bilingual
UI and the single-source build for Chromium (MV3) and Firefox (MV2) introduced in v0.1.2 both stay as is.
```

## 三、截图清单与说明文案

拍摄：`npm run build` 后用全新 profile 起浏览器（`--lang=zh-CN|en-US`），再跑脚本；`--demo` 会先把界面调成「有内容」的样子（放 6 个书签、装并启用 Tab Suspender），仅影响本次临时 profile。

```powershell
node scripts/capture-store-shots.mjs --port 9387 --locale en-US --demo
```

| 文件 | 尺寸 | 画面 | 说明文案（zh / en） |
| --- | --- | --- | --- |
| `01-popup.png` | 320×268 @2x | 弹窗：品牌卡 + 启用开关 + 主题三态 | 「一眼看清状态，一键启用」/ "State at a glance, one switch to enable"｜**仅库存、不上传**（2027-01-02 定案；上传位改用下一行的 `01-popup-wide.png`。留着是给 Chrome 的 640×400 备料和「弹窗真实高度」留证据，删了要重拍） |
| `01-popup-wide.png` | 1280×800 @2x | **合成**：左侧同一句主张，右侧原尺寸弹窗（1:1，不缩放） | 同上（画布文案取 `WIDE_COPY`） |
| `02-options.png` | 1280×800 @2x | 设置中心：左栏项目 + 已装插件面板（守护摘要与两个配置项） | 「设置中心：即改即存，5 秒可撤销」/ "Settings: saves instantly, undo in 5 seconds" |
| `03-market.png` | 1280×800 @2x | 插件市场发现页：头图、三入口、插件网格（已安装角标） | 「插件市场：装得上，也卸得干净」/ "Market: install, and uninstall cleanly" |
| `04-newtab.png` | 1280×800 @2x | 新标签页：菜单栏 + 时钟 + 专注 + 玻璃程序坞（书签即应用） | 「新标签页做成了桌面」/ "A new tab that feels like a desktop" |

口径备注：

- 弹窗按内容高度裁切（320 宽），不放大到 1280×800 画布——商店要求的最小边 320、最大 1280 都满足。**这一张只入库、不上传**：AMO 与 Edge 的四张套里都用 `01-popup-wide.png`（见 8.3 / 11.5），保留它的理由只有两个——Chrome 的 `640×400` 规格可以拿它裁、以及「弹窗真实高度」这一版界面的留证。
- `01-popup-wide.png` 是给**要求 1280×800 的商店**（Edge）准备的合成图：不引图像库，临时写一个合成页用浏览器自己画，弹窗原尺寸贴上去（源图是 @2x，压回 320 CSS 像素刚好 1:1，不放大不糊）。
  - 弹窗那块**不是** `01-popup.png` 直接贴：弹窗页底色是品牌壁纸（`.md-wall` 四层渐变），整块贴会留一道矩形接缝，像窗口被切了。所以合成时单独重拍一张：藏掉底部那条空的撤销条（`UndoBar` 无状态时只剩空玻璃），整体套 18px 圆角 + 柔光投影，读作「一扇小窗」。
  - 界面像素除上述空撤销条外一处未改；文案两套跟界面语言同源（`chrome.i18n.getUILanguage()`），zh 图配中文、en 图配英文。
- 三张整页图统一 1280×800 @2x；截图期临时隐藏滚动条，不改仓库样式。
- `--demo` 的演示态是**真实界面**上的真实状态（真装了插件、真建了书签），不是合成图；不带 `--demo` 拍出来就是首次安装的空白态（`docs/store/screenshots/<locale>` 会被覆盖，重拍请带同一组参数）。

## 四、提审对照（表单字段 → 本文件的哪一段）

| 商店表单 | 取值 |
| --- | --- |
| Name | 第一节 / 第二节的「名称」 |
| Short description | 短描述（≤132，Chrome 与 Edge 都从 manifest `description` 读，不能单独改） |
| Detailed description | 详细描述代码块 |
| Category | AMO：Appearance / Bookmarks / Tabs；Edge：效率（Productivity），次选工具；Chrome：Productivity（效率） |
| Languages | 中文（简体）+ English |
| Screenshots | AMO：第三节四张 @2x（zh 与 en 各一套）；Edge：`screenshots/edge/` 四张 1280×800；Chrome：**复用 Edge 那一套**（同为 1280×800，Chrome 允许 1280×800 或 640×400、上限 5 张） |
| Privacy practices → 数据类型 | 全选「不收集」（见 `privacy.md` 第二节） |
| Privacy practices → 权限用途 | `privacy.md` 第三节的表；Chrome 的三段现成文本见 `compliance.md` §2.3 |
| Privacy policy URL | 本仓库 `docs/store/privacy.md` 的公开地址 |
| Firefox → Sources（必要时） | 第五节：`noah-0.1.3-sources.zip` |
| Firefox → 数据收集声明 | 已写在包内：`browser_specific_settings.gecko.data_collection_permissions.required = ['none']`（AMO 2025-11-03 起强制，`privacy.md` 头部与 `check:artifacts` 断言同源） |

> Chrome Web Store 的产品决定是**不上架**（国内不可用），但工程口径已改为「**保持随时可提交**」：清单形态、权限面、隐私披露、素材规格都按它的硬条件准备，`noah-<version>-chrome.zip` 与 `screenshots/edge/` 那一套就是它的提交物，单用途 / 权限理由 / 隐私实践三段文本见 `compliance.md` §2.3。合规逐条对照见 [`compliance.md`](compliance.md)，机检入口 `npm run check:store`。
> 提交动作（`wxt submit`）仍是「明确不做」，一律人工在控制台完成；AMO 已按此方式提交（见第七节）。

## 五、上传物与 Firefox sources 口径

`npm run zip` / `npm run zip:firefox` 产出三个 zip（版本号随 `package.json` 走）：

| 文件 | 用途 | 体积（0.1.3） |
| --- | --- | --- |
| `noah-0.1.3-chrome.zip` | Edge Add-ons（MV3）与 Chrome Web Store（同一个包，不提交） | 120.42 kB（123306 B） |
| `noah-0.1.3-firefox.zip` | Firefox AMO（MV2） | 120.29 kB（123182 B） |
| `noah-0.1.3-sources.zip` | 仅 AMO 审核按需上传 | 579.63 kB（593544 B，较 0.1.2 涨 8.56 kB） |

两点必须写清楚，避免审核或复核时误判：

- **sources.zip 不含商店截图**：`wxt.config.ts` 用 `zip.excludeSources: ['docs/store/screenshots']` 排掉了第三节那 8 张 PNG——它们是**提审材料**、不参与构建，留在里面会让 sources 从 0.5 MB 涨到 6.1 MB。审核若问「截图从哪来」，答：由 `scripts/capture-store-shots.mjs`（`--demo`）在本仓库真实界面上拍得，参数与画面见第三节，可原样复现。
- **sources.zip 仍含全部可重建源码**：`src/` 源码树、`package.json` / `package-lock.json`、`tsconfig` / `vitest` / `wxt.config.ts`、`scripts/`、`public/`、`docs/`（除截图）；不含 `.env`、`node_modules`、`.git`、`.output`、`.wxt`（由 `check:artifacts` 逐条断言）。

## 六、审核备注与权限说明（可直接粘贴）

**提交顺序**：AMO（已提交，2027-01-02）→ Edge Add-ons；Chrome Web Store 按产品决定不提交，`noah-0.1.3-chrome.zip` 在两边通用。三家的硬条件对照与现成表单文本见 [`compliance.md`](compliance.md)。

AMO 的「Notes to reviewer」、Edge 的「Notes for certification」都贴下面这段英文（Edge 可再附中文版）：

```text
Noah is a local-only browser extension: no account, no server, no analytics, no network
requests at runtime, and no remote code. Everything (settings, notes, plugin state,
bookmark rendering) stays in the browser's local storage. Permission justifications:

- storage: persist the user's own settings, notes and enabled-plugin state locally.
- contextMenus: build the action/page context menus (built-in actions plus commands
  contributed by the plugins the user has enabled).
- bookmarks: READ-ONLY. The new-tab page renders the user's bookmark tree as dock icons.
  The extension never creates, edits, moves or deletes bookmarks (no bookmarks.create /
  update / move / remove call exists in the codebase).
- tabs: needed for the tab guard. Chromium only populates lastAccessed when the tabs
  permission is granted, so without it the "idle for N minutes" calculation is impossible.
  We read url and lastAccessed, and set autoDiscardable=false so the browser does not
  discard tabs under memory pressure. The extension never closes, discards, freezes or
  reloads a tab.
- scripting (Chromium only, MV3): used exclusively to register the two optional "inject"
  plugins' content scripts at runtime via scripting.registerContentScripts. Nothing is
  registered unless the user enables such a plugin AND grants the optional host permission;
  registrations are removed when the plugin is disabled or uninstalled. The manifest
  declares no static content_scripts, and scripts run in the ISOLATED world only.
- optional_host_permissions "<all_urls>": declared as OPTIONAL only for those inject
  plugins. It is never granted by default and never requested on install; it is requested
  from a user gesture when the user enables an inject plugin, and can be revoked at any
  time from the extension's settings page.

Data collection: nothing is collected or transmitted (the extension makes zero network
requests). On AMO this is declared in the manifest via
browser_specific_settings.gecko.data_collection_permissions.required = ["none"].
```

中文版（Edge 用）：本扩展纯本地运行，无账号、无服务器、无统计、无任何网络请求，不加载远程代码；`bookmarks` 仅**只读**用于把书签渲染成程序坞图标（全仓无 `bookmarks.create/update/move/remove`）；`tabs` 仅用于读取 `lastAccessed` / `url` 并设置 `autoDiscardable=false` 阻止浏览器回收标签，从不关闭、丢弃、冻结或重载标签；`scripting` 仅在用户启用注入型插件并授予可选 host 权限后，通过 `scripting.registerContentScripts` 动态注册该插件的脚本（清单里没有任何静态 `content_scripts`，脚本只跑在 ISOLATED 世界），插件停用或卸载即注销；可选 `optional_host_permissions` 默认不授予、需用户手势授权、可随时撤销。

## 七、提交台账

| 商店 | 版本 | 提交日期 | 状态 | 回执 / 驳回理由 | 后续动作 |
| --- | --- | --- | --- | --- | --- |
| Firefox AMO | `0.1.2` | 2027-01-02 | 已提交，待人工审核 | 清单后台 `noah-desktop`，扩展 id `noah@futbyte.dev`，Developer Hub 流水号见 `developers/addon/noah-desktop/` | 等确认邮件；被驳回按理由改，通过后补 zh-CN 翻译与截图组 |
| Chrome Web Store | `0.1.2` | — | **可提交、不提交**（产品决定：该商店国内无法使用） | — | 物料与字段口径已按它的硬条件备齐（`compliance.md` §2、8.5），随时可提；不买开发者账号 |
| Edge Add-ons | `0.1.2` | 待提交 | 未提交（**阻塞：微软账号未登录 / Partner Center 开发者未注册**，见 Issue [#89](https://github.com/dukeJuniorYang/Noah/issues/89)）；**提交物料已备齐**（`screenshots/edge/{zh-CN,en-US}/` 四张 1280×800 + `public/icon-128.png`，字段口径见 8.4） | — | 登录微软账号并完成免费开发者注册后，上传 `noah-0.1.2-chrome.zip`；备注用第六节英文稿 + 中文版 |

### AMO 提交实况（2027-01-02）

实际走的表单取值，与上面第一~六节的差异只在这里，复审时按这张表看：

| 表单字段 | 实际提交值 | 备注 |
| --- | --- | --- |
| 分发方式 | On this site（listed） | 公开上架，非 unlisted/enterprise |
| 版本 / 包 | `0.1.2` / `noah-0.1.2-firefox.zip`（122795 B） | 自动校验 0 error、3 warning |
| Add-on URL（slug） | `noah-desktop` | `noah` 已被占用，AMO 当场报「This slug is already in use」，改用 `noah-desktop` |
| Name | `Noah` | 上传包内名称自动带入，未改 |
| Summary | en 短描述（99 字符，上限 250） | 包内 `description` 带入的是中文，已按 en 文案覆盖 |
| Description | en 详细描述（2104 字符） | 第二节文案原样 |
| Categories | Appearance / Bookmarks / Tabs（各 1） | AMO 分类表里没有 Productivity，按实际功能选这三项 |
| License | All Rights Reserved | 与仓库 `LICENSE`（源码可见、保留所有权利）一致 |
| Privacy Policy | 勾选 + `https://github.com/dukeJuniorYang/Noah/blob/main/docs/store/privacy.md` | 指向公开仓库里的 `privacy.md` |
| Support email / website | `futbyte@qq.com` / `https://github.com/dukeJuniorYang/Noah` | 账号本身已公开该邮箱 |
| Notes to Reviewer | 第六节英文成稿 + 两段补充 | 补充 1：`innerHTML` 警告来自 Vue 3 运行时（`src/` 内 0 匹配）；补充 2：sources.zip 在 GitHub Release 可下载 |
| Need to submit source code? | Yes → 上传 `noah-0.1.2-sources.zip`（526912 B） | 因为用了 Vite/Rollup 打包 + 压缩 + Vue SFC 编译；`README.md` 内含 Node ≥22 / npm ≥10 与 `npm install` + `npm run build:firefox` 步骤 |

> 3 条 warning 里唯一与拒绝风险相关的是 `Unsafe assignment to innerHTML`，已实测定位到打包后的 `useThemeMode-*.js`（Vue 运行时静态模板插入），扩展自身代码零匹配，已在 Reviewer Notes 里主动写明。

## 八、AMO 待办（#84）：locale 与媒体，2027-01-02 实测校正

**先看现状，再谈补什么**。下面这些不是从 API 状态码推断的，是在**登录状态**的 Developer Hub（`/developers/addon/noah-desktop/edit`）上逐字读到的：

| 项 | 实测值 |
| --- | --- |
| Status | **Awaiting Review**（待人工审核） |
| Listed Version | `0.1.2` |
| Last Updated | Jan. 2, 2027 |
| Default Locale | **中文 (简体)**（`zh-cn`） |
| `zh-cn` 一套 | Summary = 英文 99 字符句、Description = 英文全文 **2123** 字符（0.1.2 稿：仓库原文 2139 去掉 8 处硬换行的续行空格即 2123；0.1.3 新稿长度见 §8.2.1 开头那行注） |
| `en-US` 一套 | Name `Noah`、Summary = **另一版**英文 93 字符、Description **未创建**（表单里没有 `description_en-us` 字段） |
| Images | 只有 AMO 默认图标占位（自定义 icon 未上传）、Screenshots **0 张** |

**2027-01-02 二次复核（新一轮 DevHub 读取，结论未变）**：Status 仍是 `Awaiting Review`、Listed Version `0.1.2`、Last Updated `Jan. 2, 2027`；`zh-cn` 这一套的 Summary 仍是那句英文 `Tab guard, desktop-style new tab, notes and focus timer, plus a plugin market — all stored locally.`、Description 仍是英文全文；Add-on icon 一格为空、Screenshots 仍 0 张。**审核没有翻转，`en-US` 也没有凭空出现**——这两个绝对值不靠猜，每次复核都按这张表逐格读。

**2027-01-02 表单级复核（改口径的一条）**：前两次读的是 Overview 摘要页，看到的是「`en-US` 空」。直接读 `edit_describe/edit` 这个**真正的表单**后发现两处要更正——① `en-US` 不是空：`name_en-us` = `Noah`、`summary_en-us` = **93 字符的旧稿**（`Tab guard, desktop-style new tab, notes, focus timer and a plugin market — all stored locally`，没有 `plus`、结尾无句号），只是缺 Description；② `zh-cn` 的 Description 是 **2123** 字符，与仓库第二节的 2139 差 16——**这 16 不是内容漂移**，2027-01-02 逐段比过后确认：仓库那段是 34 行硬换行，其中 8 行是缩进续行（行首两个空格），提交后页面把续行按「空格」合并，每合并一处少 2 个字符（`\n` + 两个空格 → 一个空格），8 × 2 = **16**，合并后正好 2123，逐段长度与线上完全一致（首段 92+93+90 → 277、末段 106+16 → 123）。**所以线上英文 Description 与仓库原文逐字相同，此前「提交时手改」的判断是错的**；重贴时按仓库原文整段复制即可，不需要逐字校订，只要粘贴后确认字符数落在 2123（合并态）。**本段结论只对 0.1.2 稿成立**：0.1.3 稿把守护措辞统一成「关闭 / 丢弃 / 冻结 / 重载」四动词、并换掉「关于本版」末段，现稿 2432、合并态 2416（§8.2.1 开头注）。

所以「只补 zh-CN」这个说法是错的，真实缺口是**两套都要填**。原来那句「先落 `en-US` 再改 `zh-cn`、不留中间窗口」是**基于「两个 locale 分两次保存」的假设**——表单级实测推翻了这个假设：`edit_describe/edit` 是**一个表单里同时渲染 `_en-us` / `_zh-cn` / `_init` 三组字段**，只有一个 `Save Changes`，一次提交同时写两套，不存在「英文访客先看到中文」的中间态。顺序因此不再是正确性问题，只是操作习惯问题。

> 审核期间改 listing 这一点：本文件早前写过「会打回队列」，那只是按保守假设定的口径，未经实测；版号审核与产品页文案在 AMO 上是两件事。仍按已定案执行——**等审核结果出来再动**，不拿排队时间去赌。

### 8.1 第一步：`en-US` 一套（把现有英文搬过去）

| AMO 字段 | `en-US` 取值 |
| --- | --- |
| Name | `Noah` |
| Summary | `Tab guard, desktop-style new tab, notes and focus timer, plus a plugin market — all stored locally.`（这是 2027-01-02 提交时实际填的原文，逐字沿用，别改写） |
| Description | 第二节「详细描述」代码块原文，一字不改 |
| Categories | Appearance / Bookmarks / Tabs |
| License | All Rights Reserved |
| Email / Website | `futbyte@qq.com` / `https://github.com/dukeJuniorYang/Noah` |

> 这一步的实质不是「从零填英文」：`en-US` 已有 Name `Noah` 与 **93 字符旧稿** Summary，缺的是 Description。所以动作是「把 Summary 换成上表这句正式稿 + 补一份 Description」，见第九节执行卡第 2 步。

### 8.2 第二步：`zh-CN` 一套（换成中文）

| AMO 字段 | `zh-CN` 取值 |
| --- | --- |
| Name | `Noah` |
| Summary | `标签守护 + 桌面式新标签页 + 便签与专注计时 + 插件市场：四件事一个扩展，全部本地存储。`（47 字符，AMO 上限 250；整句粘贴，别让输入框截断） |
| Description | 第一节「详细描述」代码块原文。**末段「■ 关于本版」已随 `npm version 0.1.3` 换成 0.1.3 口径**（第一/第二节已就地更新，见 8.2.1 情形二），粘贴时整段带上，否则商店页写着 0.1.2、包里是 0.1.3，审核员会按「描述与包不符」提问 |
| Categories | Appearance / Bookmarks / Tabs（与 `en-US` 一致） |
| License | All Rights Reserved |
| Email / Website | 同上 |

#### 8.2.1 抬到 `0.1.3` 时两段末段的现成文案

**四段长度的计量口径（2027-01-02 统一后实测）**：按「整段粘贴进输入框的字符数（含换行）」算 —— `zh-cn` Description **860**（页面把 1 处缩进续行合并后显示 858）、`en-us` Description **2432**（8 处缩进续行合并后 2416）；两个 Summary 仍是 47 / 99。这是 `#108` 换掉「关于本版」末段、又统一守护措辞之后的数字，**旧稿的 754 / 2139 已作废**。复核命令见本节末尾。

两种情形对应两套文案，**按提交那一刻 `package.json` 的实际版本选**，别混用；两段都整段替换（含标题行），不要只改版本号——0.1.3 有用户可见的新能力，只改数字等于描述漏了新东西。

情形一（**已不适用**）：`package.json` 仍是 `0.1.2` → 第一/第二节维持 `v0.1.2` 原文。2027-01-02 已执行 `npm version 0.1.3`，第一/第二节末段已经换成下面的 0.1.3 文案，本节留在这里只是保留下次发版的选择依据。

情形二（**当前生效**）：已 `npm version 0.1.3` → 中文（第一节末段）：

```text
■ 关于本版
v0.1.3：标签守护的摘要开始按窗口分组——开了多个窗口时，设置中心逐窗显示「N 个标签、M 个闲置」，
一眼能看出是哪个窗口在堆积。守护仍然只提示——不关闭、丢弃、冻结或重载任何标签，权限面与上一版一致。
首个上架版本 v0.1.2 带来的中文/英文双语界面、Chrome / Edge（MV3）与 Firefox（MV2）单源码双目标不变。
```

英文（第二节末段）：

```text
■ About this release
v0.1.3: the tab guard digest is now grouped by window. With several windows open, Settings lists
"N open, M idle" per window, so you can see which window is piling up. The guard still only reports —
it never closes, discards, freezes or reloads tabs, and the permission set is unchanged. The bilingual
UI and the single-source build for Chromium (MV3) and Firefox (MV2) introduced in v0.1.2 both stay as is.
```

两套填完，切到 `en-US` 与 `zh-cn` 各看一遍产品页，确认语言不再串（产品页要审核通过后才公开）。

四段长度的复核命令（改文案后重跑，数字以它为准）：

```powershell
cd C:\programWorkStation\Noah
$f = '`' * 3
$t = Get-Content -LiteralPath docs\store\listing.md -Raw
function Get-Block([string]$m) { $i = $t.IndexOf($m); $a = $t.IndexOf($f, $i); $b = $t.IndexOf($f, $a + 3); return $t.Substring($a + 3, $b - $a - 3).Trim([char]13, [char]10) }
foreach ($m in @('**详细描述**：', '**Detailed description**：')) { $blk = Get-Block $m; "{0} 粘贴 {1} / 合并 {2}" -f $m, $blk.Length, ($blk -replace "(?m)\n  ", ' ').Length }
```

### 8.3 图标与截图（与 locale 无关，做一次就够）

| 项 | 取值 |
| --- | --- |
| Add-on icon | 上传 `public/icon-128.png`（128×128 PNG）——现在挂的还是 AMO 默认灰图标；控件是 `input[name=icon_upload]`，接受 png/jpeg |
| Screenshots | 8 张，`zh-CN` 与 `en-US` 各 4 张，顺序见下表；控件是 `input[name=uploads]`（多选），**每张必须填 caption**（Media 页提示 `Please provide a caption for this screen…`），文案取第三节表里对应那一格 |

截图文件已在仓库里：`docs/store/screenshots/{zh-CN,en-US}/01..04.png`，`--demo` 演示态、可原样复现（第三节）。**上传顺序按信息量排，不按文件名排**——AMO 把第一张当卡片封面。十二个动作的照做顺序见 **11.5**：

| 上传顺序 | 文件 | 为什么排这儿 |
| --- | --- | --- |
| 1 | `04-newtab.png`（1280×800 @2x） | 信息量最大、最能一眼说明「这是什么」，当封面 |
| 2 | `03-market.png` | 讲清插件市场这条差异化能力 |
| 3 | `02-options.png` | 设置中心 + 守护摘要，呼应权限说明 |
| 4 | `01-popup-wide.png`（2560×1600） | 弹窗的宽幅合成版，补一个入口视角；**与其余三张同比例**（更早那版 `01-popup.png` 是 640×536 窄图，不再使用，见 11.5） |

两套图都传：AMO 会按访问者语言取对应那一套。

### 8.4 Edge 用的 1280×800 一套（#88 已闭环；尺寸口径 2027-01-02 按官方文档校正）

Edge 的截图**不是"1280×800 起"，而是必须恰为 `1280×800` 或 `640×480`**，最多 6 张（官方文档 Step 7「Screenshots」）。所以「把 `01-popup.png` 换成 `01-popup-wide.png`、其余三张直接复用」这个旧口径是错的——那四张是 @2x（**2560×1600** 与 640×536），原样传会被表单判尺寸不符。

现成的一套放在 `docs/store/screenshots/edge/{zh-CN,en-US}/`，由仓库里那四张 @2x 用高质量双三次缩到 `1280×800` 得到（2:1 缩小，文字仍清晰；不引图像库，`System.Drawing` 一行画完）。弹窗窄图（640×536）**不进这一套**——它的比例与 1280×800 不同，硬缩会把人像和卡片拉变形：

| 上传顺序 | 文件（`screenshots/edge/<locale>/`） | 备注 |
| --- | --- | --- |
| 1 | `04-newtab.png` | 封面同 AMO |
| 2 | `01-popup-wide.png` | 弹窗的 1280×800 合成版（口径见第三节） |
| 3 | `03-market.png` | |
| 4 | `02-options.png` | |

Edge 其余必填/可选字段的取值（官方文档 Step 5–7）：

| 字段 | 取值 / 要求 | 我们的材料 |
| --- | --- | --- |
| 扩展徽标（Extension logo） | **每语言必填**，1:1，建议 300×300、最小 128×128 | 传 `docs/store/brand/icon-300.png`（300×300，由 `scripts/make-icon-master.ps1` 按 ui-spec §3.2 的配方重绘母版后降采样；与 `public/icon-128.png` 逐像素比对平均差 **1.3/255**，等于同一枚标识换了大尺寸，不是放大糊图） |
| 小型促销图（可选） | 440×280 | 未做，留空 |
| 大型促销图（可选） | 1400×560 | 未做，留空 |
| 短描述（Short description） | **从 manifest 的 `description` 读，不能单独改** | 已是 `extDescription`（zh「标签守护、桌面式新标签页、便签、专注计时与插件市场，数据只存本地」/ en 同源），要改就得重打包 |
| 描述（Description） | 每语言必填，**250–10000 字符** | 中文 860 字符、英文 2432 字符，达标 |
| 分类 | Productivity（效率） | — |
| 隐私页 | 用途声明 / 权限逐条理由 / 是否用远程代码 / 数据使用声明 / 隐私政策 URL | 第六节英文稿逐条覆盖；URL 用 `privacy.md` 的公开地址 |
| 认证测试备注 | Notes for certification | 第六节英文稿（可附中文版） |

`noah-<version>-chrome.zip` 是这次的上传物（MV3）；Edge 从包里读 manifest，所以改文案只能重打包，这一点与 AMO 相同。

### 8.5 Chrome Web Store 表单取值（不提交，仅备料）

Chrome 的字段与 Edge 高度重合，差别只在截图规格与三段政策文本。**不提交**，但备料齐全，改主意时不用返工。

| 字段 | 取值 / 要求 | 我们的材料 |
| --- | --- | --- |
| 上传包 | MV3 zip | `noah-<version>-chrome.zip`（与 Edge 同一个包） |
| 名称 | ≤ 45 字符 | `Noah`（包内 `__MSG_extName__` 解析后 4 字符） |
| 简短描述 | ≤ 132 字符，从 manifest `description` 读 | zh 32 / en 93 |
| 详细描述 | ≤ 16000 字符 | 第一 / 二节详细描述代码块 |
| 分类 | Productivity（效率） | — |
| 商店图标 | 128×128 | `public/icon-128.png` |
| 截图 | **1280×800 或 640×400**，最多 **5 张** | 复用 `docs/store/screenshots/edge/{zh-CN,en-US}/` 各 4 张（同为 1280×800，数量未超） |
| 小型宣传图 / 横幅 | 440×280 / 1400×560，均可选 | 留空 |
| 单一用途说明 | 必填 | `compliance.md` §2.3 第一段 |
| 权限理由 | 每个权限一条 | `compliance.md` §2.3 第二段（与第六节同源） |
| 数据使用（Data usage） | 收集 / 传输 / 出售 / 无关用途 / 信用判定 —— 全否 | `privacy.md` 第二节；不需隐私政策 URL |
| 远程代码 | 声明不使用 | 包内零网络、零 `eval`，`check:store` 逐目标断言 |

## 九、#84 执行卡：审核翻转后照做（不改代码、不重打包）

适用情形二（`package.json` 已是 `0.1.3`，见 8.2.1；2027-01-02 已执行 `npm version 0.1.3`）。整段是**控制台操作清单**，不涉及任何源码改动——`src/`、manifest、`package.json` 一律不碰，所以也不需要重跑 gate。

> **与发版动作的先后（2027-01-02 定案）**：本卡要在 **`0.1.3` 包已经传到 AMO 之后**再执行。仓库里 `package.json` 已是 `0.1.3`、第一/二节末段也写的是 0.1.3，若先改商店页、包还是 0.1.2，就成「描述 0.1.3、包 0.1.2」。整条顺序见 `docs/checklists/release-0.1.3.md` 的第 5 步与第 6 步（该文件是一页操作单：先传包、再改商店页）。四段正文怎么改也已是定案——**整段覆盖**，理由与动作见第十一节开头那段引注与 11.5。

**先记住这张表单的形状**（2027-01-02 表单级实测）：`/developers/addon/noah-desktop/edit_describe/edit` 是**一个表单、一个 `Save Changes`**，里面同时渲染三组字段——`*_en-us`（英文一套）、`*_zh-cn`（中文一套，当前默认）、`*_init`（新增 locale 用的空槽）。所以填两套语言**不用来回切 locale**，一次保存同时写两份，不存在「先填哪个」的顺序问题。

实测字段限长（`maxlength` 属性直读，不是猜的）：

| 字段 | DOM name | maxlength | 我们的长度 |
| --- | --- | --- | --- |
| Name | `name_en-us` / `name_zh-cn` | 50 | 4（`Noah`） |
| Slug | `slug` | 30 | 12（`noah-desktop`） |
| Summary | `summary_en-us` / `summary_zh-cn` | **250** | 99 / 47 |
| Description | `description_zh-cn` / `description_init` | **15000** | 2432 / 860 |
| 支持邮箱 | `support_email_*` | 100 | 14 |
| 支持网址 | `support_url_*` | 255 | 38 |

| 步 | 动作 | 做完当场回读校验 |
| --- | --- | --- |
| 1 | 打开 `https://addons.mozilla.org/en-US/developers/addon/noah-desktop/edit_describe/edit`（登录态） | 页面上同时出现 `name_en-us` 与 `name_zh-cn` 两组字段 |
| 2 | **en-US**：Summary 从 93 字符旧稿改成 **99 字符**正式句（8.1 原文，含 `plus`、结尾有句号）；Description 粘 **2432** 字符（第二节代码块原文） | 回读 `summary_en-us` 长度 99、`description_en-us` 出现且长度 2432 |
| 3 | **zh-cn**：Summary 换成 **47 字符**中文（8.2 原文）；Description 整段换成 **860** 字符中文（第一节原文，末段按 8.2.1 选情形） | 回读 47 / 860；末段「■ 关于本版」与包内版本一致 |
| 4 | 点一次 `Save Changes` | 页面跳到保存成功态；再读一遍两套长度与语言 |
| 5 | Images 页（`/edit_media/edit`）：`input[name=icon_upload]` 传 `public/icon-128.png` | Media 页该格显示新图标（不再默认灰） |
| 6 | Images 页：`input[name=uploads]`（多选，接受 png/jpeg）按 8.3 顺序传 `screenshots/<locale>/` 四张 ×2 套，**每张填 caption**（完整照做表见 11.5） | 回读 8 张、每张都带说明、首张 `04-newtab` |
| 7 | View Product Page 以 `en-US` / `zh-cn` 各看一遍 | 语言不串、图标与封面正常、末行版本与包一致 |

五个操作坑：

- **en-US 的 Description 目前没有独立字段**：当前表单里只有 `description_zh-cn`（英文全文 2123）与一个空的 `description_init`，**没有 `description_en-us`**。第 2 步要把英文 Description 放进去时，先填那个空的 Description 框再保存，保存后回读是否出现 `description_en-us`；这一步是整张卡里唯一「字段可能不按预期出现」的地方，以保存后的回读为准，不要凭界面猜。
- **截图上必须填 caption**（Media 页有 `Please provide a caption for this screen…`），文案取第三节表里对应那一格（zh 图配中文、en 图配英文），别留空。
- **`?lang=en-us` 与 `#en-us` 都不改变这个表单渲染的字段集**（实测两次读取字段名完全一致：`_en-us` + `_zh-cn` + `_init`）。它们是侧栏本地化入口，不是这个表单的开关——别为了「切语言」去改地址栏。
- **Summary 上限 250 / Description 上限 15000**，47 / 99 / 860 / 2432 都远低于上限，不会被截断；粘贴时别带上 Markdown 反引号与列表符号。
- **图标与截图缩略图有缓存**：判断「有没有传上」看 Media 页，不看产品页；产品页要刷新一次才看得到新图。

复核时机：AMO 审核通过（收到邮件 / DevHub 的 Status 变成 `Approved` 或产品页公开）之后再动；审核期间不改产品页这条定案不变（理由见第八节那段注）。

三条现成文本（单用途 / 权限理由 / 数据使用）都在 `compliance.md` §2.3，提交时整段复制，不要按记忆重写——Chrome 与 Edge 的权限理由必须是同一份口径，否则两家审核对同一权限给出不同理解。

## 十、Edge 提交卡（Partner Center 八步；账号侧由人工完成，仓库不代提交）

依据 Microsoft Learn《Publish a Microsoft Edge extension》的 Step 1–8（2027-01-02 逐条读过）。这一节只写「点哪里、填什么、回读什么」，物料路径与字段取值在第五、8.4 节，三段政策文本在 `compliance.md` §2.3。

**前置（账号侧，人工）**：登录 Partner Center → `Home` → `Workspaces` → **Edge** 卡片 → `Overview` → `Create new extension`。未登录时会 302 到 `login.microsoftonline.com`，这一步只能在你的会话里做。

| 步 | 页面 / 动作 | 我们的取值 | 回读校验 |
| --- | --- | --- | --- |
| 1 | 准备包：`.output/noah-0.1.3-chrome.zip` | MV3 包，与 Chrome 共用 | zip 内 `manifest.json` 的 `manifest_version` = 3 |
| 2 | `Create new extension` | — | 进入 `Upload package (.zip file)` 页 |
| 3 | 上传 zip（拖拽或 `Browse your files`） | 同上 | 包校验通过并列出；失败按报错改包重传 |
| 4 | `Availability` | Visibility **Public**；Markets 保持默认 241 全选 + 勾「future market」 | 两处均显示默认全选 |
| 5 | `Properties` | Category **Productivity**（必填）；Website `https://github.com/dukeJuniorYang/Noah`；Support contact `futbyte@qq.com`；**Mature content 不勾** | Category 有值、成熟内容未勾 |
| 6 | `Privacy` 五段 | Single Purpose = `compliance.md` §2.3 第一段；Permission justification = 五条逐权限（storage / contextMenus / bookmarks / tabs / scripting）；**Are you using remote code? → No**；Data usage 数据类型**一个都不勾**、下方认证框全勾；Privacy policy URL = `https://github.com/dukeJuniorYang/Noah/blob/main/docs/store/privacy.md` | 五段都无红字，remote code = No |
| 7 | `Store listings` → 每语言 `Edit details` | 包内有两个语言，**两行都要 Complete**：中文（简体）Description 860 字符 + logo `brand/icon-300.png` + `screenshots/edge/zh-CN/` 四张；English (United States) Description 2432 字符 + 同一 logo + `screenshots/edge/en-US/` 四张 | 两行状态都变 Complete；Description 每语言 ≥ 250 |
| 8 | `Certification notes` → 提交 | 第六节英文稿 + 中文版 | 提交后 `Extension overview` 显示 In review |

五条官方细节（文档原文，容易记反的）：

- **截图是「可选」，一旦提供就必须是 `640×480` 或 `1280×800`，最多 6 张**——不是「必须 6 张」。我们两套各 4 张 1280×800。
- **Description 与 Extension logo 是「每语言必填」**；Extension name 与 Short description 只需「至少一个语言」有值，而且这两项**从包内 manifest 读、不可在后台改**（要改只能重打包）。
- **logo 推荐 300×300、最小 128×128、比例 1:1，每语言一份**；传完可用 `Duplicate` 复制到另一语言，不必重复上传。
- **小型促销图 440×280 / 大型 1400×560 都是可选**，我们留空。
- **语言列表由包内 `_locales` 决定**（我们 zh_CN + en → 两行），只填一行时提交按钮不会放行。

三个操作坑：Description 少于 250 字符会当场报字段错误（860 / 2432 安全）；两台机器同时开着同一个扩展的草稿页会互相覆盖草稿，退出前先 `Save draft` 或关页；`Publish` 是最后一步且不可撤回（本仓库定案**不代提交**，由人工点）。

## 十一、AMO #84 收录包（审核翻转后照着粘，现在不动线上）

第九节是「怎么操作」，这一节是「粘什么」。全部内容在审核翻转前**只准备、不落地**（定案：审核期间不改产品页）；翻转后也**不是第一件事**——先把 `0.1.3` 包传上去，再来粘，理由见第九节开头那段注。

> **定案（2027-01-02）：四段正文整段覆盖，不做「只改末段」。** 翻转后把 `summary_zh-cn` / `description_zh-cn` / `summary_en-us` / `description_en-us` 四段**全量换成仓库现稿**，不回退到线上 0.1.2 的措辞。理由有两条：① 0.1.2 的英文稿只有两动词（`never closes or discards`）、中文稿拿「不休眠」当卖点，而 M7-7 早已删掉 `discard`，留着旧措辞等于对外承诺一件不存在的动作；② 只换末段会造出「前三段旧、末段新」的拼接稿，两套语言的产品页从此长期各说一半，下次审核没人能判断哪句是准的。整段覆盖后线上与仓库逐字一致，11.5 第 1–5 行就是这套动作。**覆盖完成后要在 `CHANGELOG.md` 的 `[0.1.3]` 段补一条运营动作**（「AMO 产品页四段已整体覆盖为 0.1.3 稿」）——这是对外可见的状态变更，漏记以后没人能对上审核时间线；写法见操作单第 7 步。

### 11.1 2027-01-02 再复核：三条读数

| 读数 | 值 |
| --- | --- |
| Status | `Awaiting Review`（第三个日期复核，仍未翻转） |
| Listed Version / Last Updated | `0.1.2` / `Jan. 2, 2027` |
| 语言 | Default `中文 (简体)`；`en-us` 在 **Existing Locales** 列表里（不是 New Locales），说明这一套确实已建 |
| `zh-cn` Summary / Description | 英文 99 字符 / 英文 **2123** 字符（与仓库逐字相同，见 §8 的 16 字符更正） |
| Add-on icon / Screenshots | 空 / 0 张 |

### 11.2 四段正文的最终取值（粘这一版，别再改）

| 字段 | 长度 | 取哪一段 |
| --- | --- | --- |
| `summary_zh-cn` | 47 | 第一节「短描述」那一行中文 |
| `description_zh-cn` | 860 | 第一节「详细描述」代码块全文（含 `■` 分段与空行） |
| `summary_en-us` | 99 | 第二节短描述：`Tab guard, desktop-style new tab, notes and focus timer, plus a plugin market — all stored locally.` |
| `description_en-us` | 2432（粘贴后合并态 2416） | 第二节「详细描述」代码块全文 |

`en-US` 那句 **93 字符旧稿到此作废**（`…notes, focus timer and a plugin market…`，无 `plus`、结尾无句号），换 99 字符正式句——两者差 6 个字符，旧稿是更早一版的短描述，不是「另一种写法」，没必要保留。

### 11.3 八张截图的 caption（AMO 逐张必填，此前一直没写）

中文四张（`docs/store/screenshots/zh-CN/`）：

- `01-popup-wide`：弹窗一眼看清状态，一键启用或暂停，主题三态切换。
- `02-options`：设置中心左栏项目 + 搜索直达，插件配置走同一套母版。
- `03-market`：插件市场分发现 / 扩展 / 主题，详情页写明能力与权限。
- `04-newtab`：桌面式新标签页：菜单栏、时钟、专注计时与书签程序坞。

英文四张（`docs/store/screenshots/en-US/`）：

- `01-popup-wide`：State at a glance — one switch to enable or pause, theme in three modes.
- `02-options`：Settings with a sidebar and search; plugin settings share one template.
- `03-market`：Market split into Discover / Extensions / Themes, capabilities spelled out per plugin.
- `04-newtab`：A desktop-style new tab: menu bar, clock, focus timer and a bookmark dock.

### 11.4 三轮操作与回读

1. **文本**：`edit_describe/edit` 一个表单三组字段（`_en-us` / `_zh-cn` / `_init`），四段一次贴完，点一次 `Save Changes`；回读四段长度应为 47 / 860 / 99 / 2432 或 2416。
2. **图标**：Images 页 `input[name=icon_upload]`，传 `docs/store/brand/icon-300.png`；回读 Media 页出现自定义图标（不看产品页，产品页有缓存）。
3. **截图**：`input[name=uploads]` 多选一次传四张，**每张都填 caption**（取 11.3 的对应那一格），再切 `en-US` 传另一套；回读 Media 页 8 张且每张有 caption。
4. **回填**：三项都回读通过后，在 `CHANGELOG.md` 的 `[0.1.3]` 段补一条运营动作（「AMO 产品页四段已整体覆盖为 0.1.3 稿」），连同台账与沿革一起记（模板见操作单第 7 步）。

回读完成后才动第九节第 6 步（`Save Changes` 之后的整体复查）。任何一步回读不符，先按第九节「五个坑」排查，不要连续重试覆盖。

### 11.5 粘贴顺序表（一页照做，不必回翻 11.2 / 11.3）

**前提**：`0.1.3` 包已经传上去（操作单第 5 步），且回读 `Listed Version` **仍显示 `0.1.2`**——这是正常的，新版本在队列里。此时才动产品页。四段是**整段覆盖**（定案见本节开头那段引注），不是「只改末段」。

两个页面、十二个动作，**从上往下做**，每行做完就地回读：

| # | 页面 / 控件 | 字段 | 粘什么（来源） | 长度 / 尺寸 | 当场回读 |
| --- | --- | --- | --- | --- | --- |
| 1 | `/edit_describe/edit` | `summary_zh-cn` | §1「短描述」那一行 | **47** | 输入框值长度 47 |
| 2 | 同页 | `description_zh-cn` | §1「详细描述」代码块**整段**（含 `■` 与空行） | **860**（合并态 858） | 首句 `Noah 是一个「管住浏览器日常」的扩展` |
| 3 | 同页 | `summary_en-us` | §2 短描述那一句（含 `plus`、结尾有句号） | **99** | 与 §2 逐字一致 |
| 4 | 同页 | `description_en-us` | §2「Detailed description」代码块**整段** | **2432**（合并态 2416） | 首句 `Noah keeps the everyday parts of browsing` |
| 5 | 同页 | `Save Changes` | **只点这一次**，四段一次写完两套语言 | — | 页回到保存成功态，重读四个字段长度 |
| 6 | `/edit_media/edit` | `input[name=icon_upload]` | `docs/store/brand/icon-300.png` | 300×300 | Media 页该格不再是默认灰图标 |
| 7 | 同页 | `input[name=uploads]`（先 `zh-CN` 一套）第 **1** 张 | `screenshots/zh-CN/04-newtab.png` + 11.3 中文 caption | 2560×1600 | 出现在列表首位（AMO 把第一张当封面） |
| 8 | 同页 | 第 **2** 张 | `screenshots/zh-CN/03-market.png` + caption | 2560×1600 | 有 caption，无空行 |
| 9 | 同页 | 第 **3** 张 | `screenshots/zh-CN/02-options.png` + caption | 2560×1600 | 同上 |
| 10 | 同页 | 第 **4** 张 | `screenshots/zh-CN/01-popup-wide.png` + caption | 2560×1600 | 四张齐全、顺序对 |
| 11 | 同页 | 切 `en-US` 再传 | `screenshots/en-US/` 同序四张 + 11.3 英文 caption | 2560×1600 | 8 张、每张都有 caption |
| 12 | `View Product Page` | `en-US` 与 `zh-cn` 各看一遍 | — | — | 语言不串、图标与封面正常、末行版本与包一致 |

三条容易做反的：

- **上传顺序按 §8.3，不按文件名**：第一张是 `04-newtab`（信息量最大、当封面），`01-popup` 系列放最后。
- **第 4 张用 `01-popup-wide.png`**（2560×1600，与其余三张同比例），§8.3 表里较早写的 `01-popup.png`（640×536 窄图）不再使用——它的 caption 在 11.3 里也没有对应条目。
- **`Save Changes` 只点一次**：四段已在一个表单里，点第二次不会「按语言分写」，只会把当前值再写一遍；真正的风险是**保存后才发现粘错**——那也只能再粘一次覆盖，没有撤销。所以第 5 行之前先把 1–4 行的长度回读做完。
