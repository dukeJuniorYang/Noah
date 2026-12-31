# 里程碑与任务台账

> 口径：本文件为本地源文档，远端 Issue / Milestone 与之对齐；一条可执行任务对应一个 Issue，PR 正文用 `Closes #<编号>` 关联。
> 状态取值：`未开始` / `进行中` / `完成` / `暂缓`。

## 1. 里程碑

| 里程碑 | 主题 | 内容 | 状态 |
| --- | --- | --- | --- |
| M0 | 仓库骨架与本地门禁 | 目录骨架、元文件、包元数据、门禁四步、CI 静态门禁 | 建仓、保护、真机验证已完成，Gitee 流水线与远端协作配置待办 |
| M1 | 扩展基础能力 | 首个业务切片：领域纯函数 → 宿主接线 → 单测回归（框架层已就位并经真机验证，界面已切 Vue） | 框架完成，切片待定 |
| M2 | 工程化收口 | 依赖白名单与许可证扫描、分层边界门禁、覆盖率基线、打包与分发 | 未开始 |

## 2. M0 收尾清单

- [x] 目录骨架与元文件（README / CONTRIBUTING / CHANGELOG / LICENSE / CODEOWNERS / dependabot / SECURITY / gitignore / gitattributes）
- [x] 包元数据与许可字段（`private: true`、`license: SEE LICENSE IN LICENSE`，与 `LICENSE` 一致）
- [x] 本地门禁四步全绿（`npm run gate`：格式 → 静态 → 类型 → 单测）
- [x] 生产构建可出包（`npm run build` → `.output/chrome-mv3`）
- [x] GitHub Actions 静态门禁工作流（`.github/workflows/ci.yml`）
- [x] 创建 GitHub / Gitee 远端仓库并推送 `main`（两端公开，默认分支 `main`，首推 `99720b2`）
- [x] CI 首跑通过（GitHub Actions `ci` / push main 绿）
- [x] 配置 `main` 分支保护：必过 `static gate`（strict）、禁强推、禁删默认分支、对话解决、含管理员
- [x] Gitee 镜像同步（`git push gitee main` 已通）
- [x] 真实扩展环境验证：popup ↔ background ↔ `chrome.storage` 链路（`scripts/verify-extension.mjs`，10/10 项通过）
- [x] 远端 Issue 模板（issue forms：任务 / 缺陷 + 关闭空 Issue）与标签体系（`type` / `area` / `stage` / `status` 四组共 15 个）
- [ ] Projects 看板四列（阻塞：当前 PAT 仅 `repo, workflow` 两个 scope，缺 `project`）
- [ ] Gitee Go 静态门禁流水线（定义已入库 `.gitee/workflows/static-gate.yml`，待在控制台建流水线并核对公共池可用性；Gitee 侧分支保护的前置）

## 3. 任务台账

| 编号 | 任务 | 依赖 | 验收 | 状态 |
| --- | --- | --- | --- | --- |
| N-01 | 扩展入口骨架：`entrypoints/background.ts` + `entrypoints/popup/` | — | `npm run build` 产出可加载的 MV3 包 | 完成 |
| N-02 | 纯函数层基线与单测：`src/core/greeting.ts` | N-01 | `buildGreeting` 3 个用例通过 | 完成 |
| N-05 | 框架分层：`src/core`（设置模型 / 消息协议）+ `src/runtime`（storage / messaging 适配）+ 入口接线 | N-01 | 分层边界规则拦住宿主依赖；18 个单测全绿；构建 5.52 kB | 完成 |
| N-06 | 真机验证脚本：CDP 装载扩展 + popup 链路断言 + 存储快照复原 | N-05 | `npm run verify:extension` 10/10 项通过，可重复执行且不改动环境 | 完成 |
| N-07 | 界面层接 Vue 3：`@wxt-dev/module-vue` + `App.vue`，门禁换 `vue-tsc` 与 `eslint-plugin-vue`，lint 接 `.wxt/eslint-auto-imports.mjs` | N-05 | `npm run gate` 全绿；真机验证 10/10 通过；`.vue` 内免 import 的 `ref` 不再被判 `no-undef`；`core` 仍禁 `vue` 导入 | 完成 |
| N-03 | 首个业务切片（待定方向） | M1 | 待切片评审后补验收点 | 未开始 |
| N-04 | 依赖白名单与许可证扫描（`npm ls` / license checker） | M2 | 无强 copyleft 依赖，脚本入 `scripts/` | 未开始 |

## 4. 暂缓边界

- 商店签名、自动发布与审核材料：M2 之后，且需商业版节奏对齐。
- i18n 全量文案、暗色主题适配：首个业务切片稳定后再补。
- 跨设备 / 云同步：涉及服务端，单独里程碑，不混入扩展切片验收。

## 5. 仓库沿革

| 时间 | 事件 | 说明 |
| --- | --- | --- |
| 2026-12-31 | 删除 Gitee `futbyte/SyncDock` | 项目前身（公开仓），`master` 7 个提交 |
| 2026-12-31 | 删除 Gitee `futbyte/PluginDock` | 项目前身（私有仓），空仓、0 提交 |
| 2026-12-31 | 新建 GitHub `dukeJuniorYang/Noah` + Gitee `futbyte/Noah` | 均为公开仓，默认分支 `main`，首推 `99720b2` |

- 删除前已做本地 `--mirror` 备份：`C:\programWorkStation\_archive\gitee-SyncDock.git`、`gitee-PluginDock.git`（bare 仓，可直接 `git clone` 恢复）。
- 备份不在本仓内，确认无需追溯历史后自行删除即可。
- 命名口径固定为三处同名：本地目录 `Noah` / GitHub `dukeJuniorYang/Noah` / Gitee `futbyte/Noah`。

## 6. 远端协作口径

模板在 `.github/ISSUE_TEMPLATE/`：`task.yml`（任务 / 切片）、`bug.yml`（缺陷）、`config.yml`（关闭空 Issue，指向 `SECURITY.md` 与台账）。

标签四组，前缀即分组，靠前缀筛选即可，不用额外建视图：

| 组 | 取值 |
| --- | --- |
| `type:` | `feature` / `bug` / `docs` / `chore` |
| `area:` | `core` / `runtime` / `entrypoints` / `ci` / `docs`（对应 `docs/architecture.md` 的分层） |
| `stage:` | `M0` / `M1` / `M2`（对应里程碑） |
| `status:` | `blocked`（等外部条件）/ `needs-decision`（等口径拍板） |

另有 `deps` 标记依赖升级与许可证事项。

看板列口径已定，待有 `project` scope 的凭据后建：**待办 → 进行中 → 待验收 → 完成**；一条 Issue 同一时刻只在一列，「待验收」表示 PR 已开但 `static gate` 未绿或未合并。
