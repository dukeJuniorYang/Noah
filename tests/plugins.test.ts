import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  applyPluginAction,
  countInstalled,
  EMPTY_PLUGIN_STORE,
  filterPlugins,
  hostScopeOf,
  nextPluginState,
  normalizePluginStore,
  parseManifest,
  parseRegistry,
  pluginStateOf,
  toPluginView,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'

/** 真实清单：测试直接读数据文件，避免「schema 改了但数据没改」这类漂移。 */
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

function demoManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  const parsed = parseManifest({
    id: 'noah.ext.demo',
    name: 'Demo',
    author: 'Noah Labs',
    version: '1.0.0',
    category: 'extension',
    summary: { zh: '演示插件', en: 'Demo plugin' },
    users: 10,
    tone: 'is-blue',
    mark: 'D',
    capabilities: [{ kind: 'theme', tokens: { '--noah-accent': '#0a84ff' } }],
    ...overrides,
  })

  if (!parsed.ok) {
    throw new Error(`demo 清单构造失败：${parsed.error}`)
  }

  return parsed.manifest
}

describe('内置清单', () => {
  it('12 条全部合法，8 个扩展 + 4 个主题', () => {
    const plugins = loadRegistry()

    expect(plugins).toHaveLength(12)
    expect(plugins.filter((plugin) => plugin.category === 'extension')).toHaveLength(8)
    expect(plugins.filter((plugin) => plugin.category === 'theme')).toHaveLength(4)
  })

  it('四类能力都至少被声明过一次', () => {
    const kinds = new Set(
      loadRegistry().flatMap((plugin) => plugin.capabilities.map((c) => c.kind)),
    )

    expect([...kinds].sort()).toEqual(['command', 'inject', 'theme', 'widget'])
  })

  it('声明了注入能力的插件，其资源路径都落在包内', () => {
    const injects = loadRegistry().flatMap((plugin) =>
      plugin.capabilities.filter((capability) => capability.kind === 'inject'),
    )

    expect(injects.length).toBeGreaterThan(0)

    for (const inject of injects) {
      for (const path of [...inject.scripts, ...inject.styles]) {
        expect(path.startsWith('/')).toBe(true)
      }
    }
  })
})

describe('parseRegistry', () => {
  it('非数组直接拒绝', () => {
    expect(parseRegistry(null).ok).toBe(false)
    expect(parseRegistry({}).ok).toBe(false)
  })

  it('id 非法', () => {
    const parsed = parseRegistry([{ ...demoManifest(), id: 'Noah_Ext' }])

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.errors[0]).toContain('id 非法')
    }
  })

  it('version 不是 x.y.z', () => {
    const parsed = parseManifest({ ...demoManifest(), version: '1.0' })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('version')
    }
  })

  it('theme token 前缀越界', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [{ kind: 'theme', tokens: { '--evil-color': '#000' } }],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('--noah-')
    }
  })

  it('注入资源不是包内绝对路径', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [
        {
          kind: 'inject',
          scripts: ['plugins/x.js'],
          styles: [],
          matches: ['https://*/*'],
        },
      ],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('包内绝对路径')
    }
  })

  it('注入能力既无脚本也无样式', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [{ kind: 'inject', scripts: [], styles: [], matches: ['<all_urls>'] }],
    })

    expect(parsed.ok).toBe(false)
  })

  it('未知能力类型', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [{ kind: 'network', url: 'https://example.com' }],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('未知能力类型')
    }
  })

  it('同一能力重复声明', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [
        { kind: 'widget', widget: 'clock', title: { zh: '时钟', en: 'Clock' } },
        { kind: 'widget', widget: 'focus', title: { zh: '专注', en: 'Focus' } },
      ],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('重复声明')
    }
  })

  it('id 重复', () => {
    const manifest = demoManifest()
    const parsed = parseRegistry([manifest, manifest])

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.errors[0]).toContain('id 重复')
    }
  })
})

