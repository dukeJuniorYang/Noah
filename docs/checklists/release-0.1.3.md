# 0.1.3 发版当天操作单

> **一页到底**：从「审核通过」到「台账回填」按 0–8 顺序做，不需要在别的文档之间来回翻。每步都给了「命令 / 期望 / 不符怎么办」。当天不做的决定一个都没有——要决定的事在 `docs/store/listing.md` 里已经定过了。事前已完成的（版本对齐、收录包）见文末附录 A，当天不用碰。
> **「一页」的口径（2027-01-02 定案）**：指「不用跨文档跳」，不是「一屏装得下」。正文只有 0–8 九个步骤块、没有分叉标题，附录 A/B 是备查，因此**不拆成单独文件**——拆了反而要在两个文件之间翻。
> 预计 90 分钟：门禁 4 分钟 + 真机 3 分钟 + tag/Release 4 分钟 + 传包与填表 30 分钟 + 回填与复核 15 分钟，其余是等待与回读。

## 0. 开工判定（1 分钟）

- DevHub `Status` = **`Approved`**（或已收到 Mozilla 邮件）。**还是 `Awaiting Review` 就停**——审核期间传新版本会把队列重置，白等一轮。
- 版本对齐已经做完（`package.json` 与 lock 都是 `0.1.3`，产物是 `noah-0.1.3-*`），当天不要再改版本号。

## 1. 门禁（约 4 分钟）

```powershell
cd C:\programWorkStation\Noah; npm run gate
```

期望：**十一步全绿**、单测 **300**、包体 **337.19 / 336.79 kB**（上限 340，增长 103.59 / 103.19）、zip **120.42 / 120.29 kB**（上限 124）、许可证 270 包无强 copyleft、`check:store` **56 条**。
不符 → **停**，别发；此时还没打 tag，代价为零。

## 2. 真机两遍（约 3 分钟）

zh（端口 9451）：

```powershell
cd C:\programWorkStation\Noah; $port = 9451; $ext = (Resolve-Path '.output\chrome-mv3').Path; $profile = Join-Path $env:TEMP "noah-verify-013-$(Get-Date -Format HHmmss)"; Start-Process 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList @("--remote-debugging-port=$port", "--user-data-dir=$profile", '--no-first-run','--no-default-browser-check','--lang=zh-CN', "--load-extension=$ext", "--disable-extensions-except=$ext", 'about:blank'); Start-Sleep 10; node scripts/verify-extension.mjs --port $port
```

en（端口 9453）：

```powershell
cd C:\programWorkStation\Noah; $port = 9453; $ext = (Resolve-Path '.output\chrome-mv3').Path; $profile = Join-Path $env:TEMP "noah-verify-013-en-$(Get-Date -Format HHmmss)"; Start-Process 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList @("--remote-debugging-port=$port", "--user-data-dir=$profile", '--no-first-run','--no-default-browser-check','--lang=en-US', "--load-extension=$ext", "--disable-extensions-except=$ext", 'about:blank'); Start-Sleep 10; node scripts/verify-extension.mjs --port $port
```

期望：两遍都 **`98/98`**。挂了先看是不是环境漂移（Edge 大版本升级 / 端口被占 / profile 不是新目录），再判断是不是真回归。

**两遍都必须在当天各跑一次，不许用「zh 过了」推断 en**（2027-01-02 定案）。AMO 驳回最常见的理由就是「商店描述/截图与实际界面不符」，而 en-US 那 8 张截图与 **2432** 字符描述只有真跑一遍才能验证对得上；zh 通过证明不了 en 侧的文案渲染、日期格式（`Sat, Jan 2`）与菜单名。跑完把日期与「zh/en 各 98/98」写进 §7 的**第四行证据行**（沿革表内，与上传/覆盖/回填三行同批），en 侧截至 2027-01-02 仍未在 0.1.3 上复跑过，这是当前唯一的双语言缺口。

## 3. 提交与 tag（约 2 分钟）

