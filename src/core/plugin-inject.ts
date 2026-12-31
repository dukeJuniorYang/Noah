import type { InjectCapability, PluginView } from './plugins'

/**
 * 注入能力的**落地形态**：把清单里的 `scripts` / `styles` / `matches` 翻译成
 * content script 注册项。纯函数，不碰 `browser.scripting`、不查权限——副作用在
 * `src/runtime/plugin-inject.ts`。
 *
 * 关键约束（见 `docs/plugin-system.md` §4 / §8.2）：
 * - 只注册**包内绝对路径**资源，清单校验已强制 `/` 开头；
 * - 只注册 `enabled` 插件，停用/卸载即从注册项里消失（幂等重建的基础）；
 * - 未授权的 `matches` 不注册——即「能力挂起」，而不是悄悄注入。
 */

/** 注册项 id 前缀：与菜单 id 同源（`noah:plugin:`），便于按插件归组与批量注销。 */
export const INJECT_REGISTRATION_PREFIX = 'noah:plugin:'

/** 一个 content script 注册项，字段与 `browser.scripting.RegisteredContentScript` 对齐。 */
export interface InjectRegistration {
  readonly id: string
  readonly pluginId: string
  readonly matches: readonly string[]
  readonly js: readonly string[]
  readonly css: readonly string[]
}

export function injectRegistrationId(pluginId: string): string {
  return `${INJECT_REGISTRATION_PREFIX}${pluginId}`
}

/** 注册项 id 反解插件 id；不是我们注册的就返回 null（注销时据此只删自己的）。 */
export function pluginIdOfRegistration(id: string): string | null {
  return id.startsWith(INJECT_REGISTRATION_PREFIX)
    ? id.slice(INJECT_REGISTRATION_PREFIX.length) || null
    : null
}

/** 取某个插件声明的那一份 inject 能力（`kind` 不重复，最多一份）。 */
function injectCapabilityOf(view: PluginView): InjectCapability | null {
  return (
    view.capabilities.find(
      (capability): capability is InjectCapability => capability.kind === 'inject',
    ) ?? null
  )
}

/** 该插件是否声明了注入能力（不论当前启用态）。 */
export function hasInjectCapability(view: PluginView): boolean {
  return injectCapabilityOf(view) !== null
}

/** 该插件需要哪些 origin 授权；没有注入能力就是空数组。 */
export function injectOriginsOf(view: PluginView): string[] {
  return [...(injectCapabilityOf(view)?.matches ?? [])]
}

/**
 * 一个 origin 是否已被授予。
 *
 * 规则只有两条，够用且不误判：`<all_urls>` 授予即全覆盖；其余要求授权列表里
 * 有**完全相同的 pattern**（宿主只会按清单里的 `matches` 原样申请，不做后缀推导）。
 */
export function originsGranted(granted: readonly string[], required: readonly string[]): boolean {
  if (required.length === 0) {
    return true
  }

  if (granted.includes('<all_urls>')) {
    return true
  }

  return required.every((pattern) => granted.includes(pattern))
}

/**
 * 注入能力当前状态：
 * - `none`：没声明注入能力，或当前没启用（停用不标「待授权」，那是误导）；
 * - `pending`：已启用但 origin 授权没到位 → 能力挂起；
 * - `ready`：已启用且授权到位，注册项会真的注册；
 * - `unsupported`：当前目标不支持（MV2 无 `scripting`，见 `supportsInject`）。
 */
export type InjectState = 'none' | 'pending' | 'ready' | 'unsupported'

export function injectStateOf(
  view: PluginView,
  grantedOrigins: readonly string[],
  supportsInject = true,
): InjectState {
  if (!hasInjectCapability(view) || view.state !== 'enabled') {
    return 'none'
  }

  if (!supportsInject) {
    return 'unsupported'
  }

  return originsGranted(grantedOrigins, injectOriginsOf(view)) ? 'ready' : 'pending'
}

/** 已启用且待授权的插件 id（详情页据此标「待授权」，background 据此不注册）。 */
export function pendingInjectPluginIds(
  views: readonly PluginView[],
  grantedOrigins: readonly string[],
  supportsInject = true,
): string[] {
  return views
    .filter((view) => injectStateOf(view, grantedOrigins, supportsInject) === 'pending')
    .map((view) => view.id)
}

/**
 * 需要注册的 content script 项：只看已启用 + 授权到位的插件，按注册表顺序输出。
 *
 * 一个插件只出一条注册（脚本与样式合在同一条里、共用同一组 `matches`），
 * 这样「停用即注销」只涉及一个 id，不需要维护多份的对应关系。
 */
export function buildInjectRegistrations(
  views: readonly PluginView[],
  grantedOrigins: readonly string[],
  supportsInject = true,
): InjectRegistration[] {
  if (!supportsInject) {
    return []
  }

  const registrations: InjectRegistration[] = []

  for (const view of views) {
    const capability = injectCapabilityOf(view)

    if (!capability || view.state !== 'enabled') {
      continue
    }

    if (!originsGranted(grantedOrigins, capability.matches)) {
      continue
    }

    registrations.push({
      id: injectRegistrationId(view.id),
      pluginId: view.id,
      matches: capability.matches,
      js: capability.scripts,
      css: capability.styles,
    })
  }

  return registrations
}
