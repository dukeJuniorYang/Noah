import { isRecord } from './guards'
import { PLUGIN_ACTIONS, type PluginAction } from './plugins'

/**
 * 跨上下文消息协议：类型定义 + 运行时校验，纯函数层。
 *
 * 出入两侧只用这两个函数收敛，不信任入站结构。
 */

export type ErrorCode = 'bad_request' | 'internal'

export type RequestMessage =
  | { readonly type: 'ping' }
  | { readonly type: 'settings/get' }
  | { readonly type: 'settings/patch'; readonly patch: Record<string, unknown> }
  | { readonly type: 'plugins/get' }
  | { readonly type: 'plugins/action'; readonly id: string; readonly action: PluginAction }
  | { readonly type: 'plugins/commands' }

export type ResponseMessage<T = unknown> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: ErrorCode; readonly message: string }

export function okResponse<T>(data: T): ResponseMessage<T> {
  return { ok: true, data }
}

export function errorResponse(code: ErrorCode, message: string): ResponseMessage<never> {
  return { ok: false, code, message }
}

/** 插件动作白名单校验；未知动作一律视为非法请求，不交给业务层。 */
function isPluginAction(value: unknown): value is PluginAction {
  return typeof value === 'string' && PLUGIN_ACTIONS.some((action) => action === value)
}

/** 入站消息校验：结构不合法的返回 null，由调用方转成 bad_request。 */
export function parseRequest(raw: unknown): RequestMessage | null {
  if (!isRecord(raw)) {
    return null
  }

  switch (raw.type) {
    case 'ping':
      return { type: 'ping' }
    case 'settings/get':
      return { type: 'settings/get' }
    case 'settings/patch': {
      const patch = raw.patch

      return isRecord(patch) ? { type: 'settings/patch', patch } : null
    }
    case 'plugins/get':
      return { type: 'plugins/get' }
    case 'plugins/commands':
      return { type: 'plugins/commands' }
    case 'plugins/action': {
      const id = raw.id
      const action = raw.action

      if (typeof id !== 'string' || id.length === 0 || !isPluginAction(action)) {
        return null
      }

      return { type: 'plugins/action', id, action }
    }
    default:
      return null
  }
}

export function isResponseMessage(value: unknown): value is ResponseMessage {
  return isRecord(value) && typeof value.ok === 'boolean'
}