```powershell
cd C:\programWorkStation\Noah; git add -A; git commit -m "chore(release): 0.1.3"; git tag -a v0.1.3 -m "Noah v0.1.3"; git push origin v0.1.3; git push gitee v0.1.3
```

期望：tag 指向当前 HEAD（`git rev-parse v0.1.3^{commit}` 能解析）。注记 tag（`-a`）是硬要求，轻量 tag 会让这条命令解析失败。

## 4. Release 三资产（约 2 分钟）

**顺序定案（2027-01-02）**：保持「tag → Release → 传包」这个次序不变。Release 只是记录动作，早做晚做都不影响 AMO 审核队列，所以不做「先传包再补 Release」的调整。

对外说明已定稿在 `docs/release-notes/0.1.3.md`（**只写用户可见变化**，中英各一段；工程批次条目留在 `CHANGELOG.md` 的 `[0.1.3]` 段，不对外）。直接引用它，不要临场改词：

```powershell
cd C:\programWorkStation\Noah; gh release create v0.1.3 --title "Noah v0.1.3 — 守护按窗口分组" --notes-file docs/release-notes/0.1.3.md --latest .output/noah-0.1.3-chrome.zip .output/noah-0.1.3-firefox.zip .output/noah-0.1.3-sources.zip
```

期望：Release 页有三个资产、正文是中英两段。**不要用 `gh release view --json` 核对**（本机解析会失败），开网页看。
资产必须是第 1 步 `gate` 刚产出的那份，不要复用旧 zip。

## 5. 传包到 AMO（约 5 分钟）

**顺序硬约束**：这一步必须早于第 6 步。仓库里 `package.json` 已是 `0.1.3`、`listing.md` 末段也写的是 0.1.3；若先把 0.1.3 文案贴上去、包还是 0.1.2，审核员会看到「描述 0.1.3、包 0.1.2」，属「描述与包不符」。

传前核对字节（数字不符说明 gate 后有文件被改过，回第 1 步重跑）：

```powershell
cd C:\programWorkStation\Noah; Get-ChildItem .output\*.zip | ForEach-Object { "{0}  {1} B" -f $_.Name, $_.Length }
```

期望：chrome 123306 B、firefox 123182 B、sources 593544 B。

1. DevHub → `Upload New Version` → 传 `noah-0.1.3-firefox.zip`（123182 B / 120.29 kB）；
2. 源码问答照旧 **Yes** → 传 `noah-0.1.3-sources.zip`（593544 B / 579.63 kB）；
3. "What's new" 写两条，直接取 `docs/release-notes/0.1.3.md`「这次改了什么」那两组的标题句：**守护摘要开始按窗口分组**、**商店页素材重建（描述与截图与实际界面一致）**；
4. 回读：版本记录里出现 `0.1.3`（待审）；`Listed Version` 仍显示 `0.1.2` **属正常**——队列重新排队，不是立刻上线。

## 6. 改商店页（约 20 分钟）

操作细节见 `docs/store/listing.md` 第九节；**照做就看第十一节 11.5 那张「粘贴顺序表」**（十二个动作从上往下，四段正文与 8 条 caption 的取值都在 11.2 / 11.3，别另写）。

| 顺序 | 动作 | 取值 | 回读 |
| --- | --- | --- | --- |
| 1 | `edit_describe/edit`：一个表单贴四段 | `summary_zh-cn` **47** / `description_zh-cn` **860** / `summary_en-us` **99** / `description_en-us` **2432**（页面合并成 2416） | 四段长度对得上；`en-US` 的 Description 字段出现 |
| 2 | 一次 `Save Changes` | 同上（一个表单三组字段，同时写两套） | 产品页 `zh-cn` / `en-US` 各是各的语言，不串 |
| 3 | Images → `input[name=icon_upload]` | `docs/store/brand/icon-300.png`（300×300） | Media 页出现自定义图标（产品页有缓存，别在那看） |
| 4 | Images → `input[name=uploads]`，两套各四张（顺序：`04-newtab` → `03-market` → `02-options` → `01-popup-wide`） | `docs/store/screenshots/{zh-CN,en-US}/`，**每张填 caption**（11.3） | Media 页 8 张、每张都有 caption、首张是 `04-newtab` |

