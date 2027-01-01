import { countCustomizedSettings } from './plugin-settings'
import { PLUGIN_ID_PATTERN, type LocalizedText, type PluginTone, type PluginView } from './plugins'

/**
 * 设置中心的导航模型（M6-0）。
 *
 * 设置页从「单列四张卡」改成「左导航 + 右面板」之后，谁该出现在左栏、点哪一项显示什么、
 * 刷新后停在哪一项，都必须是可测的纯函数而不是散在组件里的 `if`——所以这一层只做三件事：
 *
 * 1. **建导航**：项目自身的固定分区 + 每个**已启用**的插件（停用与未安装不进左栏）。
 * 2. **过滤**：搜索词按当前语言匹配分区名与插件名（插件 id 也参与匹配，方便按 id 找）。
 * 3. **定位**：`#section=<id>` / `#plugin=<pluginId>` 与目标互转，以及键盘上下移动的次序。
 *
 * 它不碰 i18n（分区标题由调用方传双语进来，按 `locale` 选一侧）、不碰存储、不碰 DOM。
 */

/** 项目自身的固定分区；顺序即左栏顺序，新增分区要同时补文案与面板。 */
export const SETTINGS_SECTIONS = ['general', 'personal', 'undo', 'about'] as const
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]

export type SettingsNavLocale = 'zh' | 'en'

/** 分区标题的声明源：组件用 `copy.options.*` 拼，core 只认结构化双语。 */
export interface SettingsSectionSource {
  readonly id: SettingsSectionId
  readonly title: LocalizedText
}

interface SettingsNavEntryBase {
  /** 左栏项的唯一 id：分区用分区名，插件用插件 id，两者不会撞（插件 id 必带点）。 */
  readonly id: string
  readonly title: string
}

export interface SettingsSectionEntry extends SettingsNavEntryBase {
  readonly kind: 'section'
  readonly section: SettingsSectionId
}

export interface SettingsPluginEntry extends SettingsNavEntryBase {
  readonly kind: 'plugin'
  readonly tone: PluginTone
  readonly mark: string
  /** 已自定义条数（`value !== default`），左栏据此显示「已自定义 N 项」小字。 */
  readonly customized: number
  /** 声明了几条配置；为 0 时右面板显示「没有可配置项」。 */
  readonly settingCount: number
}

export type SettingsNavEntry = SettingsSectionEntry | SettingsPluginEntry

export type SettingsNavGroupId = 'project' | 'plugin'

export interface SettingsNavGroup {
  readonly id: SettingsNavGroupId
  readonly entries: readonly SettingsNavEntry[]
}

/** 当前选中的目标；`section` 与 `plugin` 二选一。 */
export type SettingsNavTarget =
  | { readonly kind: 'section'; readonly section: SettingsSectionId }
  | { readonly kind: 'plugin'; readonly pluginId: string }

export const SETTINGS_HASH_SECTION_PREFIX = '#section='
export const SETTINGS_HASH_PLUGIN_PREFIX = '#plugin='

export function isSettingsSectionId(value: unknown): value is SettingsSectionId {
  return typeof value === 'string' && SETTINGS_SECTIONS.some((id) => id === value)
}

/**
 * hash → 目标。
 *
 * 认不出就回 `null`（调用方回落到第一个分区），而不是抛错：深链是外部输入，
 * 用户手改、旧书签、别的页面拼错都可能产生脏 hash，设置页不该因此白屏。
 */
export function resolveSettingsHash(hash: string): SettingsNavTarget | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash

  if (raw.startsWith('section=')) {
    const id = raw.slice('section='.length)

    return isSettingsSectionId(id) ? { kind: 'section', section: id } : null
  }

  if (raw.startsWith('plugin=')) {
    const id = raw.slice('plugin='.length)

    return PLUGIN_ID_PATTERN.test(id) ? { kind: 'plugin', pluginId: id } : null
  }

  return null
}

/** 目标 → hash（写回 `location.hash` 用，保证刷新与分享都停在同一项）。 */
export function settingsHashOf(target: SettingsNavTarget): string {
  return target.kind === 'section'
    ? `${SETTINGS_HASH_SECTION_PREFIX}${target.section}`
    : `${SETTINGS_HASH_PLUGIN_PREFIX}${target.pluginId}`
}

/** 分区标题：清单缺项时回落 id，保证左栏不出现空字符串项。 */
export function sectionTitleOf(
  sections: readonly SettingsSectionSource[],
  id: SettingsSectionId,
  locale: SettingsNavLocale,
): string {
  const found = sections.find((section) => section.id === id)
  const title = found ? (locale === 'zh' ? found.title.zh : found.title.en) : ''

  return title.length > 0 ? title : id
}

