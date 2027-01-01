/**
 * 休眠的执行层（M7-5 / M7-6）：把 `core/tab-suspender.ts` 选出的候选真正 `discard`，
 * 并在用户开了「休眠时提醒」时发一条通知，同时维护周期扫描的闹钟。
 *
 * 只调三个**不需要 `tabs` 权限**的 API：`browser.tabs.query({})`、`browser.tabs.discard(id)`、
 * `browser.alarms`。前者在不授 `tabs` 权限时仍返回 id / active / pinned / audible / discarded /
 * lastAccessed / windowId，只是 `url` 等字段为空——所以判定层不读 URL（见 core 模块头注释）。
 *
 * 失败按标签计数而不是整批抛：`chrome://`、商店页、已冻结的页面会拒 `discard`，
 * 一个页面失败不该让剩下九个不动。
 */
import { browser } from 'wxt/browser'
import {
  selectSuspensionCandidates,
  renderSuspensionNotice,
  shouldNotifySweep,
  SUSPENSION_SWEEP_ALARM,
  SUSPENSION_SWEEP_PERIOD_MIN,
  type SuspensionSettings,
  type SweepResult,
  type TabFacts,
  EMPTY_SWEEP_RESULT,
} from '@/core/tab-suspender'
import { t } from '@/utils/copy'

/** 一次整理的完整结论：候选 / 睡下 / 失败，外加「这一轮有没有发提醒」。 */
export interface SweepRunResult extends SweepResult {
  readonly notified: boolean
}

/** 当前浏览器有没有这两个能力；MV2 目标（Firefox）也有，但保留能力探测以便降级。 */
export function canSweepTabs(): boolean {
  return typeof browser.tabs?.query === 'function' && typeof browser.tabs?.discard === 'function'
}

/**
 * 按闲置阈值整理一次标签。
 *
 * `now` 由调用方给，便于真机断言与单测把时间钉住；`windowId` 缺省时整理所有窗口。
 */
export async function sweepIdleTabs(
  idleMinutes: number,
  now: number = Date.now(),
  windowId?: number,
): Promise<SweepResult> {
  if (!canSweepTabs()) {
    return EMPTY_SWEEP_RESULT
  }

  const tabs = (await browser.tabs.query({})) as TabFacts[]
  const picked = selectSuspensionCandidates(tabs, { idleMinutes, now, windowId })

  let discarded = 0
  let failed = 0

  for (const tab of picked) {
    try {
      await browser.tabs.discard(tab.id as number)
      discarded += 1
    } catch {
      failed += 1
    }
  }

  return { candidates: picked.length, discarded, failed }
}

/**
 * 发一条「休眠了几个标签」的通知。
 *
 * 文案走词条表：标题固定、正文带 `{count}`（与 popup 的 `{seconds}` 同一占位约定）。
 * 通知失败（未授 `notifications`、系统关了通知）只让 `notified=false`，不影响已完成的休眠——
 * 休眠是用户要的结果，提醒只是附带的安心感。
 */
async function notifySuspended(count: number): Promise<boolean> {
  const create = browser.notifications?.create

  if (typeof create !== 'function') {
    return false
  }

  try {
    await create(`noah-suspend-${Date.now()}`, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon-128.png'),
      title: t('suspenderNoticeTitle'),
      message: renderSuspensionNotice(t('suspenderNoticeBody'), count),
    })

    return true
  } catch {
    return false
  }
}

/**
 * 带提醒的一次整理：阈值与「要不要提醒」都来自插件配置，通知只在真的睡下之后发。
 *
 * 手动（右键菜单 / `tabs/sweep`）与自动（闹钟）两条触发路径共用这一个入口——
 * 用户开的那一格「休眠时提醒」在两条路径上是同一个意思。
 */
export async function sweepIdleTabsWithNotice(
  settings: SuspensionSettings,
  now: number = Date.now(),
): Promise<SweepRunResult> {
  const result = await sweepIdleTabs(settings.idleMinutes, now)

  if (!shouldNotifySweep(result, settings.notify)) {
    return { ...result, notified: false }
  }

  return { ...result, notified: await notifySuspended(result.discarded) }
}

/**
 * 周期扫描的开关（M7-6）：插件启用时注册闹钟，停用 / 卸载时清掉。
 *
 * 返回「现在是否已注册」，调用方不必再查一次。没有 `alarms` 能力（能力探测失败）时一律 false，
 * 手动整理仍然可用——自动版是增强，不是前提。
 */
export async function syncSuspensionAlarm(enabled: boolean): Promise<boolean> {
  const alarms = browser.alarms

  if (typeof alarms?.create !== 'function' || typeof alarms?.clear !== 'function') {
    return false
  }

  if (!enabled) {
    await alarms.clear(SUSPENSION_SWEEP_ALARM)

    return false
  }

  await alarms.create(SUSPENSION_SWEEP_ALARM, { periodInMinutes: SUSPENSION_SWEEP_PERIOD_MIN })

  return true
}