**末段口径**：包已是 0.1.3，`description_*` 直接用仓库第一/二节现原文（含「■ 关于本版 v0.1.3」与「■ About this release v0.1.3」）。`listing.md` 8.2.1 的「情形一（0.1.2 末段）」已标记不适用，别往回退。四段是**整段覆盖**（2027-01-02 定案，不留线上 0.1.2 的旧措辞——它的英文只有两动词、中文还写着「不休眠」）。

## 7. 回填（约 10 分钟）

四处都写，**只新增、不改旧行**（历史行改了就是造假）：

| # | 文件 | 写什么 |
| --- | --- | --- |
| 1 | `docs/store/listing.md` 第七节台账 | **新增一行** `0.1.3`：实际日期 / 已提交待审核 / 包体与 zip 校验结果（0 error、warning 数）/ 备注指向本文件 |
| 2 | `docs/checklists/roadmap.md` §5 沿革 | **同一天一次补四行**（定案：不提前留半行）——① 上传 `0.1.3` 包（字节 123306 / 123182 / 593544 与 lint 结果）；② 产品页四段**整段覆盖** + 8 张截图 caption + 300×300 图标；③ 台账 / 沿革 / Release notes 回填完成；④ **证据行「双语言真机各 98/98（zh / en，日期）」**——第 2 步两遍的结果落在这里，别只留在命令行输出里 |
| 2b | 同一个文件 §1 里程碑表 | 把 M8 行的「版本定版 `0.1.2`」改成「定版 **`0.1.3`（已发）**」——**与沿革四行同批改**，发版前不动（否则里程碑先写着 0.1.3、线上还是 0.1.2） |
| 3 | `CHANGELOG.md` 的 `[0.1.3]` 段末尾 | 新增小节 `### 发版当天（运营）`，四条 bullet 与第 2 行那四行一一对应：上传 / 覆盖 / 回填 / 双语言真机各 98/98。产品页覆盖那条写成「AMO 产品页四段已整体覆盖为 0.1.3 稿」——这是**对外可见的状态变更**，要和审核时间线对得上。第四条**照抄这个句式**，别临场造句：`- 真机验证：zh-CN 与 en-US 各 98/98（<当天日期>，Edge <大版本>）` |
| 4 | 本文件附录 A + `docs/plan-2027-01.md` | 附录 A「执行状态」改成实际发版日期；`plan` 版本行的「未打 tag、未发 Release」改成已发 |

> 为什么运营动作也进 CHANGELOG：版本段记的是「这个版本对外发生了什么」。上传、覆盖产品页、回填台账都是审核员与访客能观察到的状态变更，记在版本段里才能在半年后回答「产品页什么时候换成 0.1.3 的」。纯工程批次（#110~#114 这类文档收口）仍只写改动本身，不混进这条。

## 8. 当天收尾复核（约 5 分钟）

- 产品页 `zh-cn` / `en-US` 各看一遍：语言不串、8 张图都在、图标是自定义的；
- DevHub 概览：`Listed Version` 仍 `0.1.2`（0.1.3 待审）属正常；
- 台账两行（0.1.2 / 0.1.3）都在，且 0.1.2 行一个字没动；
- Release 三资产在、tag 可解析。

## 卡住时怎么办

