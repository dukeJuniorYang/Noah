import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  buildPluginCommands,
  localizedText,
  pluginIdOfMenu,
  pluginMenuId,
  resolveThemeApplication,
} from '../src/core/plugin-abilities'
import {
  EMPTY_PLUGIN_STORE,
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'

/** 真实清单：主题与命令能力都从数据文件取，避免测试自带一份假清单。 */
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

function storeWith(
  records: Record<string, { enabled: boolean; installedAt: number }>,
): PluginStore {
  const versioned: Record<string, { version: string; enabled: boolean; installedAt: number }> = {}

  for (const [id, record] of Object.entries(records)) {
    versioned[id] = { version: '1.0.0', ...record }
  }

  return { schemaVersion: 1, records: versioned }
}

describe('主题能力落地', () => {
  it('空视图得到空结果', () => {
    expect(resolveThemeApplication([])).toEqual({ tokens: {}, ids: [] })
  })

  it('未安装或未启用的主题插件不参与', () => {
    const registry = loadRegistry()
    const views = toPluginViews(registry, EMPTY_PLUGIN_STORE)

    expect(resolveThemeApplication(views)).toEqual({ tokens: {}, ids: [] })

    const disabled = toPluginViews(
      registry,
      storeWith({ 'noah.theme.aqua': { enabled: false, installedAt: 1 } }),
    )

    expect(resolveThemeApplication(disabled)).toEqual({ tokens: {}, ids: [] })
  })

  it('启用单个主题插件后 token 与 id 都生效', () => {
    const registry = loadRegistry()
    const views = toPluginViews(
      registry,
      storeWith({ 'noah.theme.aqua': { enabled: true, installedAt: 100 } }),
    )
    const application = resolveThemeApplication(views)

    expect(application.ids).toEqual(['noah.theme.aqua'])
    expect(Object.keys(application.tokens).length).toBeGreaterThan(0)
    expect(Object.keys(application.tokens).every((name) => name.startsWith('--noah-'))).toBe(true)
  })

  it('多个主题按 installedAt 升序叠加，后安装的覆盖先安装的', () => {
    const registry = loadRegistry()
    const views = toPluginViews(
      registry,
      storeWith({
        'noah.theme.aqua': { enabled: true, installedAt: 100 },
        'noah.theme.sunset': { enabled: true, installedAt: 200 },
      }),
    )
    const application = resolveThemeApplication(views)

    expect(application.ids).toEqual(['noah.theme.aqua', 'noah.theme.sunset'])

    const sunset = registry.find((plugin) => plugin.id === 'noah.theme.sunset')
    const sunsetTokens =
      sunset?.capabilities.find((capability) => capability.kind === 'theme')?.tokens ?? {}

    for (const [name, value] of Object.entries(sunsetTokens)) {
      expect(application.tokens[name]).toBe(value)
    }
  })

  it('安装时间相同时按注册表顺序，结果确定而非随机', () => {
    const registry = loadRegistry()
    const same = storeWith({
      'noah.theme.aqua': { enabled: true, installedAt: 50 },
      'noah.theme.graphite': { enabled: true, installedAt: 50 },
    })
    const first = resolveThemeApplication(toPluginViews(registry, same))
    const second = resolveThemeApplication(toPluginViews(registry, same))

    expect(first.ids).toEqual(['noah.theme.aqua', 'noah.theme.graphite'])
    expect(second.tokens).toEqual(first.tokens)
  })

  it('扩展插件带 theme 能力时同样参与（palette）', () => {
    const registry = loadRegistry()
    const views = toPluginViews(
      registry,
      storeWith({ 'noah.ext.palette': { enabled: true, installedAt: 10 } }),
    )

    expect(resolveThemeApplication(views).ids).toEqual(['noah.ext.palette'])
  })
})

describe('命令能力落地', () => {
  it('只有已启用且声明 command 的插件出项，id 带固定前缀', () => {
    const registry = loadRegistry()
    const views = toPluginViews(
      registry,
      storeWith({
        'noah.ext.reader-pro': { enabled: true, installedAt: 10 },
        'noah.ext.tab-tidy': { enabled: false, installedAt: 20 },
        'noah.theme.aqua': { enabled: true, installedAt: 5 },
      }),
    )
    const commands = buildPluginCommands(views, 'zh')

    expect(commands.map((command) => command.pluginId)).toEqual(['noah.ext.reader-pro'])
    expect(commands[0]?.menuId).toBe('noah:plugin:noah.ext.reader-pro')
    expect(commands[0]?.action).toBe('open-options')
  })

  it('菜单标题按当前语言取，双语不同', () => {
    const registry = loadRegistry()
    const views = toPluginViews(
      registry,
      storeWith({ 'noah.ext.reader-pro': { enabled: true, installedAt: 10 } }),
    )

    const zh = buildPluginCommands(views, 'zh')[0]?.title
    const en = buildPluginCommands(views, 'en')[0]?.title

    expect(zh).toBeTruthy()
    expect(en).toBeTruthy()
    expect(zh).not.toBe(en)
  })

  it('停用后该项消失（停用等于能力撤销）', () => {
    const registry = loadRegistry()
    const enabled = toPluginViews(
      registry,
      storeWith({ 'noah.ext.tab-tidy': { enabled: true, installedAt: 10 } }),
    )
    const disabled = toPluginViews(
      registry,
      storeWith({ 'noah.ext.tab-tidy': { enabled: false, installedAt: 10 } }),
    )

    expect(buildPluginCommands(enabled, 'zh')).toHaveLength(1)
    expect(buildPluginCommands(disabled, 'zh')).toHaveLength(0)
  })

  it('菜单 id 与插件 id 可以互相反解，非插件菜单返回 null', () => {
    expect(pluginMenuId('noah.ext.reader-pro')).toBe('noah:plugin:noah.ext.reader-pro')
    expect(pluginIdOfMenu('noah:plugin:noah.ext.reader-pro')).toBe('noah.ext.reader-pro')
    expect(pluginIdOfMenu('noah:options')).toBeNull()
    expect(pluginIdOfMenu('noah:plugin:')).toBeNull()
  })

  it('localizedText 缺失一侧时回落另一侧', () => {
    expect(localizedText({ zh: '打开', en: '' }, 'en')).toBe('打开')
    expect(localizedText({ zh: '', en: 'Open' }, 'zh')).toBe('Open')
    expect(localizedText({ zh: '打开', en: 'Open' }, 'en')).toBe('Open')
  })
})
