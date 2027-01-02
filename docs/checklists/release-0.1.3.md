# 0.1.3 发版清单

> 建立于 2027-01-02。背景：`0.1.2` 已提交 AMO 待审，之后又合入了 #87（守护按窗口分组）与 #88（弹窗 1280×800 合成图），用户定案**不单独发版，攒到 #84（AMO 补 locale 与媒体）补完再一次性发 `0.1.3`**。
> 这份清单只解决一件事：发版当天不需要再做任何决定，只剩照做与核对。

## 前置条件（两条都满足才开工）

1. **AMO 审核已通过**：DevHub 状态从 `Awaiting Review` 变为 `Approved`（或收到 Mozilla 邮件）。审核期间上传新版本会把队列位置重置，白等一轮。
2. **#84 的收录包已备好（不是"已做完"）**：四段正文、8 张 caption、图标路径都在 `docs/store/listing.md` 第十一节；**实际填进 DevHub 要等 0.1.3 包先传上去**（顺序见 §四）。

> **顺序定案（2027-01-02，用户选 A）**：审核通过当天，**先传 `0.1.3` 包、再改商店页文案**，同日完成 #84 与台账。理由写在 §四 开头——仓库 `package.json` 已是 `0.1.3`，先改文案会造出「描述 0.1.3、包 0.1.2」的错位。

## 一、版本与文案对齐（7 个文件，漏一处就是"包与描述不符"）

> **执行状态（2027-01-02）**：本节 7 个文件已全部按表改完（`npm version 0.1.3 --no-git-tag-version` 已跑，`package.json` 与 `package-lock.json` 两处都是 `0.1.3`），产物已重建为 `noah-0.1.3-*.zip`。**§三（tag / Release）与 §四（AMO 上传新版本 + 补 #84）仍未执行**——前置条件（审核通过）没变，本节先落地只为「翻转当天不用再改文件」。发版当天从 §二 门禁开始核对，然后按 §三 → §四 的顺序走，§四 内部顺序见该节开头。

| # | 文件 | 改什么 |
| --- | --- | --- |
| 1 | `package.json` | `version` → `0.1.3` |
| 2 | `package-lock.json` | 同上，**两处**（根 `version` 与 `packages[""].version`），由 `npm version` 自动完成 |
| 3 | `CHANGELOG.md` | `## [Unreleased]` 归档为 `## [0.1.3] - <发版日>`，并在顶部重开一个空的 `## [Unreleased]` |
| 4 | `docs/store/listing.md` | **一个文件里 5 个落点，见下表**（只改第一节是不够的） |
| 5 | `docs/README.md` | 两行索引里的 `v0.1.2` 标签（`store/listing.md` 与 `store/privacy.md`） |
| 6 | `docs/store/privacy.md` | 头部 `版本：v0.1.2（2027-01-02）` 一行 |
| 7 | `docs/ui-spec.md` | 头部 `适用版本：0.1.2` |

**`listing.md` 的 5 个落点**（2027-01-02 复核 `git grep 0\.1\.2` 补出后 4 条，原清单只写了第 1 条）：

| # | 位置 | 改什么 |
| --- | --- | --- |
| 4-1 | 第一节「■ 关于本版」（约行 43–44） | 整段换成 0.1.3 口径，现成文案见第八节 8.2 |
| 4-2 | 第二节「■ About this release」（约行 92–94） | 同上英文版，文案见 8.2 |
| 4-3 | 第四节提审对照表「Firefox → Sources」（约行 135） | `noah-0.1.2-sources.zip` → `noah-0.1.3-sources.zip` |
| 4-4 | 第五节上传物表（约行 145–149） | 表头 `体积（0.1.2）` → `体积（0.1.3）`，三行文件名换 `0.1.3`，体积按当次 `zip` 实测值回填 |
| 4-5 | 第六节「提交顺序」那句（约行 158） | `noah-0.1.2-chrome.zip` → `noah-0.1.3-chrome.zip` |