/**
 * 分区的固定 tone：左栏图标与右面板行图标共用一份映射。
 *
 * 放在 core 而不是组件里，是因为插件项的 tone 来自清单、分区项的 tone 来自这张表，
 * 两者在同一个列表里并排出现，必须有唯一来源，否则同一个分区在两个位置会出现两种颜色。
 */
export function settingsSectionTone(id: SettingsSectionId): PluginTone {
  switch (id) {
    case 'personal':
      return 'is-green'
    case 'undo':
      return 'is-amber'
    case 'about':
      return 'is-ink'
    default:
      return 'is-blue'
  }
}

/**
 * 建导航。
 *
 * 插件只取 `state === 'enabled'`：设置中心管的是「正在生效的东西怎么配」，
 * 装好没启用、已停用的插件仍然在市场里管（那份入口不动）。顺序沿用清单顺序，
 * 不按自定义数或字母重排——左栏顺序要稳定，否则每次改配置条目就跳位。
 */
export function buildSettingsNav(input: {
  readonly sections: readonly SettingsSectionSource[]
  readonly plugins: readonly PluginView[]
  readonly locale: SettingsNavLocale
  readonly query?: string
}): SettingsNavGroup[] {
  const query = (input.query ?? '').trim().toLowerCase()
  const matches = (text: string): boolean =>
    query.length === 0 || text.toLowerCase().includes(query)

  const projectEntries: SettingsNavEntry[] = input.sections
    .map((section) => ({
      kind: 'section' as const,
      id: section.id,
      section: section.id,
      title: sectionTitleOf(input.sections, section.id, input.locale),
    }))
    .filter((entry) => matches(entry.title))

  const pluginEntries: SettingsNavEntry[] = input.plugins
    .filter((plugin) => plugin.state === 'enabled')
    .map((plugin) => ({
      kind: 'plugin' as const,
      id: plugin.id,
      title: plugin.name,
      tone: plugin.tone,
      mark: plugin.mark,
      customized: countCustomizedSettings(plugin.settings),
      settingCount: plugin.settings.length,
    }))
    .filter((entry) => matches(entry.title) || matches(entry.id))

  return [
    { id: 'project', entries: projectEntries },
    { id: 'plugin', entries: pluginEntries },
  ].filter((group) => group.entries.length > 0) as SettingsNavGroup[]
}

export function flattenSettingsNav(groups: readonly SettingsNavGroup[]): SettingsNavEntry[] {
  return groups.flatMap((group) => group.entries)
}

export function targetOfEntry(entry: SettingsNavEntry): SettingsNavTarget {
  return entry.kind === 'section'
    ? { kind: 'section', section: entry.section }
    : { kind: 'plugin', pluginId: entry.id }
}

export function isSameTarget(left: SettingsNavTarget, right: SettingsNavTarget): boolean {
  if (left.kind === 'section' && right.kind === 'section') {
    return left.section === right.section
  }

  if (left.kind === 'plugin' && right.kind === 'plugin') {
    return left.pluginId === right.pluginId
  }

  return false
}

/**
 * 当前目标在可用项里还成立吗。
 *
 * 停用或卸载插件后它的导航项会消失，此时必须回落——否则右面板会挂着一个
 * 已经不存在的插件，用户看到的配置也不知道是谁的。
 */
export function resolveVisibleTarget(
  entries: readonly SettingsNavEntry[],
  target: SettingsNavTarget,
): SettingsNavTarget | null {
  const found = entries.find((entry) => isSameTarget(targetOfEntry(entry), target))

  return found ? targetOfEntry(found) : null
}

export function firstTargetOf(entries: readonly SettingsNavEntry[]): SettingsNavTarget | null {
  const first = entries[0]

  return first ? targetOfEntry(first) : null
}

/**
 * 键盘上下移动：在扁平后的可见项里循环。
 *
 * `delta` 只认 ±1 之外的任意整数（Home/End 用它一步跳边界），越界按取模回绕——
 * 左栏是一维列表，到头再按一下回到另一端比「停住」更符合设置页的习惯。
 */
export function nextTargetOf(
  entries: readonly SettingsNavEntry[],
  current: SettingsNavTarget | null,
  delta: number,
): SettingsNavTarget | null {
  const count = entries.length

  if (count === 0) {
    return null
  }

  const index = current
    ? entries.findIndex((entry) => isSameTarget(targetOfEntry(entry), current))
    : -1

  if (index < 0) {
    const edge = delta >= 0 ? entries[0] : entries[count - 1]

    return edge ? targetOfEntry(edge) : null
  }

  const next = entries[(((index + delta) % count) + count) % count]

  return next ? targetOfEntry(next) : null
}
