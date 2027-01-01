import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  buildSettingsNav,
  firstTargetOf,
  flattenSettingsNav,
  isSameTarget,
  nextTargetOf,
  pluginManagementOf,
  resolveSettingsHash,
  resolveVisibleTarget,
  sectionTitleOf,
  settingsHashOf,
  settingsNavBadgeOf,
  SETTINGS_SECTIONS,
  type SettingsInjectContext,
  type SettingsNavTarget,
  type SettingsSectionSource,
} from '../src/core/settings-nav'
import {
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'
import { EMPTY_PLUGIN_SETTINGS_STORE } from '../src/core/plugin-settings'

/**
 * 设置中心的插件管理面：左栏有什么、小字说什么、停用/卸载后落哪、hash 怎么互转、
 * 以及这一项此刻能对它做什么。
 *
 * 这一层的判定全部来自真实清单（`src/data/plugins.json`）与真实视图投影，
 * 不手搓假 PluginView——导航项的顺序、mark、tone、版本与能力都是从清单派生的，
 * 手搓一份就等于把断言写死在测试里。
 */

const REGISTRY_RAW = JSON.parse(
  readFileSync(new URL('../src/data/plugins.json', import.meta.url), 'utf8'),
) as unknown

function loadRegistry(): PluginManifest[] {
  const parsed = parseRegistry(REGISTRY_RAW)

  if (!parsed.ok) {
    throw new Error(`内置清单不合法：${parsed.errors.join('; ')}`)
  }

  return parsed.plugins
}

function versionOf(registry: PluginManifest[], id: string): string {
  const found = registry.find((plugin) => plugin.id === id)

  if (!found) {
    throw new Error(`内置清单缺少 ${id}`)
  }

  return found.version
}

function storeWith(
  registry: PluginManifest[],
  records: Record<string, { enabled: boolean; installedAt: number; version?: string }>,
): PluginStore {
  const store: Record<string, { version: string; enabled: boolean; installedAt: number }> = {}

  for (const [id, record] of Object.entries(records)) {
    store[id] = {
      version: record.version ?? versionOf(registry, id),
      enabled: record.enabled,
      installedAt: record.installedAt,
    }
  }

  return { schemaVersion: 1, records: store }
}

const SECTIONS: readonly SettingsSectionSource[] = [
  { id: 'general', title: { zh: '通用', en: 'General' } },
  { id: 'personal', title: { zh: '个性化', en: 'Personal' } },
  { id: 'notes', title: { zh: '便签', en: 'Notes' } },
  { id: 'undo', title: { zh: '撤销窗口', en: 'Undo window' } },
  { id: 'about', title: { zh: '关于', en: 'About' } },
]

const SUSPENDER = 'noah.ext.tab-suspender'
const READ_LATER = 'noah.ext.read-later'
const DIGEST = 'noah.ext.digest'
const TIDY = 'noah.ext.tab-tidy'
const READER = 'noah.ext.reader-pro'

/** 注入型插件的授权快照：空集合 = 没授过，`<all_urls>` = 全覆盖（见 plugin-system §4.1）。 */
const NO_GRANT: SettingsInjectContext = { grantedOrigins: [], supportsInject: true }
const ALL_GRANT: SettingsInjectContext = { grantedOrigins: ['<all_urls>'], supportsInject: true }
const UNSUPPORTED: SettingsInjectContext = { grantedOrigins: [], supportsInject: false }

describe('设置中心导航', () => {
  const registry = loadRegistry()

  function navOf(
    records: Record<string, { enabled: boolean; installedAt: number; version?: string }>,
    options: {
      locale?: 'zh' | 'en'
      query?: string
      inject?: SettingsInjectContext
      values?: Record<string, Record<string, boolean | string | number>>
    } = {},
  ) {
    const views = toPluginViews(
      registry,
      storeWith(registry, records),
      options.values ? { schemaVersion: 1, values: options.values } : EMPTY_PLUGIN_SETTINGS_STORE,
    )
    const groups = buildSettingsNav({
      sections: SECTIONS,
      plugins: views,
      locale: options.locale ?? 'zh',
      query: options.query,
      inject: options.inject,
    })

    return { groups, entries: flattenSettingsNav(groups), views }
  }

  function pluginEntryOf(
    entries: ReturnType<typeof navOf>['entries'],
    id: string,
  ): Extract<(typeof entries)[number], { kind: 'plugin' }> {
    const found = entries.find((entry) => entry.kind === 'plugin' && entry.id === id)

    if (!found || found.kind !== 'plugin') {
      throw new Error(`左栏里没有插件项：${id}`)
    }

    return found
  }

  it('未安装任何插件时只有项目分区，且顺序等于 SETTINGS_SECTIONS', () => {
    const { groups, entries } = navOf({})

    expect(groups).toHaveLength(1)
    expect(groups[0]?.id).toBe('project')
    expect(entries.map((entry) => entry.id)).toEqual([...SETTINGS_SECTIONS])
  })

  it('装进来的插件都进左栏：启用的在前、停用的沉底，未安装的不出现', () => {
    // 清单顺序里 tab-tidy 在 read-later 之前，这里故意让 tab-tidy 停用：
    // 左栏顺序由状态决定（能用的排前面），不由清单先后决定。
    const { groups, entries } = navOf({
      [TIDY]: { enabled: false, installedAt: 2 },
      [READ_LATER]: { enabled: true, installedAt: 1 },
    })
    const plugins = entries.filter((entry) => entry.kind === 'plugin')

    expect(groups.map((group) => group.id)).toEqual(['project', 'plugin'])
    expect(plugins.map((entry) => entry.id)).toEqual([READ_LATER, TIDY])
    expect(plugins.map((entry) => (entry.kind === 'plugin' ? entry.state : null))).toEqual([
      'enabled',
      'disabled',
    ])
    // 清单里有、存储里没有的插件仍然是「可安装」，不进设置中心
    expect(plugins.map((entry) => entry.id)).not.toContain(DIGEST)
  })

  it('插件项带清单里的 mark / tone、状态、已自定义条数与派生事实', () => {
    const { entries } = navOf(
      { [DIGEST]: { enabled: true, installedAt: 1 } },
      { values: { [DIGEST]: { 'batch-size': '10' } } },
    )
    const entry = pluginEntryOf(entries, DIGEST)

    expect(entry.title).toBe('Digest')
    expect(entry.tone).toBe('is-ink')
    expect(entry.mark).toBe('D')
    expect(entry.state).toBe('enabled')
    expect(entry.update).toBe(false)
    expect(entry.pendingAuth).toBe(false)
    expect(entry.customized).toBe(1)
    expect(entry.settingCount).toBe(1)
  })

  it('搜索按当前语言匹配分区名：zh 命中、en 不命中', () => {
    expect(navOf({}, { locale: 'zh', query: '撤销' }).entries.map((entry) => entry.id)).toEqual([
      'undo',
    ])
    expect(navOf({}, { locale: 'en', query: '撤销' }).entries).toHaveLength(0)
    expect(navOf({}, { locale: 'en', query: 'undo' }).entries.map((entry) => entry.id)).toEqual([
      'undo',
    ])
  })

  it('搜索同时匹配插件名与插件 id，且大小写不敏感；停用项同样可被搜到', () => {
    const records = { [SUSPENDER]: { enabled: false, installedAt: 1 } }

    expect(navOf(records, { query: 'suspender' }).entries.map((entry) => entry.id)).toEqual([
      SUSPENDER,
    ])
    expect(navOf(records, { query: 'TAB-SUSPENDER' }).entries.map((entry) => entry.id)).toEqual([
      SUSPENDER,
    ])
    expect(navOf(records, { query: 'noah.ext.tab' }).entries.map((entry) => entry.id)).toEqual([
      SUSPENDER,
    ])
  })

  it('搜索把插件分区清空时整组省略，不留空标题', () => {
    const { groups } = navOf({ [SUSPENDER]: { enabled: true, installedAt: 1 } }, { query: '关于' })

    expect(groups.map((group) => group.id)).toEqual(['project'])
  })

  it('分区标题缺项回落 id，不会出现空字符串', () => {
    expect(sectionTitleOf([], 'about', 'zh')).toBe('about')
    expect(sectionTitleOf(SECTIONS, 'about', 'en')).toBe('About')
  })

  it('hash 与目标互转，脏输入一律 null', () => {
    expect(settingsHashOf({ kind: 'section', section: 'undo' })).toBe('#section=undo')
    expect(settingsHashOf({ kind: 'plugin', pluginId: SUSPENDER })).toBe(`#plugin=${SUSPENDER}`)
    expect(resolveSettingsHash('#section=undo')).toEqual({ kind: 'section', section: 'undo' })
    expect(resolveSettingsHash('section=about')).toEqual({ kind: 'section', section: 'about' })
    expect(resolveSettingsHash(`#plugin=${SUSPENDER}`)).toEqual({
      kind: 'plugin',
      pluginId: SUSPENDER,
    })
    // 非法分区、非法插件 id、空的 hash、老式锚点全部回落
    expect(resolveSettingsHash('#section=nope')).toBeNull()
    expect(resolveSettingsHash('#plugin=Not A Plugin')).toBeNull()
    expect(resolveSettingsHash('#plugin=noah')).toBeNull()
    expect(resolveSettingsHash('')).toBeNull()
    expect(resolveSettingsHash('#general')).toBeNull()
  })

  it('停用后目标仍然成立（项留在左栏），卸载后才失效', () => {
    const stopSuspender: SettingsNavTarget = { kind: 'plugin', pluginId: SUSPENDER }
    const enabled = navOf({ [SUSPENDER]: { enabled: true, installedAt: 1 } })
    const disabled = navOf({ [SUSPENDER]: { enabled: false, installedAt: 1 } })
    const uninstalled = navOf({})

    expect(resolveVisibleTarget(enabled.entries, stopSuspender)).toEqual(stopSuspender)
    // 停用不改选中项：面板转只读，用户就地能再启用回来
    expect(resolveVisibleTarget(disabled.entries, stopSuspender)).toEqual(stopSuspender)
    expect(resolveVisibleTarget(uninstalled.entries, stopSuspender)).toBeNull()
    expect(firstTargetOf(uninstalled.entries)).toEqual({ kind: 'section', section: 'general' })
  })

  it('键盘移动在可见项里循环，不会跳过被搜索过滤掉的项', () => {
    const records = {
      [SUSPENDER]: { enabled: true, installedAt: 1 },
      [TIDY]: { enabled: true, installedAt: 2 },
    }
    const { entries } = navOf(records)
    const ids = entries.map((entry) => entry.id)

    expect(ids).toEqual(['general', 'personal', 'notes', 'undo', 'about', TIDY, SUSPENDER])

    const general: SettingsNavTarget = { kind: 'section', section: 'general' }
    expect(nextTargetOf(entries, general, 1)).toEqual({ kind: 'section', section: 'personal' })
    expect(nextTargetOf(entries, general, -1)).toEqual({ kind: 'plugin', pluginId: SUSPENDER })

    const filtered = navOf(records, { query: '关于' }).entries
    expect(
      nextTargetOf(filtered, filtered[0] ? { kind: 'section', section: 'about' } : null, 1),
    ).toEqual({ kind: 'section', section: 'about' })
  })

  it('空列表与未知当前项都不会抛，返回首项或 null', () => {
    expect(nextTargetOf([], null, 1)).toBeNull()
    expect(firstTargetOf([])).toBeNull()
    expect(nextTargetOf(navOf({}).entries, null, 1)).toEqual({
      kind: 'section',
      section: 'general',
    })
  })

  it('目标比较只认同 kind 同 id', () => {
    const left: SettingsNavTarget = { kind: 'section', section: 'about' }
    const right: SettingsNavTarget = { kind: 'plugin', pluginId: 'about' }

    expect(isSameTarget(left, { kind: 'section', section: 'about' })).toBe(true)
    expect(isSameTarget(left, right)).toBe(false)
  })
})

describe('设置中心的插件管理面', () => {
  const registry = loadRegistry()

  function navOf(
    records: Record<string, { enabled: boolean; installedAt: number; version?: string }>,
    options: {
      inject?: SettingsInjectContext
      values?: Record<string, Record<string, boolean | string | number>>
    } = {},
  ) {
    const views = toPluginViews(
      registry,
      storeWith(registry, records),
      options.values ? { schemaVersion: 1, values: options.values } : EMPTY_PLUGIN_SETTINGS_STORE,
    )
    const entries = flattenSettingsNav(
      buildSettingsNav({
        sections: SECTIONS,
        plugins: views,
        locale: 'zh',
        inject: options.inject,
      }),
    )
    const entryOf = (id: string) => {
      const found = entries.find((entry) => entry.kind === 'plugin' && entry.id === id)

      if (!found || found.kind !== 'plugin') {
        throw new Error(`左栏里没有插件项：${id}`)
      }

      return found
    }
    const viewOf = (id: string) => {
      const found = views.find((view) => view.id === id)

      if (!found) {
        throw new Error(`视图里没有插件：${id}`)
      }

      return found
    }

    return { entries, entryOf, viewOf }
  }

  it('左栏小字按优先级取一条：可更新 > 待授权 > 已停用 > 已自定义 N', () => {
    // ① 可更新（记录版本落后于清单）压过一切
    const stale = navOf(
      { [DIGEST]: { enabled: true, installedAt: 1, version: '0.0.1' } },
      { values: { [DIGEST]: { 'batch-size': '10' } } },
    )
    expect(stale.entryOf(DIGEST).update).toBe(true)
    expect(settingsNavBadgeOf(stale.entryOf(DIGEST))).toEqual({ kind: 'update', count: 0 })

    // ② 待授权（注入型 + 已启用 + 没授全）
    const pending = navOf({ [READER]: { enabled: true, installedAt: 1 } }, { inject: NO_GRANT })
    expect(pending.entryOf(READER).pendingAuth).toBe(true)
    expect(settingsNavBadgeOf(pending.entryOf(READER))).toEqual({ kind: 'pending', count: 0 })

    // ③ 已停用压过「已自定义」（值保留这件事写进面板，不占左栏）
    const disabled = navOf(
      { [DIGEST]: { enabled: false, installedAt: 1 } },
      { values: { [DIGEST]: { 'batch-size': '10' } } },
    )
    expect(disabled.entryOf(DIGEST).customized).toBe(1)
    expect(settingsNavBadgeOf(disabled.entryOf(DIGEST))).toEqual({ kind: 'disabled', count: 0 })

    // ④ 启用且改过配置才出计数；没改过就不出小字
    const customized = navOf(
      { [DIGEST]: { enabled: true, installedAt: 1 } },
      { values: { [DIGEST]: { 'batch-size': '10' } } },
    )
    expect(settingsNavBadgeOf(customized.entryOf(DIGEST))).toEqual({
      kind: 'customized',
      count: 1,
    })
    expect(
      settingsNavBadgeOf(navOf({ [DIGEST]: { enabled: true, installedAt: 1 } }).entryOf(DIGEST)),
    ).toBeNull()
    // 分区项永远没有小字
    expect(
      settingsNavBadgeOf({ kind: 'section', id: 'about', section: 'about', title: '关于' }),
    ).toBeNull()
  })

  it('授权到位或目标不支持时不再是「待授权」', () => {
    const granted = navOf({ [READER]: { enabled: true, installedAt: 1 } }, { inject: ALL_GRANT })
    const unsupported = navOf(
      { [READER]: { enabled: true, installedAt: 1 } },
      { inject: UNSUPPORTED },
    )
    // 停用注入型插件也不标待授权：给用户主动停掉的能力亮橙标等于催他去授权
    const off = navOf({ [READER]: { enabled: false, installedAt: 1 } }, { inject: NO_GRANT })

    expect(granted.entryOf(READER).pendingAuth).toBe(false)
    expect(unsupported.entryOf(READER).pendingAuth).toBe(false)
    expect(off.entryOf(READER).pendingAuth).toBe(false)
    // 不传注入上下文时一律按「不待授权」处理（纯导航调用不需要权限快照）
    expect(navOf({ [READER]: { enabled: true, installedAt: 1 } }).entryOf(READER).pendingAuth).toBe(
      false,
    )
  })

  it('动作面：更新优先于启停，停用项给启用，卸载始终可用', () => {
    const enabled = navOf({ [DIGEST]: { enabled: true, installedAt: 1 } })
    const plan = pluginManagementOf(enabled.viewOf(DIGEST))

    expect(plan).toEqual({
      primary: 'disable',
      toggle: null,
      canUninstall: true,
      canAuthorize: false,
    })

    const disabled = navOf({ [DIGEST]: { enabled: false, installedAt: 1 } })
    expect(pluginManagementOf(disabled.viewOf(DIGEST))).toEqual({
      primary: 'enable',
      toggle: null,
      canUninstall: true,
      canAuthorize: false,
    })

    const stale = navOf({ [DIGEST]: { enabled: false, installedAt: 1, version: '0.0.1' } })
    // 更新占走主按钮时，启停退成次要按钮；更新的语义是「抬版本且不改启用态」
    expect(pluginManagementOf(stale.viewOf(DIGEST))).toEqual({
      primary: 'update',
      toggle: 'enable',
      canUninstall: true,
      canAuthorize: false,
    })
  })

  it('授权按钮只在已启用、声明注入且没授全时出现', () => {
    const pending = navOf({ [READER]: { enabled: true, installedAt: 1 } }, { inject: NO_GRANT })
    const granted = navOf({ [READER]: { enabled: true, installedAt: 1 } }, { inject: ALL_GRANT })
    const unsupported = navOf(
      { [READER]: { enabled: true, installedAt: 1 } },
      { inject: UNSUPPORTED },
    )
    const off = navOf({ [READER]: { enabled: false, installedAt: 1 } }, { inject: NO_GRANT })
    const plain = navOf({ [DIGEST]: { enabled: true, installedAt: 1 } }, { inject: NO_GRANT })

    expect(pluginManagementOf(pending.viewOf(READER), NO_GRANT).canAuthorize).toBe(true)
    expect(pluginManagementOf(granted.viewOf(READER), ALL_GRANT).canAuthorize).toBe(false)
    expect(pluginManagementOf(unsupported.viewOf(READER), UNSUPPORTED).canAuthorize).toBe(false)
    expect(pluginManagementOf(off.viewOf(READER), NO_GRANT).canAuthorize).toBe(false)
    // 没声明注入的插件永远没有授权按钮，哪怕传了空授权集
    expect(pluginManagementOf(plain.viewOf(DIGEST), NO_GRANT).canAuthorize).toBe(false)
  })
})
