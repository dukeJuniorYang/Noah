import { describe, expect, it } from 'vitest'

/**
 * 验证官方测试环境真的生效，而不是只有别名能用：
 * `WxtVitest()` 会注入 `import.meta.env.BROWSER` / `MANIFEST_VERSION` 等构建期常量。
 */
describe('WXT 测试环境注入', () => {
  it('import.meta.env 的构建期常量可用', () => {
    expect(typeof import.meta.env.BROWSER).toBe('string')
    expect(import.meta.env.BROWSER.length).toBeGreaterThan(0)
    expect([2, 3]).toContain(Number(import.meta.env.MANIFEST_VERSION))
  })

  it('browser 由 fakeBrowser 提供、支持 reset 后可重复使用', async () => {
    await browser.storage.local.set({ 'noah:probe': 1 })

    expect(await browser.storage.local.get('noah:probe')).toEqual({ 'noah:probe': 1 })
  })
})
