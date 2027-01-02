import { describe, expect, it } from 'vitest'

import {
  clampIdleMinutes,
  digestOf,
  EMPTY_GUARD_DIGEST,
  GUARD_IDLE_FALLBACK,
  GUARD_IDLE_MAX,
  GUARD_IDLE_MIN,
  GUARD_IDLE_SETTING_KEY,
  GUARD_PLUGIN_ID,
  GUARD_PROTECT_SETTING_KEY,
  guardSettingsOf,
  idleCutoffOf,
  idleTabsOf,
  isGuardableTab,
  isIdleTab,
  isRestrictedUrl,
  renderIdleHint,
  selectGuardTargets,
  type TabFacts,
  windowDigestsOf,
} from '@/core/tab-guard'

const NOW = 1_700_000_000_000
const MINUTE = 60_000

function tab(patch: Partial<TabFacts> & { id: number }): TabFacts {
  return {
    active: false,
    pinned: false,
    audible: false,
    discarded: false,
    autoDiscardable: true,
    url: `https://example.com/${patch.id}`,
    lastAccessed: NOW - 30 * MINUTE,
    ...patch,
  }
}

describe('clampIdleMinutes', () => {
  it('越界值夹进 5~60', () => {
    expect(clampIdleMinutes(1)).toBe(GUARD_IDLE_MIN)
    expect(clampIdleMinutes(120)).toBe(GUARD_IDLE_MAX)
    expect(clampIdleMinutes(17.6)).toBe(18)
  })

  it('非有限值回落清单默认的 30', () => {
    expect(clampIdleMinutes(undefined)).toBe(GUARD_IDLE_FALLBACK)
    expect(clampIdleMinutes('15')).toBe(GUARD_IDLE_FALLBACK)
    expect(clampIdleMinutes(Number.NaN)).toBe(GUARD_IDLE_FALLBACK)
    expect(GUARD_IDLE_FALLBACK).toBe(30)
  })
})

describe('idleCutoffOf', () => {
  it('按分钟回推截止时刻', () => {
    expect(idleCutoffOf(NOW, 15)).toBe(NOW - 15 * MINUTE)
  })

  it('不夹区间：显式传 0 就是「此刻之前都算闲置」', () => {
    expect(idleCutoffOf(NOW, 0)).toBe(NOW)
  })

  it('负数按 0 处理，不产生未来时刻', () => {
    expect(idleCutoffOf(NOW, -30)).toBe(NOW)
    expect(idleCutoffOf(NOW, Number.NaN)).toBe(NOW)
  })
})

describe('guardSettingsOf', () => {
  it('读两项配置', () => {
    expect(
      guardSettingsOf([
        { key: GUARD_IDLE_SETTING_KEY, value: 45 },
        { key: GUARD_PROTECT_SETTING_KEY, value: false },
      ]),
    ).toEqual({ idleMinutes: 45, protect: false })
  })

  it('插件不在视图里时回落「30 分钟 + 守护开」', () => {
    expect(guardSettingsOf(undefined)).toEqual({
      idleMinutes: GUARD_IDLE_FALLBACK,
      protect: true,
    })
  })

  it('只有明确的 false 才关守护，非布尔值当作默认开', () => {
    expect(guardSettingsOf([{ key: GUARD_PROTECT_SETTING_KEY, value: 'off' }]).protect).toBe(true)
    expect(guardSettingsOf([{ key: GUARD_PROTECT_SETTING_KEY, value: 0 }]).protect).toBe(true)
    expect(guardSettingsOf([{ key: GUARD_PROTECT_SETTING_KEY, value: true }]).protect).toBe(true)
  })

  it('与清单里的插件 id 同名', () => {
    expect(GUARD_PLUGIN_ID).toBe('noah.ext.tab-suspender')
  })
})