describe('权限范围与能力一致', () => {
  const injectAll = {
    kind: 'inject',
    scripts: [],
    styles: ['/plugins/x/a.css'],
    matches: ['<all_urls>'],
  }
  const injectHttps = {
    kind: 'inject',
    scripts: [],
    styles: ['/plugins/x/a.css'],
    matches: ['https://*/*'],
  }

  it('内置两条注入插件的 host 声明与 matches 严格对上', () => {
    const registry = loadRegistry()
    const scopes = registry
      .filter((plugin) => plugin.permissions.length > 0)
      .map((plugin) => [
        plugin.id,
        plugin.permissions[0],
        hostScopeOf(
          plugin.capabilities
            .filter((capability) => capability.kind === 'inject')
            .flatMap((capability) => [...capability.matches]),
        ),
      ])

    expect(scopes).toEqual([
      ['noah.ext.reader-pro', 'host:all', 'host:all'],
      ['noah.ext.link-cleaner', 'host:https', 'host:https'],
    ])
  })

  it('少报：匹配全站却只声明 host:https', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [injectAll],
      permissions: ['host:https'],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('实际范围不一致')
    }
  })

  it('多报：不碰网页却声明 host:all', () => {
    const parsed = parseManifest({ ...demoManifest(), permissions: ['host:all'] })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('不该声明 host 权限')
    }
  })

  it('声明 inject 但漏掉 host 声明', () => {
    const parsed = parseManifest({ ...demoManifest(), capabilities: [injectHttps] })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('必须恰为一项 host 范围')
    }
  })

  it('白名单外的权限一律拒（如 tabs / host:<all_urls>）', () => {
    for (const permission of ['tabs', 'host:<all_urls>', 'host:file']) {
      const parsed = parseManifest({
        ...demoManifest(),
        capabilities: [injectAll],
        permissions: [permission],
      })

      expect(parsed.ok).toBe(false)
      if (!parsed.ok) {
        expect(parsed.error).toContain('只允许 host:all / host:https')
      }
    }
  })

  it('hostScopeOf 取最小覆盖：全 https 才算 host:https', () => {
    expect(hostScopeOf(['https://*/*'])).toBe('host:https')
    expect(hostScopeOf(['https://example.com/*'])).toBe('host:https')
    expect(hostScopeOf(['https://*/*', 'http://*/*'])).toBe('host:all')
    expect(hostScopeOf(['*://*/*'])).toBe('host:all')
    expect(hostScopeOf(['file:///*'])).toBe('host:all')
    expect(hostScopeOf(['ftp://*/*'])).toBe('host:all')
    expect(hostScopeOf(['<all_urls>'])).toBe('host:all')
  })
})

describe('状态机', () => {
  it('四条转移覆盖 install / disable / enable / uninstall', () => {
    expect(nextPluginState('available', 'install')).toBe('enabled')
    expect(nextPluginState('enabled', 'disable')).toBe('disabled')
    expect(nextPluginState('disabled', 'enable')).toBe('enabled')
    expect(nextPluginState('enabled', 'uninstall')).toBe('available')
    expect(nextPluginState('disabled', 'uninstall')).toBe('available')
  })

  it('不可执行的动作不改变状态', () => {
    expect(nextPluginState('available', 'disable')).toBe('available')
    expect(nextPluginState('available', 'enable')).toBe('available')
    expect(nextPluginState('available', 'uninstall')).toBe('available')
    expect(nextPluginState('enabled', 'install')).toBe('enabled')
    expect(nextPluginState('enabled', 'enable')).toBe('enabled')
  })

  it('停用状态下 install 视为重装并启用', () => {
    expect(nextPluginState('disabled', 'install')).toBe('enabled')
  })

  it('applyPluginAction 写入记录，installedAt 只在首次安装时产生', () => {
    const manifest = demoManifest()
    const installed = applyPluginAction(EMPTY_PLUGIN_STORE, manifest, 'install', 1000)

    expect(installed.records[manifest.id]).toEqual({
      version: '1.0.0',
      enabled: true,
      installedAt: 1000,
    })
    expect(pluginStateOf(manifest, installed.records)).toBe('enabled')

    const reinstalled = applyPluginAction(installed, manifest, 'install', 2000)

    expect(reinstalled).toBe(installed)
    expect(reinstalled.records[manifest.id]?.installedAt).toBe(1000)
  })

  it('停用后再重装保留原 installedAt 并恢复启用', () => {
    const manifest = demoManifest()
    let store = applyPluginAction(EMPTY_PLUGIN_STORE, manifest, 'install', 1000)
    store = applyPluginAction(store, manifest, 'disable', 2000)

    expect(pluginStateOf(manifest, store.records)).toBe('disabled')

    store = applyPluginAction(store, manifest, 'install', 3000)

    expect(pluginStateOf(manifest, store.records)).toBe('enabled')
    expect(store.records[manifest.id]?.installedAt).toBe(1000)
  })

  it('no-op 返回同一个 store 引用', () => {
    const manifest = demoManifest()
    const installed = applyPluginAction(EMPTY_PLUGIN_STORE, manifest, 'install', 1000)

    expect(applyPluginAction(installed, manifest, 'enable', 2000)).toBe(installed)
    expect(applyPluginAction(EMPTY_PLUGIN_STORE, manifest, 'disable', 2000)).toBe(
      EMPTY_PLUGIN_STORE,
    )
  })

  it('卸载删除记录且不动其它插件', () => {
    const first = demoManifest()
    const second = demoManifest({ id: 'noah.ext.other', name: 'Other' })

    let store = applyPluginAction(EMPTY_PLUGIN_STORE, first, 'install', 1000)
    store = applyPluginAction(store, second, 'install', 1000)
    store = applyPluginAction(store, first, 'uninstall', 2000)

    expect(Object.keys(store.records)).toEqual([second.id])
  })

  it('applyPluginAction 不修改入参 store', () => {
    const manifest = demoManifest()
    const snapshot: PluginStore = EMPTY_PLUGIN_STORE

    applyPluginAction(snapshot, manifest, 'install', 1000)

    expect(snapshot.records).toEqual({})
  })
})

