/**
 * 新标签页（MacDock 版式：菜单栏 + 聚焦 + 启动台 + 程序坞 + 桌面小组件）的纯函数层。
 *
 * 全部是不带框架、不碰浏览器 API 的函数，界面层只做组合：
 * - `flattenBookmarks`：书签树 → Dock 顺序（书签栏优先、去重、限量）；
 * - `fisheyeScaleDock` / `dockScales`：悬停项的鱼眼放大比例（高斯衰减）；
 * - `filterDockItems` / `filterActions`：聚焦搜索的关键词筛选；
 * - `formatClock` / `formatRemaining`：菜单栏日期时间与专注倒计时；
 * - `clampFocusMinutes` / `advanceFocus`：番茄钟的时长与计时；
 * - `tileInitial` / `tileHue`：图标首字母与按主机名推导的稳定色相。
 *
 * 数值口径对齐 MacDock（`wanghcongcong-lulu/MacDock`，`src/app/Config.h`）：
 * 图标基准 48 DIP、最大放大 1.65 倍、高斯影响半径 σ=1.45 个槽位。
 */

/** 书签树的最小结构（字段与 WebExtension `bookmarks` API 一致，只取渲染需要的部分）。 */
export interface BookmarkNode {
  readonly id?: string
  readonly title?: string
  readonly url?: string
  readonly children?: readonly BookmarkNode[]
}

/** Dock 里的一项：书签的可渲染摘要。 */
export interface DockItem {
  readonly id: string
  readonly title: string
  readonly url: string
  readonly host: string
}

/** Dock 容量：12 个图标与 MacDock 默认固定项数量同量级，超过就不需要横向滚动。 */
export const DOCK_LIMIT = 12

/** 鱼眼峰值：对齐 MacDock `magnification = 1.65`（悬停项放大到 1.65 倍）。 */
export const DOCK_PEAK_SCALE = 1.65

/** 高斯核 2σ²（MacDock `sigmaIcons = 1.45` → 2 × 1.45² ≈ 4.205），决定放大波及几个相邻图标。 */
const FISHEYE_KERNEL = 4.205

/** 程序坞几何（DIP），逐项取自 MacDock `DockConfig` 默认值，界面层只读不改。 */
export const DOCK_METRICS = {
  iconSize: 48,
  iconSpacing: 8,
  paddingX: 12,
  paddingY: 7,
  cornerRadius: 18,
  bottomMargin: 10,
  separatorWidth: 14,
  glassOpacity: 0.22,
  blurRadius: 30,
  tooltipDelayMs: 110,
} as const

/** 只接受浏览器能直接打开的协议；`javascript:` / `data:` 书签不进 Dock。 */
export function isOpenableUrl(url: string): boolean {
  return /^(https?:|file:)\/\//i.test(url.trim())
}

/** 取主机名并去掉 `www.`，用于筛选命中和副标题展示；非法 URL 回落空串。 */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

/**
 * 书签树摊平成 Dock 项。
 *
 * 顺序即树的深度优先顺序（书签栏在前，其次是其他书签），因此 Dock 的排列稳定；
 * 只有文件夹会被跳过，`url` 重复的书签只保留第一个，数量到 `limit` 就停止。
 */
export function flattenBookmarks(nodes: readonly BookmarkNode[], limit = DOCK_LIMIT): DockItem[] {
  const items: DockItem[] = []
  const seen = new Set<string>()

  function walk(list: readonly BookmarkNode[]): void {
    for (const node of list) {
      if (items.length >= limit) return

      const url = node.url?.trim() ?? ''

      if (url && isOpenableUrl(url)) {
        // 尾斜杠不影响「同一个站点」的判断，去重时统一去掉
        const key = url.replace(/\/+$/, '')

        if (!seen.has(key)) {
          seen.add(key)

          const host = hostOf(url)
          items.push({
            id: node.id ?? url,
            title: node.title?.trim() || host || url,
            url,
            host,
          })
        }
      }

      if (node.children?.length) walk(node.children)
    }
  }

  if (limit > 0) walk(nodes)

  return items
}

/** 单个图标的鱼眼放大比例：距离 0 为峰值，随距离按高斯衰减，远处稳定回到 1。 */
export function fisheyeScaleDock(distance: number, peak = DOCK_PEAK_SCALE): number {
  if (!Number.isFinite(distance)) return 1

  const steps = Math.abs(distance)
  const scale = 1 + (peak - 1) * Math.exp(-(steps * steps) / FISHEYE_KERNEL)

  return Math.round(scale * 1000) / 1000
}

