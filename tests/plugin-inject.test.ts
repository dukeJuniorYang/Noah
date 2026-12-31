import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  buildInjectRegistrations,
  hasInjectCapability,
  injectOriginsOf,
  injectRegistrationId,
  injectStateOf,
  INJECT_REGISTRATION_PREFIX,
  originsGranted,
  pendingInjectPluginIds,
  pluginIdOfRegistration,
} from '../src/core/plugin-inject'
import {
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'

/** 真实清单：注入声明的 scripts/styles/matches 取自数据文件，测试与发布内容同源。 */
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

const REGISTRY = loadRegistry()

function storeWith(
  records: Record<string, { enabled: boolean; installedAt: number }>,
): PluginStore {
  const store: Record<string, { version: string; enabled: boolean; installedAt: number }> = {}

  for (const [id, record] of Object.entries(records)) {
    const found = REGISTRY.find((plugin) => plugin.id === id)

    if (!found) {
      throw new Error(`内置清单缺少 ${id}`)
    }

    store[id] = { version: found.version, ...record }
  }

  return { schemaVersion: 1, records: store }
}

/** 清单里声明了 inject 的两个插件：`reader-pro`（host:all，`<all_urls>`）与 `link-cleaner`（host:https）。 */
const READER = 'noah.ext.reader-pro'
const CLEANER = 'noah.ext.link-cleaner'
const PALETTE = 'noah.ext.palette'
const TIDY = 'noah.ext.tab-tidy'

const ALL_URLS = ['<all_urls>']

describe('注册项 id', () => {
  it('以 noah:plugin: 前缀承载插件 id，可与菜单 id 同源归组', () => {
    expect(injectRegistrationId(READER)).toBe(`${INJECT_REGISTRATION_PREFIX}${READER}`)
    expect(INJECT_REGISTRATION_PREFIX).toBe('noah:plugin:')
  })

  it('反解能还原插件 id，且拒绝非本扩展注册的 id', () => {
    expect(pluginIdOfRegistration(injectRegistrationId(READER))).toBe(READER)
    expect(pluginIdOfRegistration('evil:plugin:noah.ext.reader-pro')).toBeNull()
    expect(pluginIdOfRegistration('')).toBeNull()
    // 只有前缀没有插件 id 时视为无效，避免注销时误删空 id
    expect(pluginIdOfRegistration(INJECT_REGISTRATION_PREFIX)).toBeNull()
  })
})

describe('清单侧读取', () => {
  it('声明了 inject 的插件能被识别，没声明的返回 false', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )
    const reader = views.find((view) => view.id === READER)
    const palette = views.find((view) => view.id === PALETTE)

    expect(reader && hasInjectCapability(reader)).toBe(true)
    expect(palette && hasInjectCapability(palette)).toBe(false)
  })

  it('origin 需求原样取清单 matches，不做补全或改写', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({
        [READER]: { enabled: true, installedAt: 1 },
        [CLEANER]: { enabled: true, installedAt: 1 },
      }),
    )
    const reader = views.find((view) => view.id === READER)
    const cleaner = views.find((view) => view.id === CLEANER)

    expect(reader && injectOriginsOf(reader)).toEqual(ALL_URLS)
    expect(cleaner && injectOriginsOf(cleaner)).toEqual(['https://*/*'])
  })
})

describe('origin 授权判定', () => {
  it('无 origin 需求时永远算已授权', () => {
    expect(originsGranted([], [])).toBe(true)
    expect(originsGranted([], ALL_URLS)).toBe(false)
  })

  it('<all_urls> 授予即全覆盖', () => {
    expect(originsGranted(ALL_URLS, ['https://*/*'])).toBe(true)
    expect(originsGranted(ALL_URLS, ALL_URLS)).toBe(true)
  })

  it('不做后缀推导：需要 https://a.com 时，只授 https://*.a.com 不算到位', () => {
    expect(originsGranted(['https://*.a.com/*'], ['https://a.com/*'])).toBe(false)
    expect(originsGranted(['https://a.com/*'], ['https://a.com/*'])).toBe(true)
  })

  it('多个 pattern 必须全部授到', () => {
    const required = ['https://a.com/*', 'https://b.com/*']

    expect(originsGranted(['https://a.com/*'], required)).toBe(false)
    expect(originsGranted(['https://a.com/*', 'https://b.com/*'], required)).toBe(true)
  })
})

