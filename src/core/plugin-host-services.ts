import type { HostServiceId, PluginView } from './plugins'
import { resolveThemeApplication, type ThemeApplication } from './plugin-abilities'
import type { Settings } from './settings'

/**
 * 宿主内置服务的**纯函数层**：只做投影与规格描述，不读存储、不发消息、不碰 DOM。
 *
 * 插件不执行代码，所以「被其他插件调用 API」的真实含义是：消费方声明要调谁、传什么，
 * 宿主执行自己内置的服务并把结果回给调用方。副作用（写便签）留在
 * `src/runtime/plugin-host-services.ts`，这里保证可单测。
 */

/** 服务规格：是否需要入参、结果大概长什么样（给文档与校验用，运行期不靠它分支）。 */
export interface HostServiceSpec {
  readonly id: HostServiceId
  readonly needsInput: boolean
  /** 结果说明，写进 `docs/plugin-system.md` 与错误消息，避免调用方猜形状。 */
  readonly result: string
}

export const HOST_SERVICE_SPECS: readonly HostServiceSpec[] = [
  { id: 'settings.read', needsInput: false, result: '当前设置的只读快照' },
  { id: 'theme.read', needsInput: false, result: '当前生效的插件主题 token 与来源 id' },
  { id: 'notes.append', needsInput: true, result: '写入后的便签总数与新便签 id' },
]

export function hostServiceSpec(id: HostServiceId): HostServiceSpec {
  const found = HOST_SERVICE_SPECS.find((item) => item.id === id)

  if (!found) {
    // 白名单是封闭的，走到这里说明类型与常量表脱节
    throw new Error(`未知宿主服务：${id}`)
  }

  return found
}

/** `settings.read` 的结果：只给插件看得到的那几项，不暴露存储键与撤销窗口内部状态。 */
export interface SettingsSnapshot {
  readonly enabled: boolean
  readonly theme: Settings['theme']
  readonly greetingEnabled: boolean
  readonly greetingName: string
  readonly undoSeconds: number
}

export function settingsSnapshot(settings: Settings): SettingsSnapshot {
  return {
    enabled: settings.enabled,
    theme: settings.theme,
    greetingEnabled: settings.greetingEnabled,
    greetingName: settings.greetingName,
    undoSeconds: settings.undoSeconds,
  }
}

/**
 * `theme.read` 的结果直接复用主题合并逻辑——**同一份口径**，否则插件拿到的主题会与
 * 页面上真正生效的对不上。
 */
export function themeSnapshot(views: readonly PluginView[]): ThemeApplication {
  return resolveThemeApplication(views)
}
