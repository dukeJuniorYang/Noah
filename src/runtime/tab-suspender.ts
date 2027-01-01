/**
 * 休眠的执行层（M7-5）：把 `core/tab-suspender.ts` 选出的候选真正 `discard`。
 *
 * 只调两个**不需要 `tabs` 权限**的 API：`browser.tabs.query({})` 与 `browser.tabs.discard(id)`。
 * 前者在不授 `tabs` 权限时仍返回 id / active / pinned / audible / discarded / lastAccessed / windowId，
 * 只是 `url` 等字段为空——所以判定层不读 URL（见 core 模块头注释）。
 *
 * 失败按标签计数而不是整批抛：`chrome://`、商店页、已冻结的页面会拒 `discard`，
 * 一个页面失败不该让剩下九个不动。
 */
import { browser } from 'wxt/browser'
import {
  selectSuspensionCandidates,
  type SweepResult,
  type TabFacts,
  EMPTY_SWEEP_RESULT,
} from '@/core/tab-suspender'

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