**不动**（历史记录，改了就是造假）：`docs/plan-2027-01.md`、`docs/checklists/roadmap.md` 的历史行；`listing.md` 第七节台账（约行 199/201）与「AMO 提交实况」段（约行 210/220/231）——那是 `0.1.2` 提交时的事实，`0.1.3` 只**新增**一行台账，不回头改旧行。第八节 8.1/8.2 的取值口径也不随版本改，只有 8.2 里那句"版本号例外"的提醒本身需要跟着核对一遍。

```powershell
cd C:\programWorkStation\Noah; npm version 0.1.3 --no-git-tag-version
```

跑完确认 lock 里两处都跟上了：

```powershell
cd C:\programWorkStation\Noah; Select-String -Path package.json,package-lock.json -Pattern '"version": "0\.1\.3"'
```

## 二、门禁与真机（数字对不上就停）

```powershell
cd C:\programWorkStation\Noah; npm run gate
```

预期：十一步全绿；单测 **≥ 300**；`check:artifacts` 报的包体 ≤ 340 kB、zip ≤ 124 kB；许可证 270 包无强 copyleft；`check:store` 56 条断言全绿（三商店合规，见 `docs/store/compliance.md`）。`0.1.2` 之后合入 #87 的实测基线是单测 300、包体 337.19 / 336.79 kB、**增长 103.59 / 103.19 kB（余量只剩 2.41 / 2.81 kB）**、zip 120.42 / 120.29 kB——若这次顶到增长上限，先停下调预算再发，别带着"差一点点"上架。**`0.1.3` 抬版后实测同值**（包体 337.19 / 336.79、zip 120.42 / 120.29 kB，字节数 123306 / 123182），只有 `sources.zip` 从 571.07 kB 涨到 **579.63 kB**（593544 B，来自三商店合规文档与机检脚本）；zh 真机复跑 **98/98**。

真机两遍（zh / en），每遍都要 **`98/98`**；端口自选未被占用的，`--user-data-dir` 必须是全新目录：

```powershell
cd C:\programWorkStation\Noah; $port = 9451; $ext = (Resolve-Path '.output\chrome-mv3').Path; $profile = Join-Path $env:TEMP "noah-verify-013-$(Get-Date -Format HHmmss)"; Start-Process 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList @("--remote-debugging-port=$port", "--user-data-dir=$profile", '--no-first-run','--no-default-browser-check','--lang=zh-CN', "--load-extension=$ext", "--disable-extensions-except=$ext", 'about:blank'); Start-Sleep 10; node scripts/verify-extension.mjs --port $port
```

把 `--lang=zh-CN` 换成 `--lang=en-US`、端口换成 `9453` 再跑一遍。

## 三、tag 与 Release

```powershell
cd C:\programWorkStation\Noah; git add -A; git commit -m "chore(release): 0.1.3"; git tag -a v0.1.3 -m "Noah v0.1.3"; git push origin v0.1.3; git push gitee v0.1.3
```

注记 tag（`-a`）是硬要求：历史上 `git rev-parse v0.1.0^{commit}` 就是靠它取到提交，轻量 tag 会解析失败。

```powershell
cd C:\programWorkStation\Noah; gh release create v0.1.3 --title "Noah v0.1.3 — 守护按窗口分组" --notes-file CHANGELOG-0.1.3.md --latest .output/noah-0.1.3-chrome.zip .output/noah-0.1.3-firefox.zip .output/noah-0.1.3-sources.zip
```

`--notes-file` 的内容先按 `CHANGELOG` 的 `[0.1.3]` 段单独存一份再传；三资产必须是 `npm run gate` 刚产出的那份，不要复用旧 zip。

## 四、同一天的四件事（顺序固定：先上包，再改商店页，最后回填）

**为什么必须这个顺序**：仓库里 `package.json` 已是 `0.1.3`，`listing.md` 第一/二节末段也已经是 0.1.3 文案（写的正是「守护摘要按窗口分组」这个新能力）。若包还是 0.1.2 就先把 0.1.3 文案贴到商店页，审核员会看到「描述写 0.1.3、包是 0.1.2」，属「描述与包不符」。所以 `Upload New Version` 必须早于 `edit_describe`。

### 4.0 传之前先确认包是刚产出的那份

