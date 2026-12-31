import { describe, expect, it } from 'vitest'

import {
  applySettingsPatch,
  buildUndoPatch,
  DEFAULT_SETTINGS,
  GREETING_NAME_MAX_LENGTH,
  isDefaultSettings,
  isSettingsKey,
  isUndoSeconds,
  normalizeSettings,
  UNDO_SECONDS,
  type Settings,
} from '../src/core/settings'

describe('normalizeSettings', () => {
  it('非对象输入回落全量默认值', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS)
  })

  it('保留全部合法字段', () => {
    const settings = normalizeSettings({
      enabled: false,
      theme: 'dark',
      greetingEnabled: false,
      greetingName: ' Ada ',
      undoSeconds: 10,
    })

    expect(settings).toEqual({
      enabled: false,
      theme: 'dark',
      greetingEnabled: false,
      greetingName: 'Ada',
      undoSeconds: 10,
    })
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

  it('撤销时长不在 3/5/10 内回落默认值', () => {
    expect(normalizeSettings({ undoSeconds: 7 }).undoSeconds).toBe(DEFAULT_SETTINGS.undoSeconds)
    expect(normalizeSettings({ undoSeconds: '5' }).undoSeconds).toBe(DEFAULT_SETTINGS.undoSeconds)
  })

  it('布尔字段收到非布尔值回落默认值', () => {
    const settings = normalizeSettings({ enabled: 'false', greetingEnabled: 0 })

    expect(settings.enabled).toBe(DEFAULT_SETTINGS.enabled)
    expect(settings.greetingEnabled).toBe(DEFAULT_SETTINGS.greetingEnabled)
  })
})

describe('applySettingsPatch', () => {
  const base: Settings = { ...DEFAULT_SETTINGS }

  it('合并部分字段并保持其余不变', () => {
    expect(applySettingsPatch(base, { theme: 'light' })).toEqual({ ...base, theme: 'light' })
  })

  it('非法 patch 原样返回当前设置', () => {
    expect(applySettingsPatch(base, null)).toEqual(base)
    expect(applySettingsPatch(base, { theme: 'neon' })).toEqual(base)
  })

  it('空字符串名称不覆盖现值', () => {
    expect(applySettingsPatch(base, { greetingName: '  ' }).greetingName).toBe(
      DEFAULT_SETTINGS.greetingName,
    )
  })

  it('未知键被忽略', () => {
    expect(applySettingsPatch(base, { unknown: 1, undoSeconds: 3 })).toEqual({
      ...base,
      undoSeconds: 3,
    })
  })
})

describe('buildUndoPatch', () => {
  it('只回填 patch 中出现且合法的键', () => {
    const previous: Settings = { ...DEFAULT_SETTINGS, theme: 'dark', undoSeconds: 10 }

    expect(buildUndoPatch(previous, { theme: 'light' })).toEqual({ theme: 'dark' })
  })

  it('多字段 patch 逐个取旧值', () => {
    const previous: Settings = { ...DEFAULT_SETTINGS, enabled: false, greetingName: 'Ada' }
    const patch = { enabled: true, greetingName: 'Bo' }

    expect(buildUndoPatch(previous, patch)).toEqual({ enabled: false, greetingName: 'Ada' })
  })

  it('未知键与非对象输入不产生反向 patch', () => {
    expect(buildUndoPatch(DEFAULT_SETTINGS, { nope: 1 })).toEqual({})
    expect(buildUndoPatch(DEFAULT_SETTINGS, null)).toEqual({})
  })

  it('把反向 patch 应用回去可恢复原值', () => {
    const previous: Settings = { ...DEFAULT_SETTINGS, theme: 'dark' }
    const next = applySettingsPatch(previous, { theme: 'light' })
    const undoPatch = buildUndoPatch(previous, { theme: 'light' })

    expect(applySettingsPatch(next, undoPatch)).toEqual(previous)
  })
})

describe('类型守卫与默认值判定', () => {
  it('isUndoSeconds 只接受 3/5/10', () => {
    for (const seconds of UNDO_SECONDS) {
      expect(isUndoSeconds(seconds)).toBe(true)
    }

    expect(isUndoSeconds(4)).toBe(false)
    expect(isUndoSeconds('5')).toBe(false)
  })

  it('isSettingsKey 覆盖全部字段', () => {
    expect(isSettingsKey('greetingEnabled')).toBe(true)
    expect(isSettingsKey('undoSeconds')).toBe(true)
    expect(isSettingsKey('unknown')).toBe(false)
  })

  it('isDefaultSettings 只在完全等于默认值时为真', () => {
    expect(isDefaultSettings(DEFAULT_SETTINGS)).toBe(true)
    expect(isDefaultSettings({ ...DEFAULT_SETTINGS, enabled: false })).toBe(false)
  })
})
