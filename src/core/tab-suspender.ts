/**
 * 休眠的候选判定（M7-5，纯函数层）。
 *
 * 清单里 `noah.ext.tab-suspender` 一直声明着 `idle-minutes` 与 `notify`，但没有任何宿主行为
 * 读它们（plan-2027-01 的真缺口 G1）。这一层只做一件事：**给定一批标签快照与阈值，谁该睡**。
 *
 * 为什么判定放在 core：它零 I/O、不碰 `browser.tabs`，`tabs.discard` 的副作用留在
 * `runtime/tab-suspender.ts`——与 theme / command / widget 三处同一分工（判断在 core，
 * 副作用在 runtime，插件永远不提供代码）。
 *
 * 权限口径：`browser.tabs.query({})` 与 `browser.tabs.discard(id)` 本身都不需要 `tabs` 权限，
 * 但 Chromium 只在授了 `tabs` 权限时才填 `lastAccessed`——没有它就无法区分「刚切的标签」与
 * 「挂了一小时的后台」，于是 `idle-minutes` 只能退化成装饰。这一版因此**显式声明 `tabs`**，
 * 换来「闲置阈值真的生效」；`url` 只用来挡特权页（`chrome://` 这类 discard 必失败的页面），
 * 不做任何域名白名单或历史推断。
 */

/** 标签快照里本层关心的事实；`url` 只用于挡住 discard 必失败的特权页。 */
export interface TabFacts {
  readonly id?: number
  readonly active?: boolean
  readonly pinned?: boolean
  readonly audible?: boolean
  readonly discarded?: boolean
  /** Chrome 只在授了 `tabs` 权限时填这个字段；缺省视为「不知道闲置多久」，一律不睡。 */
  readonly lastAccessed?: number
  readonly url?: string
  readonly windowId?: number
}

/** `discard` 对这些协议一律失败，提前挡掉能少一次异常与一条 `failed` 计数。 */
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

export interface SuspensionOptions {
  /** 闲置阈值（分钟），来自插件配置 `idle-minutes`。 */
  readonly idleMinutes: number
  /** 判定基准时刻，注入以便单测固定时间。 */
  readonly now: number
  /** 只看某个窗口；缺省看全部窗口。 */
  readonly windowId?: number
}

/** 阈值的合法区间与清单 `idle-minutes` 的 `min` / `max` 同源，避免两处各写一份。 */
export const SUSPENSION_IDLE_MIN = 5
export const SUSPENSION_IDLE_MAX = 60

/** 承担休眠行为的那条插件与其配置键——后台读默认阈值时只认这一对。 */
export const SUSPENSION_PLUGIN_ID = 'noah.ext.tab-suspender'
export const SUSPENSION_IDLE_SETTING_KEY = 'idle-minutes'
/** 「休眠时提醒」的配置键：开着才会在真的睡下标签之后弹一条通知。 */
export const SUSPENSION_NOTIFY_SETTING_KEY = 'notify'

/**
 * 周期扫描（M7-6）：告警名与周期放在 core，后台注册与真机断言读的是同一个常量。
 *
 * 周期取 5 分钟而不是 1 分钟：阈值下限本来就是 5 分钟，5 分钟一轮最坏晚 5 分钟才睡下，
 * 换来每小时 12 次唤醒而不是 60 次。MV3 的 service worker 每次被闹钟唤醒都要冷启动，
 * 这个代价比「晚几分钟回收内存」更值钱。
 */
export const SUSPENSION_SWEEP_ALARM = 'noah.tab-suspender.sweep'
export const SUSPENSION_SWEEP_PERIOD_MIN = 5

/** 一条配置视图里本层要的两个值；`value` 已被仓储判定过类型，这里只做收敛。 */
export interface SuspensionSettings {
  readonly idleMinutes: number
  readonly notify: boolean
}

/**
 * 从插件视图的配置段取出休眠所需的两项。
 *
 * 插件不在视图里（未安装 / 已卸载）时给「最小阈值 + 不提醒」：阈值取 5 分钟而不是清单的
 * 默认 30——没有清单可依时宁可保守，也不替用户假定一个更长的等待。
 */
export function suspensionSettingsOf(
  settings: readonly { readonly key: string; readonly value: unknown }[] | undefined,
): SuspensionSettings {
  const valueOf = (key: string): unknown => settings?.find((setting) => setting.key === key)?.value

  return {
    idleMinutes: clampIdleMinutes(valueOf(SUSPENSION_IDLE_SETTING_KEY)),
    notify: valueOf(SUSPENSION_NOTIFY_SETTING_KEY) === true,
  }
}

/**
 * 该不该发通知：开着「提醒」且这一轮**真的睡下了**标签。
 *
 * 只开提醒没睡下不发（否则每 5 分钟一条空提醒），睡下了但提醒关着也不发（用户没要）。
 * 候选有、但全部失败（如全是特权页）同样不发——那件事对用户没有可行动的含义。
 */
export function shouldNotifySweep(result: SweepResult, notifyEnabled: boolean): boolean {
  return notifyEnabled === true && result.discarded > 0
}

/** 通知正文的占位符展开：`{count}` 换成实际睡下的数量，其余字符原样保留。 */
export function renderSuspensionNotice(template: string, count: number): string {
  return template.replace('{count}', String(count))
}

/** 把配置里的阈值收敛进合法区间：越界夹紧、非有限值回落最小值。 */
export function clampIdleMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return SUSPENSION_IDLE_MIN
  }

  return Math.min(SUSPENSION_IDLE_MAX, Math.max(SUSPENSION_IDLE_MIN, Math.round(value)))
}

/**
 * 闲置多久算够：以「上次访问」早于该时刻为准。
 *
 * 这里**不夹区间**——夹紧是「配置值」的规则（`clampIdleMinutes`），调用方显式传 0 时要的就是
 * 「此刻之前都算闲置」（真机与单测靠它把时间钉住）。负数一律按 0 处理，避免算出未来时刻。
 */
export function idleCutoffOf(now: number, idleMinutes: number): number {
  const minutes = Number.isFinite(idleMinutes) ? Math.max(0, idleMinutes) : 0

  return now - minutes * 60_000
}

/**
 * 单个标签是否可休眠。五条排除都对应一个用户能理解的「别动它」：
 * 正在看（active）、钉住的（pinned）、有声音的（audible）、已经睡了的（discarded）、
 * 没有可操作 id 的；加上「闲置够久」这一条正面条件。
 */
export function isSuspendableTab(tab: TabFacts, options: SuspensionOptions): boolean {
  if (typeof tab.id !== 'number' || !Number.isInteger(tab.id) || tab.id <= 0) {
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

/**
 * 从一批快照里挑出候选，**保持输入顺序**（调用方按 `tabs.query` 的顺序拿到，方便日志与断言
 * 对齐）。同一个标签不会被重复挑中——输入本身有重复 id 时也只留第一条。
 */
export function selectSuspensionCandidates(
  tabs: readonly TabFacts[],
  options: SuspensionOptions,
): TabFacts[] {
  const seen = new Set<number>()
  const picked: TabFacts[] = []

  for (const tab of tabs) {
    if (!isSuspendableTab(tab, options)) {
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

/** 一次整理的结论：候选几个、真睡下几个、失败几个（失败通常是特权页，如 `chrome://`）。 */
export interface SweepResult {
  readonly candidates: number
  readonly discarded: number
  readonly failed: number
}

export const EMPTY_SWEEP_RESULT: SweepResult = { candidates: 0, discarded: 0, failed: 0 }
