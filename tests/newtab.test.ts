import { describe, expect, it } from 'vitest'

import {
  advanceFocus,
  clampFocusMinutes,
  DOCK_METRICS,
  DOCK_PEAK_SCALE,
  dockScales,
  FOCUS_MAX_MINUTES,
  FOCUS_MIN_MINUTES,
  filterActions,
  filterDockItems,
  fisheyeScaleDock,
  flattenBookmarks,
  formatClock,
  formatRemaining,
  hostOf,
  isOpenableUrl,
  POMODORO_MINUTES,
  tileHue,
  tileInitial,
  type ActionItem,
  type BookmarkNode,
} from '@/core/newtab'

function node(partial: BookmarkNode): BookmarkNode {
  return partial
}

const TREE: BookmarkNode[] = [
  node({
    id: 'bar',
    title: '书签栏',
    children: [
      node({ id: 'b1', title: 'GitHub', url: 'https://github.com/dukeJuniorYang/Noah' }),
      node({
        id: 'folder',
        title: '工作',
        children: [node({ id: 'b2', title: 'MDN', url: 'https://developer.mozilla.org/zh-CN/' })],
      }),
    ],
  }),
  node({
    id: 'other',
    title: '其他书签',
    children: [node({ id: 'b3', title: 'Vue', url: 'https://vuejs.org/' })],
  }),
]

describe('书签树 → Dock', () => {
  it('按深度优先顺序摊平，跳过文件夹，只保留可打开的书签', () => {
    const items = flattenBookmarks(TREE)

    expect(items.map((item) => item.title)).toEqual(['GitHub', 'MDN', 'Vue'])
    expect(items.map((item) => item.id)).toEqual(['b1', 'b2', 'b3'])
    expect(items.every((item) => item.host.length > 0)).toBe(true)
  })

  it('拒绝 javascript:/data: 书签，避免把脚本地址塞进 Dock', () => {
    const items = flattenBookmarks([
      node({ id: 'x', title: '坏书签', url: 'javascript:alert(1)' }),
      node({ id: 'y', title: 'data', url: 'data:text/html,hi' }),
      node({ id: 'z', title: '好', url: 'https://example.com/' }),
    ])

    expect(items.map((item) => item.url)).toEqual(['https://example.com/'])
    expect(isOpenableUrl('javascript:alert(1)')).toBe(false)
  })

  it('同一 URL 只保留第一项（尾斜杠不参与判断）', () => {
    const items = flattenBookmarks([
      node({ id: 'a', title: '一', url: 'https://example.com/docs' }),
      node({ id: 'b', title: '二', url: 'https://example.com/docs/' }),
    ])

    expect(items).toHaveLength(1)
    expect(items[0]?.title).toBe('一')
  })

  it('标题为空时回落到主机名，并按 limit 截断', () => {
    const items = flattenBookmarks(
      [
        node({ id: 'a', title: '   ', url: 'https://www.example.com/a' }),
        node({ id: 'b', title: 'B', url: 'https://b.example.com/' }),
        node({ id: 'c', title: 'C', url: 'https://c.example.com/' }),
      ],
      2,
    )

    expect(items).toHaveLength(2)
    expect(items[0]?.title).toBe('example.com')
    expect(items[0]?.host).toBe('example.com')
  })

  it('limit 为 0 或负数时不产出任何项', () => {
    expect(flattenBookmarks(TREE, 0)).toEqual([])
    expect(flattenBookmarks(TREE, -3)).toEqual([])
  })

  it('hostOf 去掉 www 并对非法 URL 回落空串', () => {
    expect(hostOf('https://www.noah.dev/docs')).toBe('noah.dev')
    expect(hostOf('chrome://settings')).toBe('settings')
    expect(hostOf('不是 URL')).toBe('')
  })
})

describe('鱼眼放大', () => {
  it('悬停项取峰值，随距离单调衰减，远处回到 1', () => {
    expect(fisheyeScaleDock(0)).toBe(DOCK_PEAK_SCALE)
    expect(fisheyeScaleDock(1)).toBeGreaterThan(fisheyeScaleDock(2))
    expect(fisheyeScaleDock(2)).toBeGreaterThan(fisheyeScaleDock(3))
    expect(fisheyeScaleDock(8)).toBeGreaterThanOrEqual(1)
    expect(fisheyeScaleDock(8)).toBeLessThan(1.001)
  })

  it('左右对称，非数值输入回落 1', () => {
    expect(fisheyeScaleDock(-2)).toBe(fisheyeScaleDock(2))
    expect(fisheyeScaleDock(Number.NaN)).toBe(1)
    expect(fisheyeScaleDock(Number.POSITIVE_INFINITY)).toBe(1)
  })

  it('整排缩放：无悬停全是 1，有悬停时该位最高且只有一个峰值', () => {
    expect(dockScales(5, null)).toEqual([1, 1, 1, 1, 1])

    const scales = dockScales(7, 3)

    expect(scales).toHaveLength(7)
    expect(scales[3]).toBe(DOCK_PEAK_SCALE)
    expect(Math.max(...scales)).toBe(DOCK_PEAK_SCALE)
    expect(scales.filter((scale) => scale === DOCK_PEAK_SCALE)).toHaveLength(1)
    expect(scales[2]).toBe(scales[4])
  })
})