describe('isRestrictedUrl', () => {
  it('挡住浏览器内部页与扩展页', () => {
    expect(isRestrictedUrl('chrome://settings')).toBe(true)
    expect(isRestrictedUrl('chrome-extension://abc/popup.html')).toBe(true)
    expect(isRestrictedUrl('about:blank')).toBe(true)
    expect(isRestrictedUrl('devtools://devtools/bundled/x.html')).toBe(true)
  })

  it('普通网页与空值都不算受限', () => {
    expect(isRestrictedUrl('https://example.com')).toBe(false)
    expect(isRestrictedUrl(undefined)).toBe(false)
    expect(isRestrictedUrl('')).toBe(false)
  })
})

describe('isGuardableTab / selectGuardTargets', () => {
  it('活动、钉住、出声的标签照样守护（守护不是休眠）', () => {
    expect(isGuardableTab(tab({ id: 1, active: true }))).toBe(true)
    expect(isGuardableTab(tab({ id: 2, pinned: true }))).toBe(true)
    expect(isGuardableTab(tab({ id: 3, audible: true }))).toBe(true)
  })

  it('没有合法 id 或特权页的不守护', () => {
    expect(isGuardableTab({ url: 'https://example.com' })).toBe(false)
    expect(isGuardableTab(tab({ id: 0 }))).toBe(false)
    expect(isGuardableTab(tab({ id: 1.5 }))).toBe(false)
    expect(isGuardableTab(tab({ id: 4, url: 'chrome://settings' }))).toBe(false)
  })

  it('保序去重', () => {
    const picked = selectGuardTargets([
      tab({ id: 7 }),
      tab({ id: 8, url: 'chrome://settings' }),
      tab({ id: 7 }),
      tab({ id: 9 }),
    ])

    expect(picked.map((item) => item.id)).toEqual([7, 9])
  })
})

describe('isIdleTab / idleTabsOf', () => {
  const options = { idleMinutes: 30, now: NOW }

  it('闲置超过阈值才算', () => {
    expect(isIdleTab(tab({ id: 1, lastAccessed: NOW - 31 * MINUTE }), options)).toBe(true)
    expect(isIdleTab(tab({ id: 2, lastAccessed: NOW - 29 * MINUTE }), options)).toBe(false)
  })

  it('五条排除 + 特权页 + 缺 lastAccessed 都不算', () => {
    expect(isIdleTab(tab({ id: 1, active: true }), options)).toBe(false)
    expect(isIdleTab(tab({ id: 2, pinned: true }), options)).toBe(false)
    expect(isIdleTab(tab({ id: 3, audible: true }), options)).toBe(false)
    expect(isIdleTab(tab({ id: 4, discarded: true }), options)).toBe(false)
    expect(isIdleTab(tab({ id: 5, url: 'chrome://settings' }), options)).toBe(false)
    expect(isIdleTab(tab({ id: 6, lastAccessed: undefined }), options)).toBe(false)
    expect(isIdleTab({ id: 7, url: 'https://example.com' }, options)).toBe(false)
  })

  it('窗口过滤只在传了 windowId 时生效', () => {
    expect(isIdleTab(tab({ id: 1, windowId: 3 }), { ...options, windowId: 9 })).toBe(false)
    expect(isIdleTab(tab({ id: 1, windowId: 3 }), { ...options, windowId: 3 })).toBe(true)
    expect(isIdleTab(tab({ id: 1, windowId: 3 }), options)).toBe(true)
  })

  it('阈值 0 时候选覆盖所有普通后台页', () => {
    const tabs = [
      tab({ id: 1, lastAccessed: NOW }),
      tab({ id: 2, active: true, lastAccessed: NOW }),
      tab({ id: 3, url: 'chrome-extension://abc/newtab.html', lastAccessed: NOW }),
    ]

    expect(idleTabsOf(tabs, { idleMinutes: 0, now: NOW }).map((item) => item.id)).toEqual([1])
  })

  it('保序去重', () => {
    const tabs = [tab({ id: 5 }), tab({ id: 5 }), tab({ id: 2 })]

    expect(idleTabsOf(tabs, options).map((item) => item.id)).toEqual([5, 2])
  })
})

