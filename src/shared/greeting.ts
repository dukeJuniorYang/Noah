/**
 * 生成欢迎文案。
 *
 * 纯函数：不依赖浏览器 / 扩展 API，可直接在 Node 下单测。
 */
export function buildGreeting(name: string): string {
  const trimmed = name.trim()

  return trimmed.length === 0 ? 'Hello from Noah' : `Hello, ${trimmed}`
}