describe('normalizePluginStore', () => {
  const plugins = loadRegistry()

  it('非对象 / 缺 records 回落到空库', () => {
    expect(normalizePluginStore(null, plugins)).toEqual(EMPTY_PLUGIN_STORE)
    expect(normalizePluginStore({ schemaVersion: 1 }, plugins)).toEqual(EMPTY_PLUGIN_STORE)
  })

  it('丢弃注册表里不存在的孤儿记录', () => {
    const store = normalizePluginStore(
      {
        schemaVersion: 1,
        records: {
          'noah.ext.reader-pro': { version: '2.0.1', enabled: true, installedAt: 5 },
          'noah.ext.removed': { version: '1.0.0', enabled: true, installedAt: 5 },
        },
      },
      plugins,
    )

    expect(Object.keys(store.records)).toEqual(['noah.ext.reader-pro'])
  })

  it('丢弃结构不完整的记录', () => {
    const store = normalizePluginStore(
      {
        schemaVersion: 1,
        records: {
          'noah.ext.reader-pro': { version: 2, enabled: true, installedAt: 5 },
          'noah.ext.quick-note': { version: '0.9.4', enabled: 'yes', installedAt: 5 },
          'noah.ext.palette': { version: '3.1.2', enabled: false },
        },
      },
      plugins,
    )

    expect(store.records['noah.ext.reader-pro']).toBeUndefined()
    expect(store.records['noah.ext.quick-note']).toBeUndefined()
    expect(store.records['noah.ext.palette']).toEqual({
      version: '3.1.2',
      enabled: false,
      installedAt: 0,
    })
  })
})

describe('视图投影', () => {
  const plugins = loadRegistry()
  const readerPro = plugins.find((plugin) => plugin.id === 'noah.ext.reader-pro')

  if (!readerPro) {
    throw new Error('内置清单缺少 reader-pro')
  }

  it('未安装时 state 为 available 且 installedAt 为 null', () => {
    const view = toPluginView(readerPro, EMPTY_PLUGIN_STORE)

    expect(view.state).toBe('available')
    expect(view.installedAt).toBeNull()
    expect(view.name).toBe('Reader Pro')
  })

  it('已安装时带出 installedAt 与 state', () => {
    const store = applyPluginAction(EMPTY_PLUGIN_STORE, readerPro, 'install', 777)
    const views = toPluginViews(plugins, store)

    expect(views).toHaveLength(12)

    const view = views.find((item) => item.id === 'noah.ext.reader-pro')

    expect(view?.state).toBe('enabled')
    expect(view?.installedAt).toBe(777)
    expect(countInstalled(store)).toBe(1)
  })
})

describe('filterPlugins', () => {
  const plugins = loadRegistry()
  const first = plugins[0]

  if (!first) {
    throw new Error('内置清单为空')
  }

  const baseStore = applyPluginAction(EMPTY_PLUGIN_STORE, first, 'install', 1)
  const views = toPluginViews(plugins, baseStore)

  it('discover 返回全部', () => {
    expect(filterPlugins(views)).toHaveLength(12)
  })

  it('extensions / themes 按分类过滤', () => {
    expect(filterPlugins(views, { tab: 'extensions' })).toHaveLength(8)
    expect(filterPlugins(views, { tab: 'themes' })).toHaveLength(4)
  })

  it('搜索命中名称、作者与双语简介', () => {
    expect(filterPlugins(views, { query: 'reader' }).map((view) => view.name)).toEqual([
      'Reader Pro',
    ])
    expect(filterPlugins(views, { query: 'noah labs' })).toHaveLength(12)
    expect(filterPlugins(views, { query: '水蓝' }).map((view) => view.name)).toEqual(['Aqua'])
    expect(filterPlugins(views, { query: 'aqua palette' }).map((view) => view.name)).toEqual([
      'Aqua',
    ])
  })

  it('搜索无命中返回空数组', () => {
    expect(filterPlugins(views, { query: '不存在的插件' })).toEqual([])
  })

  it('installedOnly 只留装有记录的项，并可与分组叠加', () => {
    expect(filterPlugins(views, { installedOnly: true })).toHaveLength(1)
    expect(filterPlugins(views, { installedOnly: true, tab: 'themes' })).toHaveLength(0)
  })
})
