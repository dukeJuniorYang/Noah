# 架构与分层

> 状态：框架层已落地并经真机验证，界面层已切 Vue 3，源码目录已统一到 `srcDir: 'src'`（2026-12-31），业务切片尚未开始。
> 决策依据：`docs/decisions/0001-技术栈与仓结构.md`；主方案见 `docs/project-plan.md`；门禁口径见 `docs/local-dev-general-plan.md` §3.2。

## 1. 分层与依赖方向

```text
src/entrypoints/      入口层：只做接线与渲染（Vue 组件在此），不写业务判断
      ↓ 依赖 src/runtime + src/core
src/runtime/          适配层：storage / messaging，唯一触碰 browser.* 的地方
      ↓ 依赖 src/core
src/core/             纯函数层：设置模型、消息协议、纯数据变换；零宿主依赖、零框架依赖
```

`src/` 下另有三个 WXT 约定目录，默认自动导入、不写 `import`：`components/`（展示组件）、`composables/`（组合式函数）、`utils/`（通用工具）。它们只能依赖 `vue`、`src/core` 与 `src/runtime` 的公开接口，不得直接读写裸存储键。`@/` 别名指向 `src/`（由 `wxt prepare` 写入 `.wxt/tsconfig.json`），跨层引用统一用别名。

依赖只能向下，不允许反向：

| 层 | 允许依赖 | 禁止 |
| --- | --- | --- |
| `src/entrypoints/` | `vue`、`src/runtime`、`src/core` | 直接调 `browser.storage`、写存业务校验 |
| `src/components/` `src/composables/` `src/utils/` | `vue`、`src/core`、`src/runtime` 公开接口 | 绕过端口直接操作存储键、承载业务决策 |
| `src/runtime/` | `src/core`，以及 `browser.*` | 写业务决策、解析界面、反向依赖入口层 |
| `src/core/` | 仅相对路径的 `src/core` 内部模块 | 任何 `wxt/*`、`vue`、`browser`、DOM、`src/runtime` |

边界由 `eslint.config.js` 的 `no-restricted-imports` 强制（`src/core/**` 规则块，`vue` 与 `wxt` 同列禁止），`npm run lint` 即会失败，不靠人记。界面框架选型见 ADR-0002。

## 2. 现有接缝

| 接缝 | 文件 | 职责 |
| --- | --- | --- |
| 设置模型 | `src/core/settings.ts` | `Settings` 结构、`DEFAULT_SETTINGS`、`normalizeSettings`、`applySettingsPatch` |
| 通用守卫 | `src/core/guards.ts` | `isRecord` 等结构判定 |
| 消息协议 | `src/core/protocol.ts` | `RequestMessage` / `ResponseMessage`、`parseRequest`、`okResponse` / `errorResponse` |
| 设置持久化 | `src/runtime/storage.ts` | `SettingsRepository` 端口 + `browser.storage.local` 适配器，存储键 `noah:settings` |
| 消息通道 | `src/runtime/messaging.ts` | `request`（出站）与 `onRequest`（入站），异常收敛为失败响应 |
| 后台接线 | `src/entrypoints/background.ts` | 注册 handler，分发 `ping` / `settings/get` / `settings/patch` |
| 弹窗 | `src/entrypoints/popup/` | `main.ts` 只挂载，界面与设置往返在 `App.vue`（Vue 3 组件） |

## 3. 消息协议

| type | 入参 | 返回 data |
| --- | --- | --- |
| `ping` | — | `{ pong: number }` |
| `settings/get` | — | `Settings` |
| `settings/patch` | `patch: Record<string, unknown>` | 归一后的完整 `Settings` |

约定：

- 入站消息一律经 `parseRequest` 校验，结构不合法直接回 `{ ok: false, code: 'bad_request' }`，不进业务分支。
- 出站统一 `request<T>`，后台无响应 / 抛错收敛为 `code: 'internal'`，不向上抛异常。
- 新增能力时：先在 `src/core/protocol.ts` 加类型与解析分支，再在 `background.ts` 加 case，最后在调用侧用 `request`。

## 4. 设置归一规则

- `enabled`：非布尔回落 `true`。
- `theme`：仅 `auto` / `light` / `dark`，其余回落 `auto`。
- `greetingName`：去首尾空白；空串或超过 32 字符回落 `Noah`。
- patch 只覆盖出现的字段，非法字段保持当前值，不做「清零」。

## 5. 扩展新能力的落点

1. 纯决策（校验、归一、状态机）→ `src/core/`，配单测。
2. 外部依赖（storage、消息、网络）→ 先定端口接口，再在 `src/runtime/` 写适配器，替身放 `tests/`。
3. 界面与接线 → `src/entrypoints/`，可用 Vue 组件（`<script setup lang="ts">`），不写业务判断；可复用的展示件与组合式函数分别放 `src/components/`、`src/composables/`。
4. 每层改动都要过 `npm run gate`；新增依赖需过许可证口径（宽松许可）。

## 6. 真机验证

单元层证据（`npm run test`）只覆盖纯函数与内存替身，跨进程的 `popup → background → chrome.storage` 必须另证。该验证由 `scripts/verify-extension.mjs` 承担，入口 `npm run verify:extension`。

流程与判定：

| 环节 | 做法 | 判定依据 |
| --- | --- | --- |
| 装载 | CDP `Extensions.loadUnpacked` 指向 `.output/chrome-mv3` | 返回扩展 ID 即装载成功 |
| 打开 | `Target.createTarget` 打开 `chrome-extension://<id>/popup.html` | 页面里 `#greeting` / `#theme` 存在 |
| 初始值 | 读 DOM 与 `chrome.storage.local` 快照 | 渲染与已有存储一致；存储为空时走默认值 |
| 出站链路 | 页内 `chrome.runtime.sendMessage({ type: 'ping' })` | 收到 `{ ok: true, data: { pong } }` |
| 写链路 | 派发 `change` 事件改主题、改勾选 | 状态栏「已保存」且存储字段随之变化 |
| 重开回读 | 关闭目标后重开 popup | 渲染值等于存储值，状态栏无「读取失败」 |
| 收尾 | 按运行前快照写回或删除存储键 | 可反复执行，不污染环境 |

两条硬约束：

- Edge 159 起忽略 `--load-extension`（配置文件的 `extensions.settings` 为空即证据），必须用 `--enable-unsafe-extension-debugging` 走 CDP 装载。
- 默认值口径不在脚本里重复断言，只认 `src/core/settings.ts` 的 `DEFAULT_SETTINGS` 与 `tests/settings.test.ts`。

`src/core` 仍是纯函数层：验证脚本放在 `scripts/`，属 Node 侧工具，不进入扩展运行时，也不参与 `src/**` 的边界规则。
