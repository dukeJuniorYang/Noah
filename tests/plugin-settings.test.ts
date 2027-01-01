import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { storage } from 'wxt/utils/storage'

import {
  clearPluginSettings,
  countCustomizedSettings,
  EMPTY_PLUGIN_SETTINGS_STORE,
  isSettingCustomized,
  normalizePluginSettingsStore,
  parseSettingSpecs,
  PLUGIN_SETTINGS_STORAGE_KEY,
  resolvePluginSettings,
  toSettingViews,
  writePluginSetting,
  type PluginSettingSpec,
  type PluginSettingValue,
  type PluginSettingView,
} from '@/core/plugin-settings'
import { parseManifest, parseRegistry, toPluginView, EMPTY_PLUGIN_STORE } from '@/core/plugins'
import type { PluginManifest } from '@/core/plugins'
import { createPluginRepository, loadPluginRegistry } from '@/runtime/plugin-storage'
import pluginRegistryRaw from '@/data/plugins.json'

/**
 * 插件配置母版的数据侧：清单声明校验、读侧收敛、写侧收敛、卸载清理。
 *
 * 这里的断言一律不写死具体插件的条数或键名——清单里加一个配置项不该让测试变红，
 * 需要覆盖的只是「四种 kind 各自怎么算合法」与「不合法的怎么被拦住」。
 */

const SPECS: PluginSettingSpec[] = [
  { key: 'notify', kind: 'switch', title: { zh: '提醒', en: 'Notify' }, default: false },
  {
    key: 'batch-size',
    kind: 'select',
    title: { zh: '批量', en: 'Batch' },
    default: '5',
    options: [
      { value: '3', label: { zh: '3 篇', en: '3 items' } },
      { value: '5', label: { zh: '5 篇', en: '5 items' } },
    ],
  },
  {
    key: 'review-note',
    kind: 'text',
    title: { zh: '回顾文案', en: 'Review note' },
    default: '读完了',
    maxLength: 20,
  },
  {
    key: 'idle-minutes',
    kind: 'range',
    title: { zh: '闲置时长', en: 'Idle' },
    default: 30,
    min: 5,
    max: 60,
    step: 5,
  },
]

function manifestWith(settings: unknown): ReturnType<typeof parseManifest> {
  return parseManifest({
    id: 'noah.ext.demo',
    name: 'Demo',
    author: 'Noah Labs',
    version: '1.0.0',
    category: 'extension',
    summary: { zh: '示例扩展', en: 'Demo extension' },
    users: 1,
    tone: 'is-blue',
    mark: 'D',
    capabilities: [{ kind: 'command', action: 'open-market', title: { zh: '打开', en: 'Open' } }],
    settings,
  })
}

