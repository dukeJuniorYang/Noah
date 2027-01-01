import { isRecord } from './guards'
import type { LocalizedText, PluginManifest } from './plugins'

/**
 * 插件配置项（settings）：清单声明 + 宿主渲染 + 宿主存值，纯函数层。
 *
 * 这一层是「插件配置通用母版」的数据侧：插件只能**声明**配置项的形状（键名、类型、
 * 默认值、范围），值由宿主读写、由宿主统一的控件渲染。插件永远读不到自己的配置，
 * 也永远不改自己的配置——它不执行代码（见 `docs/plugin-system.md` §2）。
 *
 * 因此这里的职责只有三件：
 * 1. `parseSettingSpecs`：清单里的 `settings` 是随包发布的，写错就该在构建期炸；
 * 2. `resolvePluginSettings`：读侧收敛——按默认值补齐、丢弃未知键、类型不符回落默认；
 * 3. `writePluginSetting`：写侧收敛——只接受已声明的键与合规的值，其余返回 null。
 */

export const PLUGIN_SETTING_KINDS = ['switch', 'select', 'text', 'range'] as const
export type PluginSettingKind = (typeof PLUGIN_SETTING_KINDS)[number]

/** 配置键：小写字母数字与连字符，与 `PLUGIN_ID_PATTERN` 的段保持同一种手感。 */
export const PLUGIN_SETTING_KEY_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** 单个插件最多几个配置项：够表达「开关 + 阈值 + 文案」，再多就该拆插件了。 */
export const PLUGIN_SETTINGS_LIMIT = 6

/** `text` 值的字符上限（与 `PLUGIN_API_INPUT_LIMIT` 同一量级，避免配置变成正文仓库）。 */
export const PLUGIN_SETTING_TEXT_LIMIT = 120

/** `select` 的候选上限：母版渲染成胶囊组，超过 6 项就不适合塞在一行里。 */
export const PLUGIN_SETTING_OPTION_LIMIT = 6

export type PluginSettingValue = boolean | string | number

export interface PluginSettingOption {
  readonly value: string
  readonly label: LocalizedText
}

/**
 * 一个配置项的声明。
 *
 * `kind` 是**封闭枚举**：四种控件就是母版的全部形态，新增一种要同时改清单校验、
 * 母版组件与真机断言，不给插件自由发挥的余地——这正是「每个插件配置页风格与功能
 * 一致」的实现方式。
 */
export interface PluginSettingSpec {
  readonly key: string
  readonly kind: PluginSettingKind
  readonly title: LocalizedText
  readonly hint?: LocalizedText
  readonly default: PluginSettingValue
  readonly options?: readonly PluginSettingOption[]
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly maxLength?: number
}

/** 声明 + 当前值：界面只认这个形状，不自己算默认值。 */
export interface PluginSettingView extends PluginSettingSpec {
  readonly value: PluginSettingValue
}

/**
 * 入参模板占位：`{<配置键>}`。
 *
 * 这是「配置真的有用」的唯一通道（M5-15）：消费方可以在自己 `consumes[].input` 里写占位，
 * 宿主执行服务前用**该消费方自己的**配置值替换，于是改配置就等于改行为，而不是只改一个
 * 存起来没人读的数字。
 *
 * 键的字符集与 `PLUGIN_SETTING_KEY_PATTERN` 完全一致——占位里的东西必须能是一个配置键，
 * 否则它只是文案里的花括号，不该被当成配置引用（见 `settingKeysInTemplate`）。
 */
export const PLUGIN_SETTING_PLACEHOLDER_PATTERN = /\{([a-z0-9]+(?:-[a-z0-9]+)*)\}/g

/** 模板里出现的配置键，按首次出现顺序去重（同一项写两次不该展开成两个键）。 */
export function settingKeysInTemplate(template: string): string[] {
  const keys: string[] = []

  for (const match of template.matchAll(PLUGIN_SETTING_PLACEHOLDER_PATTERN)) {
    const key = match[1] ?? ''

    if (key.length > 0 && !keys.includes(key)) {
      keys.push(key)
    }
  }

  return keys
}

/**
 * 模板里引用了却没声明的配置键。
 *
 * 清单级校验用它（构建期炸），运行期展开也用它（防御「清单换了、存储还是旧的」），
 * 两处同一判据，不各写一份正则。
 */
export function missingTemplateKeys(
  template: string,
  specs: readonly PluginSettingSpec[],
): string[] {
  const declared = new Set(specs.map((spec) => spec.key))

  return settingKeysInTemplate(template).filter((key) => !declared.has(key))
}

