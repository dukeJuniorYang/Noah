/**
 * 标签守护的判定层（M7-7，纯函数）。
 *
 * M7-5 / M7-6 把 `tab-suspender` 做成「把闲置标签 discard 掉」——省内存有效，但代价是点回去要
 * 重新加载，未提交的表单、滚动位置、播放进度全丢。这一代改成**不睡标签**：反过来给所有普通
 * 标签设 `autoDiscardable = false`，让浏览器在内存压力下也别回收它们（可用性优先），内存这件事
 * 交给「只盘点、只提示、绝不自动关」——用户看到「现在有 N 个标签，其中 M 个闲置 ≥X 分钟」，
 * 要不要关由他自己决定。
 *
 * 分工与 theme / command / widget 一致：判定全在这一层（零 I/O、不碰 `browser.tabs`），
 * `chrome.tabs.update` 的副作用留在 `runtime/tab-guard.ts`，插件永远不提供代码。
 *
 * 权限口径不变，仍是 `tabs`：Chromium 只在授了 `tabs` 时才填 `lastAccessed`（判「闲置多久」）
 * 与 `url`（挡特权页）。`autoDiscardable` 也在 `tabs` 权限下才会随 `query` 返回。
 */

/** 标签快照里本层关心的事实。 */
export interface TabFacts {
  readonly id?: number
  readonly active?: boolean
  readonly pinned?: boolean
  readonly audible?: boolean
  readonly discarded?: boolean
  /** 浏览器当前允许不允许自动丢弃这一格；`false` 就是我们守护成功的样子。 */
  readonly autoDiscardable?: boolean
  /** Chrome 只在授了 `tabs` 权限时填这个字段；缺省视为「不知道闲置多久」。 */
  readonly lastAccessed?: number
  readonly url?: string
  readonly windowId?: number
}

/** 这些协议上的标签既不该守护（设了也没意义），也不该计入「可关闭候选」。 */
const RESTRICTED_URL_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'edge://',
  'extension://',
  'about:',
  'devtools://',
  'view-source:',
]

export function isRestrictedUrl(url: string | undefined): boolean {
  if (typeof url !== 'string' || url.length === 0) {
    return false
  }

  return RESTRICTED_URL_PREFIXES.some((prefix) => url.startsWith(prefix))
}

/** 承担守护行为的那条插件与其两个配置键——后台与界面只认这一对。 */
export const GUARD_PLUGIN_ID = 'noah.ext.tab-suspender'
export const GUARD_IDLE_SETTING_KEY = 'idle-minutes'
/** 「阻止浏览器自动丢弃标签」的开关；默认开，关掉就退回「只盘点不守护」。 */
export const GUARD_PROTECT_SETTING_KEY = 'protect'

export const GUARD_IDLE_MIN = 5
export const GUARD_IDLE_MAX = 60
/** 插件不在视图里（未安装 / 已卸载）时的回落：清单的默认值就是 30，这里与它对齐。 */
export const GUARD_IDLE_FALLBACK = 30

/** 一条配置视图里本层要的两个值；`value` 已被仓储判定过类型，这里只做收敛。 */
export interface GuardSettings {
  readonly idleMinutes: number
  /** 默认 `true`：守护是本插件的本职，只有用户显式关掉才不做。 */
  readonly protect: boolean
}

export function guardSettingsOf(
  settings: readonly { readonly key: string; readonly value: unknown }[] | undefined,
): GuardSettings {
  const valueOf = (key: string): unknown => settings?.find((setting) => setting.key === key)?.value
  const protect = valueOf(GUARD_PROTECT_SETTING_KEY)

  return {
    idleMinutes: clampIdleMinutes(valueOf(GUARD_IDLE_SETTING_KEY)),
    // 缺省即守护；只有明确的 `false` 才关掉（与 `notify` 的「只认 true」相反，
    // 因为这里的默认值是「开」——配置项被删掉时应当恢复默认，而不是悄悄退化成不守护）。
    protect: protect !== false,
  }
}

/** 把配置里的阈值收敛进合法区间：越界夹紧、非有限值回落默认值。 */
export function clampIdleMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return GUARD_IDLE_FALLBACK
  }

  return Math.min(GUARD_IDLE_MAX, Math.max(GUARD_IDLE_MIN, Math.round(value)))
}

/**
 * 闲置多久算够：以「上次访问」早于该时刻为准。
 *
 * 这里**不夹区间**——夹紧是「配置值」的规则（`clampIdleMinutes`），调用方显式传 0 时要的就是
 * 「此刻之前都算闲置」（真机与单测靠它把时间钉住）。负数按 0 处理，避免算出未来时刻。
 */
export function idleCutoffOf(now: number, idleMinutes: number): number {
  const minutes = Number.isFinite(idleMinutes) ? Math.max(0, idleMinutes) : 0

  return now - minutes * 60_000
}

/** 有没有可操作的标签 id。 */
function hasTabId(tab: TabFacts): tab is TabFacts & { id: number } {
  return typeof tab.id === 'number' && Number.isInteger(tab.id) && tab.id > 0
}

/**
 * 这枚标签该不该守护。
 *
 * 只跳过两类：没有合法 id 的、以及特权页（`chrome://` 等）——后者不但设了没意义，
 * 有些实现还会让 `tabs.update` 直接抛错。**活动标签与钉住的标签照样守护**：
 * 「不被自动丢弃」对正在看的页面同样有价值（切走十分钟回来，它不该已经空了）。
 */
