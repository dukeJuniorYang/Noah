import { storage } from 'wxt/utils/storage'

import {
  NOTE_LIMIT,
  NOTE_STORAGE_KEY,
  NOTE_TEXT_LIMIT,
  clearNotes,
  mergeNotes,
  normalizeNotes,
  removeNote,
  type NoteRecord,
} from '@/core/notes'

/**
 * 宿主便签存储（`local:noahNotes`）：`notes.append` 服务的落点，也是 note 小组件的数据源。
 *
 * 键名、上限与「脏数据过滤」这些纯判定都在 `core/notes.ts`（页面侧要独立引用它们，
 * 不能因此把 WXT 存储实现拖进新标签页 chunk）；这里只保留真正的读写与裁剪。
 * 裁剪策略是「留最新 N 条」，避免无限增长把存储写满。
 *
 * M7-2 扩出 `remove` / `clear` / `restore` 三个动作：便签从「只进不出」变成可视可删，
 * 删除与清空都回带被删的那几条，`UndoBar` 的撤销就是把这批记录原样并回去（`mergeNotes`）。
 */
export {
  NOTE_LIMIT,
  NOTE_STORAGE_KEY,
  NOTE_TEXT_LIMIT,
  normalizeNotes,
  type NoteRecord,
} from '@/core/notes'

const EMPTY_NOTES: NoteRecord[] = []

export const noteItem = storage.defineItem<NoteRecord[]>(NOTE_STORAGE_KEY, {
  fallback: EMPTY_NOTES,
})

/** 服务端点用的仓储：列表按「最新 N 条」裁剪后落盘，读出先过一遍 `normalizeNotes`。 */
export interface NoteRepository {
  list(): Promise<NoteRecord[]>
  append(text: string, source: string): Promise<{ count: number; id: string }>
  /** 删一条：`removed` 为 null 表示 id 不存在（调用方按 no-op 处理）。 */
  remove(id: string): Promise<{ removed: NoteRecord | null; count: number }>
  /** 清空：回带被清掉的整批记录，供撤销并回。 */
  clear(): Promise<{ removed: NoteRecord[]; count: number }>
  /** 撤销：把一批记录并回去（按 id 去重、按写入时间重排、超限丢最旧）。 */
  restore(records: readonly NoteRecord[]): Promise<{ count: number }>
}

export function createNoteRepository(): NoteRepository {
  let seq = 0

  async function readNotes(): Promise<NoteRecord[]> {
    return normalizeNotes(await noteItem.getValue())
  }

  return {
    async list() {
      return readNotes()
    },

    async append(text, source) {
      const current = await readNotes()
      const trimmed = text.slice(0, NOTE_TEXT_LIMIT)
      // 时间戳不足以去重：同一毫秒内连续写两次要产生两个不同 id
      seq += 1
      const id = `note-${Date.now()}-${seq}`
      const next = [...current, { id, text: trimmed, source, createdAt: Date.now() }]

      await noteItem.setValue(next.slice(-NOTE_LIMIT))

      return { count: Math.min(next.length, NOTE_LIMIT), id }
    },

    async remove(id) {
      const current = await readNotes()
      const removed = current.find((note) => note.id === id) ?? null
      const next = removeNote(current, id)

      // 同一个引用 = 找不到这条，不写盘（避免无意义的一次 storage 事件）
      if (next !== current) {
        await noteItem.setValue([...next])
      }

      return { removed, count: next.length }
    },

    async clear() {
      const current = await readNotes()
      const next = clearNotes()

      if (current.length > 0) {
        await noteItem.setValue(next)
      }

      return { removed: current, count: 0 }
    },

    async restore(records) {
      const current = await readNotes()
      const next = mergeNotes(current, normalizeNotes(records))

      if (next !== current) {
        await noteItem.setValue([...next])
      }

      return { count: next.length }
    },
  }
}
