import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  buildSettingsNav,
  firstTargetOf,
  flattenSettingsNav,
  isSameTarget,
  nextTargetOf,
  resolveSettingsHash,
  resolveVisibleTarget,
  sectionTitleOf,
  settingsHashOf,
  SETTINGS_SECTIONS,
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
 * 设置中心导航：左栏有什么、搜索怎么过滤、停用后落哪、hash 怎么互转。
 *
 * 这一层的判定全部来自真实清单（`src/data/plugins.json`）与真实视图投影，
 * 不手搓假 PluginView——导航项的顺序、mark、tone 都是从清单派生的，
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
  records: Record<string, { enabled: boolean; installedAt: number }>,
): PluginStore {
  const store: Record<string, { version: string; enabled: boolean; installedAt: number }> = {}

  for (const [id, record] of Object.entries(records)) {
    store[id] = { version: versionOf(registry, id), ...record }
  }

  return { schemaVersion: 1, records: store }
}

const SECTIONS: readonly SettingsSectionSource[] = [
  { id: 'general', title: { zh: '通用', en: 'General' } },
  { id: 'personal', title: { zh: '个性化', en: 'Personal' } },
  { id: 'undo', title: { zh: '撤销窗口', en: 'Undo window' } },
  { id: 'about', title: { zh: '关于', en: 'About' } },
]

const SUSPENDER = 'noah.ext.tab-suspender'
const READ_LATER = 'noah.ext.read-later'
const DIGEST = 'noah.ext.digest'
const TIDY = 'noah.ext.tab-tidy'

describe('设置中心导航', () => {
  const registry = loadRegistry()

  function navOf(
    records: Record<string, { enabled: boolean; installedAt: number }>,
    options: { locale?: 'zh' | 'en'; query?: string } = {},
  ) {
    const views = toPluginViews(registry, storeWith(registry, records), EMPTY_PLUGIN_SETTINGS_STORE)
    const groups = buildSettingsNav({
      sections: SECTIONS,
      plugins: views,
      locale: options.locale ?? 'zh',
      query: options.query,
    })

    return { groups, entries: flattenSettingsNav(groups) }
  }

  it('未安装任何插件时只有项目分区，且顺序等于 SETTINGS_SECTIONS', () => {
    const { groups, entries } = navOf({})

    expect(groups).toHaveLength(1)
    expect(groups[0]?.id).toBe('project')
    expect(entries.map((entry) => entry.id)).toEqual([...SETTINGS_SECTIONS])
  })

  it('只有已启用的插件进左栏：已装未启用、已停用都不出现', () => {
    const { groups, entries } = navOf({
      [SUSPENDER]: { enabled: true, installedAt: 1 },
      [READ_LATER]: { enabled: false, installedAt: 2 },
    })

    expect(groups.map((group) => group.id)).toEqual(['project', 'plugin'])
    expect(entries.filter((entry) => entry.kind === 'plugin').map((entry) => entry.id)).toEqual([
      SUSPENDER,
    ])
  })

  it('插件项带清单里的 mark / tone 与已自定义条数', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, { [DIGEST]: { enabled: true, installedAt: 1 } }),
      { schemaVersion: 1, values: { [DIGEST]: { 'batch-size': '10' } } },
    )
    const group = buildSettingsNav({ sections: SECTIONS, plugins: views, locale: 'zh' }).find(
      (item) => item.id === 'plugin',
    )
    const entry = group?.entries[0]

    expect(entry?.kind).toBe('plugin')
    expect(entry?.id).toBe(DIGEST)
    expect(entry?.title).toBe('Digest')
    expect(entry?.kind === 'plugin' ? entry.tone : null).toBe('is-ink')
    expect(entry?.kind === 'plugin' ? entry.mark : null).toBe('D')
    expect(entry?.kind === 'plugin' ? entry.customized : -1).toBe(1)
    expect(entry?.kind === 'plugin' ? entry.settingCount : -1).toBe(1)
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

  it('搜索同时匹配插件名与插件 id，且大小写不敏感', () => {
    const records = { [SUSPENDER]: { enabled: true, installedAt: 1 } }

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

  it('停用后原目标失效返回 null，仍存在的目标原样返回', () => {
    const records = {
      [SUSPENDER]: { enabled: true, installedAt: 1 },
      [TIDY]: { enabled: true, installedAt: 2 },
    }
    const { entries } = navOf(records)
    const stopSuspender: SettingsNavTarget = { kind: 'plugin', pluginId: SUSPENDER }

    expect(resolveVisibleTarget(entries, stopSuspender)).toEqual(stopSuspender)

    // 模拟停用：同一份清单、只把 Suspend 的启用态去掉
    const after = navOf({
      [SUSPENDER]: { enabled: false, installedAt: 1 },
      [TIDY]: records[TIDY] ?? { enabled: true, installedAt: 2 },
    })
    expect(resolveVisibleTarget(after.entries, stopSuspender)).toBeNull()
    expect(firstTargetOf(after.entries)).toEqual({ kind: 'section', section: 'general' })
  })

  it('键盘移动在可见项里循环，不会跳过被搜索过滤掉的项', () => {
    const records = {
      [SUSPENDER]: { enabled: true, installedAt: 1 },
      [TIDY]: { enabled: true, installedAt: 2 },
    }
    const { entries } = navOf(records)
    const ids = entries.map((entry) => entry.id)

    expect(ids).toEqual(['general', 'personal', 'undo', 'about', TIDY, SUSPENDER])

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
