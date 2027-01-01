import { isRecord } from './guards'
import {
  PLUGIN_SETTING_KEY_PATTERN,
  PLUGIN_SETTING_TEXT_LIMIT,
  type PluginSettingValue,
} from './plugin-settings'
import {
  PLUGIN_ACTIONS,
  PLUGIN_API_NAME_PATTERN,
  PLUGIN_ID_PATTERN,
  type PluginAction,
} from './plugins'

/**
 * 跨上下文消息协议：类型定义 + 运行时校验，纯函数层。
 *
 * 出入两侧只用这两个函数收敛，不信任入站结构。
 */

/**
 * `forbidden`：调用方没有资格做这件事（没声明引用、自身停用、端点不是服务）。
 * `provider_disabled`：资格没问题，但提供方当前停用——调用方等它启用再试即可。
 */
export type ErrorCode = 'bad_request' | 'forbidden' | 'provider_disabled' | 'internal'

export type RequestMessage =
  | { readonly type: 'ping' }
  | { readonly type: 'settings/get' }
  | { readonly type: 'settings/patch'; readonly patch: Record<string, unknown> }
  | { readonly type: 'plugins/get' }
  | { readonly type: 'plugins/action'; readonly id: string; readonly action: PluginAction }
  | {
      readonly type: 'plugins/settings/set'
      readonly id: string
      readonly key: string
      readonly value: PluginSettingValue
    }
  | { readonly type: 'plugins/settings/reset'; readonly id: string }
  | { readonly type: 'plugins/commands' }
  | { readonly type: 'plugins/api'; readonly consumerId: string; readonly api: string }
  | { readonly type: 'plugins/undo'; readonly id: string }
  | { readonly type: 'notes/list' }
  | { readonly type: 'notes/remove'; readonly id: string }
  | { readonly type: 'notes/clear' }
  | { readonly type: 'notes/restore'; readonly records: readonly unknown[] }
  | { readonly type: 'tabs/guard'; readonly idleMinutes?: number }
  | { readonly type: 'tabs/protect'; readonly idleMinutes?: number }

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
    case 'plugins/api': {
      const consumerId = raw.consumerId
      const api = raw.api

      if (
        typeof consumerId !== 'string' ||
        !PLUGIN_ID_PATTERN.test(consumerId) ||
        typeof api !== 'string' ||
        !PLUGIN_API_NAME_PATTERN.test(api)
      ) {
        return null
      }

      return { type: 'plugins/api', consumerId, api }
    }
    case 'plugins/action': {
      const id = raw.id
      const action = raw.action

      if (typeof id !== 'string' || id.length === 0 || !isPluginAction(action)) {
        return null
      }

      return { type: 'plugins/action', id, action }
    }
    // 配置写入：键与值的形状在这里先收敛一次（正则、长度、类型），
    // 「键是否被该插件声明」「值是否符合该项的类型与范围」留给仓储层，
    // 因为那需要清单——协议层不该知道任何一份清单的内容。
    case 'plugins/settings/set': {
      const id = raw.id
      const key = raw.key
      const value = raw.value

      if (typeof id !== 'string' || id.length === 0) {
        return null
      }

      if (typeof key !== 'string' || !PLUGIN_SETTING_KEY_PATTERN.test(key)) {
        return null
      }

      if (typeof value === 'string') {
        if (value.length > PLUGIN_SETTING_TEXT_LIMIT) {
          return null
        }
      } else if (typeof value === 'number') {
        if (!Number.isInteger(value)) {
          return null
        }
      } else if (typeof value !== 'boolean') {
        return null
      }

      return { type: 'plugins/settings/set', id, key, value }
    }
    // 恢复默认：只带 id（整段配置回默认，不需要键），未知插件同样交给仓储判定。
    case 'plugins/settings/reset': {
      const id = raw.id

      return typeof id === 'string' && id.length > 0 ? { type: 'plugins/settings/reset', id } : null
    }
    // 撤销卸载（M7-3）：同样只带 id，时间窗与「是不是刚卸的那一个」由仓储判定。
    case 'plugins/undo': {
      const id = raw.id

      return typeof id === 'string' && id.length > 0 ? { type: 'plugins/undo', id } : null
    }
    case 'notes/list':
      return { type: 'notes/list' }
    case 'notes/remove': {
      const id = raw.id

      return typeof id === 'string' && id.length > 0 ? { type: 'notes/remove', id } : null
    }
    case 'notes/clear':
      return { type: 'notes/clear' }
    // 撤销删除 / 撤销清空：回带的是一整批记录，逐条形状由 `normalizeNotes` 在后台收敛
    // （协议层只保证「是一个数组」，不在这里复刻便签字段校验）。
    case 'notes/restore': {
      const records = raw.records

      return Array.isArray(records) ? { type: 'notes/restore', records } : null
    }
    // 标签守护（M7-7）：`tabs/guard` 只盘点（打开设置页看一眼，不改浏览器状态），
    // `tabs/protect` 才真的把所有普通标签设成「不被自动丢弃」。阈值都可选——不带时按插件配置，
    // 带上时只用于「真机 / 单测把时间钉住」，宿主不写回配置。
    case 'tabs/guard':
    case 'tabs/protect': {
      const idleMinutes = raw.idleMinutes

      if (idleMinutes === undefined) {
        return { type: raw.type === 'tabs/protect' ? 'tabs/protect' : 'tabs/guard' }
      }

      if (typeof idleMinutes !== 'number' || !Number.isFinite(idleMinutes)) {
        return null
      }

      return raw.type === 'tabs/protect'
        ? { type: 'tabs/protect', idleMinutes }
        : { type: 'tabs/guard', idleMinutes }
    }
    default:
      return null
  }
}

export function isResponseMessage(value: unknown): value is ResponseMessage {
  return isRecord(value) && typeof value.ok === 'boolean'
}
