import { isRecord } from './guards'
import {
  missingTemplateKeys,
  parseSettingSpecs,
  toSettingViews,
  type PluginSettingSpec,
  type PluginSettingView,
  type PluginSettingsStore,
  EMPTY_PLUGIN_SETTINGS_STORE,
} from './plugin-settings'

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

export const PLUGIN_ACTIONS = ['install', 'enable', 'disable', 'uninstall', 'update'] as const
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

/**
 * 插件间 API 的契约版本：清单可以声明自己按哪一版契约写的。
 *
 * 只有等于宿主当前版本的清单才会被接受——旧宿主遇到更高版本必须拒绝，
 * 而不是「尽力解释」，否则会把未定义字段当成已定义字段执行。
 */
export const PLUGIN_API_VERSION = 1

/** API 名字：`<提供方命名空间>.<方法>`，命名空间必须等于提供方 id 的最后一段。 */
export const PLUGIN_API_NAME_PATTERN = /^[a-z0-9-]+\.[a-z0-9-]+$/

/**
 * 端点类别：`command` 只触发宿主动作（无返回值），`service` 由宿主执行一件真实的事并回值。
 *
 * 插件永远不执行代码，所以 `service` 的「实现」必须是**宿主内置服务**（见 `HOST_SERVICES`）：
 * 提供方决定暴露哪个名字、消费方决定传什么入参，真正的执行者只有宿主。
 */
export const PLUGIN_API_KINDS = ['command', 'service'] as const
export type PluginApiKind = (typeof PLUGIN_API_KINDS)[number]

/**
 * 宿主内置服务白名单。
 *
 * 加一项要同时满足：纯读或只写宿主自己的存储、结果可 JSON 序列化、不需要网页权限。
 * 出现在这里的服务才允许被清单引用，清单无法凭空创造出第三种效果。
 */
export const HOST_SERVICES = ['settings.read', 'theme.read', 'notes.append'] as const
export type HostServiceId = (typeof HOST_SERVICES)[number]

/** 消费方传给服务的入参上限（字符数）；只对需要入参的服务生效。 */
export const PLUGIN_API_INPUT_LIMIT = 200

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

/**
 * 对外暴露的一个 API 端点，两种之一。
 *
 * - `command`：宿主执行一个预定义动作（打开设置页之类），没有返回值。
 * - `service`：宿主执行一个内置服务并回值（`settings.read` / `theme.read` / `notes.append`）。
 */
export interface PluginCommandEndpoint {
  readonly api: string
  readonly kind: 'command'
  readonly action: CommandAction
  readonly title: LocalizedText
}

export interface PluginServiceEndpoint {
  readonly api: string
  readonly kind: 'service'
  readonly service: HostServiceId
  readonly title: LocalizedText
}

export type PluginApiEndpoint = PluginCommandEndpoint | PluginServiceEndpoint

/**
 * 对别人 API 的一次引用。
 *
 * `input` 是**消费方预先声明**的入参：插件不执行代码，宿主没有界面去问用户，所以入参只能
 * 随清单一起声明、由宿主按需喂给服务（目前只有 `notes.append` 用它当便签正文）。
 */
export interface PluginApiReference {
  readonly api: string
  readonly input?: string
}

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
  /** 清单按哪一版插件 API 契约写的；不等于宿主的 `PLUGIN_API_VERSION` 即拒绝。 */
  readonly apiVersion: number
  readonly provides: readonly PluginApiEndpoint[]
  readonly consumes: readonly PluginApiReference[]
  /** 配置项声明：可选，声明了就由宿主按统一母版渲染与存值（见 `plugin-settings.ts`）。 */
  readonly settings: readonly PluginSettingSpec[]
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

/**
 * 给界面的合并视图：清单字段 + 安装态 + 配置当前值。
 *
 * `version` 是**包内清单版本**，`installedVersion` 是**用户实际装下的版本**——两者不等
 * 就说明扩展升级带来了新版本，界面据此显示「可更新」（见 `isUpdateAvailable`）。
 *
 * `settings` 在这里从「声明」升格为「声明 + 值」：界面只读视图，不再自己去存储里拼默认值，
 * 也不判断该不该可编辑（可编辑性只看 `state`）。
 */
export interface PluginView extends Omit<PluginManifest, 'settings'> {
  readonly state: PluginState
  readonly installedAt: number | null
  readonly installedVersion: string | null
  readonly settings: readonly PluginSettingView[]
}

export const EMPTY_PLUGIN_STORE: PluginStore = { schemaVersion: PLUGIN_STORE_VERSION, records: {} }

function isBoundedString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function isLocalizedText(value: unknown): value is LocalizedText {
  return isRecord(value) && isBoundedString(value.zh, 120) && isBoundedString(value.en, 120)
}

