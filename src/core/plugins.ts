import { isRecord } from './guards'

/**
 * 插件模型：清单校验 + 安装状态机 + 视图投影，纯函数层。
 *
 * 插件的形态是「随包发布的声明式清单」，它自己不执行任何代码——能力只被声明，
 * 执行方永远是宿主（见 `docs/plugin-system.md` §2 / §4）。所以这一层只做数据收敛
 * 与状态推导：不读存储、不发消息、不碰 DOM，Node 下可直接单测。
 */

export const PLUGIN_TONES = ['is-blue', 'is-green', 'is-violet', 'is-amber', 'is-ink'] as const
export type PluginTone = (typeof PLUGIN_TONES)[number]

export const PLUGIN_CATEGORIES = ['theme', 'extension'] as const
export type PluginCategory = (typeof PLUGIN_CATEGORIES)[number]

export const PLUGIN_ACTIONS = ['install', 'enable', 'disable', 'uninstall'] as const
export type PluginAction = (typeof PLUGIN_ACTIONS)[number]

/** 三种可见状态：未安装 / 已启用 / 已停用；停用不丢记录。 */
export type PluginState = 'available' | 'enabled' | 'disabled'

export const COMMAND_ACTIONS = [
  'open-options',
  'open-market',
  'toggle-enabled',
  'reset-settings',
] as const
export type CommandAction = (typeof COMMAND_ACTIONS)[number]

export const WIDGET_KINDS = ['clock', 'focus', 'note'] as const
export type WidgetKind = (typeof WIDGET_KINDS)[number]

export const CAPABILITY_KINDS = ['theme', 'command', 'widget', 'inject'] as const
export type CapabilityKind = (typeof CAPABILITY_KINDS)[number]

/** 主题能力只能覆盖设计令牌，不能碰任意 CSS 变量。 */
export const THEME_TOKEN_PREFIX = '--noah-'

/**
 * 清单里唯一能表达「会碰网页」的权限声明，只有两档。
 *
 * 它**不是**授权依据：真实授权范围一律由能力的 `matches` 求出来（见
 * `docs/plugin-system.md` §8.1）。这里只做等级声明，并强制与 `matches` 严格一致，
 * 既防少报（声称只碰 https、实际全站）也防多报（不碰网页却申请 all）。
 */
export const HOST_PERMISSION_SCOPES = ['host:all', 'host:https'] as const
export type HostPermissionScope = (typeof HOST_PERMISSION_SCOPES)[number]

export const PLUGIN_ID_PATTERN = /^[a-z0-9]+(\.[a-z0-9-]+)+$/
export const PLUGIN_VERSION_PATTERN = /^\d+\.\d+\.\d+$/

/** `<all_urls>` 或 `scheme://host/path` 形式的 match pattern。 */
const MATCH_PATTERN = /^(<all_urls>|(https?|file|ftp|\*):\/\/\S+)$/

/** 存储键版本；首版无升级路径，日后加字段时递增并补迁移。 */
export const PLUGIN_STORE_VERSION = 1

/**
 * 安装态的存储键：`local:noahPlugins`（WXT 存储项写法）。
 *
 * 键名放在 core 而不是 runtime，是因为页面侧只靠 `storage.onChanged` 感知变化，
 * 不该为了一个字符串去引整个仓储（那会把随包清单一起拖进每个页面 chunk）。
 */
export const PLUGIN_STORAGE_KEY = 'local:noahPlugins'

/**
 * `storage.onChanged` 里的键名会掉 `local:` 前缀（真实落盘是 `noahPlugins`），
 * 所以两个都算命中；同口径也用在 `scripts/verify-extension.mjs`。
 */
export const PLUGIN_STORAGE_KEY_ALIASES = ['noahPlugins', 'local:noahPlugins'] as const

export function isPluginStoreChange(changes: Readonly<Record<string, unknown>>): boolean {
  return PLUGIN_STORAGE_KEY_ALIASES.some((key) => key in changes)
}

export interface LocalizedText {
  readonly zh: string
  readonly en: string
}

export interface ThemeCapability {
  readonly kind: 'theme'
  readonly tokens: Readonly<Record<string, string>>
}

