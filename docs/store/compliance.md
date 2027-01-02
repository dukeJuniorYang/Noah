# 三商店上架合规矩阵（Chrome Web Store / Firefox AMO / Edge Add-ons）

> 建立：2027-01-02。口径：**「可以上架」= 包体、清单、权限面、隐私披露、提审素材五件事都满足三家官方文档里写死的硬条件，且有一台机器能自动复核**。**不包含真的提交**——三家控制台里的动作仍是人工完成，本文件不替代控制台。
> 与之配套的自动复核：`npm run check:store`（`scripts/check-store-compliance.mjs`，gate 第 11 步）。文档说「达标」不算数，脚本绿才算。

## 0. 一句话现状

| 商店 | 包体 | 材料 | 账号侧 | 结论 |
| --- | --- | --- | --- | --- |
| Firefox AMO | `noah-<v>-firefox.zip`（MV2） | 文案 / 两套截图 / `sources.zip` 齐 | 已有账号，`0.1.2` 已提交待审 | **已提交**，等审核 |
| Edge Add-ons | `noah-<v>-chrome.zip`（MV3，与 Chrome 同一个包） | 文案 / `screenshots/edge/` 四张 1280×800 / `brand/icon-300.png` | 缺微软账号 + Partner Center 免费开发者注册（[#89](https://github.com/dukeJuniorYang/Noah/issues/89)） | **可提交**，卡账号 |
| Chrome Web Store | 同上 MV3 包 | 文案可复用，截图复用 `screenshots/edge/`，图标用包内 128 | 需开发者账号（一次性注册费） | **可提交、按决定不提交** |

产品决定不变：Chrome Web Store **不上架**（该商店在国内无法使用）。变的是工程口径——从「Chrome 不在范围内、不用管」改成「**保持随时可提交**」：清单形态、权限面、隐私披露、素材规格全部按 Chrome 的硬条件准备，只是最后那一步提交不做。这样将来若改主意，不需要返工重做清单。

## 1. 三家共同的红线（碰了就拒，不是警告）

| 要求 | 我们的做法 | 谁钉住的 |
| --- | --- | --- |
| 禁止远程代码 | 全仓零网络请求：设置、便签、插件状态全在 `storage.local`；无 CDN、无 `import()` 远端、无 `eval` | `check:store` 扫产物 js（`eval(` / `new Function(` / `setTimeout("…")`）与 html（`<script src="http…">`），两目标各一条 |
| 禁止混淆 | 只有 Vite/Rollup 的常规压缩（minify），无字符串加密、无控制流平坦化；AMO 另传 `sources.zip` 供重建 | 人工核对 + `sources.zip` 产物断言（`check:artifacts`） |
| 权限最小化 + 逐条用途 | 5 格权限全部有真实消费方，注释写在 `wxt.config.ts` 原位；`alarms` / `notifications` 已摘 | `check:store` 权限白名单 + `check:artifacts` 权限矩阵 |
| 不声明必授的 host 权限 | 只有 `optional_host_permissions: ['<all_urls>']`，用户手势授权、可随时撤销 | `check:store` 断言 `host_permissions` 不存在 |
| 单一用途 | 「本地优先的浏览器效率套件：标签守护 + 桌面式新标签页 + 插件市场」，一句话可讲完，无第二条主线 | §2.3 现成文本（Chrome 表单要填） |
| 隐私披露与实现一致 | `docs/store/privacy.md` 逐权限写用途、写清「零网络、零采集、本地留存」 | 人工核对 + AMO 包内 `data_collection_permissions.required = ['none']` |

## 2. Chrome Web Store

### 2.1 包体硬条件

| 条件 | 官方口径 | 我们的产物 |
| --- | --- | --- |
| 清单版本 | 新提交必须 MV3 | `.output/chrome-mv3/manifest.json` → `manifest_version: 3` |
| 名称长度 | ≤ 45 字符 | `extName` = `Noah`（4） |
| 简短描述长度 | ≤ 132 字符 | `extDescription` zh 32 / en 93 |
| 图标 | 需 128×128，建议同时给 16 / 32 / 48 | 16 / 32 / 48 / 96 / 128 五枚，尺寸逐一断言 |
| 结构 | 必须有可点开的 toolbar action 与选项页 | `action.default_popup` + `options_ui`，两个 html 都断言存在 |

### 2.2 商店页素材

| 素材 | 要求 | 我们的材料 |
| --- | --- | --- |
| 图标 | 128×128 PNG | `public/icon-128.png` |
| 截图 | **1280×800 或 640×400**，最多 **5 张** | 直接复用 `docs/store/screenshots/edge/{zh-CN,en-US}/`（同为 1280×800，4 张，未超 5） |
| 小型宣传图 | 440×280（可选） | 未做，留空 |
| 横幅图 | 1400×560（可选） | 未做，留空 |
| 视频 | 可选 | 无 |

### 2.3 表单要填的三段文本（现成，直接粘）

**单一用途（Single purpose）**

```text
Noah is a local-first browser productivity suite with one purpose: give the new tab and
the tab bar a desktop-like, self-hosted workspace. It does three things on that single
axis — (1) a tab guard that keeps tabs from being discarded by the browser, (2) a
desktop-style new tab page (clock, focus timer, notes, bookmark dock), and (3) a plugin
market whose plugins only recombine those built-in capabilities. It has no second,
unrelated purpose: no ad blocking, no download management, no password handling.
```

**权限用途（每个权限一条，与 `privacy.md` 第三节、`listing.md` 第六节同源）**

```text
storage — persist the user's own settings, notes and enabled-plugin state locally.
contextMenus — build the action/page context menus (plugin-contributed commands).
bookmarks — READ-ONLY: render the bookmark tree as dock icons on the new tab page; the
  codebase contains no bookmarks.create/update/move/remove call.
tabs — tab guard: read lastAccessed and url, and set autoDiscardable=false so the browser
  does not discard the tab. The extension never closes, discards, freezes or reloads a tab.
scripting — register the optional "inject" plugins' content scripts at runtime, only after
  the user enables such a plugin AND grants the optional host permission.
optional_host_permissions "<all_urls>" — requested from a user gesture for inject plugins
  only; never granted on install, revocable at any time from the settings page.
```

**隐私实践（Data usage）**：数据收集 / 数据传输 / 出售 / 用于无关目的 / 用于判定信用 —— **全部「否」**；不需要填隐私政策 URL（不收集个人数据），但仓库里 `docs/store/privacy.md` 有公开地址，愿意填也可以填。

### 2.4 Chrome 侧的真实差距

| 项 | 差距 | 处理 |
| --- | --- | --- |
| 截图规格 | Chrome 允许 `640×400`，Edge 允许 `640×480`；`1280×800` 是两边交集 | 复用 Edge 一套即可，不另做 |
| 截图数量 | Chrome 上限 5 张、Edge 6 张 | 现有 4 张，两边都不超 |
| 开发者账号 | 需注册并支付一次性费用 | **账号侧，不做**（不提交） |
| 商店分类 | Chrome 分类表与 Edge 不同名 | 提交时按控制台选项选「Productivity / 效率」，与 Edge 同义 |

## 3. Firefox AMO

| 条件 | 官方口径 | 我们的现状 |
| --- | --- | --- |
| 清单版本 | MV2 与 MV3 都收 | MV2（`browser_action` / `background.scripts`），MV3 迁移是独立议题，不在本次范围 |
| 固定扩展 id | 建议 but 必须稳定 | `browser_specific_settings.gecko.id = noah@futbyte.dev`，断言存在 |
| 最低版本 | 需能被旧版解析 | `strict_min_version: 115.0` |
| 数据收集声明 | **2025-11-03 起新提交强制** | `data_collection_permissions.required = ['none']`，与 `privacy.md` 逐条一致 |
| 源码提交 | 用构建工具就必须交 | `noah-<v>-sources.zip`，排除商店截图（8 张 @2x 会让它从 0.57 MB 涨到 6 MB） |
| 静态检查 | AMO 会跑 linter，warning 不拦但会展示 | 实测 `0 error / 3 warning`，唯一相关的一条 `Unsafe assignment to innerHTML` 来自 Vue 3 运行时的静态模板插入，`src/` 内零匹配，已在 Reviewer Notes 主动写明 |

AMO 侧剩下的**不是合规问题**，而是 listing 内容问题（见 `docs/store/listing.md` §8–§9，已按 2027-01-02 的**表单级实测**改写）：`en-US` **不是空的**（Name = `Noah`、Summary 是 93 字符旧稿、缺 Description）；`zh-cn` 的 Summary 是 99 字符英文句、Description 是 **2123** 字符英文（0.1.2 稿；0.1.3 稿统一守护措辞后为 860 / 2432，见 `listing.md` §8.2.1 的长度口径注），自定义图标未上传、Screenshots 0 张。这四项属于 #84，等审核结果出来再动，避免在排队期间改产品页。

## 4. Edge Add-ons

| 条件 | 官方口径 | 我们的材料 / 断言 |
| --- | --- | --- |
| 清单版本 | MV3 | 与 Chrome 同一个 `noah-<v>-chrome.zip` |
| 截图 | **可选**；一旦提供必须恰为 `1280×800` 或 `640×480`，最多 6 张 | `screenshots/edge/{zh-CN,en-US}/` 各 4 张 1280×800，`check:store` 逐张读 PNG IHDR 校验 |
| 徽标 | **每语言必填**、1:1、建议 300×300、最小 128×128 | `docs/store/brand/icon-300.png`（300×300，`scripts/make-icon-master.ps1` 可复现，与 128 逐像素平均差 1.3/255），传完可 `Duplicate` 到另一语言 |
| 描述 | **每语言必填**，250–10000 字符 | zh 860 / en 2432 |
| 扩展名 / 短描述 | 只需**至少一个语言**有值，且从 manifest 读、表单改不了 | `extName` / `extDescription`，要改得重打包 |
| 分类 | Properties → Category **必填** | Productivity |
| 隐私声明 | 五段：单一用途 / 逐权限理由 / 是否远程代码 / 数据使用 / 隐私政策 URL | `listing.md` 第六节英文稿 + 中文版；三段文本见本文 §2.3 |
| 促销图 | 440×280、1400×560（均可选） | 留空 |
| Notes for certification | 建议填（Step 8 提交前） | 第六节英文稿，可附中文 |

Edge 的唯一阻塞是账号：微软账号登录 + Partner Center 免费开发者注册。物料与字段口径已齐（`listing.md` §8.4），**逐步骤的点选清单见 `listing.md` §10**（Step 1–8 的页面顺序、每语言填什么、五条容易记反的官方细节）。

## 4.1 三家的一处共同误读（已纠正）

「截图必须 N 张」这个说法三家都不对：Edge 是**可选、上限 6**，AMO 不卡尺寸也不强制张数，Chrome 上限 5。真正「必填」的是图标（Edge 每语言一份）与描述（Edge 每语言 250–10000）。`check:store` 因此只断言「若存在则尺寸合法、数量在区间内」，不把「张数不足」判成失败。

## 5. 差距台账（按「会不会被拒」排序）

| # | 项 | 影响 | 状态 |
| --- | --- | --- | --- |
| S-1 | Chrome 单用途 / 权限理由 / 隐私实践三段文本此前没写成可直接粘的稿 | 提交时临时写 → 口径走样 | ✅ 本文 §2.3 |
| S-2 | 三家要求此前散在 `listing.md` 各处，无一份对照表 | 复核时靠翻文档 | ✅ 本文 §1–§4 |
| S-3 | 合规检查靠人眼，`check:artifacts` 只管体积/权限/包内文件 | 改清单或换截图后无人复核尺寸与 `__MSG__` 解析 | ✅ `check:store` 56 条断言进 gate |
| S-4 | Edge 截图规格曾是错的（按「1280×800 起」理解） | 上传会被表单判尺寸不符 | ✅ 已按官方文档改为「恰为 1280×800 或 640×480」并补齐物料（#101） |
| S-5 | Chrome 被当成「不在范围」，`listing.md` 写着「已不适用」 | 真改主意时要重新过一遍清单 | ✅ 已改为「可提交、不提交」，素材对齐 |
| S-6 | AMO listing 四缺口（en-US 空 / zh-cn 挂英文 / 无自定义图标 / 0 截图） | 影响的是**展示**，不是审核通过 | ⏳ #84，等审核翻转 |
| S-7 | Edge / Chrome 开发者账号 | 外部前置 | ⏳ 不做（不提交） |
| S-8 | AMO linter 3 条 warning 未在仓库内复现 | 审核可能追问 | ⏳ 可选：接 `web-ext lint`，需新增依赖与许可证复核，暂不做 |
| S-9 | Edge 只有「字段取值表」，没有逐步骤点选卡；且把「截图可选」误写成「必须」 | 真去 Partner Center 时不知下一步点哪里，且以为张数不够不能提交 | ✅ `listing.md` §10 八步卡 + 本文 §4.1 纠正（2027-01-02） |

## 6. 自动复核：`npm run check:store`

`scripts/check-store-compliance.mjs` 从**真实产物**（`.output/`）和**真实素材**（`docs/store/`）读，不读文档结论。56 条断言分七组：

1. 产物存在、两目标 manifest 版本号 SemVer；
2. `__MSG_extName__` / `__MSG_extDescription__` 在 `public/_locales/*` 里都能解析，且 name ≤ 45、description ≤ 132（逐 locale）；
3. 图标 16/32/48/128 文件存在且 PNG IHDR 宽高与键名一致；`newtab` / `options` 入口在产物里真实存在；
4. Chrome/Edge：MV3、`action`、`background.service_worker`、权限在白名单内、无必授 host 权限、可选 host 只有 `<all_urls>`；
5. Firefox：MV2、固定 `gecko.id`、`strict_min_version`、`data_collection_permissions.required == ['none']`、不声明 MV2 没有的 `scripting`；
6. 远程代码：两目标产物 js 无 `eval(` / `new Function(` / `setTimeout("…")`，html 无外链脚本；
7. 素材：`screenshots/edge/<locale>/` 每张恰 1280×800 或 640×480 且 1–6 张、`brand/icon-300.png` 恰 300×300、`public/icon-128.png` 恰 128×128、两个 zip 存在。

失败退出码 1，逐条打印 `✗` 与命中的文件，不出「大概没问题」这种结论。

## 7. 明确不做

- **不提交任何商店**：AMO 已有提交在审，Edge / Chrome 只准备材料。`wxt submit` 仍然不用。
- **不买 / 不注册开发者账号**（Chrome 一次性费用、Edge Partner Center）：属账号侧，非工程侧。
- **不改 MV2 → MV3**：Firefox 侧 MV2 仍是 AMO 接受形态，迁移会牵动 `scripting` 能力门与真机回归，独立评估。
- **不加网络能力**：三家都允许，但我们「零网络」的定位决定了不引；一旦要引，`privacy.md`、`data_collection_permissions`、Chrome 隐私实践三段文本必须同时改。

## 8. 复现命令

```powershell
cd C:\programWorkStation\Noah
npm run build; npm run build:firefox; npm run zip; npm run zip:firefox
npm run check:store
```

只跑合规复核（已有产物时）：`node scripts/check-store-compliance.mjs`。
