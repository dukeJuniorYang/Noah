import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  EMPTY_PLUGIN_STORE,
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginRecord,
  type PluginStore,
} from '../src/core/plugins'
import { noteWidgetFacts, resolvePluginWidgets } from '../src/core/plugin-widgets'

/**
 * 插件小组件（M5-7）：新标签页上「谁贡献了哪一枚小组件」。
 *
 * 判定全部来自真实清单（`src/data/plugins.json`）：顺序、标题、种类、tone、mark 都从数据文件派生，
 * 测试自己写死一份假清单就等于把结论写死在这里。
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

const registry = loadRegistry()

/** 清单里声明了 widget 能力的插件 id（按清单顺序）。 */
const WIDGET_PLUGIN_IDS = registry
  .filter((plugin) => plugin.capabilities.some((capability) => capability.kind === 'widget'))
  .map((plugin) => plugin.id)

const QUICK_NOTE = 'noah.ext.quick-note'
const TIDY = 'noah.ext.tab-tidy'

function versionOf(id: string): string {
  const found = registry.find((plugin) => plugin.id === id)

  if (!found) {
    throw new Error(`内置清单缺少 ${id}`)
  }

  return found.version
}

/** 已装记录：`enabled` 决定贡献与否，`installedAt` 只是安装时间（不影响小组件顺序）。 */
function storeOf(enabledIds: readonly string[], disabledIds: readonly string[] = []): PluginStore {
  const records: Record<string, PluginRecord> = {}
  let at = 1

  for (const id of enabledIds) {
    records[id] = { version: versionOf(id), enabled: true, installedAt: at }
    at += 1
  }

  for (const id of disabledIds) {
    records[id] = { version: versionOf(id), enabled: false, installedAt: at }
    at += 1
  }

  return { schemaVersion: 1, records }
}

describe('插件小组件解析', () => {
  it('未装插件时没有任何小组件', () => {
    expect(resolvePluginWidgets(toPluginViews(registry, EMPTY_PLUGIN_STORE), 'zh')).toEqual([])
  })

  it('只收已启用的插件，顺序沿用清单顺序', () => {
    const entries = resolvePluginWidgets(toPluginViews(registry, storeOf(WIDGET_PLUGIN_IDS)), 'zh')

    expect(entries.map((entry) => entry.pluginId)).toEqual(WIDGET_PLUGIN_IDS)
  })

  it('停用的插件不再贡献小组件', () => {
    const views = toPluginViews(registry, storeOf([QUICK_NOTE], [TIDY]))

    expect(resolvePluginWidgets(views, 'zh').map((entry) => entry.pluginId)).toEqual([QUICK_NOTE])
  })

  it('标题取能力自带的双语 title，按当前语言切换', () => {
    const views = toPluginViews(registry, storeOf([QUICK_NOTE]))
    const capability = registry
      .find((plugin) => plugin.id === QUICK_NOTE)
      ?.capabilities.find((item) => item.kind === 'widget')
    const titles =
      capability && capability.kind === 'widget' ? capability.title : { zh: '', en: '' }

    expect(resolvePluginWidgets(views, 'zh')[0]?.title).toBe(titles.zh)
    expect(resolvePluginWidgets(views, 'en')[0]?.title).toBe(titles.en)
    expect(titles.zh).not.toBe(titles.en)
  })

  it('每条都带渲染 key、种类、tone 与 mark，key 在清单范围内唯一', () => {
    const entries = resolvePluginWidgets(toPluginViews(registry, storeOf(WIDGET_PLUGIN_IDS)), 'zh')

    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length)

    for (const entry of entries) {
      const manifest = registry.find((plugin) => plugin.id === entry.pluginId)

      expect(entry.key).toBe(`${entry.pluginId}:${entry.kind}`)
      expect(entry.tone).toBe(manifest?.tone)
      expect(entry.mark).toBe(manifest?.mark)
      expect(entry.title.length).toBeGreaterThan(0)
    }
  })

  it('没有 widget 能力的插件不出现', () => {
    const views = toPluginViews(registry, storeOf(['noah.ext.read-later', 'noah.ext.digest']))

    expect(resolvePluginWidgets(views, 'zh')).toEqual([])
  })

  it('清单里的 widget 种类都能被解析出来（focus 与 note 至少各一枚）', () => {
    const entries = resolvePluginWidgets(toPluginViews(registry, storeOf(WIDGET_PLUGIN_IDS)), 'zh')
    const kindsOf = new Set(entries.map((entry) => entry.kind))

    expect(kindsOf.has('focus')).toBe(true)
    expect(kindsOf.has('note')).toBe(true)
  })
})

describe('note 小组件的事实', () => {
  it('没有便签时条数为 0、最新一条为空', () => {
    expect(noteWidgetFacts([])).toEqual({ count: 0, latest: null })
  })

  it('按追加顺序取最后一条作为「最新」', () => {
    expect(noteWidgetFacts([{ text: '第一条' }, { text: '第二条' }])).toEqual({
      count: 2,
      latest: '第二条',
    })
  })

  it('单条时最新就是那条', () => {
    expect(noteWidgetFacts([{ text: '只有一条' }])).toEqual({ count: 1, latest: '只有一条' })
  })
})
