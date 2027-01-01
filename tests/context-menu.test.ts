import { readFileSync } from 'node:fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  buildContextMenus,
  CONTEXT_MENU_IDS,
  installContextMenus,
} from '../src/runtime/context-menu'
import { buildPluginApiCommandChains, type PluginApiCommandChain } from '../src/core/plugin-api'
import {
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'
import { DEFAULT_SETTINGS, type Settings } from '../src/core/settings'
import { createPluginRepository } from '../src/runtime/plugin-storage'
import { createSettingsRepository } from '../src/runtime/storage'
import { copy } from '../src/utils/copy'

/**
 * 右键菜单的注册结构（M7-1）。
 *
 * CDP 无法列出真实菜单项，所以「菜单里到底建了什么」一直只能目视核对
 * （`docs/ui-spec.md` §11 的观察项）。这里改成对**菜单树**下断言：`buildContextMenus` 是纯函数，
 * `installContextMenus` 只做 `removeAll` + 逐条 `create`，两者都能在 fakeBrowser 里跑。
 *
 * 断言只认三件事：id 与顺序、父子关系与控件类型、标题是否来自 `copy`（同一份词条表）。
 * 插件段的父项 / 子项全部从 `buildPluginApiCommandChains` 派生，不写死菜单 id 字面量。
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

/** 只把给定 id 装成指定启用态，其余保持未安装，版本一律取清单版本。 */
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

const TIDY = 'noah.ext.tab-tidy'
const SESSION = 'noah.ext.session-saver'
const PALETTE = 'noah.ext.palette'

/** 基础项固定顺序：总开关 → 主题（含三项）→ 分隔线 → 打开设置 → 打开市场。 */
const BASE_IDS = [
  CONTEXT_MENU_IDS.toggle,
  CONTEXT_MENU_IDS.theme,
  CONTEXT_MENU_IDS.themeAuto,
  CONTEXT_MENU_IDS.themeLight,
  CONTEXT_MENU_IDS.themeDark,
  'noah:separator',
  CONTEXT_MENU_IDS.options,
  CONTEXT_MENU_IDS.market,
]

const PLUGIN_SEPARATOR = 'noah:separator:plugins'

describe('右键菜单树（buildContextMenus）', () => {
  const registry = loadRegistry()

  function menusOf(settings: Settings, chains: readonly PluginApiCommandChain[] = []) {
    return buildContextMenus(settings, chains)
  }

  it('基础项按固定顺序出现，开关态直接反映设置', () => {
    const on = menusOf({ ...DEFAULT_SETTINGS, enabled: true })
    const off = menusOf({ ...DEFAULT_SETTINGS, enabled: false })

    expect(on.map((item) => item.id)).toEqual(BASE_IDS)
    expect(on[0]).toMatchObject({ type: 'checkbox', checked: true })
    expect(off[0]).toMatchObject({ type: 'checkbox', checked: false })
  })

  it('每一条都声明同一组右键触发面（action + page）', () => {
    const menus = menusOf(DEFAULT_SETTINGS)

    for (const item of menus) {
      expect(item.contexts).toEqual(['action', 'page'])
    }
  })

  it('主题三项是 theme 的 radio 子项，选中态跟着设置走', () => {
    const cases: Array<[Settings['theme'], string]> = [
      ['auto', CONTEXT_MENU_IDS.themeAuto],
      ['light', CONTEXT_MENU_IDS.themeLight],
      ['dark', CONTEXT_MENU_IDS.themeDark],
    ]

    for (const [theme, selectedId] of cases) {
      const menus = menusOf({ ...DEFAULT_SETTINGS, theme })
      const radios = menus.filter((item) => item.type === 'radio')

      expect(radios.map((item) => item.id)).toEqual([
        CONTEXT_MENU_IDS.themeAuto,
        CONTEXT_MENU_IDS.themeLight,
        CONTEXT_MENU_IDS.themeDark,
      ])
      expect(radios.every((item) => item.parentId === CONTEXT_MENU_IDS.theme)).toBe(true)
      expect(radios.filter((item) => item.checked).map((item) => item.id)).toEqual([selectedId])
    }
  })

  it('标题一律取自词条表（copy），不在菜单里另写一份文案', () => {
    const titles = new Map(menusOf(DEFAULT_SETTINGS).map((item) => [item.id, item.title]))

    expect(titles.get(CONTEXT_MENU_IDS.toggle)).toBe(copy.menu.toggle)
    expect(titles.get(CONTEXT_MENU_IDS.theme)).toBe(copy.popup.theme)
    expect(titles.get(CONTEXT_MENU_IDS.themeAuto)).toBe(copy.popup.themeAuto)
    expect(titles.get(CONTEXT_MENU_IDS.themeLight)).toBe(copy.popup.themeLight)
    expect(titles.get(CONTEXT_MENU_IDS.themeDark)).toBe(copy.popup.themeDark)
    expect(titles.get(CONTEXT_MENU_IDS.options)).toBe(copy.menu.openOptions)
    expect(titles.get(CONTEXT_MENU_IDS.market)).toBe(copy.market.openInTab)
  })

  it('没有任何插件链时，插件段连分隔线都不出现', () => {
    const menus = menusOf(DEFAULT_SETTINGS)

    expect(menus).toHaveLength(BASE_IDS.length)
    expect(menus.some((item) => item.id === PLUGIN_SEPARATOR)).toBe(false)
  })

  it('插件段：分隔线 → 父项 → 子项，顺序与链条一致', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: true, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
        [PALETTE]: { enabled: true, installedAt: 3 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const menus = menusOf(DEFAULT_SETTINGS, chains)
    const sessionChain = chains.find((chain) => chain.pluginId === SESSION)
    const paletteChain = chains.find((chain) => chain.pluginId === PALETTE)

    const pluginSection = menus.slice(BASE_IDS.length)

    expect(pluginSection[0]?.id).toBe(PLUGIN_SEPARATOR)

    const expected: string[] = []
    for (const chain of chains) {
      expected.push(chain.menuId, ...chain.children.map((child) => child.menuId))
    }

    expect(pluginSection.slice(1).map((item) => item.id)).toEqual(expected)
    // 有子项的父项刻意不写 type：Chrome 见到 type 会把它当普通项而不是子菜单入口
    expect(sessionChain?.children.length).toBeGreaterThan(0)
    expect(pluginSection.find((item) => item.id === sessionChain?.menuId)?.type).toBeUndefined()
    expect(pluginSection.find((item) => item.id === paletteChain?.menuId)?.type).toBeUndefined()
  })

  it('子项挂在父项下、标题与链条展示值同源（模板已展开）', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: true, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const menus = menusOf(DEFAULT_SETTINGS, chains)
    const chain = chains.find((item) => item.pluginId === SESSION)
    const child = chain?.children[0]

    const parent = menus.find((item) => item.id === chain?.menuId)
    const childItem = menus.find((item) => item.id === child?.menuId)

    expect(parent?.title).toBe(chain?.title)
    expect(childItem).toMatchObject({ parentId: chain?.menuId, title: child?.title })
    expect(child?.input).toBeNull()
  })

  it('消费方停用 → 链为空 → 菜单里没有它', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: true, installedAt: 1 },
        [SESSION]: { enabled: false, installedAt: 2 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const menus = menusOf(DEFAULT_SETTINGS, chains)

    expect(chains.map((chain) => chain.pluginId)).not.toContain(SESSION)
    expect(menus.some((item) => item.id === PLUGIN_SEPARATOR)).toBe(
      chains.length > 0 ? true : false,
    )
    expect(menus.map((item) => item.id)).not.toContain(`noah:plugin:${SESSION}`)
  })

  it('提供方停用 → 父项仍在、子项消失（能力挂起但入口不静默消失）', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: false, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const chain = chains.find((item) => item.pluginId === SESSION)
    const menus = menusOf(DEFAULT_SETTINGS, chains)

    expect(chain?.children).toEqual([])
    expect(menus.map((item) => item.id)).toContain(chain?.menuId)
  })
})