export function isGuardableTab(tab: TabFacts): boolean {
  return hasTabId(tab) && !isRestrictedUrl(tab.url)
}

/** 从一批快照里挑出要守护的标签，保持输入顺序，重复 id 只留第一条。 */
export function selectGuardTargets(tabs: readonly TabFacts[]): TabFacts[] {
  const seen = new Set<number>()
  const picked: TabFacts[] = []

  for (const tab of tabs) {
    if (!isGuardableTab(tab)) {
      continue
    }

    const id = tab.id as number

    if (seen.has(id)) {
      continue
    }

    seen.add(id)
    picked.push(tab)
  }

  return picked
}

/** 盘点闲置标签的入参：阈值与判定基准时刻都可注入，便于单测钉时间。 */
export interface IdleScanOptions {
  readonly idleMinutes: number
  readonly now: number
  readonly windowId?: number
}

/**
 * 这枚标签算不算「可以关掉的候选」——注意这里是**只读判定**，不产生任何动作。
 *
 * 五条排除对应五句人话：正在看的、钉住的、还在出声的、已经空了的（discarded）、
 * 没有合法 id 的；再加特权页与「拿不到 lastAccessed」（此时判不了闲置时长）两条。
 */
export function isIdleTab(tab: TabFacts, options: IdleScanOptions): boolean {
  if (!hasTabId(tab)) {
    return false
  }

  if (tab.active === true || tab.pinned === true || tab.audible === true) {
    return false
  }

  if (tab.discarded === true || isRestrictedUrl(tab.url)) {
    return false
  }

  if (typeof options.windowId === 'number' && tab.windowId !== options.windowId) {
    return false
  }

  if (typeof tab.lastAccessed !== 'number' || !Number.isFinite(tab.lastAccessed)) {
    return false
  }

  return tab.lastAccessed <= idleCutoffOf(options.now, options.idleMinutes)
}

/** 挑出闲置候选，保持输入顺序、同 id 只留第一条。 */
export function idleTabsOf(tabs: readonly TabFacts[], options: IdleScanOptions): TabFacts[] {
  const seen = new Set<number>()
  const picked: TabFacts[] = []

  for (const tab of tabs) {
    if (!isIdleTab(tab, options)) {
      continue
    }

    const id = tab.id as number

    if (seen.has(id)) {
      continue
    }

    seen.add(id)
    picked.push(tab)
  }

  return picked
}

/**
 * 一个窗口的盘点结果（M7-8 / Issue #87）。
 *
 * 为什么要按窗口拆：总数字只会往上走，用户看到「共 37 个标签」时没法知道是哪一个窗口在堆积。
 * 按窗口分组是**零新权限**的做法——`tabs.query` 本来就带 `windowId`，不需要 `processes` 之类
 * 会扩大审核面的能力。只做只读统计，不做「一键关掉」：那与 `privacy.md` 里「从不关闭你的页面」
 * 的对外承诺冲突。
 */
export interface GuardWindowDigest {
  readonly windowId: number
  readonly total: number
  readonly idle: number
}

/** 一次盘点：总数、闲置候选、已守护，外加按窗口分组的明细。 */
export interface GuardDigest {
  readonly total: number
  readonly idle: number
  readonly guarded: number
  readonly windows: readonly GuardWindowDigest[]
}

export const EMPTY_GUARD_DIGEST: GuardDigest = { total: 0, idle: 0, guarded: 0, windows: [] }

/**
 * 按窗口分组统计。
 *
 * 只统计带合法 `windowId` 的标签——`WINDOW_ID_NONE`（-1）表示「不属于任何窗口」，把它们塞进
 * 某一组只会让数字对不上。排序固定为「标签多的窗口在前，同数按 windowId 升序」，界面因此不会
 * 每次刷新都跳序。
 */
export function windowDigestsOf(
  tabs: readonly TabFacts[],
  options: IdleScanOptions,
): GuardWindowDigest[] {
  const idleIds = new Set(
    idleTabsOf(tabs, options)
      .map((tab) => tab.id)
      .filter((id): id is number => typeof id === 'number'),
  )
  const byWindow = new Map<number, { total: number; idle: number }>()

  for (const tab of tabs) {
    const windowId = tab.windowId

    if (typeof windowId !== 'number' || !Number.isInteger(windowId) || windowId < 0) {
      continue
    }

    const entry = byWindow.get(windowId) ?? { total: 0, idle: 0 }

    entry.total += 1

    if (typeof tab.id === 'number' && idleIds.has(tab.id)) {
      entry.idle += 1
    }

    byWindow.set(windowId, entry)
  }

  return [...byWindow.entries()]
    .map(([windowId, entry]) => ({ windowId, total: entry.total, idle: entry.idle }))
    .sort((left, right) => right.total - left.total || left.windowId - right.windowId)
}

export function digestOf(tabs: readonly TabFacts[], options: IdleScanOptions): GuardDigest {
  const guardable = selectGuardTargets(tabs)

  return {
    total: tabs.length,
    idle: idleTabsOf(tabs, options).length,
    guarded: guardable.filter((tab) => tab.autoDiscardable === false).length,
    windows: windowDigestsOf(tabs, options),
  }
}

/** 提示文案的占位符展开：`{count}` 换成闲置候选数，其余字符原样保留。 */
export function renderIdleHint(template: string, count: number): string {
  return template.replace('{count}', String(count))
}
