import { describe, expect, it } from 'vitest'
import {
  clampIdleMinutes,
  idleCutoffOf,
  isRestrictedUrl,
  isSuspendableTab,
  selectSuspensionCandidates,
  SUSPENSION_IDLE_MAX,
  SUSPENSION_IDLE_MIN,
  SUSPENSION_IDLE_SETTING_KEY,
  SUSPENSION_PLUGIN_ID,
  type TabFacts,
} from '@/core/tab-suspender'

const NOW = 1_800_000_000_000
/** 一小时前访问过——默认 30 分钟的阈值下必然合格。 */
const IDLE = NOW - 60 * 60 * 1000

function tab(overrides: Partial<TabFacts> = {}): TabFacts {
  return {
    id: 1,
    active: false,
    pinned: false,
    audible: false,
    discarded: false,
    lastAccessed: IDLE,
    ...overrides,
  }
}

const OPTIONS = { idleMinutes: 30, now: NOW }

describe('休眠阈值的收敛', () => {
  it('把越界与非数字夹进清单声明的区间', () => {
    expect(clampIdleMinutes(30)).toBe(30)
    expect(clampIdleMinutes(1)).toBe(SUSPENSION_IDLE_MIN)
    expect(clampIdleMinutes(999)).toBe(SUSPENSION_IDLE_MAX)
    expect(clampIdleMinutes('30')).toBe(SUSPENSION_IDLE_MIN)
    expect(clampIdleMinutes(Number.NaN)).toBe(SUSPENSION_IDLE_MIN)
    expect(clampIdleMinutes(undefined)).toBe(SUSPENSION_IDLE_MIN)
    expect(clampIdleMinutes(7.6)).toBe(8)
    expect(isRestrictedUrl('chrome://newtab')).toBe(true)
    expect(isRestrictedUrl('https://example.com')).toBe(false)
    expect(isRestrictedUrl(undefined)).toBe(false)
  })

  it('截止时刻是「现在减阈值」，与清单里的分钟单位一致', () => {
    expect(idleCutoffOf(NOW, 30)).toBe(NOW - 30 * 60_000)
    expect(idleCutoffOf(NOW, 999)).toBe(NOW - 999 * 60_000)
    expect(idleCutoffOf(NOW, 0)).toBe(NOW)
    expect(idleCutoffOf(NOW, -5)).toBe(NOW)
  })
})

describe('单个标签的可休眠判定', () => {
  it('闲置够久的后台标签合格', () => {
    expect(isSuspendableTab(tab(), OPTIONS)).toBe(true)
  })

  it('五条排除各自都能挡住：正在看 / 钉住 / 有声音 / 已休眠 / 没有合法 id', () => {
    expect(isSuspendableTab(tab({ active: true }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ pinned: true }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ audible: true }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ discarded: true }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ id: undefined }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ id: 0 }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ id: 1.5 }), OPTIONS)).toBe(false)
  })

  it('特权页直接跳过（discard 必失败，不浪费一次异常）', () => {
    expect(isSuspendableTab(tab({ url: 'chrome://settings/' }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ url: 'chrome-extension://abc/options.html' }), OPTIONS)).toBe(
      false,
    )
    expect(isSuspendableTab(tab({ url: 'edge://flags' }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ url: 'about:blank' }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ url: 'https://example.com/a' }), OPTIONS)).toBe(true)
    expect(isSuspendableTab(tab({ url: undefined }), OPTIONS)).toBe(true)
  })

  it('闲置没到阈值就不动它，缺 lastAccessed 一律不动', () => {
    expect(isSuspendableTab(tab({ lastAccessed: NOW - 29 * 60_000 }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ lastAccessed: NOW - 30 * 60_000 }), OPTIONS)).toBe(true)
    expect(isSuspendableTab(tab({ lastAccessed: undefined }), OPTIONS)).toBe(false)
    expect(isSuspendableTab(tab({ lastAccessed: Number.NaN }), OPTIONS)).toBe(false)
  })

  it('给了窗口号时只在该窗口内挑', () => {
    expect(isSuspendableTab(tab({ windowId: 2 }), { ...OPTIONS, windowId: 2 })).toBe(true)
    expect(isSuspendableTab(tab({ windowId: 3 }), { ...OPTIONS, windowId: 2 })).toBe(false)
    expect(isSuspendableTab(tab({ windowId: 3 }), OPTIONS)).toBe(true)
  })
})

describe('批量挑选', () => {
  it('保序、只留合格项、重复 id 只算一次', () => {
    const tabs = [
      tab({ id: 5, lastAccessed: IDLE }),
      tab({ id: 6, active: true }),
      tab({ id: 7, lastAccessed: NOW - 10 * 60_000 }),
      tab({ id: 5, lastAccessed: IDLE }),
      tab({ id: 8, pinned: true }),
      tab({ id: 9, audible: true }),
    ]

    expect(selectSuspensionCandidates(tabs, OPTIONS).map((item) => item.id)).toEqual([5])
  })

  it('全部不合格时回空数组（不是 null / 不是原数组）', () => {
    expect(selectSuspensionCandidates([tab({ active: true })], OPTIONS)).toEqual([])
    expect(selectSuspensionCandidates([], OPTIONS)).toEqual([])
  })

  it('阈值放宽后同一批标签里的合格项会变多', () => {
    const tabs = [
      tab({ id: 1, lastAccessed: NOW - 6 * 60_000 }),
      tab({ id: 2, lastAccessed: IDLE }),
    ]

    expect(selectSuspensionCandidates(tabs, { idleMinutes: 60, now: NOW })).toHaveLength(1)
    expect(selectSuspensionCandidates(tabs, { idleMinutes: 5, now: NOW })).toHaveLength(2)
  })
})

describe('与清单的对应关系', () => {
  it('插件 id 与配置键指向清单里真实存在的那一条', () => {
    expect(SUSPENSION_PLUGIN_ID).toBe('noah.ext.tab-suspender')
    expect(SUSPENSION_IDLE_SETTING_KEY).toBe('idle-minutes')
  })
})