describe('菜单注册（installContextMenus，fakeBrowser 内存实现）', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  /** fakeBrowser 不提供 contextMenus 的真实列表，这里只观察「建了什么、建了几次」。 */
  function stubMenus(createImpl?: (item: { id?: string }) => void) {
    const api = {
      removeAll: vi.fn(async () => undefined),
      create: vi.fn(createImpl),
      onClicked: { addListener: vi.fn() },
    }

    Object.defineProperty(browser, 'contextMenus', {
      value: api,
      configurable: true,
      writable: true,
    })

    return api
  }

  it('先 removeAll 再逐条 create，条数与 id 顺序与菜单树一致', async () => {
    const api = stubMenus()
    const plugins = createPluginRepository()
    await plugins.apply(SESSION, 'install')
    await plugins.apply(TIDY, 'install')

    await installContextMenus(createSettingsRepository(), plugins)

    expect(api.removeAll).toHaveBeenCalledTimes(1)

    const createdIds = api.create.mock.calls.map(([item]) => item.id)
    const settings = await createSettingsRepository().read()
    const chains = buildPluginApiCommandChains(await plugins.list(), 'zh')

    expect(createdIds).toEqual(buildContextMenus(settings, chains).map((item) => item.id))
    expect(createdIds.slice(0, BASE_IDS.length)).toEqual(BASE_IDS)
    expect(createdIds).toContain(PLUGIN_SEPARATOR)
    expect(createdIds).toContain(`noah:plugin:${SESSION}`)
  })

  it('单条 create 抛错不阻断其余项（只 warn，不中断注册）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const api = stubMenus((item) => {
      if (item.id === CONTEXT_MENU_IDS.theme) {
        throw new Error('duplicate id')
      }
    })
    const plugins = createPluginRepository()

    await installContextMenus(createSettingsRepository(), plugins)

    expect(api.create).toHaveBeenCalledTimes(BASE_IDS.length)
    expect(warn).toHaveBeenCalled()
    // 抛错那条之后仍然继续建：最后一条（打开市场）确实被调过
    expect(api.create.mock.calls.at(-1)?.[0]?.id).toBe(CONTEXT_MENU_IDS.market)
    warn.mockRestore()
  })
})