/** 存储键版本；首版无升级路径，日后加字段时递增并补迁移。 */
export const PLUGIN_SETTINGS_STORE_VERSION = 1

/**
 * 配置值的存储键：`local:noahPluginSettings`。
 *
 * 与安装态分两个键而不是塞进 `PluginStore`，是因为两者的写频不同：装/启/停是低频的
 * 状态迁移，改配置是高频的交互；分开写既能只重渲染该重渲染的部分，也让卸载清理
 * （`clearPluginSettings`）不必碰状态机。
 */
export const PLUGIN_SETTINGS_STORAGE_KEY = 'local:noahPluginSettings'

export const PLUGIN_SETTINGS_STORAGE_KEY_ALIASES = [
  'noahPluginSettings',
  'local:noahPluginSettings',
] as const

export interface PluginSettingsStore {
  readonly schemaVersion: 1
  readonly values: Readonly<Record<string, Readonly<Record<string, PluginSettingValue>>>>
}

export const EMPTY_PLUGIN_SETTINGS_STORE: PluginSettingsStore = {
  schemaVersion: PLUGIN_SETTINGS_STORE_VERSION,
  values: {},
}

export function isPluginSettingsChange(changes: Readonly<Record<string, unknown>>): boolean {
  return PLUGIN_SETTINGS_STORAGE_KEY_ALIASES.some((key) => key in changes)
}

export type SettingSpecResult = { ok: true; spec: PluginSettingSpec } | { ok: false; error: string }

export type SettingSpecsResult =
  { ok: true; specs: PluginSettingSpec[] } | { ok: false; error: string }

function isBoundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function isLocalizedText(value: unknown, max: number): value is LocalizedText {
  return isRecord(value) && isBoundedText(value.zh, max) && isBoundedText(value.en, max)
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

/** `select` 候选值：与配置键同一种字符集，便于 `data-setting-value` 直接写字面量。 */
function isOptionValue(value: unknown): value is string {
  return typeof value === 'string' && PLUGIN_SETTING_KEY_PATTERN.test(value)
}

function parseOptions(raw: unknown): PluginSettingOption[] | string {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > PLUGIN_SETTING_OPTION_LIMIT) {
    return `select 需要 2~${PLUGIN_SETTING_OPTION_LIMIT} 个候选`
  }

  const options: PluginSettingOption[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    if (!isRecord(item) || !isOptionValue(item.value)) {
      return 'select 的候选值必须是 [a-z0-9-]+'
    }

    if (seen.has(item.value)) {
      return `select 的候选值重复：${item.value}`
    }

    if (!isLocalizedText(item.label, 40)) {
      return `select 候选 ${item.value} 的 label 必须是双语 1~40 字符`
    }

    seen.add(item.value)
    options.push({ value: item.value, label: { zh: item.label.zh, en: item.label.en } })
  }

  return options
}

/**
 * 单条配置项校验。已知字段**错位即拒绝**（例如 `switch` 带 `options`），
 * 因为清单随包发布，静默忽略会让「看起来配了其实没生效」变成线上故障。
 */
