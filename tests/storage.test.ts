import { describe, expect, it } from 'vitest'

import { DEFAULT_SETTINGS } from '../src/core/settings'
import {
  createSettingsRepository,
  SETTINGS_STORAGE_KEY,
  type StorageAreaLike,
} from '../src/runtime/storage'

/** 内存替身：外部依赖一律用替身，不碰真实 browser API。 */
function createFakeArea(initial: Record<string, unknown> = {}): StorageAreaLike & {
  store: Record<string, unknown>
} {
  const store: Record<string, unknown> = { ...initial }

  return {
    store,
    async get(key: string) {
      return { [key]: store[key] }
    },
    async set(items: Record<string, unknown>) {
      Object.assign(store, items)
    },
  }
}

describe('createSettingsRepository', () => {
  it('空存储读回默认设置', async () => {
    const repo = createSettingsRepository(createFakeArea())

    await expect(repo.read()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('脏数据读回时逐项收敛', async () => {
    const repo = createSettingsRepository(
      createFakeArea({ [SETTINGS_STORAGE_KEY]: { enabled: 'yes', theme: 'dark' } }),
    )

    await expect(repo.read()).resolves.toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    })
  })

  it('写入前归一，并把结果落库', async () => {
    const area = createFakeArea()
    const repo = createSettingsRepository(area)

    const written = await repo.write({
      enabled: false,
      theme: 'neon' as never,
      greetingName: '  Ada  ',
    })

    expect(written).toEqual({ enabled: false, theme: DEFAULT_SETTINGS.theme, greetingName: 'Ada' })
    expect(area.store[SETTINGS_STORAGE_KEY]).toEqual(written)
  })
})