| 情况 | 处理 |
| --- | --- |
| 第 1 步 `gate` 红 | 停下修，不发版；tag 还没打，代价为零 |
| tag 已打、Release 创建失败 | `gh release delete v0.1.3 --yes` 后重跑创建；tag 可保留（指向同一提交） |
| 第 5 步已提交、才发现包有问题 | **只能发 `0.1.4`**。AMO 不接受同版本号重复提交，也别删已提交版本——那会让 listing 空窗 |
| 第 2 步某条断言挂 | 先排除环境漂移（Edge 大版本、端口被占、profile 非新目录），再判断真回归 |
| **顺序做反**（第 6 步先做了、第 5 步没传） | 立刻补传 0.1.3 包把错位补上；当天传不了，就把 `description_*` 末段临时回退成 0.1.2 原文，包上线后再换回 0.1.3 末段 |
| 传包时提示已有版本待审 | 说明第 0 步没满足（审核还没通过）；停下等邮件，别连点重传 |
| **审核被驳回**（不是通过） | **不传 `0.1.3`**。先按驳回理由修；驳回往往连带改 `src/` 或商店文案，包体与三个 zip 字节都得重算——传一个明知要改的版本只是多排一次队。修完按「包有没有变」分两支：包变了就重打包、重跑 `gate`、重算附录 B 全部数字（版本可仍用 `0.1.3`，它从未提交过；要留痕就抬 `0.1.4` 并同步 `package.json` / lock / `CHANGELOG` / `listing` / 操作单五处）；包没变（纯文案驳回）就直接从第 5 步继续。**此时定案⑥「审核期间不改线上产品页」不适用**——驳回意味着 `0.1.2` 已退出审核队列，「审核期间」这个前提本身消失了，改产品页没有风险，不必因为记得那条定案而犹豫停手 |

## 附录 A：事前已完成（当天不用碰）

**执行状态（2027-01-02）**：版本与文案对齐的 7 个文件已全部改完，产物已重建为 `noah-0.1.3-*`；**tag / Release / AMO 上传 / 商店页改动均未执行**，等第 0 步满足后按上面 0–8 走。发版完成后把这一行改成实际日期。

| # | 文件 | 当时改了什么 |
| --- | --- | --- |
| 1 | `package.json` | `version` → `0.1.3` |
| 2 | `package-lock.json` | 同上，**两处**（根 `version` 与 `packages[""].version`），由 `npm version` 自动完成 |
| 3 | `CHANGELOG.md` | `[Unreleased]` 归档为 `[0.1.3] - 2027-01-02`，顶部重开空的 `[Unreleased]` |
| 4 | `docs/store/listing.md` | **5 个落点**：第一/二节「■ 关于本版」末段、第四节 Sources 文件名、第五节上传物表（表头 + 三行文件名 + 体积）、第六节提交顺序那句 |
| 5 | `docs/README.md` | 两行索引的版本标签 |
| 6 | `docs/store/privacy.md` | 头部版本行 |
| 7 | `docs/ui-spec.md` | 头部适用版本 |

**不动**（历史记录，改了就是造假）：`docs/plan-2027-01.md` 与 `roadmap.md` 的历史行、`listing.md` 第七节台账已有行与「AMO 提交实况」段——那是 `0.1.2` 提交时的事实，`0.1.3` 只**新增**一行。

## 附录 B：关键数字（对不上就是出问题了）

| 项 | 值 |
| --- | --- |
| 单测 / 真机 | 300 / 98-98（zh、en 各一遍） |
| 包体 | chrome 337.19 kB、firefox 336.79 kB（上限 340）；增长 103.59 / 103.19（上限 106） |
| 上传 zip | chrome 123306 B（120.42 kB）、firefox 123182 B（120.29 kB），上限 124 kB |
| sources.zip | 593544 B（579.63 kB），仅 AMO 审核按需上传 |
| 词条 / 门禁步数 | 152 / 11 步（`check:store` 56 条断言） |
| **包体余量（只减不增）** | 体量只剩 **2.41 / 2.81 kB**（337.19→340、336.79→340），增长只剩 **2.41 / 2.81 kB**（103.59→106、103.19→106）。**发版当天不要往包里加任何东西**——商店按官网能看到 `src/` 变更，别带着「差一点点」上线。真要动 `src/`，先在 `scripts/check-artifacts.mjs` 注释里写清「哪一期、涨多少、抬不抬上限」并重算全部三个 zip 字节，再走一遍 0–8 |

> 上面这行余量是 2027-01-02 的实测，不是估算。改任何 `src/` 或 `public/` 文件（含 `_locales` 词条）都会让包体与三个 zip 字节漂移，第 5 步传前的字节核对会当场拦下——所以发版当天的工作**只在 `docs/`、商店控制台与 git tag/Release 上**，包里一个字节都不要动。
