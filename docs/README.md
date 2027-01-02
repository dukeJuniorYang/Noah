# 文档总览

本目录存放方案、ADR、里程碑与任务台账。口径：**决策随代码入库**，公开可追溯；ADR 一经采纳不静默覆盖，改向需新增 ADR 并标注「取代」。

## 索引

| 文档 | 内容 |
| --- | --- |
| [`project-plan.md`](project-plan.md) | **主方案（v2.5, 2027-01-02）**：按 WXT 官方文档重制的 Noah 专属方案——现状基线、官方口径 14 条、差距清单、需求台账、目标架构、M1~M6 任务台账、门禁与验收、执行顺序、风险、待拍板 |
| [`local-dev-general-plan.md`](local-dev-general-plan.md) | 通用开发方案（跨项目方法论基线）：托管选型、仓库结构与元文件、许可路线、门禁分层、台账与 Issue 拆分、AI Agent / 虚拟桌面项目流程、工程化收口、交付清单、模板索引 |
| [`ui-spec.md`](ui-spec.md) | **界面与交互规格（v3.3, 2027-01-02）**：四入口信息架构、macOS 系统设计令牌（语义色 / 22px 控件规范 / 尺寸与间距）、Apple 图标网格、popup/options/market/newtab 交互细则、撤销状态机、数据模型、稳定 id 契约、落点清单与验收；§24 记标签守护 |
| [`plan-2027-01.md`](plan-2027-01.md) | **方案 v2（2027-01-02 更新）**：现状基线、未实现功能清单（真缺口 / 覆盖缺口 / 工程尾巴 / 文档债）、M7（八片）与 M8 切片编排、预算余量与待拍板 |
| [`architecture.md`](architecture.md) | 架构与分层：依赖方向、现有接缝、消息协议、设置归一规则、新增能力落点 |
| [`store/listing.md`](store/listing.md) | **商店材料（v0.1.3, 2027-01-02）**：zh/en 名称、短描述、详细描述、分类与关键词、四页截图（`screenshots/<locale>/` 与说明文案）、提审表单对照 |
| [`store/privacy.md`](store/privacy.md) | **隐私说明（v0.1.3, 2027-01-02）**：不收集数据 / 无网络请求 / 权限逐条用途 / 数据留存与撤销 / 第三方与联系 |
| [`store/compliance.md`](store/compliance.md) | **三商店上架合规矩阵（2027-01-02 建立）**：Chrome / AMO / Edge 各家硬条件与我们的证据、Chrome 单用途·权限理由·数据使用三段现成文本、差距台账、`check:store` 56 条断言口径；只求「可上架」不提交 |
| [`checklists/roadmap.md`](checklists/roadmap.md) | 里程碑划分（M0~M8）、M0 收尾清单、任务台账（N-01~N-18、M5~M8）与暂缓边界 |
| [`checklists/release-0.1.3.md`](checklists/release-0.1.3.md) | **0.1.3 发版当天操作单（2027-01-02）**：一页到底的 0–8 步（门禁 → 真机两遍 → tag → Release → 传包 → 改商店页 → 回填 → 复核），附「卡住时怎么办」与关键数字表；事前已完成的版本对齐见附录 A |
| [`release-notes/0.1.3.md`](release-notes/0.1.3.md) | **对外 Release notes（v0.1.3，中英两段）**：只写用户可见变化（守护摘要按窗口分组、商店页素材重建），同时作为 GitHub Release 正文与 AMO "What's new" 的取值来源 |
| [`decisions/0001-技术栈与仓结构.md`](decisions/0001-技术栈与仓结构.md) | ADR-0001：WXT + TypeScript 选型、分层目录、门禁单入口、许可与远端策略 |
| [`decisions/0002-界面层采用-vue.md`](decisions/0002-界面层采用-vue.md) | ADR-0002：界面层采用 Vue 3、框架只入 `entrypoints`、`compile` 换 `vue-tsc`、ESLint 取 `flat/essential` 的理由与体积代价 |
| [`decisions/0003-卸载撤销保持单格.md`](decisions/0003-卸载撤销保持单格.md) | ADR-0003：插件卸载撤销只留一格（手滑兜底 ≠ 回收站）；连续卸载两个插件时第一个的配置不可恢复，是有意识接受的代价；改多格需另立 ADR |

## 维护约定

- 里程碑与切片状态以 `checklists/roadmap.md` 为准；远端 Issue 承载可执行小任务，`Closes #<编号>` 关联。
- 新增决策先落 `decisions/NNNN-<标题>.md`，再改代码，避免口径漂移。
- 文档随对应 PR 一起更新；只改代码不改文档视为未完成。
