import { injectStateOf } from './plugin-inject'
import { countCustomizedSettings } from './plugin-settings'
import {
  isUpdateAvailable,
  PLUGIN_ID_PATTERN,
  type LocalizedText,
  type PluginAction,
  type PluginState,
  type PluginTone,
  type PluginView,
} from './plugins'

/**
 * 设置中心的模型（M6-0 导航 → M6-1 插件管理面）。
 *
 * 设置页从「单列四张卡」改成「左导航 + 右面板」之后，谁该出现在左栏、点哪一项显示什么、
 * 刷新后停在哪一项、以及**这一项能对它做什么**，都必须是可测的纯函数而不是散在组件里的 `if`：
 *
 * 1. **建导航**：项目自身的固定分区 + 每个**已安装**的插件（已启用在前、已停用沉底）。
 *    未安装的插件不进左栏——它还没有配置与生命周期，装它仍然是市场的事。
 * 2. **过滤**：搜索词按当前语言匹配分区名与插件名（插件 id 也参与匹配，方便按 id 找）。
 * 3. **定位**：`#section=<id>` / `#plugin=<pluginId>` 与目标互转，以及键盘上下移动的次序。
 * 4. **动作面**：`pluginManagementOf()` 给出这个插件此刻的主按钮、次要开关、能否卸载、
 *    能否发起 host 授权；`settingsNavBadgeOf()` 给出左栏那一枚小字（可更新 / 待授权 /
 *    已停用 / 已自定义 N）。
 *
 * 它不碰 i18n（文字由调用方按 `locale` 选一侧、组件按 `copy` 取词）、不碰存储、不碰 DOM。
 */

/**
 * 项目自身的固定分区；顺序即左栏顺序，新增分区要同时补文案与面板。
 *
 * `notes`（M7-2）排在「个性化」之后：「插件写给你的东西」与项目自身设置是第一层信息，
 * 反馈与关于是第二层。
 */
export const SETTINGS_SECTIONS = ['general', 'personal', 'notes', 'undo', 'about'] as const
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]

export type SettingsNavLocale = 'zh' | 'en'

/** 分区标题的声明源：组件用 `copy.options.*` 拼，core 只认结构化双语。 */
export interface SettingsSectionSource {
  readonly id: SettingsSectionId
  readonly title: LocalizedText
}

/**
 * 注入能力的判定输入：授权集合来自 `permissions.getAll()`，`supportsInject` 是目标能力探测。
 *
 * 之所以由调用方传进来而不是 core 自己读，是因为「已授哪些 origin」只在页面侧拿得到，
 * core 必须保持零 I/O；这一份传进来的快照同时喂给左栏徽章与右面板的授权按钮，
 * 两处因此不可能各判一套。
 */
export interface SettingsInjectContext {
  readonly grantedOrigins: readonly string[]
  readonly supportsInject: boolean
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

/**
 * 插件项：只收已安装（`enabled` / `disabled`），所以 `state` 不可能是 `available`。
 *
 * `update` 与 `pendingAuth` 是**派生事实**而非界面状态：前者来自清单版本与记录版本比较，
 * 后者来自 inject 能力 + 授权集合。组件不自己算，徽章、面板胶囊与真机断言都读同一份。
 */
export interface SettingsPluginEntry extends SettingsNavEntryBase {
  readonly kind: 'plugin'
  readonly tone: PluginTone
  readonly mark: string
  readonly state: Exclude<PluginState, 'available'>
  /** 已自定义条数（`value !== default`）。 */
  readonly customized: number
  /** 声明了几条配置；为 0 时右面板显示「没有可配置项」。 */
  readonly settingCount: number
  /** 装着的版本低于清单版本。 */
  readonly update: boolean
  /** 已启用、声明了 inject、但 host 授权没授全——能力挂起，等用户点授权。 */
  readonly pendingAuth: boolean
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
    case 'notes':
      return 'is-violet'
    case 'undo':
      return 'is-amber'
    case 'about':
      return 'is-ink'
    default:
      return 'is-blue'
  }
}

/** 左栏那一枚小字：只有四种，优先级见 `settingsNavBadgeOf`。 */
export type SettingsNavBadgeKind = 'update' | 'pending' | 'disabled' | 'customized'