export interface CommandCapability {
  readonly kind: 'command'
  readonly action: CommandAction
  readonly title: LocalizedText
}

export interface WidgetCapability {
  readonly kind: 'widget'
  readonly widget: WidgetKind
  readonly title: LocalizedText
}

export interface InjectCapability {
  readonly kind: 'inject'
  readonly scripts: readonly string[]
  readonly styles: readonly string[]
  readonly matches: readonly string[]
}

export type PluginCapability =
  ThemeCapability | CommandCapability | WidgetCapability | InjectCapability

export interface PluginManifest {
  readonly id: string
  readonly name: string
  readonly author: string
  readonly version: string
  readonly category: PluginCategory
  readonly summary: LocalizedText
  readonly users: number
  readonly tone: PluginTone
  readonly mark: string
  readonly capabilities: readonly PluginCapability[]
  readonly permissions: readonly string[]
}

export interface PluginRecord {
  readonly version: string
  readonly enabled: boolean
  readonly installedAt: number
}

export interface PluginStore {
  readonly schemaVersion: 1
  readonly records: Readonly<Record<string, PluginRecord>>
}

/** 给界面的合并视图：清单字段 + 安装态。界面不许自己拼 records。 */
export interface PluginView extends PluginManifest {
  readonly state: PluginState
  readonly installedAt: number | null
}

export const EMPTY_PLUGIN_STORE: PluginStore = { schemaVersion: PLUGIN_STORE_VERSION, records: {} }

function isBoundedString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function isLocalizedText(value: unknown): value is LocalizedText {
  return isRecord(value) && isBoundedString(value.zh, 120) && isBoundedString(value.en, 120)
}

function isTone(value: unknown): value is PluginTone {
  return typeof value === 'string' && PLUGIN_TONES.some((tone) => tone === value)
}

function isCategory(value: unknown): value is PluginCategory {
  return typeof value === 'string' && PLUGIN_CATEGORIES.some((item) => item === value)
}

function isCommandAction(value: unknown): value is CommandAction {
  return typeof value === 'string' && COMMAND_ACTIONS.some((item) => item === value)
}

function isWidgetKind(value: unknown): value is WidgetKind {
  return typeof value === 'string' && WIDGET_KINDS.some((item) => item === value)
}

/** 纯字符串数组校验：至少一项、每项非空、可选前缀与 match pattern 约束。 */
function isStringList(value: unknown, options: { allowEmpty?: boolean } = {}): string[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const items: string[] = []

  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) {
      return null
    }

    items.push(item)
  }

  if (!options.allowEmpty && items.length === 0) {
    return null
  }

  return items
}

type CapabilityResult = { ok: true; capability: PluginCapability } | { ok: false; error: string }

/** 单个能力校验；未知 kind 一律拒绝，避免旧宿主误执行新能力。 */
function parseCapability(raw: unknown): CapabilityResult {
  if (!isRecord(raw)) {
    return { ok: false, error: '能力不是对象' }
  }

  switch (raw.kind) {
    case 'theme': {
      if (!isRecord(raw.tokens)) {
        return { ok: false, error: 'theme.tokens 必须是对象' }
      }

      const tokens: Record<string, string> = {}

      for (const [key, value] of Object.entries(raw.tokens)) {
        if (!key.startsWith(THEME_TOKEN_PREFIX)) {
          return { ok: false, error: `theme token 必须以 ${THEME_TOKEN_PREFIX} 开头：${key}` }
        }

        if (typeof value !== 'string' || value.length === 0 || value.length > 64) {
          return { ok: false, error: `theme token 取值非法：${key}` }
        }

        tokens[key] = value
      }

      if (Object.keys(tokens).length === 0) {
        return { ok: false, error: 'theme.tokens 不能为空' }
      }

      return { ok: true, capability: { kind: 'theme', tokens } }
    }
    case 'command': {
      if (!isCommandAction(raw.action) || !isLocalizedText(raw.title)) {
        return { ok: false, error: 'command 需要合法 action 与双语 title' }
      }

      return { ok: true, capability: { kind: 'command', action: raw.action, title: raw.title } }
    }
    case 'widget': {
      if (!isWidgetKind(raw.widget) || !isLocalizedText(raw.title)) {
        return { ok: false, error: 'widget 需要合法 widget 与双语 title' }
      }

      return { ok: true, capability: { kind: 'widget', widget: raw.widget, title: raw.title } }
    }
    case 'inject': {
      const scripts = isStringList(raw.scripts, { allowEmpty: true })
      const styles = isStringList(raw.styles, { allowEmpty: true })
      const matches = isStringList(raw.matches)

      if (!scripts || !styles || !matches) {
        return { ok: false, error: 'inject 需要 scripts / styles / matches 三个字符串数组' }
      }

      if (scripts.length === 0 && styles.length === 0) {
        return { ok: false, error: 'inject 至少要有一个脚本或一份样式' }
      }

      for (const path of [...scripts, ...styles]) {
        if (!path.startsWith('/')) {
          return { ok: false, error: `注入资源必须是包内绝对路径：${path}` }
        }
      }

      for (const pattern of matches) {
        if (!MATCH_PATTERN.test(pattern)) {
          return { ok: false, error: `match pattern 非法：${pattern}` }
        }
      }

      return {
        ok: true,
        capability: { kind: 'inject', scripts, styles, matches },
      }
    }
    default:
      return { ok: false, error: `未知能力类型：${String(raw.kind)}` }
  }
}

