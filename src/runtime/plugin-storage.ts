import { storage } from 'wxt/utils/storage'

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
 * 插件仓储适配层：清单来自随包 JSON，安装态来自 `local:noahPlugins`。
 *
 * 与其他仓储一致，这里只做 I/O 与归一，状态推导全在 `src/core/plugins.ts`。
 * 键与设置键并列（`local:noahSettings` / `local:noahPlugins`），互不影响；
 * 键名本身定义在 core（`PLUGIN_STORAGE_KEY`），这里只做 re-export 保持既有引用可用。
 */
export { PLUGIN_STORAGE_KEY }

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

export interface PluginApplyResult {
  readonly view: PluginView
  readonly applied: boolean
}

export interface PluginRepository {
  list(): Promise<PluginView[]>
  /** 未知 id 返回 null，由消息层转成 `bad_request`。 */
  apply(id: string, action: PluginAction): Promise<PluginApplyResult | null>
}

export function createPluginRepository(): PluginRepository {
  const plugins = loadPluginRegistry()

  async function readStore(): Promise<PluginStore> {
    return normalizePluginStore(await pluginItem.getValue(), plugins)
  }

  return {
    async list() {
      return toPluginViews(plugins, await readStore())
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

      return { view: toPluginView(manifest, next), applied }
    },
  }
}