/**
 * 语义化版本比较（只处理 `x.y.z` 三段数字，与 `PLUGIN_VERSION_PATTERN` 同一口径）。
 *
 * 返回 -1 / 0 / 1。插件独立更新靠它判定方向：清单版本高于已装版本才是「有更新」，
 * 相等是「已最新」，更低就是**降级**，不自动处理（记录保持原样，等用户重装）。
 */
export function comparePluginVersion(left: string, right: string): number {
  const parse = (value: string) => value.split('.').map((part) => Number(part) || 0)
  const a = parse(left)
  const b = parse(right)

  for (let index = 0; index < 3; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)

    if (diff !== 0) {
      return diff > 0 ? 1 : -1
    }
  }

  return 0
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

function isHostService(value: unknown): value is HostServiceId {
  return typeof value === 'string' && HOST_SERVICES.some((item) => item === value)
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

/** 提供方的命名空间 = id 的最后一段；`noah.ext.tab-tidy` → `tab-tidy`。 */
export function pluginNamespaceOf(id: string): string {
  return id.split('.').pop() ?? id
}

type EndpointResult = { ok: true; endpoint: PluginApiEndpoint } | { ok: false; error: string }

/** 单个 API 端点校验：名字前缀必须是自己的命名空间，否则等于冒用别人的 API。 */
function parseEndpoint(raw: unknown, id: string): EndpointResult {
  if (!isRecord(raw) || typeof raw.api !== 'string' || !PLUGIN_API_NAME_PATTERN.test(raw.api)) {
    return { ok: false, error: `${id} 的 provides.api 必须是 <命名空间>.<方法>` }
  }

  const namespace = pluginNamespaceOf(id)

  if (!raw.api.startsWith(`${namespace}.`) || raw.api.length === namespace.length + 1) {
    return { ok: false, error: `${id} 只能提供 ${namespace}.* 命名空间下的 API，实际 ${raw.api}` }
  }

  if (!isLocalizedText(raw.title)) {
    return { ok: false, error: `${id} 的 API ${raw.api} 需要双语 title` }
  }

  if (raw.kind === 'command') {
    if (!isCommandAction(raw.action)) {
      return { ok: false, error: `${id} 的 API ${raw.api} 的 action 不在预定义动作内` }
    }

    return {
      ok: true,
      endpoint: { api: raw.api, kind: 'command', action: raw.action, title: raw.title },
    }
  }

  if (raw.kind === 'service') {
    if (!isHostService(raw.service)) {
      return {
        ok: false,
        error: `${id} 的 API ${raw.api} 引用了未内置的宿主服务：${String(raw.service)}`,
      }
    }

    return {
      ok: true,
      endpoint: { api: raw.api, kind: 'service', service: raw.service, title: raw.title },
    }
  }

  return { ok: false, error: `${id} 的 API ${raw.api} 的 kind 只能是 command / service` }
}

/**
 * 单个 API 引用校验：名字能否解析取决于别的插件，交给注册表级校验；入参在这里限长。
 *
 * `input` 可以省略（无参服务），给了就必须是 1~200 字符——空串是无意义的，直接拒。
 */
function parseReference(
  raw: unknown,
  id: string,
): { ok: true; reference: PluginApiReference } | { ok: false; error: string } {
  if (!isRecord(raw) || typeof raw.api !== 'string' || !PLUGIN_API_NAME_PATTERN.test(raw.api)) {
    return { ok: false, error: `${id} 的 consumes.api 必须是 <命名空间>.<方法>` }
  }

  if (raw.input === undefined) {
    return { ok: true, reference: { api: raw.api } }
  }

  if (!isBoundedString(raw.input, PLUGIN_API_INPUT_LIMIT)) {
    return {
      ok: false,
      error: `${id} 对 ${raw.api} 的 input 必须是 1~${PLUGIN_API_INPUT_LIMIT} 字符`,
    }
  }

  return { ok: true, reference: { api: raw.api, input: raw.input } }
}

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

  const apiVersion = raw.apiVersion === undefined ? PLUGIN_API_VERSION : raw.apiVersion

  if (apiVersion !== PLUGIN_API_VERSION) {
    return {
      ok: false,
      error: `${id} 的 apiVersion=${String(apiVersion)} 与宿主契约 ${PLUGIN_API_VERSION} 不一致`,
    }
  }

  const providesSource = raw.provides === undefined ? [] : raw.provides
  const consumesSource = raw.consumes === undefined ? [] : raw.consumes

  if (!Array.isArray(providesSource) || !Array.isArray(consumesSource)) {
    return { ok: false, error: `${id} 的 provides / consumes 必须是数组` }
  }

  const provides: PluginApiEndpoint[] = []
  const seenApis = new Set<string>()

  for (const item of providesSource) {
    const parsedEndpoint = parseEndpoint(item, id)

    if (!parsedEndpoint.ok) {
      return { ok: false, error: parsedEndpoint.error }
    }

    if (seenApis.has(parsedEndpoint.endpoint.api)) {
      return { ok: false, error: `${id} 重复提供同一条 API：${parsedEndpoint.endpoint.api}` }
    }

    seenApis.add(parsedEndpoint.endpoint.api)
    provides.push(parsedEndpoint.endpoint)
  }

  const consumes: PluginApiReference[] = []

  for (const item of consumesSource) {
    const parsedReference = parseReference(item, id)

    if (!parsedReference.ok) {
      return { ok: false, error: parsedReference.error }
    }

    if (provides.some((endpoint) => endpoint.api === parsedReference.reference.api)) {
      return { ok: false, error: `${id} 不能引用自己提供的 API：${parsedReference.reference.api}` }
    }

    consumes.push(parsedReference.reference)
  }

  const parsedSettings = parseSettingSpecs(raw.settings, id)

  if (!parsedSettings.ok) {
    return { ok: false, error: parsedSettings.error }
  }

  // 入参模板只能引用**自己声明的**配置项（M5-15）。错位即拒：写了一个不存在的键，
  // 运行时展开只能回落成空串，等于把「配了却没生效」带上线。
  for (const reference of consumes) {
    if (reference.input === undefined) {
      continue
    }

    const missing = missingTemplateKeys(reference.input, parsedSettings.specs)

    if (missing.length > 0) {
      return {
        ok: false,
        error: `${id} 对 ${reference.api} 的 input 引用了未声明的配置项：${missing.join(', ')}`,
      }
    }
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
      apiVersion,
      provides,
      consumes,
      settings: parsedSettings.specs,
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

  errors.push(...pluginApiLinkErrors(plugins))

  return errors.length > 0 ? { ok: false, errors } : { ok: true, plugins }
}

/**
 * 注册表级 API 交叉校验：`consumes` 必须能解析到某条 `provides`。
 *
 * 断链在**构建期**就该炸——插件随包发布，装到用户机器上才发现「调用了一个不存在的 API」
 * 是不可接受的。
 *
 * 不做「同名 API 被两家提供」的判重：命名空间被绑成提供方 id 的最后一段，两家不可能合法地
 * 声明同一个名字，这类重复在 `parseRegistry` 的 id 重复检查里已经先一步炸掉。
 */
function pluginApiLinkErrors(plugins: readonly PluginManifest[]): string[] {
  const errors: string[] = []
  const provided = new Set<string>()

  for (const plugin of plugins) {
    for (const endpoint of plugin.provides) {
      provided.add(endpoint.api)
    }
  }

  for (const plugin of plugins) {
    for (const reference of plugin.consumes) {
      if (!provided.has(reference.api)) {
        errors.push(`${plugin.id} 引用了无人提供的 API：${reference.api}`)
      }
    }
  }

  return errors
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
    case 'update':
      // 更新只抬版本线，不改启用态：停用的插件装完新版本仍应停着。
      return current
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

  if (action === 'update') {
    return applyPluginUpdate(store, manifest, current)
  }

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

/**
 * 独立更新的落地点：只把记录里的 `version` 抬到清单版本。
 *
 * 三种情况都是 no-op：没装过（更新不等于安装，得先装）、已是最新、清单版本更低（不自动降级）。
 * `enabled` 与 `installedAt` 原样保留——更新不该打扰用户装好之后的启用状态与排序。
 */
function applyPluginUpdate(
  store: PluginStore,
  manifest: PluginManifest,
  current: PluginState,
): PluginStore {
  if (current === 'available') {
    return store
  }

  const previous = store.records[manifest.id]

  if (!previous || comparePluginVersion(manifest.version, previous.version) <= 0) {
    return store
  }

  return {
    schemaVersion: PLUGIN_STORE_VERSION,
    records: {
      ...store.records,
      [manifest.id]: { ...previous, version: manifest.version },
    },
  }
}

/** 装着的旧版本 ≠ 包内清单版本，就是「可更新」；未安装不算。 */
export function isUpdateAvailable(view: PluginView): boolean {
  if (view.state === 'available' || view.installedVersion === null) {
    return false
  }

  return comparePluginVersion(view.version, view.installedVersion) > 0
}

/** 清单 + 记录 + 配置值 → 界面视图；`installedAt` 只在装有记录时有值。 */
export function toPluginView(
  manifest: PluginManifest,
  store: PluginStore,
  settingsStore: PluginSettingsStore = EMPTY_PLUGIN_SETTINGS_STORE,
): PluginView {
  const record = store.records[manifest.id]

  return {
    ...manifest,
    state: pluginStateOf(manifest, store.records),
    installedAt: record?.installedAt ?? null,
    installedVersion: record?.version ?? null,
    settings: toSettingViews(manifest.settings, settingsStore.values[manifest.id]),
  }
}

export function toPluginViews(
  plugins: readonly PluginManifest[],
  store: PluginStore,
  settingsStore: PluginSettingsStore = EMPTY_PLUGIN_SETTINGS_STORE,
): PluginView[] {
  return plugins.map((manifest) => toPluginView(manifest, store, settingsStore))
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