type ManifestResult = { ok: true; manifest: PluginManifest } | { ok: false; error: string }

/**
 * 由 inject 的 matches 求实际需要的最小 host 范围。
 *
 * 口径是「最小覆盖」而不是「最宽覆盖」：只有全部 pattern 都落在 https 上才算 `host:https`，
 * 一旦出现 `http` / `file` / `ftp` / `*://` / `<all_urls>` 就升到 `host:all`。
 */
export function hostScopeOf(matches: readonly string[]): HostPermissionScope {
  return matches.every((pattern) => pattern.startsWith('https://')) ? 'host:https' : 'host:all'
}

/**
 * 权限声明与能力实际范围的一致性校验（严格相等，不做宽松容纳）。
 *
 * 三条规则：① 只有 `host:all` / `host:https` 两个值合法；② 声明了 inject 就必须恰有一项
 * host 声明，且它等于 `matches` 求出来的范围；③ 没有 inject 能力就不许有任何 host 声明。
 */
function permissionScopeError(
  id: string,
  permissions: readonly string[],
  capabilities: readonly PluginCapability[],
): string | null {
  const injects = capabilities.filter(
    (capability): capability is InjectCapability => capability.kind === 'inject',
  )

  const unknown = permissions.filter(
    (permission) => !HOST_PERMISSION_SCOPES.some((scope) => scope === permission),
  )

  if (unknown.length > 0) {
    return `${id} 的 permissions 只允许 ${HOST_PERMISSION_SCOPES.join(' / ')}，多出：${unknown.join(', ')}`
  }

  if (injects.length === 0) {
    return permissions.length === 0
      ? null
      : `${id} 没有 inject 能力，不该声明 host 权限：${permissions.join(', ')}`
  }

  if (permissions.length !== 1) {
    return `${id} 声明了 inject，permissions 必须恰为一项 host 范围，实际 ${permissions.length} 项`
  }

  const required = hostScopeOf(injects.flatMap((capability) => [...capability.matches]))
  const declared = permissions[0] as HostPermissionScope

  if (declared !== required) {
    return `${id} 的 host 声明与实际范围不一致：匹配规则需要 ${required}，清单声明 ${declared}`
  }

  return null
}

