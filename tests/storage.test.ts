import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { storage } from 'wxt/utils/storage'

import { DEFAULT_SETTINGS } from '@/core/settings'
import {
  createSettingsRepository,
  LEGACY_SETTINGS_KEY,
  migrateLegacySettings,
  SETTINGS_STORAGE_KEY,
} from '@/runtime/storage'

/**
 * 走官方测试环境：`WxtVitest()` 用 `@webext-core/fake-browser` 提供内存版 `browser`，
 * 因此这里测的是真实适配器（`wxt/utils/storage` 的 defineItem），不手写存储替身。
 */
describe('createSettingsRepository（fakeBrowser 内存实现）', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('空存储读回默认设置', async () => {
    await expect(createSettingsRepository().read()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('脏数据读回时逐项收敛', async () => {
    await storage.setItem(SETTINGS_STORAGE_KEY, { enabled: 'yes', theme: 'dark' })

    await expect(createSettingsRepository().read()).resolves.toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    })
  })

  it('写入前归一，并把归一结果落库', async () => {
    const written = await createSettingsRepository().write({
      ...DEFAULT_SETTINGS,
      enabled: false,
      theme: 'neon' as never,
      greetingName: '  Ada  ',
      undoSeconds: 7 as never,
    })

    expect(written).toEqual({ ...DEFAULT_SETTINGS, enabled: false, greetingName: 'Ada' })
    await expect(storage.getItem(SETTINGS_STORAGE_KEY)).resolves.toEqual(written)
  })
})

describe('migrateLegacySettings', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('只有旧键：回填新键并删除旧键', async () => {
    await fakeBrowser.storage.local.set({
      [LEGACY_SETTINGS_KEY]: { enabled: false, greetingName: ' Ada ' },
    })

    await expect(migrateLegacySettings()).resolves.toBe('migrated')
    await expect(createSettingsRepository().read()).resolves.toEqual({
      ...DEFAULT_SETTINGS,
      enabled: false,
      greetingName: 'Ada',
    })
    expect(
      (await fakeBrowser.storage.local.get(LEGACY_SETTINGS_KEY))[LEGACY_SETTINGS_KEY],
    ).toBeUndefined()
  })

  it('没有旧键：noop 且不写新键', async () => {
    await expect(migrateLegacySettings()).resolves.toBe('noop')
    await expect(storage.getItem(SETTINGS_STORAGE_KEY)).resolves.toBeNull()
  })

  it('新键已有值：不覆盖，但仍清理旧键', async () => {
    await storage.setItem(SETTINGS_STORAGE_KEY, { ...DEFAULT_SETTINGS, theme: 'dark' })
    await fakeBrowser.storage.local.set({ [LEGACY_SETTINGS_KEY]: { theme: 'light' } })

    await expect(migrateLegacySettings()).resolves.toBe('migrated')
    await expect(createSettingsRepository().read()).resolves.toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    })
    expect(
      (await fakeBrowser.storage.local.get(LEGACY_SETTINGS_KEY))[LEGACY_SETTINGS_KEY],
    ).toBeUndefined()
  })

  it('重复执行保持幂等', async () => {
    await fakeBrowser.storage.local.set({ [LEGACY_SETTINGS_KEY]: { theme: 'light' } })

    await expect(migrateLegacySettings()).resolves.toBe('migrated')
    await expect(migrateLegacySettings()).resolves.toBe('noop')
  })
})
