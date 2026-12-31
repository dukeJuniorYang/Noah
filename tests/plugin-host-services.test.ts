import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { storage } from 'wxt/utils/storage'

import { HOST_SERVICE_SPECS, hostServiceSpec, settingsSnapshot } from '@/core/plugin-host-services'
import { EMPTY_THEME_APPLICATION } from '@/core/plugin-abilities'
import { DEFAULT_SETTINGS } from '@/core/settings'
import { createNoteRepository, NOTE_LIMIT, NOTE_STORAGE_KEY } from '@/runtime/note-storage'
import { runHostService } from '@/runtime/plugin-host-services'
import { createPluginRepository } from '@/runtime/plugin-storage'

/**
 * 宿主服务：投影（core 纯函数）+ 执行（runtime 拼 I/O）。
 *
 * 执行层用官方测试环境跑真实适配器，断言落在**真实存储**上——`notes.append` 的副作用
 * 只有从存储里读回来才算验证过，不能只看返回值。
 */
describe('宿主服务投影', () => {
  it('白名单与规格一一对应，只有写便签需要入参', () => {
    expect(HOST_SERVICE_SPECS.map((spec) => spec.id)).toEqual([
      'settings.read',
      'theme.read',
      'notes.append',
    ])
    expect(hostServiceSpec('notes.append').needsInput).toBe(true)
    expect(hostServiceSpec('theme.read').needsInput).toBe(false)
  })

  it('settings.read 只给有限的几项，带默认值', () => {
    expect(settingsSnapshot(DEFAULT_SETTINGS)).toEqual({
      enabled: DEFAULT_SETTINGS.enabled,
      theme: DEFAULT_SETTINGS.theme,
      greetingEnabled: DEFAULT_SETTINGS.greetingEnabled,
      greetingName: DEFAULT_SETTINGS.greetingName,
      undoSeconds: DEFAULT_SETTINGS.undoSeconds,
    })
  })
})

describe('runHostService', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  async function context(input: string | null, source = 'noah.ext.quick-note') {
    return {
      settings: DEFAULT_SETTINGS,
      views: await createPluginRepository().list(),
      input,
      source,
      notes: createNoteRepository(),
    }
  }

  it('settings.read 返回设置快照', async () => {
    const result = await runHostService('settings.read', await context(null))

    expect(result).toEqual({ ok: true, value: settingsSnapshot(DEFAULT_SETTINGS) })
  })

  it('theme.read 无主题启用时是空应用，不是未定义', async () => {
    const result = await runHostService('theme.read', await context(null))

    expect(result).toEqual({ ok: true, value: EMPTY_THEME_APPLICATION })
  })

  it('notes.append 缺入参直接拒绝，不写存储', async () => {
    const result = await runHostService('notes.append', await context(null))

    expect(result).toEqual({ ok: false, error: 'input-required' })
    await expect(storage.getItem(NOTE_STORAGE_KEY)).resolves.toBeNull()
  })

  it('notes.append 写入真实存储并记下来源', async () => {
    const result = await runHostService('notes.append', await context('  一条便签  '))

    expect(result.ok).toBe(true)

    const notes = normalizeStored(await storage.getItem(NOTE_STORAGE_KEY))

    expect(notes).toHaveLength(1)
    expect(notes[0]?.text).toBe('一条便签')
    expect(notes[0]?.source).toBe('noah.ext.quick-note')
  })

  it('超出上限只保留最新 N 条，正文按上限截断', async () => {
    const notes = createNoteRepository()

    for (let index = 0; index < NOTE_LIMIT + 3; index += 1) {
      await notes.append(`第 ${index} 条`, 'noah.ext.quick-note')
    }

    const stored = normalizeStored(await storage.getItem(NOTE_STORAGE_KEY))

    expect(stored).toHaveLength(NOTE_LIMIT)
    expect(stored[stored.length - 1]?.text).toBe(`第 ${NOTE_LIMIT + 2} 条`)

    const long = await runHostService('notes.append', {
      ...(await context('x'.repeat(500))),
    })

    expect(long.ok).toBe(true)
    await expect(storage.getItem(NOTE_STORAGE_KEY)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ text: 'x'.repeat(200) })]),
    )
  })
})

/** 存储读回来的原始数组：只取合法字段，避免把 undefined 塞进断言。 */
function normalizeStored(raw: unknown): { id: string; text: string; source: string }[] {
  if (!Array.isArray(raw)) {
    return []
  }

  return raw.map((item) => ({
    id: String((item as { id?: unknown }).id),
    text: String((item as { text?: unknown }).text),
    source: String((item as { source?: unknown }).source),
  }))
}