describe('注入能力状态', () => {
  it('未安装 / 未启用一律 none，停用不会被误标成待授权', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({
        [READER]: { enabled: false, installedAt: 1 },
      }),
    )
    const reader = views.find((view) => view.id === READER)

    expect(reader && injectStateOf(reader, [])).toBe('none')
    // 未安装的插件不在 store 里，state 为 available
    const palette = views.find((view) => view.id === PALETTE)

    expect(palette && injectStateOf(palette, ALL_URLS)).toBe('none')
  })

  it('已启用但未授权是 pending，授权到位变 ready', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )
    const reader = views.find((view) => view.id === READER)

    expect(reader && injectStateOf(reader, [])).toBe('pending')
    expect(reader && injectStateOf(reader, ['https://unrelated.com/*'])).toBe('pending')
    expect(reader && injectStateOf(reader, ALL_URLS)).toBe('ready')
  })

  it('目标不支持注入时（MV2）即便已授权也只报 unsupported', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )
    const reader = views.find((view) => view.id === READER)

    expect(reader && injectStateOf(reader, ALL_URLS, false)).toBe('unsupported')
    // 没启用就不该占用 unsupported（那是「已启用、但此浏览器做不到」的专指）
    expect(reader && injectStateOf(reader, ALL_URLS, true)).toBe('ready')
  })

  it('只有启用且待授权的插件进列表，顺序按注册表', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({
        [READER]: { enabled: true, installedAt: 1 },
        [CLEANER]: { enabled: true, installedAt: 2 },
        [TIDY]: { enabled: true, installedAt: 3 },
      }),
    )

    expect(pendingInjectPluginIds(views, [])).toEqual([READER, CLEANER])
    expect(pendingInjectPluginIds(views, ['https://*/*'])).toEqual([READER])
    expect(pendingInjectPluginIds(views, ALL_URLS)).toEqual([])
    expect(pendingInjectPluginIds(views, [], false)).toEqual([])
  })
})

describe('注册项构建', () => {
  it('一个插件只出一条注册：脚本与样式合在一条，共用同一组 matches', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )
    const registrations = buildInjectRegistrations(views, ALL_URLS)

    expect(registrations).toHaveLength(1)
    expect(registrations[0]).toEqual({
      id: injectRegistrationId(READER),
      pluginId: READER,
      matches: ALL_URLS,
      // 清单里 reader-pro 只带样式（不带脚本），翻译层原样透传，不替它编脚本路径
      js: [],
      css: ['/plugins/reader-pro/reader.css'],
    })
  })

  it('未授权的插件不注册（能力挂起而不是静默注入）', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )

    expect(buildInjectRegistrations(views, [])).toEqual([])
    expect(buildInjectRegistrations(views, ['https://*/*'])).toEqual([])
  })

  it('停用或未安装的插件不注册', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: false, installedAt: 1 } }),
    )

    expect(buildInjectRegistrations(views, ALL_URLS)).toEqual([])
  })

  it('多个插件按注册表顺序输出，且只含声明了 inject 的那些', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({
        [READER]: { enabled: true, installedAt: 1 },
        [PALETTE]: { enabled: true, installedAt: 2 },
        [CLEANER]: { enabled: true, installedAt: 3 },
      }),
    )
    const registrations = buildInjectRegistrations(views, ALL_URLS)

    expect(registrations.map((item) => item.pluginId)).toEqual([READER, CLEANER])
    expect(registrations[1]?.css).toEqual(['/plugins/link-cleaner/cleaner.css'])
    expect(registrations[1]?.matches).toEqual(['https://*/*'])
    expect(registrations[1]?.js).toEqual([])
  })

  it('MV2 等不支持注入的目标一律空结果', () => {
    const views = toPluginViews(
      REGISTRY,
      storeWith({ [READER]: { enabled: true, installedAt: 1 } }),
    )

    expect(buildInjectRegistrations(views, ALL_URLS, false)).toEqual([])
  })
})