/** 整排 Dock 的缩放比例：没有悬停项时全部为 1，悬停时按与悬停位的距离衰减。 */
export function dockScales(
  count: number,
  hovered: number | null,
  peak = DOCK_PEAK_SCALE,
): number[] {
  const total = Math.max(0, Math.trunc(count))

  return Array.from({ length: total }, (_, index) =>
    hovered === null ? 1 : fisheyeScaleDock(index - hovered, peak),
  )
}

/** 聚焦搜索：标题、主机名、完整 URL 任一命中即保留；关键词为空时原样返回。 */
export function filterDockItems(items: readonly DockItem[], query: string): DockItem[] {
  const keyword = query.trim().toLowerCase()

  if (!keyword) return [...items]

  return items.filter((item) =>
    `${item.title}\n${item.host}\n${item.url}`.toLowerCase().includes(keyword),
  )
}

/** 顶栏时钟的两段文本。 */
export interface ClockParts {
  readonly time: string
  readonly date: string
}

/**
 * 顶栏日期时间：与 macOS 菜单栏同口径（右侧「日期 + 24 小时制时间」）。
 * `locale` 取 `browser.i18n.getUILanguage()`，非中文一律按 `en-US` 排版。
 */
export function formatClock(now: Date, locale: string): ClockParts {
  const tag = locale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'

  const time = new Intl.DateTimeFormat(tag, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)

  const date = new Intl.DateTimeFormat(tag, {
    // `short` 让中文出「12月31日」而不是「12/31」，英文出「Dec 31」，与菜单栏观感一致
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  }).format(now)

  return { time, date }
}

/** 图标首字母：标题首个字符（中文保留原字），标题为空时退回主机名。 */
export function tileInitial(item: Pick<DockItem, 'title' | 'host'>): string {
  const source = (item.title || item.host || '?').trim()
  const first = [...source][0] ?? '?'

  return first.toUpperCase()
}

/** 图标底色相（0–359）：同一主机名永远得到同一色相，Dock 配色稳定可复现。 */
export function tileHue(seed: string): number {
  let hash = 0x811c9dc5

  for (const char of seed.trim().toLowerCase()) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 0x01000193)
  }

  return Math.abs(hash) % 360
}

/** 聚焦里的页面动作：没有 URL，只有标签与一组用于匹配的关键词。 */
export interface ActionItem {
  readonly id: string
  readonly label: string
  readonly hint: string
  readonly keywords: string
}

/** 聚焦搜索动作：标签、说明、关键词任一命中即保留；空关键词返回全部（保持传入顺序）。 */
export function filterActions(actions: readonly ActionItem[], query: string): ActionItem[] {
  const keyword = query.trim().toLowerCase()

  if (!keyword) return [...actions]

  return actions.filter((action) =>
    `${action.label}\n${action.hint}\n${action.keywords}`.toLowerCase().includes(keyword),
  )
}

/** 番茄钟默认时长（分钟），与 MacDock 的「专注 25 分钟」一致。 */
export const POMODORO_MINUTES = 25

/** 自定义时长范围（分钟），对齐 MacDock「1 至 180 分钟」。 */
export const FOCUS_MIN_MINUTES = 1
export const FOCUS_MAX_MINUTES = 180

/** 把任意输入收敛到 1~180 分钟的整数（NaN / 小数 / 越界都落回边界）。 */
export function clampFocusMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return POMODORO_MINUTES

  return Math.min(FOCUS_MAX_MINUTES, Math.max(FOCUS_MIN_MINUTES, Math.round(minutes)))
}

/** 剩余秒数 → `mm:ss`（番茄钟最长 180 分钟，不换算小时，与 MacDock 面板一致）。 */
export function formatRemaining(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.trunc(totalSeconds)) : 0
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** 走一秒：返回新的剩余秒数，减到 0 就停在 0（不出现负数）。 */
export function advanceFocus(remainingSeconds: number, deltaSeconds = 1): number {
  const base = Number.isFinite(remainingSeconds) ? remainingSeconds : 0
  const delta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0

  return Math.max(0, Math.trunc(base - delta))
}