export function parseSettingSpec(raw: unknown, pluginId: string): SettingSpecResult {
  if (!isRecord(raw)) {
    return { ok: false, error: `${pluginId} 的配置项不是对象` }
  }

  const key = raw.key

  if (typeof key !== 'string' || !PLUGIN_SETTING_KEY_PATTERN.test(key) || key.length > 24) {
    return { ok: false, error: `${pluginId} 的配置项 key 非法：${String(key)}` }
  }

  const kind = raw.kind

  if (typeof kind !== 'string' || !PLUGIN_SETTING_KINDS.some((item) => item === kind)) {
    return { ok: false, error: `${pluginId}.${key} 的 kind 不在枚举内` }
  }

  if (!isLocalizedText(raw.title, 40)) {
    return { ok: false, error: `${pluginId}.${key} 的 title 必须是双语 1~40 字符` }
  }

  const title: LocalizedText = { zh: raw.title.zh, en: raw.title.en }
  let hint: LocalizedText | undefined

  if (raw.hint !== undefined) {
    if (!isLocalizedText(raw.hint, 60)) {
      return { ok: false, error: `${pluginId}.${key} 的 hint 必须是双语 1~60 字符` }
    }

    hint = { zh: raw.hint.zh, en: raw.hint.en }
  }

  const defaultValue = raw.default

  if (kind === 'switch') {
    if (raw.options !== undefined || raw.min !== undefined || raw.max !== undefined) {
      return { ok: false, error: `${pluginId}.${key} 是 switch，不应带 options/min/max` }
    }

    if (typeof defaultValue !== 'boolean') {
      return { ok: false, error: `${pluginId}.${key} 的 default 必须是布尔` }
    }

    return { ok: true, spec: { key, kind: 'switch', title, hint, default: defaultValue } }
  }

  if (kind === 'select') {
    const options = parseOptions(raw.options)

    if (typeof options === 'string') {
      return { ok: false, error: `${pluginId}.${key}: ${options}` }
    }

    if (typeof defaultValue !== 'string' || !options.some((item) => item.value === defaultValue)) {
      return { ok: false, error: `${pluginId}.${key} 的 default 必须是候选值之一` }
    }

    return {
      ok: true,
      spec: { key, kind: 'select', title, hint, default: defaultValue, options },
    }
  }

  if (kind === 'text') {
    const maxLength = raw.maxLength === undefined ? 60 : raw.maxLength

    if (!isInt(maxLength) || maxLength < 1 || maxLength > PLUGIN_SETTING_TEXT_LIMIT) {
      return {
        ok: false,
        error: `${pluginId}.${key} 的 maxLength 必须是 1~${PLUGIN_SETTING_TEXT_LIMIT} 的整数`,
      }
    }

    if (typeof defaultValue !== 'string') {
      return { ok: false, error: `${pluginId}.${key} 的 default 必须是字符串` }
    }

    if (defaultValue.length > maxLength) {
      return { ok: false, error: `${pluginId}.${key} 的 default 超过 maxLength` }
    }

    return { ok: true, spec: { key, kind: 'text', title, hint, default: defaultValue, maxLength } }
  }

  // range：整数区间 + 正整数步长，默认值必须落在区间内且踩在步长上。
  const min = raw.min
  const max = raw.max
  const step = raw.step === undefined ? 1 : raw.step

  if (!isInt(min) || !isInt(max) || !isInt(step) || step < 1) {
    return { ok: false, error: `${pluginId}.${key} 的 min/max/step 必须是整数，step ≥ 1` }
  }

  if (min >= max) {
    return { ok: false, error: `${pluginId}.${key} 的 min 必须小于 max` }
  }

  if (!isInt(defaultValue) || defaultValue < min || defaultValue > max) {
    return { ok: false, error: `${pluginId}.${key} 的 default 必须是区间内的整数` }
  }

  if ((defaultValue - min) % step !== 0) {
    return { ok: false, error: `${pluginId}.${key} 的 default 必须踩在 step 上` }
  }

  return {
    ok: true,
    spec: { key, kind: 'range', title, hint, default: defaultValue, min, max, step },
  }
}

/** 一个插件的声明集合：可缺省（大多数插件没有配置），声明了就必须整份合法且键唯一。 */
export function parseSettingSpecs(raw: unknown, pluginId: string): SettingSpecsResult {
  if (raw === undefined) {
    return { ok: true, specs: [] }
  }

  if (!Array.isArray(raw) || raw.length > PLUGIN_SETTINGS_LIMIT) {
    return {
      ok: false,
      error: `${pluginId} 的 settings 必须是数组且不超过 ${PLUGIN_SETTINGS_LIMIT} 项`,
    }
  }

  const specs: PluginSettingSpec[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    const parsed = parseSettingSpec(item, pluginId)

    if (!parsed.ok) {
      return { ok: false, error: parsed.error }
    }

    if (seen.has(parsed.spec.key)) {
      return { ok: false, error: `${pluginId} 的配置项 ${parsed.spec.key} 重复声明` }
    }

    seen.add(parsed.spec.key)
    specs.push(parsed.spec)
  }

  return { ok: true, specs }
}

/** 值是否合规：类型对、`select` 在候选内、`range` 在区间内且踩步长、`text` 不超长。 */
export function isValidSettingValue(spec: PluginSettingSpec, value: unknown): boolean {
  if (spec.kind === 'switch') {
    return typeof value === 'boolean'
  }

  if (spec.kind === 'select') {
    return typeof value === 'string' && (spec.options ?? []).some((item) => item.value === value)
  }

  if (spec.kind === 'text') {
    return typeof value === 'string' && value.length <= (spec.maxLength ?? 60)
  }

  const min = spec.min ?? 0
  const max = spec.max ?? 0
  const step = spec.step ?? 1

  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max &&
    (value - min) % step === 0
  )
}

