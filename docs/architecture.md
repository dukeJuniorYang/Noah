# 架构与分层

> 状态：框架层已落地（2026-12-31），业务切片尚未开始。
> 决策依据：`docs/decisions/0001-技术栈与仓结构.md`；门禁口径见 `docs/local-dev-general-plan.md` §3.2。

## 1. 分层与依赖方向

```text
entrypoints/          入口层：只做接线与渲染，不写业务判断
      ↓ 依赖 src/runtime + src/core
src/runtime/          适配层：storage / messaging，唯一触碰 browser.* 的地方
      ↓ 依赖 src/core
src/core/             纯函数层：设置模型、消息协议、纯数据变换；零宿主依赖
```

依赖只能向下，不允许反向：

| 层 | 允许依赖 | 禁止 |
| --- | --- | --- |
| `entrypoints/` | `src/runtime`、`src/core` | 直接调 `browser.storage`、写存业务校验 |
| `src/runtime/` | `src/core`，以及 `browser.*` | 写业务决策、解析界面、反向依赖 `entrypoints` |
| `src/core/` | 仅相对路径的 `src/core` 内部模块 | 任何 `wxt/*`、`browser`、DOM、`src/runtime` |

边界由 `eslint.config.js` 的 `no-restricted-imports` 强制（`src/core/**` 规则块），`npm run lint` 即会失败，不靠人记。

## 2. 现有接缝

| 接缝 | 文件 | 职责 |
| --- | --- | --- |
| 设置模型 | `src/core/settings.ts` | `Settings` 结构、`DEFAULT_SETTINGS`、`normalizeSettings`、`applySettingsPatch` |
| 通用守卫 | `src/core/guards.ts` | `isRecord` 等结构判定 |
| 消息协议 | `src/core/protocol.ts` | `RequestMessage` / `ResponseMessage`、`parseRequest`、`okResponse` / `errorResponse` |
| 设置持久化 | `src/runtime/storage.ts` | `SettingsRepository` 端口 + `browser.storage.local` 适配器，存储键 `noah:settings` |
| 消息通道 | `src/runtime/messaging.ts` | `request`（出站）与 `onRequest`（入站），异常收敛为失败响应 |
| 后台接线 | `entrypoints/background.ts` | 注册 handler，分发 `ping` / `settings/get` / `settings/patch` |
| 弹窗 | `entrypoints/popup/` | 读设置渲染，改动即回写 |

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
3. 界面与接线 → `entrypoints/`，不写业务判断。
4. 每层改动都要过 `npm run gate`；新增依赖需过许可证口径（宽松许可）。