```powershell
cd C:\programWorkStation\Noah; Get-ChildItem .output\*.zip | ForEach-Object { "{0}  {1} B" -f $_.Name, $_.Length }
```

期望：`noah-0.1.3-chrome.zip` 123306 B、`noah-0.1.3-firefox.zip` 123182 B、`noah-0.1.3-sources.zip` 593544 B。数字不符就别传——说明 `gate` 之后又动过文件，重跑 `npm run gate` 再取。

### 4.1 先传包（DevHub → `Upload New Version`）

1. 版本文件：`.output/noah-0.1.3-firefox.zip`（123182 B / 120.29 kB）；
2. 源码问答照旧 **Yes** → 上传 `.output/noah-0.1.3-sources.zip`（593544 B / 579.63 kB）；
3. "What's new" 写两条：**守护摘要开始按窗口分组**、**商店截图与素材口径修正**（不必提内部重构与文档批次）；
4. 提交后回读：Listed Version 仍显示 `0.1.2`（审核未完成前不会翻），**但版本记录里应出现 `0.1.3` 且状态为待审**。这一步的预期是「队列重新排队」，不是「立刻上线」。

### 4.2 再改商店页（四段正文 + 图标 + 8 张截图）

按 `listing.md` **第九节执行卡**操作、内容取**第十一节收录包**，一处都不另写：

| 顺序 | 动作 | 取值 | 回读 |
| --- | --- | --- | --- |
| 1 | `edit_describe/edit` 一个表单贴四段 | `summary_zh-cn` 47 / `description_zh-cn` 754 / `summary_en-us` 99 / `description_en-us` 2139（合并态 2123） | 四段长度对得上；`en-US` 的 Description 字段出现 |
| 2 | 一次 `Save Changes` | 同上（三组字段一次写两套） | 产品页 `zh-cn` 与 `en-US` 各自语言正确、不串 |
| 3 | Images → `input[name=icon_upload]` | `docs/store/brand/icon-300.png`（300×300） | Media 页出现自定义图标 |
| 4 | Images → `input[name=uploads]` 两套各四张 | `docs/store/screenshots/{zh-CN,en-US}/01..04`，**每张填 caption**（第十一节 11.3） | Media 页 8 张、每张有 caption |

**末段口径**：因为包已是 0.1.3，`description_*` 用的就是仓库第一/二节现在的原文（含「■ 关于本版 v0.1.3」与「■ About this release v0.1.3」），**不要**再按 0.1.2 末段贴——8.2.1 的情形一已标记不适用。

### 4.3 回填台账

1. `docs/store/listing.md` 第七节台账**新增一行** `0.1.3`（日期 / 状态 / 校验结果 / 备注），不改旧行；
2. `docs/checklists/roadmap.md` 沿革**新增一行** `2027-01-03`（或实际日期）记 0.1.3：守护按窗口分组 + #84 收录完成；
3. 本节执行完，把 `release-0.1.3.md` 顶部两处「未执行」状态改成实际日期。

### 4.4 当天收尾复核

- 产品页 `zh-cn` / `en-US` 各看一遍：语言不串、8 张图都在、图标是自定义的；
- DevHub 概览：Listed Version 仍 0.1.2（待审）属正常，等 0.1.3 审核通过才翻；
- 台账两行（0.1.2 / 0.1.3）都在，且 0.1.2 行未被改动。

## 五、出错时怎么办

| 情况 | 处理 |
| --- | --- |
| `gate` 红 | 停下修，不发版；tag 都还没打，代价为零 |
| tag 已打、Release 创建失败 | `gh release delete v0.1.3 --yes` 后重跑创建；tag 可保留（指向同一提交） |
| 已提交 AMO 才发现包有问题 | **只能发 `0.1.4`**。AMO 不接受同版本号重复提交，也别尝试删除已提交版本——那会让 listing 空窗 |
| 真机断言某一条挂 | 先看是不是环境漂移（Edge 大版本升级、端口被占、profile 未新建），再判断是不是真回归 |
| **先改了商店页、包还没传**（顺序做反） | 立刻传 0.1.3 包把错位补上；若当天传不了，把 `description_*` 末段临时回退成 0.1.2 原文，等包上线再换回 0.1.3 末段 |