export interface SettingsNavBadge {
  readonly kind: SettingsNavBadgeKind
  /** 仅 `customized` 有值（改过的配置条数）。 */
  readonly count: number
}

/**
 * 插件项徽章：**一个位置只放最高优先的一条信息**。
 *
 * 优先级 `可更新 > 待授权 > 已停用 > 已自定义 N`，理由是「现在该做事」压过「已经做了什么」：
 * 有新版就该更新，授权没到位能力就没生效，停用是当前状态，自定义数才是补充说明。
 * 停用项的「已自定义」不再显示（值保留是既定行为，写进面板而不占左栏）。
 */
export function settingsNavBadgeOf(entry: SettingsNavEntry): SettingsNavBadge | null {
  if (entry.kind !== 'plugin') {
    return null
  }

  if (entry.update) {
    return { kind: 'update', count: 0 }
  }

  if (entry.pendingAuth) {
    return { kind: 'pending', count: 0 }
  }

  if (entry.state === 'disabled') {
    return { kind: 'disabled', count: 0 }
  }

  return entry.customized > 0 ? { kind: 'customized', count: entry.customized } : null
}

/**
 * 右面板的动作面：**同一时刻只有一个主按钮**。
 *
 * 规则与市场详情同源（`isUpdateAvailable` 优先于启停）：能更新就先更新，否则启用的给「停用」、
 * 停用的给「启用」。被更新占走时启停退成次要按钮，`toggle` 才非空——界面不需要自己判
 * 「现在是不是显示两个按钮」。
 */
export interface PluginManagementPlan {
  readonly primary: PluginAction
  readonly toggle: PluginAction | null
  readonly canUninstall: boolean
  readonly canAuthorize: boolean
}

export function pluginManagementOf(
  view: PluginView,
  inject?: SettingsInjectContext,
): PluginManagementPlan {
  const toggle: PluginAction = view.state === 'enabled' ? 'disable' : 'enable'
  const primary: PluginAction = isUpdateAvailable(view) ? 'update' : toggle

  return {
    primary,
    toggle: primary === 'update' ? toggle : null,
    canUninstall: view.state !== 'available',
    // 授权只在「已启用 + 声明 inject + 还没授全」时有意义；未授权时能力挂起（见 plugin-system §4.1）
    canAuthorize:
      view.state === 'enabled' &&
      inject !== undefined &&
      injectStateOf(view, inject.grantedOrigins, inject.supportsInject) === 'pending',
  }
}

/**
 * 建导航。
 *
 * 插件收 `state !== 'available'`：设置中心管的是「装进来的插件怎么配、怎么启停、怎么卸」，
 * 没装的仍然只在市场里（那份入口不动）。排序**先启用、后停用**，组内保持清单顺序：
 * 正在生效的排在前面，停用的沉底但仍在同一组里，不另开一组（否则每次停用一个就跳一次位）。
 */
export function buildSettingsNav(input: {
  readonly sections: readonly SettingsSectionSource[]
  readonly plugins: readonly PluginView[]
  readonly locale: SettingsNavLocale
  readonly query?: string
  readonly inject?: SettingsInjectContext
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

  const installed = input.plugins.filter(
    (plugin): plugin is PluginView & { state: Exclude<PluginState, 'available'> } =>
      plugin.state !== 'available',
  )
  const ordered = [
    ...installed.filter((plugin) => plugin.state === 'enabled'),
    ...installed.filter((plugin) => plugin.state === 'disabled'),
  ]

  const pluginEntries: SettingsNavEntry[] = ordered
    .map((plugin) => ({
      kind: 'plugin' as const,
      id: plugin.id,
      title: plugin.name,
      tone: plugin.tone,
      mark: plugin.mark,
      state: plugin.state,
      update: isUpdateAvailable(plugin),
      pendingAuth:
        plugin.state === 'enabled' &&
        input.inject !== undefined &&
        injectStateOf(plugin, input.inject.grantedOrigins, input.inject.supportsInject) ===
          'pending',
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
 * 卸载后它的导航项会消失（`available` 不进左栏），此时必须回落——否则右面板会挂着
 * 一个已经不存在的插件。停用则仍然成立：项留在左栏并标「已停用」，面板转只读。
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