/** 单条清单校验：字段级别全覆盖，不做兜底回落（清单是随包发布的，写错就该在构建期暴露）。 */
export function parseManifest(raw: unknown): ManifestResult {
  if (!isRecord(raw)) {
    return { ok: false, error: '清单不是对象' }
  }

  const id = raw.id

  if (typeof id !== 'string' || !PLUGIN_ID_PATTERN.test(id)) {
    return { ok: false, error: `id 非法：${String(id)}` }
  }

  if (!isBoundedString(raw.version, 16) || !PLUGIN_VERSION_PATTERN.test(raw.version)) {
    return { ok: false, error: `${id} 的 version 必须是 x.y.z` }
  }

  if (!isBoundedString(raw.name, 40) || !isBoundedString(raw.author, 40)) {
    return { ok: false, error: `${id} 的 name / author 缺失或超长` }
  }

  if (!isCategory(raw.category) || !isTone(raw.tone)) {
    return { ok: false, error: `${id} 的 category / tone 不在枚举内` }
  }

  if (!isLocalizedText(raw.summary)) {
    return { ok: false, error: `${id} 的 summary 必须是双语 1~120 字符` }
  }

  if (typeof raw.users !== 'number' || !Number.isInteger(raw.users) || raw.users < 0) {
    return { ok: false, error: `${id} 的 users 必须是非负整数` }
  }

  if (!isBoundedString(raw.mark, 4)) {
    return { ok: false, error: `${id} 的 mark 缺失` }
  }

  if (!Array.isArray(raw.capabilities) || raw.capabilities.length === 0) {
    return { ok: false, error: `${id} 至少要声明一项能力` }
  }

  const capabilities: PluginCapability[] = []
  const seenKinds = new Set<CapabilityKind>()

  for (const item of raw.capabilities) {
    const parsed = parseCapability(item)

    if (!parsed.ok) {
      return { ok: false, error: `${id}: ${parsed.error}` }
    }

    if (seenKinds.has(parsed.capability.kind)) {
      return { ok: false, error: `${id} 的能力 ${parsed.capability.kind} 重复声明` }
    }

    seenKinds.add(parsed.capability.kind)
    capabilities.push(parsed.capability)
  }

  const permissionSource = raw.permissions === undefined ? [] : raw.permissions
  const permissions = isStringList(permissionSource, { allowEmpty: true })

  if (!permissions) {
    return { ok: false, error: `${id} 的 permissions 必须是字符串数组` }
  }

  const scopeError = permissionScopeError(id, permissions, capabilities)

  if (scopeError) {
    return { ok: false, error: scopeError }
  }

  return {
    ok: true,
    manifest: {
      id,
      name: raw.name,
      author: raw.author,
      version: raw.version,
      category: raw.category,
      summary: raw.summary,
      users: raw.users,
      tone: raw.tone,
      mark: raw.mark,
      capabilities,
      permissions,
    },
  }
}

export type RegistryResult =
  { ok: true; plugins: PluginManifest[] } | { ok: false; errors: string[] }

/** 整份注册表校验：任一坏条目整体拒绝，不做「跳过坏条目」，避免界面出现半套数据。 */
export function parseRegistry(raw: unknown): RegistryResult {
  if (!Array.isArray(raw)) {
    return { ok: false, errors: ['注册表必须是数组'] }
  }

  const plugins: PluginManifest[] = []
  const errors: string[] = []
  const seen = new Set<string>()

  raw.forEach((item, index) => {
    const parsed = parseManifest(item)

    if (!parsed.ok) {
      errors.push(`#${index} ${parsed.error}`)
      return
    }

    if (seen.has(parsed.manifest.id)) {
      errors.push(`#${index} id 重复：${parsed.manifest.id}`)
      return
    }

    seen.add(parsed.manifest.id)
    plugins.push(parsed.manifest)
  })

  return errors.length > 0 ? { ok: false, errors } : { ok: true, plugins }
}

/** 由「清单 + 安装记录」推导当前状态；没有记录即未安装。 */
export function pluginStateOf(
  manifest: PluginManifest,
  records: Readonly<Record<string, PluginRecord>>,
): PluginState {
  const record = records[manifest.id]

  if (!record) {
    return 'available'
  }

  return record.enabled ? 'enabled' : 'disabled'
}

/** 纯状态转移：不可执行的动作返回入参本身（调用方可据此判定 no-op）。 */
export function nextPluginState(current: PluginState, action: PluginAction): PluginState {
  switch (action) {
    case 'install':
      // 停用状态下重装视为「装回来并启用」，installedAt 由 applyPluginAction 保留原值。
      return current === 'available' || current === 'disabled' ? 'enabled' : current
    case 'enable':
      return current === 'disabled' ? 'enabled' : current
    case 'disable':
      return current === 'enabled' ? 'disabled' : current
    case 'uninstall':
      return 'available'
  }
}

