import { describe, expect, it } from 'vitest'

import {
  applySettingsPatch,
  DEFAULT_SETTINGS,
  normalizeSettings,
  GREETING_NAME_MAX_LENGTH,
} from '../src/core/settings'

describe('normalizeSettings', () => {
  it('非对象输入回落全量默认值', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS)
  })

  it('保留合法字段', () => {
    const settings = normalizeSettings({ enabled: false, theme: 'dark', greetingName: ' Ada ' })

    expect(settings).toEqual({ enabled: false, theme: 'dark', greetingName: 'Ada' })
  })

  it('主题不在白名单内回落默认值', () => {
    expect(normalizeSettings({ theme: 'neon' }).theme).toBe(DEFAULT_SETTINGS.theme)
  })

  it('名称空串或超长回落默认值', () => {
    expect(normalizeSettings({ greetingName: '   ' }).greetingName).toBe(
      DEFAULT_SETTINGS.greetingName,
    )
    expect(
      normalizeSettings({ greetingName: 'x'.repeat(GREETING_NAME_MAX_LENGTH + 1) }).greetingName,
    ).toBe(DEFAULT_SETTINGS.greetingName)
  })
})

describe('applySettingsPatch', () => {
  const base = { enabled: true, theme: 'auto', greetingName: 'Noah' } as const

  it('合并部分字段并保持其余不变', () => {
    expect(applySettingsPatch(base, { theme: 'light' })).toEqual({
      enabled: true,
      theme: 'light',
      greetingName: 'Noah',
    })
  })

  it('非法 patch 原样返回当前设置', () => {
    expect(applySettingsPatch(base, null)).toEqual(base)
    expect(applySettingsPatch(base, { theme: 'neon' })).toEqual(base)
  })

  it('空字符串名称不覆盖现值', () => {
    expect(applySettingsPatch(base, { greetingName: '  ' }).greetingName).toBe('Noah')
  })
})
