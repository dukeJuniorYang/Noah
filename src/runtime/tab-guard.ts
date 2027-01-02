/**
 * 标签守护的执行层（M7-7）：把 `core/tab-guard.ts` 选出的标签设成「不许浏览器自动丢弃」，
 * 并提供一个**只读**盘点给界面显示「N 个标签 / M 个闲置」。
 *
 * 与上一代的区别只有一句话：**不再 `tabs.discard`**。M7-5 / M7-6 的休眠会把页面从内存里卸掉，
 * 点回去要重新加载、页面状态全丢；这一版反过来——先保住页面（`autoDiscardable = false`），
 * 内存只做「提示」，关不关由用户自己决定。
 *
 * 仍然只碰两个需要 `tabs` 权限的入口：`tabs.query` 与 `tabs.update`。前者读 `lastAccessed` /
 * `url` / `autoDiscardable`，后者只写 `autoDiscardable` 这一个字段，不移动、不刷新、不注入。
 */
import { browser } from 'wxt/browser'
import {
  digestOf,
  EMPTY_GUARD_DIGEST,
  selectGuardTargets,
  type GuardDigest,
  type GuardSettings,
  type TabFacts,
} from '@/core/tab-guard'

/** 当前浏览器能不能做守护：`query` 与 `update` 缺一个就整条链路降级为「只盘点」。 */
export function canGuardTabs(): boolean {
  return typeof browser.tabs?.query === 'function' && typeof browser.tabs?.update === 'function'
}

/** 一次守护的结论：想守护几个、真设上了几个、失败几个（失败多为特权页或已关闭的标签）。 */
export interface GuardRunResult {
  readonly targets: number
  readonly guarded: number
  readonly failed: number
}

/**
 * 把所有普通标签设成「不被自动丢弃」。
 *
 * 失败按标签计数而不是整批抛出：某格在 `query` 与 `update` 之间被关掉是常态，
 * 一个失败不该让剩下的都停下。
 */
export async function guardTabs(): Promise<GuardRunResult> {
  if (!canGuardTabs()) {
    return { targets: 0, guarded: 0, failed: 0 }
  }

  const tabs = (await browser.tabs.query({})) as TabFacts[]
  const targets = selectGuardTargets(tabs)

  let guarded = 0
  let failed = 0

  for (const tab of targets) {
    try {
      await browser.tabs.update(tab.id as number, { autoDiscardable: false })
      guarded += 1
    } catch {
      failed += 1
    }
  }

  return { targets: targets.length, guarded, failed }
}

/**
 * 给新出现的一格补上守护。
 *
 * 新开的标签默认 `autoDiscardable = true`，不补的话「守护」只覆盖插件启动那一刻的存量，
 * 用户之后开的每一个页面都还是会被浏览器回收。`onCreated` / `onUpdated` 都走这一条。
 */
export async function guardTabById(id: number | undefined): Promise<boolean> {
  if (!canGuardTabs() || typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
    return false
  }

  try {
    await browser.tabs.update(id, { autoDiscardable: false })

    return true
  } catch {
    return false
  }
}

/**
 * 只读盘点：当前标签总数、闲置候选数、已守护数。
 *
 * 刻意与 `guardTabs` 分开——打开设置页只是「看一眼」，不该顺手改动浏览器状态。
 */
export async function digestTabs(
  settings: GuardSettings,
  now: number = Date.now(),
): Promise<GuardDigest> {
  if (typeof browser.tabs?.query !== 'function') {
    return EMPTY_GUARD_DIGEST
  }

  const tabs = (await browser.tabs.query({})) as TabFacts[]

  return digestOf(tabs, { idleMinutes: settings.idleMinutes, now })
}

/**
 * 一次完整动作：开着守护就先守护，然后回一份盘点。
 *
 * 右键菜单那条命令与 `tabs/protect` 协议共用这一个入口，界面上的数字与动作结果因此同源。
 */
export async function runTabGuard(
  settings: GuardSettings,
  now: number = Date.now(),
): Promise<{ guard: GuardRunResult; digest: GuardDigest }> {
  const guard = settings.protect ? await guardTabs() : { targets: 0, guarded: 0, failed: 0 }
  const digest = await digestTabs(settings, now)

  return { guard, digest }
}
