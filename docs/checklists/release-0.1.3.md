# 0.1.3 发版清单

> 建立于 2027-01-02。背景：`0.1.2` 已提交 AMO 待审，之后又合入了 #87（守护按窗口分组）与 #88（弹窗 1280×800 合成图），用户定案**不单独发版，攒到 #84（AMO 补 locale 与媒体）补完再一次性发 `0.1.3`**。
> 这份清单只解决一件事：发版当天不需要再做任何决定，只剩照做与核对。

## 前置条件（两条都满足才开工）

1. **AMO 审核已通过**：DevHub 状态从 `Awaiting Review` 变为 `Approved`（或收到 Mozilla 邮件）。审核期间上传新版本会把队列位置重置，白等一轮。
2. **#84 已按 `docs/store/listing.md` 第八节做完**：8.1 `en-US` → 8.2 `zh-CN` → 8.3 图标与 8 张截图。

## 一、版本与文案对齐（7 个文件，漏一处就是"包与描述不符"）

> **执行状态（2027-01-02）**：本节 7 个文件已全部按表改完（`npm version 0.1.3 --no-git-tag-version` 已跑，`package.json` 与 `package-lock.json` 两处都是 `0.1.3`），产物已重建为 `noah-0.1.3-*.zip`。**§三（tag / Release）与 §四（AMO 上传新版本）仍未执行**——它们的前置条件（审核通过 + #84 完成）没变，本节先落地只为「翻转当天不用再改文件」。发版当天只需从 §二 门禁开始核对。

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

## 四、AMO 上传新版本 + 回填

1. DevHub → `Upload New Version` → 传 `noah-0.1.3-firefox.zip`；
2. 源码问答照旧 `Yes` → 传 `noah-0.1.3-sources.zip`；
3. "What's new" 写两条：按窗口分组的守护摘要、商店截图口径修正（不必提内部重构）；
4. 提交后在 `docs/store/listing.md` 第七节台账补一行（日期 / 版本 / 校验结果）、`roadmap.md` 沿革补一行。

## 五、出错时怎么办

| 情况 | 处理 |
| --- | --- |
| `gate` 红 | 停下修，不发版；tag 都还没打，代价为零 |
| tag 已打、Release 创建失败 | `gh release delete v0.1.3 --yes` 后重跑创建；tag 可保留（指向同一提交） |
| 已提交 AMO 才发现包有问题 | **只能发 `0.1.4`**。AMO 不接受同版本号重复提交，也别尝试删除已提交版本——那会让 listing 空窗 |
| 真机断言某一条挂 | 先看是不是环境漂移（Edge 大版本升级、端口被占、profile 未新建），再判断是不是真回归 |
