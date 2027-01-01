import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  applyPluginAction,
  comparePluginVersion,
  countInstalled,
  EMPTY_PLUGIN_STORE,
  filterPlugins,
  hostScopeOf,
  isUpdateAvailable,
  nextPluginState,
  normalizePluginStore,
  parseManifest,
  parseRegistry,
  pluginNamespaceOf,
  pluginStateOf,
  toPluginView,
  toPluginViews,
  WIDGET_KINDS,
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

/**
 * 清单规模一律从源数据派生，不写死条数。
 *
 * 加一条内置插件不该牵动测试——但「解析结果与源数据同长」这一条仍然守着回归：
 * 只要有条目被 `parseRegistry` 丢掉或整体拒绝，长度就会对不上，`loadRegistry` 还会直接抛。
 */
const REGISTRY_SOURCE = REGISTRY_RAW as unknown[]
const REGISTRY_COUNT = REGISTRY_SOURCE.length

function countOfCategory(plugins: PluginManifest[], category: 'extension' | 'theme'): number {
  return plugins.filter((plugin) => plugin.category === category).length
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
  it('源数据每条都被解析出来，两组都非空且合计等于总数', () => {
    const plugins = loadRegistry()
    const extensions = countOfCategory(plugins, 'extension')
    const themes = countOfCategory(plugins, 'theme')

    expect(plugins).toHaveLength(REGISTRY_COUNT)
    expect(extensions).toBeGreaterThan(0)
    expect(themes).toBeGreaterThan(0)
    // 每条 category 只可能是这两类之一，所以两者之和必须等于总数（有第三类就会出现缺口）
    expect(extensions + themes).toBe(plugins.length)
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

  it('widget 种类只认清单真用得上的两种（clock 已随 M7-4 收敛）', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [{ kind: 'widget', widget: 'clock', title: { zh: '时钟', en: 'Clock' } }],
    })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('合法 widget')
    }
    // 收敛后合法集合必须与「清单里真有插件声明」一致：内置 14 条只声明 focus 与 note。
    expect([...WIDGET_KINDS]).toEqual(['focus', 'note'])
  })

  it('同一能力重复声明', () => {
    const parsed = parseManifest({
      ...demoManifest(),
      capabilities: [
        { kind: 'widget', widget: 'note', title: { zh: '便签', en: 'Note' } },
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

    expect(views).toHaveLength(REGISTRY_COUNT)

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
    expect(filterPlugins(views)).toHaveLength(REGISTRY_COUNT)
  })

  it('extensions / themes 按分类过滤', () => {
    expect(filterPlugins(views, { tab: 'extensions' })).toHaveLength(
      countOfCategory(plugins, 'extension'),
    )
    expect(filterPlugins(views, { tab: 'themes' })).toHaveLength(countOfCategory(plugins, 'theme'))
  })

  it('搜索命中名称、作者与双语简介', () => {
    expect(filterPlugins(views, { query: 'reader' }).map((view) => view.name)).toEqual([
      'Reader Pro',
    ])
    expect(filterPlugins(views, { query: 'noah labs' })).toHaveLength(REGISTRY_COUNT)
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

describe('独立更新', () => {
  const plugins = loadRegistry()
  const readerPro = plugins.find((plugin) => plugin.id === 'noah.ext.reader-pro')

  if (!readerPro) {
    throw new Error('内置清单缺少 reader-pro')
  }

  const installed = applyPluginAction(EMPTY_PLUGIN_STORE, readerPro, 'install', 100)

  it('comparePluginVersion 按三段数字比较', () => {
    expect(comparePluginVersion('2.0.1', '2.0.1')).toBe(0)
    expect(comparePluginVersion('2.0.2', '2.0.1')).toBe(1)
    expect(comparePluginVersion('2.0.0', '2.0.1')).toBe(-1)
    expect(comparePluginVersion('2.10.0', '2.9.9')).toBe(1)
  })

  it('update 只抬记录版本，不动 enabled 与 installedAt', () => {
    const disabled = applyPluginAction(installed, readerPro, 'disable', 200)
    const upgraded = applyPluginAction(disabled, { ...readerPro, version: '2.1.0' }, 'update', 300)
    const record = upgraded.records['noah.ext.reader-pro']

    expect(record).toEqual({ version: '2.1.0', enabled: false, installedAt: 100 })
    expect(upgraded).not.toBe(disabled)
  })

  it('update 在三种情况下是 no-op：未安装 / 已最新 / 版本更低', () => {
    expect(applyPluginAction(EMPTY_PLUGIN_STORE, readerPro, 'update', 1)).toBe(EMPTY_PLUGIN_STORE)
    expect(applyPluginAction(installed, readerPro, 'update', 1)).toBe(installed)
    expect(applyPluginAction(installed, { ...readerPro, version: '1.9.9' }, 'update', 1)).toBe(
      installed,
    )
  })

  it('update 不改变状态机结果', () => {
    expect(nextPluginState('enabled', 'update')).toBe('enabled')
    expect(nextPluginState('disabled', 'update')).toBe('disabled')
    expect(nextPluginState('available', 'update')).toBe('available')
  })

  it('isUpdateAvailable 认「装着的版本低于清单版本」', () => {
    const stale: PluginStore = {
      schemaVersion: 1,
      records: { 'noah.ext.reader-pro': { version: '1.0.0', enabled: true, installedAt: 5 } },
    }
    const view = toPluginView(readerPro, stale)

    expect(view.installedVersion).toBe('1.0.0')
    expect(isUpdateAvailable(view)).toBe(true)
    expect(isUpdateAvailable(toPluginView(readerPro, installed))).toBe(false)
    expect(isUpdateAvailable(toPluginView(readerPro, EMPTY_PLUGIN_STORE))).toBe(false)
  })
})

describe('插件间 API 声明', () => {
  const provideDemo = {
    provides: [
      {
        api: 'demo.ping',
        kind: 'command',
        action: 'open-options',
        title: { zh: '打个招呼', en: 'Say hi' },
      },
    ],
  }

  it('内置清单的 provides / consumes 能交叉闭合', () => {
    const plugins = loadRegistry()
    const provided = new Set(plugins.flatMap((plugin) => plugin.provides.map((item) => item.api)))

    expect(provided.size).toBeGreaterThan(0)

    for (const plugin of plugins) {
      for (const reference of plugin.consumes) {
        expect(provided.has(reference.api)).toBe(true)
      }
    }
  })

  it('命名空间取 id 最后一段', () => {
    expect(pluginNamespaceOf('noah.ext.tab-tidy')).toBe('tab-tidy')
    expect(pluginNamespaceOf('noah.theme.aqua')).toBe('aqua')
  })

  it('apiVersion 缺省为 1，不一致即拒绝', () => {
    expect(demoManifest().apiVersion).toBe(1)

    const parsed = parseManifest({ ...demoManifest(), apiVersion: 2 })

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('apiVersion')
    }
  })

  it('冒用别人命名空间 / 非 command / 非法 title 都被拒', () => {
    const cases = [
      { api: 'other.ping', kind: 'command', action: 'open-options', title: { zh: 'a', en: 'b' } },
      { api: 'demo.ping', kind: 'event', action: 'open-options', title: { zh: 'a', en: 'b' } },
      { api: 'demo.ping', kind: 'command', action: 'open-options', title: { zh: '', en: 'b' } },
    ]

    for (const endpoint of cases) {
      expect(parseManifest({ ...demoManifest(), provides: [endpoint] }).ok).toBe(false)
    }
  })

  it('服务端点必须落在宿主内置服务白名单里', () => {
    const accepted = parseManifest({
      ...demoManifest(),
      provides: [
        {
          api: 'demo.read',
          kind: 'service',
          service: 'settings.read',
          title: { zh: '读设置', en: 'Read settings' },
        },
      ],
    })

    expect(accepted.ok).toBe(true)
    if (accepted.ok) {
      expect(accepted.manifest.provides[0]).toEqual({
        api: 'demo.read',
        kind: 'service',
        service: 'settings.read',
        title: { zh: '读设置', en: 'Read settings' },
      })
    }

    for (const service of ['shell.exec', '', null]) {
      const rejected = parseManifest({
        ...demoManifest(),
        provides: [{ api: 'demo.read', kind: 'service', service, title: { zh: 'a', en: 'b' } }],
      })

      expect(rejected.ok).toBe(false)
    }
  })

  it('consumes 的 input 可省略，给了就必须是 1~200 字符', () => {
    const withInput = parseManifest({
      ...demoManifest(),
      consumes: [{ api: 'other.ping', input: '一句话' }],
    })

    expect(withInput.ok).toBe(true)
    if (withInput.ok) {
      expect(withInput.manifest.consumes[0]).toEqual({ api: 'other.ping', input: '一句话' })
    }

    const withoutInput = parseManifest({ ...demoManifest(), consumes: [{ api: 'other.ping' }] })

    expect(withoutInput.ok).toBe(true)
    if (withoutInput.ok) {
      expect(withoutInput.manifest.consumes[0]).toEqual({ api: 'other.ping' })
    }

    for (const input of ['', 'x'.repeat(201), 42]) {
      const rejected = parseManifest({
        ...demoManifest(),
        consumes: [{ api: 'other.ping', input }],
      })

      expect(rejected.ok).toBe(false)
      if (!rejected.ok) {
        expect(rejected.error).toContain('input')
      }
    }
  })

  it('重复提供同一条 API、或引用自己的 API 都被拒', () => {
    const duplicated = parseManifest({
      ...demoManifest(),
      provides: [provideDemo.provides[0], provideDemo.provides[0]],
    })

    expect(duplicated.ok).toBe(false)

    const selfReference = parseManifest({
      ...demoManifest(),
      ...provideDemo,
      consumes: [{ api: 'demo.ping' }],
    })

    expect(selfReference.ok).toBe(false)
    if (!selfReference.ok) {
      expect(selfReference.error).toContain('自己提供')
    }
  })

  it('断链（引用了无人提供的 API）在注册表级被拒', () => {
    const parsed = parseRegistry([{ ...demoManifest(), consumes: [{ api: 'ghost.ping' }] }])

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.errors.join(' ')).toContain('无人提供')
    }
  })

  it('命名空间绑定 id 末段 → 两家无法合法声明同名 API', () => {
    const parsed = parseRegistry([
      { ...demoManifest(), ...provideDemo },
      { ...demoManifest(), id: 'noah.ext.demo2', ...provideDemo },
    ])

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.errors.join(' ')).toContain('demo2.*')
    }
  })

  it('一个插件可以既提供又消费别人的 API', () => {
    const parsed = parseRegistry([
      { ...demoManifest(), ...provideDemo },
      {
        ...demoManifest(),
        id: 'noah.ext.consumer',
        consumes: [{ api: 'demo.ping' }],
        provides: [
          {
            api: 'consumer.ping',
            kind: 'command',
            action: 'open-market',
            title: { zh: '转发', en: 'Relay' },
          },
        ],
      },
      { ...demoManifest(), id: 'noah.ext.tail', consumes: [{ api: 'consumer.ping' }] },
    ])

    expect(parsed.ok).toBe(true)
  })

  it('入参模板只能引用自己声明的配置项，写错即拒', () => {
    const settings = [
      { key: 'review-note', kind: 'text', title: { zh: '文案', en: 'Note' }, default: '读完' },
    ]

    const accepted = parseManifest({
      ...demoManifest(),
      settings,
      consumes: [{ api: 'other.ping', input: '{review-note}' }],
    })

    expect(accepted.ok).toBe(true)

    // 没有声明却写占位：运行时只能展开成空串，等于「配了却没生效」，必须构建期就拒
    const noSettings = parseManifest({
      ...demoManifest(),
      consumes: [{ api: 'other.ping', input: '{review-note}' }],
    })

    expect(noSettings.ok).toBe(false)
    if (!noSettings.ok) {
      expect(noSettings.error).toContain('review-note')
    }

    const typo = parseManifest({
      ...demoManifest(),
      settings,
      consumes: [{ api: 'other.ping', input: '读完了：{review-notes}' }],
    })

    expect(typo.ok).toBe(false)
    if (!typo.ok) {
      expect(typo.error).toContain('review-notes')
    }

    // 不是配置键的花括号（含大写、空格、点）不算占位，只是文案，不该被拒
    const plain = parseManifest({
      ...demoManifest(),
      consumes: [{ api: 'other.ping', input: '用 {Review Note} 记一条 {a.b}' }],
    })

    expect(plain.ok).toBe(true)
  })
})
