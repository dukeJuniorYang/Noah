import { storage } from 'wxt/utils/storage'

import {
  clearPluginSettings,
  EMPTY_PLUGIN_SETTINGS_STORE,
  normalizePluginSettingsStore,
  PLUGIN_SETTINGS_STORAGE_KEY,
  resetPluginSettings,
  writePluginSetting,
  type PluginSettingsStore,
} from '@/core/plugin-settings'
import {
  applyPluginAction,
  EMPTY_PLUGIN_STORE,
  normalizePluginStore,
  parseRegistry,
  PLUGIN_STORAGE_KEY,
  toPluginView,
  toPluginViews,
  type PluginAction,
  type PluginManifest,
  type PluginStore,
  type PluginView,
} from '@/core/plugins'
import pluginRegistryRaw from '@/data/plugins.json'

/**
 * 插件仓储适配层：清单来自随包 JSON，安装态来自 `local:noahPlugins`，
 * 配置值来自 `local:noahPluginSettings`。
 *
 * 与其他仓储一致，这里只做 I/O 与归一，状态推导全在 `src/core/plugins.ts`、
 * 配置收敛全在 `src/core/plugin-settings.ts`。键与设置键并列
 * （`local:noahSettings` / `local:noahPlugins` / `local:noahPluginSettings`），互不影响；
 * 键名本身定义在 core，这里只做 re-export 保持既有引用可用。
 */
export { PLUGIN_STORAGE_KEY, PLUGIN_SETTINGS_STORAGE_KEY }

const parsedRegistry = parseRegistry(pluginRegistryRaw)

/**
 * 清单是随包发布的，解析失败属于构建缺陷——直接抛，让 gate / 真机第一时间炸出来，
 * 而不是让界面显示半套数据。
 */
export function loadPluginRegistry(): PluginManifest[] {
  if (!parsedRegistry.ok) {
    throw new Error(`内置插件清单不合法：${parsedRegistry.errors.join('; ')}`)
  }

  return parsedRegistry.plugins
}

export const pluginItem = storage.defineItem<PluginStore>(PLUGIN_STORAGE_KEY, {
  fallback: EMPTY_PLUGIN_STORE,
})

export const pluginSettingsItem = storage.defineItem<PluginSettingsStore>(
  PLUGIN_SETTINGS_STORAGE_KEY,
  { fallback: EMPTY_PLUGIN_SETTINGS_STORE },
)

export interface PluginApplyResult {
  readonly view: PluginView
  readonly applied: boolean
}

export interface PluginSettingResult {
  readonly view: PluginView
  readonly applied: boolean
}

export interface PluginRepository {
  list(): Promise<PluginView[]>
  /** 未知 id 返回 null，由消息层转成 `bad_request`。 */
  apply(id: string, action: PluginAction): Promise<PluginApplyResult | null>
  /** 未知 id / 未知键 / 值不合规都返回 null，同样翻成 `bad_request`。 */
  setSetting(id: string, key: string, value: unknown): Promise<PluginSettingResult | null>
  /** 整段配置回默认；`applied=false` 表示本来就没改过（不写盘）。 */
  resetSettings(id: string): Promise<PluginSettingResult | null>
}

export function createPluginRepository(): PluginRepository {
  const plugins = loadPluginRegistry()

  async function readStore(): Promise<PluginStore> {
    return normalizePluginStore(await pluginItem.getValue(), plugins)
  }

  async function readSettings(): Promise<PluginSettingsStore> {
    return normalizePluginSettingsStore(await pluginSettingsItem.getValue(), plugins)
  }

  return {
    async list() {
      return toPluginViews(plugins, await readStore(), await readSettings())
    },

    async apply(id, action) {
      const manifest = plugins.find((plugin) => plugin.id === id)

      if (!manifest) {
        return null
      }

      const store = await readStore()
      const next = applyPluginAction(store, manifest, action, Date.now())
      const applied = next !== store

      if (applied) {
        await pluginItem.setValue(next)
      }

      // 卸载是「连配置一起消失」的唯一动作：停用要保留配置，重新启用才能接着用。
      const settings = await readSettings()
      const cleared =
        action === 'uninstall' && applied ? clearPluginSettings(settings, id) : settings

      if (cleared !== settings) {
        await pluginSettingsItem.setValue(cleared)
      }

      return { view: toPluginView(manifest, next, cleared), applied }
    },

    async setSetting(id, key, value) {
      const manifest = plugins.find((plugin) => plugin.id === id)

      if (!manifest) {
        return null
      }

      const declared = manifest.settings.some((spec) => spec.key === key)

      if (!declared) {
        return null
      }

      const settings = await readSettings()
      const next = writePluginSetting(settings, id, manifest.settings, key, value)

      if (!next) {
        return null
      }

      await pluginSettingsItem.setValue(next)

      return { view: toPluginView(manifest, await readStore(), next), applied: true }
    },

    async resetSettings(id) {
      const manifest = plugins.find((plugin) => plugin.id === id)

      if (!manifest) {
        return null
      }

      const settings = await readSettings()
      const next = resetPluginSettings(settings, id)
      const applied = next !== settings

      if (applied) {
        await pluginSettingsItem.setValue(next)
      }

      return { view: toPluginView(manifest, await readStore(), next), applied }
    },
  }
}
