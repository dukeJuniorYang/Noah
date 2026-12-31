import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  buildPluginApiCommandChains,
  planApiCall,
  pluginApiMenuId,
  resolvePluginApiMenuTarget,
  resolvePluginApis,
} from '../src/core/plugin-api'
import { pluginMenuId } from '../src/core/plugin-abilities'
import {
  EMPTY_PLUGIN_STORE,
  parseRegistry,
  toPluginViews,
  type PluginManifest,
  type PluginStore,
} from '../src/core/plugins'

/** 真实清单：跨插件链条取自数据文件，保证测试与发布内容同源。 */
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
const NOTE = 'noah.ext.quick-note'
const READER = 'noah.ext.reader-pro'

describe('跨插件 API 解析', () => {
  const registry = loadRegistry()

  it('内置清单里确实存在一节链条：tab-tidy.sweep 与 quick-note.capture', () => {
    const apis = new Set(registry.flatMap((plugin) => plugin.provides.map((item) => item.api)))

    expect(apis).toContain('tab-tidy.sweep')
    expect(apis).toContain('quick-note.capture')
  })

  it('提供方与消费方都启用 → 解析成功，带上提供方动作与双语标题', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: true, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const binding = resolvePluginApis(views, 'zh').find((item) => item.consumerId === SESSION)

    expect(binding?.resolved.find((item) => item.api === 'tab-tidy.sweep')).toEqual({
      api: 'tab-tidy.sweep',
      providerId: TIDY,
      kind: 'command',
      action: 'open-options',
      service: null,
      input: null,
      title: '整理标签范围',
    })
    // palette 没装，它的服务端点解析不到，只能记成 provider-disabled（「提供方现在不可用」）
    expect(binding?.unresolved).toEqual([{ api: 'palette.theme', reason: 'provider-disabled' }])
  })

  it('提供方被停用 → 记为 provider-disabled，不出可执行项', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: false, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const binding = resolvePluginApis(views, 'en').find((item) => item.consumerId === SESSION)

    expect(binding?.resolved).toEqual([])
    expect(binding?.unresolved).toEqual([
      { api: 'tab-tidy.sweep', reason: 'provider-disabled' },
      { api: 'palette.theme', reason: 'provider-disabled' },
    ])
  })

  it('英文界面取 en 标题', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [NOTE]: { enabled: true, installedAt: 1 },
        [READER]: { enabled: true, installedAt: 2 },
      }),
    )
    const binding = resolvePluginApis(views, 'en').find((item) => item.consumerId === READER)

    expect(binding?.resolved.find((item) => item.api === 'quick-note.capture')?.title).toBe(
      'Capture a note',
    )
  })

  it('服务端点解析出 service 名与消费方声明的入参', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [NOTE]: { enabled: true, installedAt: 1 },
        [READER]: { enabled: true, installedAt: 2 },
      }),
    )
    const binding = resolvePluginApis(views, 'zh').find((item) => item.consumerId === READER)

    expect(binding?.resolved.find((item) => item.api === 'quick-note.append')).toEqual({
      api: 'quick-note.append',
      providerId: NOTE,
      kind: 'service',
      action: null,
      service: 'notes.append',
      input: '读到好句子，先存一条便签',
      title: '追加一条便签',
    })
  })
})

