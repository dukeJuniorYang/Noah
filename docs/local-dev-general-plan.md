# 本地编程项目通用方案：免费代码托管 / 项目管理 / 本地 AI Agent 与虚拟桌面协作流程

> 适用范围：个人或小团队的 Rust / 后端 / 桌面 / 本地 AI agent 类项目。方案以 GitHub 为主远端、Gitee 为国内镜像，本地 Git + 门禁 + 台账协作；并补齐本地 AI agent 与虚拟桌面两类项目的开发流程、分层职责、验收口径与门禁。
> 口径基准：代码公开可见（许可路线见 2.4，可为开源或专有）；私有仓额度与 CI 分钟数以平台当期计费页为准。

---

## 一、免费代码托管与功能对照（GitHub / Gitee）

### 1.1 GitHub Free（公开仓权益最足）

| 类别 | 免费能力 | 说明 / 限制 |
|---|---|---|
| 代码托管 | 无限公开仓、无限协作者；私有仓免费但协作者与 CI 额度受限 | 公开仓功能完整 |
| 协作评审 | Pull Request、行内评论、Review / Approval / Changes requested、冲突标记 | 分支保护可要求必过检查与审批 |
| 项目管理 | Issues、里程碑、标签、指派、关联 PR；Projects 看板 / 表格 / 路线图；Discussions | 公开仓免费 |
| CI/CD | GitHub Actions：公开仓标准 runner **免费不限分钟**；私有仓每月含 $12 计算额度（约 2000 Linux 分钟量级） | 支持 ubuntu / windows / macOS runner；self-hosted 免费 |
| 依赖与安全 | Dependabot 告警与自动升级 PR；CodeQL 公开仓免费；Secret Scanning 公开仓免费 | 私有仓高级扫描为付费 |
| 制品与文档 | Packages 公开免费；GitHub Pages 公开免费；Wiki、Gist | 私有制品有存储 / 流量额度 |
| 本地开发环境 | Codespaces 每月有限免费小时与存储 | 超出付费 |

### 1.2 Gitee 社区版（免费）

| 类别 | 免费能力 | 说明 / 限制 |
|---|---|---|
| 代码托管 | 仓库上限 1000 个；单仓 500M、单文件 50M、总容量 5G；附件单文件 100M、单仓 1G | 公开仓成员不限；私有仓协作总共 5 人 |
| 协作评审 | Pull Request、行内评论、指派、关联 Issue | 高级审查 / 测试人员配置在企业版 |
| 项目管理 | Issue、里程碑、标签、基础看板；任务关联分支 | 自定义任务类型 / 多级子任务 / 高级报表为企业版 |
| CI/CD | Gitee Go：每月赠送 1000 核分免费构建时长；支持 Push / PR / Tag / 定时触发 | 额度较小；Rust 专用插件版本覆盖存疑，常用 shell + rustup 兜底 |
| 制品 / 文档 | 免费额度有限；Wiki、Pages 公开可用 | 高级域名 / 强制 HTTPS 受限 |

### 1.3 选型口径

- **主远端 GitHub**：公开曝光、Rust/后端生态、Actions 不限公开分钟、Dependabot 与 CodeQL 齐备。
- **镜像远端 Gitee**：国内直连快、中文协作、兜底 GitHub 网络抖动；不承担主 CI。
- 私有 / 内部项目：以实际额度选主远端，CI 先本地门禁，远端只跑关键子集。

---

## 二、仓库结构与元文件标准

### 2.1 通用目录骨架

