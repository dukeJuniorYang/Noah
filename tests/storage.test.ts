import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_SETTINGS } from '@/core/settings'
import { createBrowserSettingsRepository, SETTINGS_STORAGE_KEY } from '@/runtime/storage'

/**
 * 走官方测试环境：`WxtVitest()` 用 `@webext-core/fake-browser` 提供内存版 `browser`，
 * 因此这里测的是真实适配器 `createBrowserSettingsRepository`，不再手写存储替身。
 */
function createRepo() {
  return createBrowserSettingsRepository()
}

describe('createBrowserSettingsRepository（fakeBrowser 内存实现）', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('空存储读回默认设置', async () => {
    await expect(createRepo().read()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('脏数据读回时逐项收敛', async () => {
    await fakeBrowser.storage.local.set({
      [SETTINGS_STORAGE_KEY]: { enabled: 'yes', theme: 'dark' },
    })

    await expect(createRepo().read()).resolves.toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    })
  })

  it('写入前归一，并把结果落库', async () => {
    const written = await createRepo().write({
      enabled: false,
      theme: 'neon' as never,
      greetingName: '  Ada  ',
    })

    expect(written).toEqual({ enabled: false, theme: DEFAULT_SETTINGS.theme, greetingName: 'Ada' })
    await expect(fakeBrowser.storage.local.get(SETTINGS_STORAGE_KEY)).resolves.toEqual({
      [SETTINGS_STORAGE_KEY]: written,
    })
  })
})
