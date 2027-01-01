import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { storage } from 'wxt/utils/storage'

import {
  clearNotes,
  mergeNotes,
  NOTE_LIMIT,
  NOTE_STORAGE_KEY,
  removeNote,
  type NoteRecord,
} from '@/core/notes'
import {
  isTrashRestorable,
  normalizePluginTrash,
  PLUGIN_TRASH_STORAGE_KEY,
  PLUGIN_TRASH_UNDO_MS,
  writePluginTrash,
  EMPTY_PLUGIN_TRASH,
} from '@/core/plugin-trash'
import { createNoteRepository } from '@/runtime/note-storage'
import { createPluginRepository } from '@/runtime/plugin-storage'

/**
 * 便签管理面（M7-2）与卸载撤销（M7-3）的判据层。
 *
 * 前半段测 core 纯函数（删除保序 / 未知 id no-op / 并回重排 / 上限），
 * 后半段用官方测试环境的真实存储测仓储（删一条、清空、撤销、trash 时间窗）。
 */

function note(id: string, createdAt: number, text = `便签 ${id}`): NoteRecord {
  return { id, text, source: 'noah.ext.quick-note', createdAt }
}

describe('便签的纯判定', () => {
  const base = [note('a', 1), note('b', 2), note('c', 3)]

  it('删一条保序，其余两条相对次序不变', () => {
    expect(removeNote(base, 'b').map((item) => item.id)).toEqual(['a', 'c'])
  })

  it('未知 id 原样返回同一个引用（调用方据此判 no-op，不写盘）', () => {
    expect(removeNote(base, 'zzz')).toBe(base)
  })

  it('清空回空数组', () => {
    expect(clearNotes()).toEqual([])
  })

  it('并回按原始写入时间重排，插在中间而不是追加到末尾', () => {
    const current = [note('a', 1), note('c', 3)]

    expect(mergeNotes(current, [note('b', 2)]).map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('并回按 id 去重、以存储里已有的为准', () => {
    const current = [note('a', 1, '存储里的')]
    const incoming = [note('a', 1, '撤销带回来的')]

    expect(mergeNotes(current, incoming)).toBe(current)
  })

  it('并回没有新增时返回同一个引用；超出上限丢最旧的', () => {
    expect(mergeNotes(base, [])).toBe(base)

    const full = Array.from({ length: NOTE_LIMIT }, (_, index) => note(`n${index}`, index + 1))
    const merged = mergeNotes(full, [note('old', 0)])

    expect(merged).toHaveLength(NOTE_LIMIT)
    // 最旧的那条（createdAt 0）被丢掉，其余顺序不变
    expect(merged[0]?.id).toBe('n0')
    expect(merged.some((item) => item.id === 'old')).toBe(false)
  })
})

describe('便签仓储的删除与撤销', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  async function seed(count: number): Promise<NoteRecord[]> {
    const repository = createNoteRepository()

    for (let index = 0; index < count; index += 1) {
      await repository.append(`第 ${index} 条`, 'noah.ext.quick-note')
    }

    return repository.list()
  }

  it('删一条：存储少一条并回带被删的那条', async () => {
    const repository = createNoteRepository()
    const notes = await seed(3)
    const target = notes[1]

    expect(target).toBeDefined()

    const result = await repository.remove(target?.id ?? '')

    expect(result.removed?.text).toBe('第 1 条')
    expect(result.count).toBe(2)
    await expect(storage.getItem(NOTE_STORAGE_KEY)).resolves.toHaveLength(2)
  })

  it('删未知 id：removed 为 null 且不写盘', async () => {
    const repository = createNoteRepository()
    await seed(1)
    const before = await storage.getItem(NOTE_STORAGE_KEY)

    const result = await repository.remove('note-not-exist')

    expect(result.removed).toBeNull()
    await expect(storage.getItem(NOTE_STORAGE_KEY)).resolves.toEqual(before)
  })

  it('清空：回带整批记录，存储变空', async () => {
    const repository = createNoteRepository()
    await seed(3)

    const result = await repository.clear()

    expect(result.removed).toHaveLength(3)
    expect(result.count).toBe(0)
    await expect(storage.getItem(NOTE_STORAGE_KEY)).resolves.toEqual([])
  })

  it('撤销清空：整批并回、位置与原始写入次序一致', async () => {
    const repository = createNoteRepository()
    await seed(3)
    const cleared = await repository.clear()

    await repository.restore(cleared.removed)

    const restored = await repository.list()

    expect(restored.map((item) => item.text)).toEqual(['第 0 条', '第 1 条', '第 2 条'])
  })

  it('撤销先用脏记录不会污染列表（normalizeNotes 过滤掉非法项）', async () => {
    const repository = createNoteRepository()
    await seed(1)

    const result = await repository.restore([{ id: 'x' } as unknown as NoteRecord, note('ok', 9)])

    expect(result.count).toBe(2)
  })
})

describe('卸载撤销的纯判定', () => {
  const entry = {
    pluginId: 'noah.ext.digest',
    record: { version: '1.2.0', enabled: true, installedAt: 1700000000000 },
    settings: { 'batch-size': 10 },
    removedAt: 1000,
  }

  it('时间窗内且 id 匹配才可撤销', () => {
    const state = writePluginTrash(entry)

    expect(isTrashRestorable(state, 'noah.ext.digest', 1000 + PLUGIN_TRASH_UNDO_MS)).toBe(true)
    expect(isTrashRestorable(state, 'noah.ext.digest', 1000 + PLUGIN_TRASH_UNDO_MS + 1)).toBe(false)
    expect(isTrashRestorable(state, 'noah.ext.quick-note', 1000)).toBe(false)
  })

  it('空 trash 一律不可撤销', () => {
    expect(isTrashRestorable(EMPTY_PLUGIN_TRASH, 'noah.ext.digest', 1000)).toBe(false)
  })

  it('脏数据读成空 trash，不抛错', () => {
    expect(normalizePluginTrash(null).entry).toBeNull()
    expect(normalizePluginTrash({ entry: { pluginId: 1 } }).entry).toBeNull()
    expect(
      normalizePluginTrash({ entry: { pluginId: 'x', removedAt: 1, record: {} } }).entry,
    ).toBeNull()
    expect(normalizePluginTrash({ entry: entry }).entry?.pluginId).toBe('noah.ext.digest')
  })
})

describe('卸载撤销的仓储', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  const DIGEST = 'noah.ext.digest'

  async function installDigest(): Promise<void> {
    const repository = createPluginRepository()

    await repository.apply(DIGEST, 'install')
    await repository.setSetting(DIGEST, 'batch-size', '10')
  }

  it('卸载写下一格 trash：记录版本 + 该插件那一段配置', async () => {
    const repository = createPluginRepository()
    await installDigest()

    const result = await repository.apply(DIGEST, 'uninstall')

    expect(result?.applied).toBe(true)

    const trash = normalizePluginTrash(await storage.getItem(PLUGIN_TRASH_STORAGE_KEY))

    expect(trash.entry?.pluginId).toBe(DIGEST)
    expect(trash.entry?.record.enabled).toBe(true)
    expect(trash.entry?.settings['batch-size']).toBe('10')
  })

  it('撤销把记录与配置一起还回来，trash 清空', async () => {
    const repository = createPluginRepository()
    await installDigest()
    await repository.apply(DIGEST, 'uninstall')

    expect(await repository.canRestore(DIGEST)).toBe(true)

    const restored = await repository.restore(DIGEST)

    expect(restored?.view.state).toBe('enabled')
    expect(restored?.view.settings).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'batch-size', value: '10' })]),
    )
    expect(normalizePluginTrash(await storage.getItem(PLUGIN_TRASH_STORAGE_KEY)).entry).toBeNull()
  })

  it('别的插件动作让上一格失效（用户已经往下走了）', async () => {
    const repository = createPluginRepository()
    await installDigest()
    await repository.apply(DIGEST, 'uninstall')

    await repository.apply('noah.ext.quick-note', 'install')

    expect(await repository.canRestore(DIGEST)).toBe(false)
    expect(await repository.restore(DIGEST)).toBeNull()
  })

  it('二次卸载覆盖上一格：只留最后一次', async () => {
    const repository = createPluginRepository()
    await installDigest()
    await repository.apply(DIGEST, 'uninstall')
    await repository.restore(DIGEST)
    await repository.apply(DIGEST, 'uninstall')

    const trash = normalizePluginTrash(await storage.getItem(PLUGIN_TRASH_STORAGE_KEY))

    expect(trash.entry?.pluginId).toBe(DIGEST)
  })

  it('未知 id / 未卸载过：撤销一律 no-op', async () => {
    const repository = createPluginRepository()

    expect(await repository.restore('noah.unknown.plugin')).toBeNull()
    expect(await repository.canRestore(DIGEST)).toBe(false)
  })
})
