import { normalizeSettings, type Settings } from '../core/settings'

/**
 * 设置持久化适配层：把「读回的结构化数据」收敛成合法 `Settings`。
 *
 * 依赖经 `StorageAreaLike` 注入，纯逻辑可在 Node 下用替身单测；
 * 只有 `createBrowserSettingsRepository` 这一处触碰宿主的 `browser.storage`。
 */

export const SETTINGS_STORAGE_KEY = 'noah:settings'

export interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>
  set(items: Record<string, unknown>): Promise<void>
}

export interface SettingsRepository {
  read(): Promise<Settings>
  write(next: Settings): Promise<Settings>
}

export function createSettingsRepository(area: StorageAreaLike): SettingsRepository {
  return {
    async read() {
      const stored = await area.get(SETTINGS_STORAGE_KEY)

      return normalizeSettings(stored[SETTINGS_STORAGE_KEY])
    },
    async write(next) {
      const normalized = normalizeSettings(next)

      await area.set({ [SETTINGS_STORAGE_KEY]: normalized })

      return normalized
    },
  }
}

/** 浏览器实现：`browser.storage.local` 的签名宽于 `StorageAreaLike`，此处做一次窄化。 */
export function createBrowserSettingsRepository(): SettingsRepository {
  const area = browser.storage.local as unknown as StorageAreaLike

  return createSettingsRepository(area)
}
