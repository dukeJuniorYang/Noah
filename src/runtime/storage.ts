import { storage } from 'wxt/utils/storage'

import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '@/core/settings'

/**
 * 设置持久化适配层：把「读回的结构化数据」收敛成合法 `Settings`。
 *
 * 用 WXT 官方 `wxt/utils/storage` 的 `defineItem`：带 fallback，未来字段变更可挂
 * version + migrations；存储键必须带 `local:` / `session:` / `sync:` 前缀。
 */
export const SETTINGS_STORAGE_KEY = 'local:noahSettings'

/** 迁移前的裸键（旧实现直接 `browser.storage.local.set('noah:settings')`）。 */
export const LEGACY_SETTINGS_KEY = 'noah:settings'

export interface SettingsRepository {
  read(): Promise<Settings>
  write(next: Settings): Promise<Settings>
}

export const settingsItem = storage.defineItem<Settings>(SETTINGS_STORAGE_KEY, {
  fallback: DEFAULT_SETTINGS,
})

export function createSettingsRepository(): SettingsRepository {
  return {
    async read() {
      return normalizeSettings(await settingsItem.getValue())
    },
    async write(next) {
      const normalized = normalizeSettings(next)

      await settingsItem.setValue(normalized)

      return normalized
    },
  }
}

/**
 * 旧键 → 新键的一次性迁移（幂等）。
 *
 * 只在新键尚未写入时回填，避免覆盖用户已经产生的设置；旧键始终清理。
 * 返回 `migrated` / `noop` 便于后台在启动日志里留痕，也便于单测断言。
 */
export async function migrateLegacySettings(): Promise<'migrated' | 'noop'> {
  const legacy = await browser.storage.local.get(LEGACY_SETTINGS_KEY)
  const legacyValue = legacy[LEGACY_SETTINGS_KEY]

  if (legacyValue === undefined) {
    return 'noop'
  }

  const current = await storage.getItem<Settings>(SETTINGS_STORAGE_KEY)

  if (current == null) {
    await settingsItem.setValue(normalizeSettings(legacyValue))
  }

  await browser.storage.local.remove(LEGACY_SETTINGS_KEY)

  return 'migrated'
}