describe('digestOf', () => {
  it('总数含特权页，闲置只数候选，已守护数看 autoDiscardable', () => {
    const digest = digestOf(
      [
        tab({ id: 1, windowId: 10, lastAccessed: NOW - 1 * MINUTE, autoDiscardable: false }),
        tab({ id: 2, windowId: 10, lastAccessed: NOW - 5 * MINUTE, autoDiscardable: false }),
        tab({ id: 3, windowId: 11, url: 'chrome://settings', autoDiscardable: true }),
        tab({ id: 4, windowId: 11, lastAccessed: NOW - 90 * MINUTE, autoDiscardable: true }),
      ],
      { idleMinutes: 30, now: NOW },
    )

    expect(digest).toEqual({
      total: 4,
      idle: 1,
      guarded: 2,
      windows: [
        { windowId: 10, total: 2, idle: 0 },
        { windowId: 11, total: 2, idle: 1 },
      ],
    })
  })

  it('空快照给全零', () => {
    expect(digestOf([], { idleMinutes: 30, now: NOW })).toEqual(EMPTY_GUARD_DIGEST)
  })
})

describe('windowDigestsOf', () => {
  it('按窗口分组，闲置只数该窗口内的候选', () => {
    const windows = windowDigestsOf(
      [
        tab({ id: 1, windowId: 10, lastAccessed: NOW - 1 * MINUTE }),
        tab({ id: 2, windowId: 10, lastAccessed: NOW - 40 * MINUTE }),
        tab({ id: 3, windowId: 10, lastAccessed: NOW - 50 * MINUTE }),
        tab({ id: 4, windowId: 12, lastAccessed: NOW - 5 * MINUTE }),
      ],
      { idleMinutes: 30, now: NOW },
    )

    expect(windows).toEqual([
      { windowId: 10, total: 3, idle: 2 },
      { windowId: 12, total: 1, idle: 0 },
    ])
  })

  it('排序固定为标签多的在前，同数按 windowId 升序', () => {
    const windows = windowDigestsOf(
      [
        tab({ id: 1, windowId: 42 }),
        tab({ id: 2, windowId: 7 }),
        tab({ id: 3, windowId: 7 }),
        tab({ id: 4, windowId: 11 }),
        tab({ id: 5, windowId: 11 }),
      ],
      { idleMinutes: 30, now: NOW },
    )

    expect(windows.map((window) => window.windowId)).toEqual([7, 11, 42])
  })

  it('WINDOW_ID_NONE 与缺失 windowId 不进任何组', () => {
    const windows = windowDigestsOf(
      [
        tab({ id: 1, windowId: -1 }),
        tab({ id: 2 }),
        tab({ id: 3, windowId: 20, lastAccessed: NOW - 1 * MINUTE }),
      ],
      { idleMinutes: 30, now: NOW },
    )

    expect(windows).toEqual([{ windowId: 20, total: 1, idle: 0 }])
  })

  it('传了 windowId 选项时只有该窗口会记闲置', () => {
    const windows = windowDigestsOf(
      [
        tab({ id: 1, windowId: 10, lastAccessed: NOW - 90 * MINUTE }),
        tab({ id: 2, windowId: 11, lastAccessed: NOW - 90 * MINUTE }),
      ],
      { idleMinutes: 30, now: NOW, windowId: 11 },
    )

    expect(windows).toEqual([
      { windowId: 10, total: 1, idle: 0 },
      { windowId: 11, total: 1, idle: 1 },
    ])
  })

  it('空快照没有窗口', () => {
    expect(windowDigestsOf([], { idleMinutes: 30, now: NOW })).toEqual([])
  })
})

describe('renderIdleHint', () => {
  it('展开 {count}，其余字符原样', () => {
    expect(renderIdleHint('共 {count} 个可收纳', 3)).toBe('共 3 个可收纳')
  })

  it('没有占位符时原样返回', () => {
    expect(renderIdleHint('没有闲置标签', 0)).toBe('没有闲置标签')
  })
})