```text
project/
├── src/ 或 crates/          # 业务代码（workspace 多 crate 时按分层拆）
├── tests/                   # 集成测试 / 契约测试 / 夹具
├── scripts/                 # 本地回归脚本、门禁入口、环境准备
├── docs/                    # 架构、ADR、清单、口径、基线、方案
├── .github/workflows/       # GitHub Actions
├── .gitee/workflows/        # Gitee Go 扁平 stages YAML（可选）
├── .agent/                  # 本地 AI agent 工作区 / 指令 / 夹具（可选）
├── target/ 或 build/        # 构建产物（.gitignore 排除）
├── Cargo.toml / package.json / ...
├── README.md
├── CONTRIBUTING.md
├── CHANGELOG.md
├── LICENSE                    # 按所选许可路线放置（见 2.2 / 2.4）
├── .gitignore / .gitattributes
└── .github/CODEOWNERS + dependabot.yml + SECURITY.md
```

### 2.2 必备元文件清单

| 文件 | 作用 | 要点 |
|---|---|---|
| `LICENSE` | 许可证（按路线放置） | 与 `Cargo.toml` / 包清单 `license` 字段一致；开源许可放对应许可证全文，专有许可放保留所有权利文本（见 2.4） |
| `README.md` | 项目定位、技术栈、快速开始、门禁、文档索引、许可段 | 含双端仓库链接；许可段写明定性、指向 LICENSE、版权署名与联系方式 |
| `CONTRIBUTING.md` | 贡献流程、代码约定、测试要求、PR 口径 | 提交前缀、本地门禁命令、许可证声明 |
| `CHANGELOG.md` | 变更记录 | Keep a Changelog 分区；破坏性变更标注迁移说明 |
| `.github/CODEOWNERS` | 代码所有权 | 单一维护者阶段 owner 统一，多人后按模块拆 reviewer |
| `.github/dependabot.yml` | 依赖自动升级 | cargo / github-actions 周更，限开 PR 数与标签 |
| `.github/SECURITY.md` | 漏洞上报通道 | 写明安全问题上报邮箱 / 渠道，区别于普通 Issue；专有 / 商业项目必备 |
| `.gitignore` | 排除产物 / 密钥 / 本地配置 | `target/`、`logs/`、`.env`、上传目录、崩溃转储 |
| `.gitattributes` | 换行符 / 二进制口径 | 源码 LF，Windows 脚本 CRLF，二进制标记 |

### 2.3 包元数据（Rust 示例）

```toml
[package]
name = "example"
version = "0.1.0"
edition = "2024"
description = "一句话说明项目"
# 许可证字段按 2.4 所选路线填写；专有项目用 LicenseRef-Proprietary
license = "LicenseRef-Proprietary"
repository = "https://github.com/<owner>/<repo>"
```

> 其余生态对应字段：Node `package.json` 的 `license`、Python `pyproject.toml` 的 `license`、Go `go.mod` 无需 license 字段（在 README/LICENSE 标注）。

### 2.4 许可证路线选型（开源 / 双许可 / 专有）

> 关键前提：**公开仓库 ≠ 必须开源**。先在引入外部 PR 之前定死许可口径；一旦有外部贡献合入，事后更换许可需贡献者同意。

| 路线 | 类型 | 外部可否闭源商用 | 对商业产品的保护 | 适用判断 |
|---|---|---|---|---|
| 开源宽松（MIT / BSD / Apache-2.0） | 宽松 | 可闭源、可商用、可二次售卖 | 基本无保护，竞品可 fork 后闭源拿走 | 只想赚生态 / 咨询服务，不忌惮被抄 |
| 强 copyleft 双许可（GPL-3.0 / AGPL-3.0） | 强 copyleft | 闭源商用受限；衍生 / 托管须回传开源；想闭源须另买商业授权 | 强制衍生作品开源；AGPL 连 SaaS 托管也触发 | 要社区贡献又防闭源 fork；AGPL 防服务端套壳 |
| 源码可见专有（LicenseRef-Proprietary） | 专有 | 公开仅供检视；使用 / 修改 / 分发 / 商用均需书面授权 | 保留全部版权，最贴合「源码本身就是付费产品」 | 核心卖点即源码本体，要转付费 / 托管产品 |

**专有路线落地要点**（当前两个项目采用）：