describe('parseSettingSpecs', () => {
  it('四种 kind 都能通过，且 number 默认值按原样保留', () => {
    const parsed = parseSettingSpecs(SPECS, 'noah.ext.demo')

    expect(parsed.ok).toBe(true)

    if (parsed.ok) {
      expect(parsed.specs.map((spec) => spec.kind)).toEqual(['switch', 'select', 'text', 'range'])
      expect(parsed.specs.find((spec) => spec.kind === 'range')?.default).toBe(30)
    }
  })

  it('缺省 settings 视为无配置项', () => {
    const parsed = parseSettingSpecs(undefined, 'noah.ext.demo')

    expect(parsed).toEqual({ ok: true, specs: [] })
  })

  it('键名非法 / 重复声明都拒绝', () => {
    const badKey = parseSettingSpecs(
      [{ key: 'Not Allowed', kind: 'switch', title: { zh: '开关', en: 'Switch' }, default: true }],
      'noah.ext.demo',
    )

    expect(badKey.ok).toBe(false)

    const duplicated = parseSettingSpecs(
      [
        { key: 'notify', kind: 'switch', title: { zh: '开关', en: 'Switch' }, default: true },
        { key: 'notify', kind: 'switch', title: { zh: '开关', en: 'Switch' }, default: false },
      ],
      'noah.ext.demo',
    )

    expect(duplicated.ok).toBe(false)
  })

  it('select 需要 2~6 个候选，且 default 必须在候选内', () => {
    const tooFew = parseSettingSpecs(
      [
        {
          key: 'batch',
          kind: 'select',
          title: { zh: '批量', en: 'Batch' },
          default: '3',
          options: [{ value: '3', label: { zh: '3 篇', en: '3 items' } }],
        },
      ],
      'noah.ext.demo',
    )

    expect(tooFew.ok).toBe(false)

    const notInOptions = parseSettingSpecs(
      [
        {
          key: 'batch',
          kind: 'select',
          title: { zh: '批量', en: 'Batch' },
          default: '9',
          options: [
            { value: '3', label: { zh: '3 篇', en: '3 items' } },
            { value: '5', label: { zh: '5 篇', en: '5 items' } },
          ],
        },
      ],
      'noah.ext.demo',
    )

    expect(notInOptions.ok).toBe(false)
  })

  it('range 要求 min < max、default 在区间内且踩在 step 上', () => {
    const badRange = parseSettingSpecs(
      [
        {
          key: 'idle',
          kind: 'range',
          title: { zh: '闲置', en: 'Idle' },
          default: 7,
          min: 5,
          max: 60,
          step: 5,
        },
      ],
      'noah.ext.demo',
    )

    expect(badRange.ok).toBe(false)

    const inverted = parseSettingSpecs(
      [
        {
          key: 'idle',
          kind: 'range',
          title: { zh: '闲置', en: 'Idle' },
          default: 10,
          min: 60,
          max: 5,
          step: 5,
        },
      ],
      'noah.ext.demo',
    )

    expect(inverted.ok).toBe(false)
  })

  it('text 的 default 不能超过 maxLength，maxLength 有上限', () => {
    const tooLong = parseSettingSpecs(
      [
        {
          key: 'note',
          kind: 'text',
          title: { zh: '文案', en: 'Note' },
          default: 'x'.repeat(21),
          maxLength: 20,
        },
      ],
      'noah.ext.demo',
    )

    expect(tooLong.ok).toBe(false)

    const huge = parseSettingSpecs(
      [
        {
          key: 'note',
          kind: 'text',
          title: { zh: '文案', en: 'Note' },
          default: '',
          maxLength: 9999,
        },
      ],
      'noah.ext.demo',
    )

    expect(huge.ok).toBe(false)
  })

  it('kind 与附加字段错位即拒绝（switch 带 options）', () => {
    const wrong = parseSettingSpecs(
      [
        {
          key: 'notify',
          kind: 'switch',
          title: { zh: '开关', en: 'Switch' },
          default: true,
          options: [
            { value: 'a', label: { zh: '甲', en: 'A' } },
            { value: 'b', label: { zh: '乙', en: 'B' } },
          ],
        },
      ],
      'noah.ext.demo',
    )

    expect(wrong.ok).toBe(false)
  })

  it('清单里坏配置项会让整条清单被拒，而不是静默丢掉', () => {
    const parsed = manifestWith([
      { key: 'notify', kind: 'switch', title: { zh: '开关', en: 'Switch' }, default: 'yes' },
    ])

    expect(parsed.ok).toBe(false)
  })

  it('清单缺省 settings 时视图里的 settings 是空数组', () => {
    const parsed = manifestWith(undefined)

    expect(parsed.ok).toBe(true)

    if (parsed.ok) {
      expect(parsed.manifest.settings).toEqual([])
      expect(toPluginView(parsed.manifest, EMPTY_PLUGIN_STORE).settings).toEqual([])
    }
  })
})

describe('resolvePluginSettings', () => {
  it('缺键按 default 补齐，未知键不进入结果', () => {
    const values = resolvePluginSettings(SPECS, { notify: true, ghost: 'x' })

    expect(values).toEqual({
      notify: true,
      'batch-size': '5',
      'review-note': '读完了',
      'idle-minutes': 30,
    })
  })

  it('类型不符或越界的旧值回落到 default', () => {
    const values = resolvePluginSettings(SPECS, {
      notify: 'yes',
      'batch-size': '9',
      'review-note': 'x'.repeat(21),
      'idle-minutes': 7,
    })

    expect(values).toEqual({
      notify: false,
      'batch-size': '5',
      'review-note': '读完了',
      'idle-minutes': 30,
    })
  })

  it('toSettingViews 把值贴回声明，顺序与声明一致', () => {
    const views = toSettingViews(SPECS, { 'idle-minutes': 45 })

    expect(views.map((view) => view.key)).toEqual([
      'notify',
      'batch-size',
      'review-note',
      'idle-minutes',
    ])
    expect(views.at(-1)?.value).toBe(45)
  })
})

