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
  EMPTY_PLUGIN_TRASH,
  isTrashRestorable,
  normalizePluginTrash,
  PLUGIN_TRASH_STORAGE_KEY,
  writePluginTrash,
  type PluginTrashState,
} from '@/core/plugin-trash'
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

/** 卸载撤销暂存（M7-3）：只留最后一次卸载的记录 + 配置，5 秒内可还原。 */
export const pluginTrashItem = storage.defineItem<PluginTrashState>(PLUGIN_TRASH_STORAGE_KEY, {
  fallback: EMPTY_PLUGIN_TRASH,
})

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
  /** 撤销上一次卸载：超出 5 秒窗口、id 不匹配、已经装回来都返回 null。 */
  restore(id: string): Promise<PluginApplyResult | null>
  /** 此刻是否还能撤销某个插件的卸载（界面据此决定给不给撤销按钮）。 */
  canRestore(id: string): Promise<boolean>
}

export function createPluginRepository(): PluginRepository {
  const plugins = loadPluginRegistry()

  async function readStore(): Promise<PluginStore> {
    return normalizePluginStore(await pluginItem.getValue(), plugins)
  }

  async function readSettings(): Promise<PluginSettingsStore> {
    return normalizePluginSettingsStore(await pluginSettingsItem.getValue(), plugins)
  }

  async function readTrash(): Promise<PluginTrashState> {
    return normalizePluginTrash(await pluginTrashItem.getValue())
  }

  /** 撤销窗口只在「最后一次动作」内有效：任何别的插件动作都把这一格清掉。 */
  async function dropTrash(): Promise<void> {
    const current = normalizePluginTrash(await pluginTrashItem.getValue())

    if (current.entry) {
      await pluginTrashItem.setValue(EMPTY_PLUGIN_TRASH)
    }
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
      const previousRecord = store.records[id]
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

      // 卸载成功时把「记录 + 该插件那一段配置」暂存下来，5 秒内可整份还原；
      // 其它任何动作（装 / 启 / 停 / 更新 / 再卸一次）都让上一格失效——用户已经往下走了。
      if (action === 'uninstall' && applied && previousRecord) {
        await pluginTrashItem.setValue(
          writePluginTrash({
            pluginId: id,
            record: previousRecord,
            settings: settings.values[id] ?? {},
            removedAt: Date.now(),
          }),
        )
      } else if (applied && action !== 'uninstall') {
        await dropTrash()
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

    async canRestore(id) {
      return isTrashRestorable(await readTrash(), id, Date.now())
    },

    async restore(id) {
      const manifest = plugins.find((plugin) => plugin.id === id)
      const trash = await readTrash()

      if (!manifest || !isTrashRestorable(trash, id, Date.now()) || !trash.entry) {
        return null
      }

      const store = await readStore()

      // 已经装回来了：设置页与市场页可能同时持有一个卸载动作，先回来的那次赢。
      if (store.records[id]) {
        return null
      }

      const next: PluginStore = {
        schemaVersion: 1,
        records: { ...store.records, [id]: trash.entry.record },
      }
      await pluginItem.setValue(next)

      // 配置与原记录一起还回去：只还记录不还配置，用户会看到「装回来了但配置被清空」。
      const settings = await readSettings()
      const restored: PluginSettingsStore = {
        schemaVersion: 1,
        values: { ...settings.values, [id]: trash.entry.settings },
      }
      await pluginSettingsItem.setValue(restored)
      await pluginTrashItem.setValue(EMPTY_PLUGIN_TRASH)

      return { view: toPluginView(manifest, next, restored), applied: true }
    },
  }
}