- 根目录放单份 `LICENSE`（替换旧的 LICENSE-MIT / LICENSE-APACHE 两份），含五段：保留所有权利、无隐含授权、商标单列、商用须授权、AS IS 免责声明；首行 `Copyright (c) 2026 <owner>. All rights reserved.`，末尾留联系方式。
- Cargo 元数据：`license = "LicenseRef-Proprietary"`；workspace 经 `license.workspace = true` 继承。
- `CONTRIBUTING.md` 贡献条款：贡献归版权方；授予不可撤销、可再许可、全球范围的商业利用权；商标单列；商用 / 托管 / 嵌入须书面授权。
- `README.md` 末尾「许可」段：写明专有定性、链接 LICENSE、版权署名与联系方式。
- 注意：`deny.toml` 里的 Apache-2.0 / BSD 等是**第三方依赖**许可证白名单，与本仓自身许可无关，换本仓许可时不要误删；CHANGELOG 描述本仓许可的历史条目要同步改写，避免残留旧许可字样。

---

## 三、本地开发与门禁流程

### 3.1 分支与提交规范

- 分支：`main`（默认受保护）；特性分支 `feat/<切片>-<简述>`、修复 `fix/<简述>`、文档 `docs/<简述>`。
- 提交前缀：`feat:` / `fix:` / `chore:` / `docs:` / `refactor:` / `test:`。
- 一个切片对应一个 Issue；PR 正文用 `Closes #<编号>` 关联。

### 3.2 本地门禁（提交前必跑）

通用三步：格式检查 → 静态检查 → 测试。

