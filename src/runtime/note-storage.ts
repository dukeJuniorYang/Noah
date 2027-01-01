import { storage } from 'wxt/utils/storage'

import {
  NOTE_LIMIT,
  NOTE_STORAGE_KEY,
  NOTE_TEXT_LIMIT,
  normalizeNotes,
  type NoteRecord,
} from '@/core/notes'

/**
 * 宿主便签存储（`local:noahNotes`）：`notes.append` 服务的落点，也是 note 小组件的数据源。
 *
 * 键名、上限与「脏数据过滤」这些纯判定都在 `core/notes.ts`（页面侧要独立引用它们，
 * 不能因此把 WXT 存储实现拖进新标签页 chunk）；这里只保留真正的读写与裁剪。
 * 裁剪策略是「留最新 N 条」，避免无限增长把存储写满。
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
  }
}
