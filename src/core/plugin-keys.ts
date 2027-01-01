/**
 * 插件安装态的存储键（纯字符串常量，**不许引依赖**）。
 *
 * 单独一层的理由：页面侧（新标签页、市场、弹出窗）只需要知道「哪个键变了」就该重算，
 * 若从 `core/plugins` 取值，会把随包清单、校验器、能力投影一起拖进每个页面 chunk。
 * 这个文件只做字符串比对，体积可忽略；`core/plugins.ts` 再原样转出，旧引用不用改。
 */

/** 安装态的存储键（WXT 存储项写法，真实落盘会掉 `local:` 前缀）。 */
export const PLUGIN_STORAGE_KEY = 'local:noahPlugins'

/** `storage.onChanged` 里的键名会掉 `local:` 前缀，两种都算命中。 */
export const PLUGIN_STORAGE_KEY_ALIASES = ['noahPlugins', 'local:noahPlugins'] as const

/** 这次 `storage.onChanged` 的变化里有没有安装态。 */
export function isPluginStoreChange(changes: Readonly<Record<string, unknown>>): boolean {
  return PLUGIN_STORAGE_KEY_ALIASES.some((key) => key in changes)
}