/** 读侧收敛：合规取值，否则回落默认（老版本留下的坏值不该让整页渲染炸掉）。 */
export function normalizeSettingValue(spec: PluginSettingSpec, value: unknown): PluginSettingValue {
  return isValidSettingValue(spec, value) ? (value as PluginSettingValue) : spec.default
}

/** 声明 + 已存值 → 界面值：缺失键按默认补，未知键不在结果里（写侧也会被拒）。 */
export function resolvePluginSettings(
  specs: readonly PluginSettingSpec[],
  stored: Readonly<Record<string, PluginSettingValue>> | undefined,
): Record<string, PluginSettingValue> {
  const values: Record<string, PluginSettingValue> = {}

  for (const spec of specs) {
    values[spec.key] = normalizeSettingValue(spec, stored?.[spec.key])
  }

  return values
}

export function toSettingViews(
  specs: readonly PluginSettingSpec[],
  stored: Readonly<Record<string, PluginSettingValue>> | undefined,
): PluginSettingView[] {
  const values = resolvePluginSettings(specs, stored)

  return specs.map((spec) => ({ ...spec, value: values[spec.key] ?? spec.default }))
}

/**
 * 任意输入 → 合法 store：只保留注册表内、且仍声明着的插件的值，
 * 键与值都按当前声明收敛。插件被移出包或被改掉键名后，旧值在读时清掉。
 */
export function normalizePluginSettingsStore(
  raw: unknown,
  plugins: readonly PluginManifest[],
): PluginSettingsStore {
  if (!isRecord(raw) || !isRecord(raw.values)) {
    return EMPTY_PLUGIN_SETTINGS_STORE
  }

  const specsById = new Map(plugins.map((manifest) => [manifest.id, manifest.settings]))
  const values: Record<string, Record<string, PluginSettingValue>> = {}

  for (const [id, stored] of Object.entries(raw.values)) {
    const specs = specsById.get(id)

    if (!specs || specs.length === 0 || !isRecord(stored)) {
      continue
    }

    const resolved = resolvePluginSettings(specs, stored as Record<string, PluginSettingValue>)

    if (Object.keys(resolved).length > 0) {
      values[id] = resolved
    }
  }

  return { schemaVersion: PLUGIN_SETTINGS_STORE_VERSION, values }
}

/** 写侧收敛：键不在声明内或值不合规 → `null`（调用方翻成 `bad_request`）。 */
export function writePluginSetting(
  store: PluginSettingsStore,
  pluginId: string,
  specs: readonly PluginSettingSpec[],
  key: string,
  value: unknown,
): PluginSettingsStore | null {
  const spec = specs.find((item) => item.key === key)

  if (!spec || !isValidSettingValue(spec, value)) {
    return null
  }

  const current = resolvePluginSettings(specs, store.values[pluginId])

  return {
    schemaVersion: PLUGIN_SETTINGS_STORE_VERSION,
    values: {
      ...store.values,
      [pluginId]: { ...current, [key]: value as PluginSettingValue },
    },
  }
}

/** 卸载时清掉该插件的整段配置；停用**不**清（重新启用要接着用）。 */
export function clearPluginSettings(
  store: PluginSettingsStore,
  pluginId: string,
): PluginSettingsStore {
  if (!(pluginId in store.values)) {
    return store
  }

  const values = { ...store.values }

  delete values[pluginId]

  return { schemaVersion: PLUGIN_SETTINGS_STORE_VERSION, values }
}

/** 这条配置的当前值是否偏离声明默认值——界面据此判断「用户是否改过」。 */
export function isSettingCustomized(setting: PluginSettingView): boolean {
  return setting.value !== setting.default
}

/**
 * 已自定义的条数：市场列表的「改过配置」信号、详情段标题的「已自定义 N 项」、
 * 设置页的聚合入口都用它，避免三处各写一份 `value !== default` 的比较。
 */
export function countCustomizedSettings(settings: readonly PluginSettingView[]): number {
  return settings.filter(isSettingCustomized).length
}

/**
 * 恢复默认：与 `clearPluginSettings` 同一实现、不同语义。
 *
 * 单列一个名字是因为「卸载」与「用户按了恢复默认」在调用侧是两件事，
 * 读代码时不该看到卸载路径被复用来做重置。
 */
export function resetPluginSettings(
  store: PluginSettingsStore,
  pluginId: string,
): PluginSettingsStore {
  return clearPluginSettings(store, pluginId)
}