describe('插件 API → 右键菜单链', () => {
  const registry = loadRegistry()

  it('未启用时什么链都不出', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, { [SESSION]: { enabled: false, installedAt: 1 } }),
    )

    expect(buildPluginApiCommandChains(views, 'zh').map((chain) => chain.pluginId)).not.toContain(
      SESSION,
    )
  })

  it('消费方启用且提供方可用 → 顶层项带子项，子项 id 可反查', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: true, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const chain = chains.find((item) => item.pluginId === SESSION)

    expect(chain?.menuId).toBe(pluginMenuId(SESSION))
    expect(chain?.children).toHaveLength(1)
    expect(chain?.children[0]?.menuId).toBe(
      pluginApiMenuId(pluginMenuId(SESSION), 'tab-tidy.sweep'),
    )

    const target = resolvePluginApiMenuTarget(chain?.children[0]?.menuId ?? '', chains)

    expect(target).toEqual({
      consumerId: SESSION,
      providerId: TIDY,
      api: 'tab-tidy.sweep',
      kind: 'command',
      action: 'open-options',
      service: null,
      input: null,
    })
  })

  it('提供方停用 → 顶层项仍在但子项消失', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, {
        [TIDY]: { enabled: false, installedAt: 1 },
        [SESSION]: { enabled: true, installedAt: 2 },
      }),
    )
    const chains = buildPluginApiCommandChains(views, 'zh')
    const chain = chains.find((item) => item.pluginId === SESSION)

    expect(chain?.children).toEqual([])
    expect(
      resolvePluginApiMenuTarget(pluginApiMenuId(pluginMenuId(SESSION), 'tab-tidy.sweep'), chains),
    ).toBeNull()
  })

  it('没有 consumes 的插件链不受影响，仍是一条可点的单项', () => {
    const views = toPluginViews(
      registry,
      storeWith(registry, { 'noah.ext.palette': { enabled: true, installedAt: 1 } }),
    )
    const chain = buildPluginApiCommandChains(views, 'zh').find(
      (item) => item.pluginId === 'noah.ext.palette',
    )

    expect(chain?.children).toEqual([])
    expect(chain?.action).toBe('open-market')
  })

  it('空视图不产生链', () => {
    expect(buildPluginApiCommandChains(toPluginViews(registry, EMPTY_PLUGIN_STORE), 'zh')).toEqual(
      [],
    )
  })
})

describe('服务端点的准入判定', () => {
  const registry = loadRegistry()

  function viewsOf(records: Record<string, { enabled: boolean; installedAt: number }>) {
    return toPluginViews(registry, storeWith(registry, records))
  }

  it('消费方与提供方都启用 → 返回可执行计划，带上服务名与声明入参', () => {
    const plan = planApiCall(
      viewsOf({
        [NOTE]: { enabled: true, installedAt: 1 },
        [READER]: { enabled: true, installedAt: 2 },
      }),
      READER,
      'quick-note.append',
    )

    expect(plan).toEqual({
      ok: true,
      consumerId: READER,
      providerId: NOTE,
      api: 'quick-note.append',
      service: 'notes.append',
      input: '读到好句子，先存一条便签',
    })
  })

  it('提供方停用 → provider-disabled（消费方有资格，等对方启用即可）', () => {
    const plan = planApiCall(
      viewsOf({
        [NOTE]: { enabled: false, installedAt: 1 },
        [READER]: { enabled: true, installedAt: 2 },
      }),
      READER,
      'quick-note.append',
    )

    expect(plan).toEqual({ ok: false, reason: 'provider-disabled' })
  })

  it('消费方没声明这条引用 → not-consumed', () => {
    const plan = planApiCall(
      viewsOf({
        [NOTE]: { enabled: true, installedAt: 1 },
        [TIDY]: { enabled: true, installedAt: 2 },
      }),
      TIDY,
      'quick-note.append',
    )

    expect(plan).toEqual({ ok: false, reason: 'not-consumed' })
  })

  it('消费方自己停用 → consumer-disabled', () => {
    const plan = planApiCall(
      viewsOf({
        [NOTE]: { enabled: true, installedAt: 1 },
        [READER]: { enabled: false, installedAt: 2 },
      }),
      READER,
      'quick-note.append',
    )

    expect(plan).toEqual({ ok: false, reason: 'consumer-disabled' })
  })

  it('没装过的消费方 → unknown-consumer', () => {
    expect(planApiCall(viewsOf({}), READER, 'quick-note.append')).toEqual({
      ok: false,
      reason: 'unknown-consumer',
    })
  })

  it('想拿返回值却调了口令端点 → not-service', () => {
    const plan = planApiCall(
      viewsOf({
        [NOTE]: { enabled: true, installedAt: 1 },
        [READER]: { enabled: true, installedAt: 2 },
      }),
      READER,
      'quick-note.capture',
    )

    expect(plan).toEqual({ ok: false, reason: 'not-service' })
  })
})