describe('聚焦搜索筛选', () => {
  const items = flattenBookmarks(TREE)

  it('关键词为空时原样返回（拷贝，不共享引用）', () => {
    const result = filterDockItems(items, '   ')

    expect(result).toEqual(items)
    expect(result).not.toBe(items)
  })

  it('标题、主机名、URL 任一命中都保留，且忽略大小写', () => {
    expect(filterDockItems(items, 'github').map((item) => item.title)).toEqual(['GitHub'])
    expect(filterDockItems(items, 'MOZILLA').map((item) => item.title)).toEqual(['MDN'])
    expect(filterDockItems(items, 'vuejs.org').map((item) => item.title)).toEqual(['Vue'])
    expect(filterDockItems(items, '不存在的站点')).toEqual([])
  })
})

describe('顶栏时钟', () => {
  const noon = new Date(2026, 11, 31, 14, 32, 0)

  it('中文按「日期 + 24 小时制时间」排版', () => {
    const clock = formatClock(noon, 'zh-CN')

    expect(clock.time).toBe('14:32')
    expect(clock.date).toContain('12月31日')
  })

  it('非中文按 en-US 排版，时间同为 24 小时制', () => {
    const clock = formatClock(noon, 'en-US')

    expect(clock.time).toBe('14:32')
    expect(clock.date).toContain('Dec 31')
  })
})

describe('图标首字母与色相', () => {
  it('取标题首个字符，中文保留原字，英文转大写，空标题回落主机名', () => {
    expect(tileInitial({ title: 'github', host: 'github.com' })).toBe('G')
    expect(tileInitial({ title: '知乎', host: 'zhihu.com' })).toBe('知')
    expect(tileInitial({ title: '', host: 'noah.dev' })).toBe('N')
    expect(tileInitial({ title: '', host: '' })).toBe('?')
  })

  it('色相稳定落在 0–359，并随主机名区分', () => {
    const hue = tileHue('github.com')

    expect(hue).toBe(tileHue('GitHub.com '))
    expect(hue).toBeGreaterThanOrEqual(0)
    expect(hue).toBeLessThan(360)
    expect(tileHue('github.com')).not.toBe(tileHue('vuejs.org'))
  })
})

describe('程序坞几何（MacDock 口径）', () => {
  it('图标 48、间距 8、底托 12×7、圆角 18、玻璃 0.22、模糊 30', () => {
    expect(DOCK_METRICS.iconSize).toBe(48)
    expect(DOCK_METRICS.iconSpacing).toBe(8)
    expect(DOCK_METRICS.paddingX).toBe(12)
    expect(DOCK_METRICS.paddingY).toBe(7)
    expect(DOCK_METRICS.cornerRadius).toBe(18)
    expect(DOCK_METRICS.glassOpacity).toBeCloseTo(0.22)
    expect(DOCK_METRICS.blurRadius).toBe(30)
    expect(DOCK_METRICS.tooltipDelayMs).toBe(110)
  })

  it('放大峰值取 MacDock 的 1.65，σ=1.45 处衰减到 1+0.65·e^-0.5', () => {
    expect(DOCK_PEAK_SCALE).toBe(1.65)
    expect(fisheyeScaleDock(1.45)).toBeCloseTo(1 + 0.65 * Math.exp(-0.5), 2)
    expect(DOCK_METRICS.bottomMargin).toBe(10)
    expect(DOCK_METRICS.separatorWidth).toBe(14)
  })
})

describe('聚焦动作筛选', () => {
  const actions: ActionItem[] = [
    {
      id: 'market',
      label: 'Noah 市场',
      hint: '扩展与主题',
      keywords: 'market 市场 商店',
    },
    {
      id: 'options',
      label: '设置',
      hint: 'Noah',
      keywords: 'settings 偏好',
    },
  ]

  it('空关键词返回全部，且是拷贝', () => {
    const result = filterActions(actions, '  ')

    expect(result).toEqual(actions)
    expect(result).not.toBe(actions)
  })

  it('标签、说明、关键词任一命中都保留，忽略大小写', () => {
    expect(filterActions(actions, 'setTINGS').map((action) => action.id)).toEqual(['options'])
    expect(filterActions(actions, '主题').map((action) => action.id)).toEqual(['market'])
    expect(filterActions(actions, '找不到').length).toBe(0)
  })
})

describe('专注计时', () => {
  it('默认 25 分钟，可调范围 1–180', () => {
    expect(POMODORO_MINUTES).toBe(25)
    expect(clampFocusMinutes(0)).toBe(FOCUS_MIN_MINUTES)
    expect(clampFocusMinutes(1)).toBe(1)
    expect(clampFocusMinutes(180)).toBe(180)
    expect(clampFocusMinutes(240)).toBe(FOCUS_MAX_MINUTES)
    expect(clampFocusMinutes(12.6)).toBe(13)
    expect(clampFocusMinutes(Number.NaN)).toBe(POMODORO_MINUTES)
  })

  it('剩余时间按 mm:ss 排版，超过 99 分钟也不换算小时', () => {
    expect(formatRemaining(0)).toBe('00:00')
    expect(formatRemaining(59)).toBe('00:59')
    expect(formatRemaining(60)).toBe('01:00')
    expect(formatRemaining(25 * 60)).toBe('25:00')
    expect(formatRemaining(180 * 60)).toBe('180:00')
    expect(formatRemaining(-5)).toBe('00:00')
    expect(formatRemaining(Number.NaN)).toBe('00:00')
  })

  it('每秒递减，到 0 后不再变负', () => {
    expect(advanceFocus(90)).toBe(89)
    expect(advanceFocus(90, 30)).toBe(60)
    expect(advanceFocus(2, 5)).toBe(0)
    expect(advanceFocus(0)).toBe(0)
    expect(advanceFocus(Number.NaN, Number.NaN)).toBe(0)
  })
})