```powershell
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

工程化收口后用统一入口，避免脚本游离：

```powershell
cargo xtask gate
```

门禁分层建议：

| 层级 | 内容 | 归属 |
|---|---|---|
| 格式 | rustfmt / prettier 检查 | 本地 + CI |
| 静态 | clippy / lint、零警告、unsafe 收口、文档缺失拒绝 | 本地 + CI |
| 单测 | 单元测试、纯函数断言、边界用例 | 本地 + CI |
| 集成 / 契约 | 跨模块、双侧 Repo、替身契约测试 | 本地 + CI |
| 回归 | 真实库 / 真实进程 / 端到端脚本 | 本地为主，CI 按需 |
| 质量 | 许可证白名单、依赖数量上限、分层边界、API 基线、覆盖率 / 性能 / 体积 | 本地 + 流水线 |

### 3.3 CI 工作流口径

- 公开仓以 GitHub Actions 为主；矩阵按**实际目标平台**对齐，不盲目全平台。
- 桌面 / Win32 项目：`windows-latest`；后端服务：`ubuntu-latest`；确有跨平台需求再补 macOS。
- 工具链跟随 stable；MSRV 单独标注，不锁 `rust-toolchain.toml`（除非需要）。
- 连装 stable 与 nightly 时，nightly 步骤后必须 `rustup default stable`，避免 fmt/clippy 落到 nightly 缺组件。
- 门禁判断只维护在本地脚本 / xtask，CI 不复制业务口径。

### 3.4 双远端备份与同步

```powershell
git remote add origin https://github.com/<owner>/<repo>.git
git remote add gitee https://gitee.com/<owner>/<repo>.git
git push -u origin main
git push gitee main
```

日常以 origin 为准，合入 main 后同步镜像；收尾核对两边分支头一致。

### 3.5 分支保护规则（认证后落地）

- 必过静态门禁检查（strict 严格模式）；禁止强推、禁止删除默认分支。
- PR 审批：单人仓过渡为 1 人 Approve，加协作者后改真实审查人员；stale 评审推送后清除。
- 对话解决（required conversation resolution）；Code Owner 按目录归属。

---

## 四、项目管理台账与 Issue 拆分

### 4.1 台账分层（本地文档 ↔ 远端 Issue）

| 本地产物 | 远端对应 | 做法 |
|---|---|---|
| `docs/checklists/roadmap-*.md` | Milestone + Issue | 阶段里程碑对齐切片；Issue 承载可执行小任务 |
| `docs/14-任务拆解清单.md` | Issues | 一条任务一 Issue，含依赖、改动面、验收点、状态 |
| ADR / 方案文档 | 仓库 docs + README 链接 | 决策随代码入库，公开可追溯 |
| 回归脚本 / 测试 | CI 复用同一命令 | 本地可复跑，CI 不另造判断 |
| 进度看板 | Projects（Backlog / In Progress / Review / Done） | Issue 拖拽流转，状态字段对齐列 |

### 4.2 Issue 要素模板

- 标题：`[模块] 任务简述`，带切片编号。
- 正文：背景 / 动机、改动面（文件 / 函数）、依赖、验收标准、关联切片、暂缓边界。
- 标签：模块（core/shell/ui/runtime/ci/media…）、优先级、类型（feat/fix/docs/security）。
- 里程碑：对齐版本或阶段切片；不挂待定里程碑的边界外任务单独标注。

### 4.3 里程碑与看板列建议

- 里程碑：按阶段（纯决策 / 运行时接线 / UI 收口 / 流水线工程化 / 端到端残留）或版本划分。
- 看板列：`Backlog` → `In Progress` → `Review` → `Done`；阻塞项另贴 `blocked` 标签并写明解除条件。

---

## 五、本地 AI Agent 项目开发流程与工作职责

> 适用：本地运行的智能体 / 助手 / 插件宿主 / 工具调用编排类项目（如桌面中枢带 WASM/组件插件、工具执行 agent、命令草稿填充型 agent）。

### 5.1 分层架构与职责

| 层 | 职责 | 不允许下沉 / 越界 |
|---|---|---|
| 决策层（core / 纯函数） | 意图判定、权限状态机、任务调度决策、超时预算、归一化、纯数据模型 | 不依赖平台 UI、不持有线程 / 句柄 / 外部进程 |
| 运行时层（runtime / adapter） | 工具加载、实例隔离、钩子派发、配额计量、事件总线、跨边界桥接 | 不写业务决策；故障归集为结构化结果 |
| 组装层（shell / app） | 绑定订阅、消息循环、上下文装配、配置泵、后台任务注册、跨层接线 | 不开 crate 级 unsafe 豁免；不绕开权限端口 |
| 平台 / 宿主层 | OS 适配器、窗口、文件系统、进程、UI 控件；所有 unsafe 收口于此 | 不反向依赖 core 之外的实现细节 |
| 工具 / 插件面 | 声明清单、能力声明、动作向量、私有存储、生命周期钩子 | 能力经宿主授权端口判定，不能私自绕过 |

### 5.2 开发流程（纯函数 → 运行时 → 接线 → 测试回归）

1. **口径与决策**：先在 core 立纯决策模型与 trait 端口；权限、调度、超时、隔离规则写成可单测的纯函数。
2. **替身与夹具**：为每个 trait 建内存替身（`Fake*`）；外部工具 / guest 用独立 fixture workspace，不污染主仓门禁。
3. **运行时接线**：注册表 / 适配器 / 工厂路由接入；事件广播与定向派发；钩子批量派发并归集带 `plugin_id/hook/error/elapsed_ms` 的失败记录。
4. **隔离与配额**：内存 / CPU 燃料 / 线程预算 / 存储命名空间隔离；故障注入覆盖 panic、abort、死循环、爆内存、越界、栈溢出。
5. **宿主集成**：上下文挂载、私有存储转发、配置变更泵、生命周期（挂起 / 恢复 / 配置 / 主题）钩子接线。
6. **测试回归**：core 纯函数断言 → 契约测试 → 端到端替身链路 → 真实 guest / 进程冒烟；临时资源结尾清理。

### 5.3 AI Agent 关键职责边界

- **工具执行受控**：agent 只做命令 / 参数 / 草稿填充建议，实际命令执行走受控工具通道；端侧不直接执行高危命令。
- **权限唯一判定点**：所有对外能力（通知、徽标、进度、预览动作、存储读写）必须经授权端口；未授予即 no-op，不能绕开本端口。
- **失败不扩散**：单插件 / 单工具失败归集为 `HookFailure`，不中断其余条目；故障隔离到独立实例 / Store。
- **可观测**：每次钩子 / 工具调用带计时、类别、错误码；敏感信息（令牌、口令、邮箱、IP）不进日志明文。
- **契约版本**：跨边界（WIT / IPC）按契约版本校验，不依赖语言稳定 ABI；错误契约与内部错误码分层，对外 best-effort。

### 5.4 验收口径

| 验收项 | 标准 |
|---|---|
| 隔离 | 故障 guest / 工具不影响健康实例；共享引擎 / 链接器下上下文与存储互不串扰 |
| 权限 | 未授权能力不落地、不 trap；撤销后即时生效；Denied 粘性不重复弹窗 |
| 超时 | 燃料步数闸 + epoch / 墙钟预算双通路；超时归类 Timeout，归并不中断批次 |
| 可恢复 | 启停幂等；停用取消任务；后台任务有预算回收；崩溃有记录与安全模式计数 |
| 契约 | 跨边界类型往返无损；option / enum / variant / flags / result 编解码容错有探针 |
| 可观测 | 结构化日志携 plugin_id / hook / category / error / elapsed_ms；无敏感明文 |

---

## 六、虚拟桌面 / 桌面端项目开发流程与工作职责

> 适用：Win32 原生桌面栏、托盘、设置面板、亚克力 / 主题 / DPI 适配、窗口与托盘交互类项目。

### 6.1 分层职责

| 层 | 职责 | 边界 |
|---|---|---|
| 领域 / 配置层 | 主题偏好、语言回退链、配置 schema、校验、迁移链 | 零平台依赖，可在 Linux 编译单测 |
| 平台适配层 | Win32 窗口、AppBar、DWM 材质、DPI、MSAA 注记、托盘 | 所有 `unsafe` 集中于此层 |
| UI 面板层 | 控件生成、表单校验、状态提示、主题令牌、Tooltip、读屏注记 | 不直接触碰配置存储，经端口写入 |
| 组装层 | 消息循环、事件泵、配置订阅、上下文绑定、跨层调度 | 线程规则明确：UI 操作投递回 UI 线程 |

### 6.2 开发流程

1. **令牌与主题先行**：背景 / 前景 / 表面 / 强调 / 成功 / 错误 / 高对比色收敛为命名令牌；深浅模式跟随系统主题而非壁纸明暗。
2. **配置 schema 驱动**：面板控件按 schema 自动生成；保存先整批校验，再经配置存储写入，复用配置泵 → 钩子派发链路。
3. **DPI 与布局**：启动期声明 Per-Monitor V2 DPI 感知；栏厚 / 间距 / 字号按 DPI 缩放；占位按工作区裁剪并对齐系统返回矩形。
4. **无障碍**：控件 MSAA 名称 / 说明 / 快捷键提示；纯键盘导航（Tab / Shift+Tab / Enter / Esc）；高对比纯纯色兜底。
5. **材质与外观**：DWM 桌面亚克力 / Mica 透出壁纸，失败回退纯色；圆角仅非全屏，最大化 / 全屏直角。
6. **真机验收**：浅 / 深 / 高对比三态并排比对；多分辨率图标；运行中 `WM_DPICHANGED` / `WM_SETTINGCHANGE` 重定位与重刷；非遮挡环境目视确认。

### 6.3 线程与生命周期职责

- UI 线程规则文档化；后台任务不直接碰界面对象，经 `UiDispatcher` 投递回 UI 线程。
- 后台注册 / 取消 / 回收走统一注册表；关闭逆序、幂等、有超时预算。
- 悬停跟踪：`TrackMouseEvent` 在 `WM_MOUSEMOVE` 时机重注册，避免离开后再次进入不触发悬停态。
- 配置 / 主题 / 语言变更在运行中回刷，保留原控件选中值；无需重启。

### 6.4 验收口径

| 验收项 | 标准 |
|---|---|
| 主题 | 深浅 / 高对比令牌正确；系统主题变更在 auto 模式下回刷；手动覆盖不跟随 |
| DPI | 96/150/200% 不错乱；运行中缩放重定位；多显示器负坐标可用 |
| 无障碍 | 读屏可识别名称 / 状态；纯键盘可达可激活；Tooltip 与快捷键提示齐备 |
| 材质 | 亚克力通道挂上 DWM；遮挡环境下以代码层色值单测兜底，解除遮挡后目视复核 |
| 生命周期 | 注册 / 显示 / 注销释放边缘占位；强杀无残留；关闭逆序幂等 |
| 兼容 | 目标系统版本、离线环境、配置 / 存储损坏回退不崩溃 |

---

## 七、工程化收口与发布门禁

### 7.1 工程化事项

- 统一任务入口（xtask / npm scripts）：gate、api、deps、boundary、features、coverage、perf、size、dist。
- 依赖白名单与数量上限；许可证白名单 `cargo deny`；分层边界门禁固化依赖方向。
- API 基线比对；特性组合编译门禁；测试替身齐备。
- 性能 / 体积 / 覆盖率阈值固化为本地常量，采集工具接入 CI 后再设线。

### 7.2 发布前不可豁免项

- 核心隔离与线程安全测试通过；不可豁免的端到端残留（强杀无残留、注册释放）有集成测试。
- 性能与体积门禁在流水线判定；崩溃转储可符号化，PDB 随发布包分发。
- 破坏性变更在 CHANGELOG 标注迁移说明；版本号走 SemVer；插件 / 契约版本独立于宿主版本。

### 7.3 敏感信息与合规

- 令牌、`.env`、真实库口令、上传目录、日志、转储全部 `.gitignore` 排除。
- 远端 Secret 只放平台 Secrets；脚本默认参数留空，经环境变量注入；密码不进文件 / 文档 / 日志。
- 依赖许可证定期核查：专有仓下重点排查 GPL / LGPL / MPL 等强 copyleft 依赖，避免反向约束本仓；宽松依赖（MIT / Apache-2.0 / ISC / BSD）可被专有许可吸收。
- 发布产物附带第三方归属清单（NOTICE / 第三方 LICENSE 说明）；二进制内不打包调试配置、密钥、内部路径。

### 7.4 商业化与发布合规

> 适用于源码公开、未来转付费 / 托管产品的项目。

- **开源版 vs 商业版边界**：明确哪些代码公开可见、哪些留私有仓；付费特性（高级功能、云同步、团队 / 企业集成、打包签名、商业支持）在私有分支或独立私有仓维护，不在公开仓释放。
- **商业授权通路**：公开仓 LICENSE / README 写明商业授权联系方式；外部商用、托管服务、嵌入分发须取得版权方书面授权；后续可补授权协议（License Agreement）文本。
- **版本与发布策略**：公开仓版本节奏与 Tag / Release 对应；产物经 GitHub Releases / 后续商店分发；公开仓先以源码检视为主，发布物与商业版节奏分开。
- **法务与署名**：保留第三方署名与许可证声明；产品名、Logo、商标归版权方；保留 AS IS 免责声明；后续对外可补用户协议、隐私政策、免责声明。
- **外部贡献策略**：专有仓可关闭外部 PR 或仅接收 Issue / 漏洞上报；开放外部贡献时，必须在 CONTRIBUTING 固化贡献者授权条款，避免日后许可变更受阻。
- **漏洞上报通道**：`.github/SECURITY.md` 写明安全问题专用邮箱 / 渠道，与普通 Issue 分流；收到上报走私下修复与披露流程。

---

## 八、角色与职责分工（个人 / 小团队通用）

| 角色 | 职责 | 产出 |
|---|---|---|
| 维护者（Owner） | 架构决策、分支保护、评审收口、发布与许可证合规 | ADR、保护规则、Release、基线 |
| 后端 / 业务开发 | Repo 双侧实现、路由 / 接口、纯函数与单测、回归脚本 | 业务代码、测试、回归记录 |
| 运行时 / 插件开发 | 适配器、隔离配额、钩子派发、跨边界桥接、fixture 夹具 | 运行时代码、故障注入探针 |
| 桌面 / UI 开发 | 面板、主题令牌、DPI、无障碍、交互委托 | UI 代码、令牌、冒烟记录 |
| 工程化 / CI | 门禁入口、流水线、覆盖率 / 性能 / 体积、打包链路 | workflow、xtask、发布物 |
| 本地 AI Agent（辅助） | 按切片补纯函数 / 测试 / 文档草稿，受控调用工具，不直接执行高危操作 | 代码草稿、Issue 草稿、回归记录 |

> AI agent 定位：辅助生成与校验，决策权与合并门禁在人工维护者；所有 agent 产出需过本地门禁与评审，不自动合入受保护分支。

---

## 九、标准交付清单（每个切片收尾核对）

- [ ] 本地 fmt / lint / test 全绿，无新增警告。
- [ ] 新增逻辑补单测；临时资源结尾清理；双侧 Repo / 契约一致。
- [ ] README / CHANGELOG / ADR / 台账状态同步；响应文案与既有口径不回归。
- [ ] 远端 Issue 关联里程碑与标签；PR 描述含动机、改动面、验收方式。
- [ ] 敏感信息未入库；CI 静态门禁通过。
- [ ] 许可证 / 元文件齐备：LICENSE、CONTRIBUTING 授权条款、README 许可段、SECURITY.md；新增第三方依赖已过许可证扫描。
- [ ] 边界外 / 暂缓项显式记录，不混入当前切片验收。

## 十、配套初始化模板

通用方案落地时可直接复用 `project-template/` 目录，与本方案各章节一一对应：

| 模板文件 | 对应方案章节 | 用途 |
|---|---|---|
| `README.md` / `README.placeholder.md` | 二、2.2 | 项目说明与占位稿 |
| `LICENSE.template.md` | 二、2.4 | 专有许可骨架（开源时替换为对应许可证全文） |
| `CONTRIBUTING.template.md` | 二、2.4 / 七、7.4 | 贡献流程 + 开源 / 专有两种授权条款 |
| `CHANGELOG.template.md` | 二、2.2 | Keep a Changelog 分区骨架 |
| `package-metadata.example.md` | 二、2.3 | Rust / Node / Python / Go 元数据与 license 写法 |
| `gate-commands.md` | 三、3.2 | 四种语言格式 / 静态 / 测试 / 构建命令对照 |
| `.github/workflows/ci.yml` | 三、3.3 | 静态门禁 + 可选回归 job + 可选 Release job |
| `.github/SECURITY.template.md` | 七、7.4 | 安全上报渠道与披露口径 |
| `docs/secrets-reference.md` | 三、3.3 / 回归 job | Secrets 键位、必填性与注入位置 |
| `.github/dependabot.yml` | 二、2.2 | 依赖自动升级 |
| `.github/CODEOWNERS` | 二、2.2 | 代码所有权 |
| `gitignore.template` / `gitattributes.template` | 二、2.2 | 排除项与换行符口径 |

> 新项目落地顺序：复制模板 → 替换 `<repo>` / `<owner>` / `<description>` / `<contact-placeholder>` → 按目标语言选 gate-commands 与 ci.yml 段 → 本地门禁全绿后再推远端。
