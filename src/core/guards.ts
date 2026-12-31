/**
 * 通用类型守卫。
 *
 * 纯函数层：不依赖浏览器 / 扩展 API，Node 下可直接单测。
 */

/** 判定为「普通对象」（排除 null 与数组）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