describe('writePluginSetting', () => {
  it('合法写入落到该插件段，不影响其他插件', () => {
    const next = writePluginSetting(
      { schemaVersion: 1, values: { 'noah.ext.other': { notify: true } } },
      'noah.ext.demo',
      SPECS,
      'idle-minutes',
      45,
    )

    expect(next?.values['noah.ext.demo']).toEqual({
      notify: false,
      'batch-size': '5',
      'review-note': '读完了',
      'idle-minutes': 45,
    })
    expect(next?.values['noah.ext.other']).toEqual({ notify: true })
  })

  it('未知键 / 越界值返回 null', () => {
    expect(
      writePluginSetting(EMPTY_PLUGIN_SETTINGS_STORE, 'noah.ext.demo', SPECS, 'ghost', 1),
    ).toBeNull()
    expect(
      writePluginSetting(EMPTY_PLUGIN_SETTINGS_STORE, 'noah.ext.demo', SPECS, 'idle-minutes', 999),
    ).toBeNull()
    expect(
      writePluginSetting(EMPTY_PLUGIN_SETTINGS_STORE, 'noah.ext.demo', SPECS, 'batch-size', '7'),
    ).toBeNull()
  })
})

describe('normalizePluginSettingsStore', () => {
  const manifest: PluginManifest = {
    id: 'noah.ext.demo',
    name: 'Demo',
    author: 'Noah Labs',
    version: '1.0.0',
    category: 'extension',
    summary: { zh: '示例扩展', en: 'Demo extension' },
    users: 1,
    tone: 'is-blue',
    mark: 'D',
    capabilities: [],
    permissions: [],
    apiVersion: 1,
    provides: [],
    consumes: [],
    settings: SPECS,
  }

  it('丢弃清单外的插件段，键按当前声明收敛', () => {
    const normalized = normalizePluginSettingsStore(
      {
        schemaVersion: 1,
        values: {
          'noah.ext.demo': { notify: true, removed: 'x' },
          'noah.ext.gone': { notify: true },
        },
      },
      [manifest],
    )

    expect(Object.keys(normalized.values)).toEqual(['noah.ext.demo'])
    expect(normalized.values['noah.ext.demo']).toEqual({
      notify: true,
      'batch-size': '5',
      'review-note': '读完了',
      'idle-minutes': 30,
    })
  })

  it('坏结构退成空 store', () => {
    expect(normalizePluginSettingsStore(null, [])).toEqual(EMPTY_PLUGIN_SETTINGS_STORE)
    expect(normalizePluginSettingsStore({ values: [] }, [])).toEqual(EMPTY_PLUGIN_SETTINGS_STORE)
  })

  it('clearPluginSettings 只删该插件段，且无该段时返回原对象', () => {
    const store = {
      schemaVersion: 1 as const,
      values: { 'noah.ext.demo': { notify: true }, 'noah.ext.other': { notify: false } },
    }

    const cleared = clearPluginSettings(store, 'noah.ext.demo')

    expect(Object.keys(cleared.values)).toEqual(['noah.ext.other'])
    expect(clearPluginSettings(cleared, 'noah.ext.demo')).toBe(cleared)
  })
})

describe('插件仓储的配置读写', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  /** 第一条声明了配置项的内置插件：条数与键都从清单派生，不写死具体插件。 */
  const withSettings = loadPluginRegistry().find((plugin) => plugin.settings.length > 0)

  it('随包清单里至少有一个插件声明了配置项，且整份清单合法', () => {
    expect(parseRegistry(pluginRegistryRaw).ok).toBe(true)
    expect(withSettings).toBeDefined()
  })

  it('未安装时视图里的配置项带默认值', async () => {
    const views = await createPluginRepository().list()
    const view = views.find((item) => item.id === withSettings?.id)

    expect(view?.state).toBe('available')
    expect(view?.settings.map((spec) => spec.value)).toEqual(
      withSettings?.settings.map((spec) => spec.default),
    )
  })

  it('启用后可写；写入落库并在下一次 list 里读回', async () => {
    const repo = createPluginRepository()
    const id = withSettings?.id ?? ''
    const spec = withSettings?.settings[0]

    await repo.apply(id, 'install')

    const probe =
      spec?.kind === 'range'
        ? (spec.min ?? 0) + (spec.step ?? 1)
        : spec?.kind === 'select'
          ? (spec.options ?? [])[1]?.value
          : spec?.kind === 'text'
            ? 'x'
            : true

    const written = await repo.setSetting(id, spec?.key ?? '', probe)

    expect(written?.applied).toBe(true)
    expect(written?.view.settings.find((item) => item.key === spec?.key)?.value).toEqual(probe)

    const stored = await storage.getItem<{ values: Record<string, Record<string, unknown>> }>(
      PLUGIN_SETTINGS_STORAGE_KEY,
    )

    expect(stored?.values[id]?.[spec?.key ?? '']).toEqual(probe)

    const views = await repo.list()

    expect(
      views.find((view) => view.id === id)?.settings.find((item) => item.key === spec?.key)?.value,
    ).toEqual(probe)
  })

  it('未知键与非法值都被拒，存储保持原样', async () => {
    const repo = createPluginRepository()
    const id = withSettings?.id ?? ''

    await repo.apply(id, 'install')

    expect(await repo.setSetting(id, 'ghost-key', true)).toBeNull()
    expect(await repo.setSetting('noah.ext.not-in-registry', 'notify', true)).toBeNull()

    const stored = await storage.getItem<{ values: Record<string, unknown> }>(
      PLUGIN_SETTINGS_STORAGE_KEY,
    )

    expect(stored?.values?.[id]).toBeUndefined()
  })

  it('停用保留配置，卸载清掉配置', async () => {
    const repo = createPluginRepository()
    const id = withSettings?.id ?? ''
    const spec = withSettings?.settings[0]

    await repo.apply(id, 'install')

    // 先写一个与默认值不同的值：只有这样才能证明「停用没有把值冲掉」。
    const probe =
      spec?.kind === 'range'
        ? (spec.min ?? 0) + (spec.step ?? 1)
        : spec?.kind === 'select'
          ? (spec.options ?? [])[1]?.value
          : spec?.kind === 'text'
            ? 'retained'
            : !(spec?.default === true)

    await repo.setSetting(id, spec?.key ?? '', probe)

    const disabled = await repo.apply(id, 'disable')

    expect(disabled?.view.settings.find((item) => item.key === spec?.key)?.value).toEqual(probe)

    await repo.apply(id, 'uninstall')

    const stored = await storage.getItem<{ values: Record<string, unknown> }>(
      PLUGIN_SETTINGS_STORAGE_KEY,
    )

    expect(stored?.values?.[id]).toBeUndefined()
  })
})

