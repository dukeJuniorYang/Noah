import type { CommandAction, LocalizedText, PluginView } from './plugins'

/**
 * 插件能力的**落地形态**：把「声明」翻译成宿主可直接执行的东西。
 *
 * 这里只做纯计算，不碰 DOM、不碰 storage、不发消息——四类能力里只有 `theme` 与 `command`
 * 需要这一步翻译（`widget` 交给 newtab 渲染、`inject` 交给 scripting 注册）。
 * 见 `docs/plugin-system.md` §4。
 */

/** 主题生效的结果：合并后的 token 与被采纳的插件 id（后者写进 `data-plugin-theme`）。 */
export interface ThemeApplication {
  readonly tokens: Readonly<Record<string, string>>
  readonly ids: readonly string[]
}

export const EMPTY_THEME_APPLICATION: ThemeApplication = { tokens: {}, ids: [] }

export type PluginLocale = 'zh' | 'en'

/** 清单里的双语字段按当前界面语言取一条；缺失的一侧回落到另一侧。 */
export function localizedText(text: LocalizedText, locale: PluginLocale): string {
  return locale === 'en' ? text.en || text.zh : text.zh || text.en
}

/**
 * 合并所有已启用插件的主题 token。
 *
 * 叠加规则：按 `installedAt` 升序依次覆盖（**后安装的赢**），同一时刻只可能是确定结果；
 * 没安装时间的（理论上不存在）视为最早。这样不需要额外存「当前主题是哪个」这类状态，
 * 状态永远可以从 `PluginView[]` 推出来。
 */
export function resolveThemeApplication(views: readonly PluginView[]): ThemeApplication {
  const active = views
    .filter((view) => view.state === 'enabled')
    .map((view, index) => ({ view, index, order: view.installedAt ?? 0 }))
    .filter((entry) => entry.view.capabilities.some((capability) => capability.kind === 'theme'))
    .sort((a, b) => (a.order === b.order ? a.index - b.index : a.order - b.order))

  if (active.length === 0) {
    return EMPTY_THEME_APPLICATION
  }

  const tokens: Record<string, string> = {}
  const ids: string[] = []

  for (const { view } of active) {
    for (const capability of view.capabilities) {
      if (capability.kind === 'theme') {
        Object.assign(tokens, capability.tokens)
      }
    }

    ids.push(view.id)
  }

  return { tokens, ids }
}

/** 右键菜单里一条插件命令；`menuId` 是宿主侧的稳定 id，与插件 id 一一对应。 */
export interface PluginCommandItem {
  readonly menuId: string
  readonly pluginId: string
  readonly action: CommandAction
  readonly title: string
}

export const PLUGIN_MENU_ID_PREFIX = 'noah:plugin:'

/** 由插件 id 生成菜单 id；反解用 `pluginIdOfMenu()`，两侧必须成对改。 */
export function pluginMenuId(pluginId: string): string {
  return `${PLUGIN_MENU_ID_PREFIX}${pluginId}`
}

/** 菜单 id 反解插件 id；不是插件命令就返回 null（既有四组菜单走这条早退）。 */
export function pluginIdOfMenu(menuId: string): string | null {
  return menuId.startsWith(PLUGIN_MENU_ID_PREFIX)
    ? menuId.slice(PLUGIN_MENU_ID_PREFIX.length) || null
    : null
}

/**
 * 已启用插件里声明了 `command` 能力的项，按注册表顺序输出。
 *
 * 只有 `enabled` 才出菜单：停用即从菜单消失，这是「停用等于能力撤销」在菜单侧的表现。
 */
export function buildPluginCommands(
  views: readonly PluginView[],
  locale: PluginLocale,
): PluginCommandItem[] {
  const items: PluginCommandItem[] = []

  for (const view of views) {
    if (view.state !== 'enabled') {
      continue
    }

    for (const capability of view.capabilities) {
      if (capability.kind === 'command') {
        items.push({
          menuId: pluginMenuId(view.id),
          pluginId: view.id,
          action: capability.action,
          title: localizedText(capability.title, locale),
        })
      }
    }
  }

  return items
}