/**
 * 把一次动作落到存储上：返回新 store，不做 I/O。
 *
 * no-op 时原样返回同一个引用，调用方据此决定是否真的写存储。
 */
export function applyPluginAction(
  store: PluginStore,
  manifest: PluginManifest,
  action: PluginAction,
  now: number,
): PluginStore {
  const current = pluginStateOf(manifest, store.records)
  const next = nextPluginState(current, action)

  if (next === current) {
    return store
  }

  const records: Record<string, PluginRecord> = { ...store.records }

  if (next === 'available') {
    delete records[manifest.id]
    return { schemaVersion: PLUGIN_STORE_VERSION, records }
  }

  const previous = store.records[manifest.id]

  records[manifest.id] = {
    version: manifest.version,
    enabled: next === 'enabled',
    installedAt: previous?.installedAt ?? now,
  }

  return { schemaVersion: PLUGIN_STORE_VERSION, records }
}

/** 清单 + 记录 → 界面视图；`installedAt` 只在装有记录时有值。 */
export function toPluginView(manifest: PluginManifest, store: PluginStore): PluginView {
  const record = store.records[manifest.id]

  return {
    ...manifest,
    state: pluginStateOf(manifest, store.records),
    installedAt: record?.installedAt ?? null,
  }
}

export function toPluginViews(
  plugins: readonly PluginManifest[],
  store: PluginStore,
): PluginView[] {
  return plugins.map((manifest) => toPluginView(manifest, store))
}

/**
 * 任意输入 → 合法 store：只保留注册表内、结构完整的记录，其余当孤儿丢弃。
 *
 * 插件被移出包（或清单改名）后，用户的旧记录会变成孤儿；读时清掉比写时清掉安全，
 * 因为写路径可能根本不发生。
 */
export function normalizePluginStore(
  raw: unknown,
  plugins: readonly PluginManifest[],
): PluginStore {
  if (!isRecord(raw) || !isRecord(raw.records)) {
    return EMPTY_PLUGIN_STORE
  }

  const known = new Set(plugins.map((manifest) => manifest.id))
  const records: Record<string, PluginRecord> = {}

  for (const [id, value] of Object.entries(raw.records)) {
    if (!known.has(id) || !isRecord(value)) {
      continue
    }

    const version = value.version
    const enabled = value.enabled
    const installedAt = value.installedAt

    if (typeof version !== 'string' || typeof enabled !== 'boolean') {
      continue
    }

    records[id] = {
      version,
      enabled,
      installedAt: typeof installedAt === 'number' && installedAt > 0 ? installedAt : 0,
    }
  }

  return { schemaVersion: PLUGIN_STORE_VERSION, records }
}

export interface PluginFilter {
  readonly tab?: 'discover' | 'extensions' | 'themes'
  readonly query?: string
  readonly installedOnly?: boolean
}

/** 导航分组 + 搜索 + 「只看已安装」三者的叠加过滤；顺序保持注册表原序。 */
export function filterPlugins(
  views: readonly PluginView[],
  filter: PluginFilter = {},
): PluginView[] {
  const tab = filter.tab ?? 'discover'
  const needle = (filter.query ?? '').trim().toLowerCase()
  const installedOnly = filter.installedOnly ?? false

  return views.filter((view) => {
    if (installedOnly && view.state === 'available') {
      return false
    }

    if (tab === 'extensions' && view.category !== 'extension') {
      return false
    }

    if (tab === 'themes' && view.category !== 'theme') {
      return false
    }

    if (needle.length > 0) {
      const haystack = [view.name, view.author, view.summary.zh, view.summary.en]
        .join(' ')
        .toLowerCase()

      if (!haystack.includes(needle)) {
        return false
      }
    }

    return true
  })
}

/** 是否已有安装记录（任一条即可），options 的「已安装 N 个」用它。 */
export function countInstalled(store: PluginStore): number {
  return Object.keys(store.records).length
}