describe('已自定义计数与恢复默认', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  /** 取一个「一定不等于当前值」的合规值：四种 kind 各一条规则，避免写死具体取值。 */
  function otherValueOf(setting: PluginSettingView): PluginSettingValue {
    if (setting.kind === 'switch') {
      return setting.value !== true
    }

    if (setting.kind === 'select') {
      const options = setting.options ?? []
      const candidate = options.find((option) => option.value !== setting.value)

      return candidate?.value ?? setting.value
    }

    if (setting.kind === 'text') {
      return `${String(setting.value)}!`
    }

    const min = setting.min ?? 0
    const step = setting.step ?? 1
    const next = Number(setting.value) + step

    return next <= (setting.max ?? next) ? next : min
  }

  const withSettings = loadPluginRegistry().find((plugin) => plugin.settings.length > 0)

  it('默认值不算自定义，改动一项就算一条', () => {
    const views = toSettingViews(withSettings?.settings ?? [], undefined)

    expect(countCustomizedSettings(views)).toBe(0)

    const touched = views.map((view, index) =>
      index === 0 ? { ...view, value: otherValueOf(view) } : view,
    )

    expect(countCustomizedSettings(touched)).toBe(1)
    expect(isSettingCustomized(touched[0] as PluginSettingView)).toBe(true)
  })

  it('全部改掉时计数等于声明条数', () => {
    const views = toSettingViews(withSettings?.settings ?? [], undefined).map((view) => ({
      ...view,
      value: otherValueOf(view),
    }))

    expect(countCustomizedSettings(views)).toBe(withSettings?.settings.length ?? 0)
  })

  it('恢复默认后计数归零且值回默认', async () => {
    const repo = createPluginRepository()
    const id = withSettings?.id ?? ''
    const spec = withSettings?.settings[0]

    await repo.apply(id, 'install')
    await repo.setSetting(id, spec?.key ?? '', otherValueOf(toSettingViews([spec!], undefined)[0]!))

    const before = await repo.list()
    const changed = before.find((view) => view.id === id)

    expect(countCustomizedSettings(changed!.settings)).toBeGreaterThan(0)

    const reset = await repo.resetSettings(id)

    expect(reset?.applied).toBe(true)
    expect(countCustomizedSettings(reset!.view.settings)).toBe(0)
    expect(reset?.view.settings.map((item) => item.value)).toEqual(
      withSettings?.settings.map((item) => item.default),
    )
  })

  it('没有自定义值时恢复默认是 no-op，不写盘', async () => {
    const repo = createPluginRepository()
    const id = withSettings?.id ?? ''

    await repo.apply(id, 'install')

    const reset = await repo.resetSettings(id)

    expect(reset?.applied).toBe(false)

    const stored = await storage.getItem<{ values: Record<string, unknown> }>(
      PLUGIN_SETTINGS_STORAGE_KEY,
    )

    expect(stored?.values?.[id]).toBeUndefined()
    expect(await repo.resetSettings('noah.ext.not-in-registry')).toBeNull()
  })
})
