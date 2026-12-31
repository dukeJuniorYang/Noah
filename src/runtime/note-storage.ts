import { storage } from 'wxt/utils/storage'

/**
 * 宿主便签存储（`local:noahNotes`）：`notes.append` 服务的落点，也是下一轮 note 小组件的数据源。
 *
 * 与其他仓储同构：键名与上限约束在 core（`NOTE_STORAGE_KEY` / `NOTE_LIMIT` / `NOTE_TEXT_LIMIT`），
 * 这里只做读写与裁剪。裁剪策略是「留最新 N 条」，避免无限增长把存储写满。
 */

export const NOTE_STORAGE_KEY = 'local:noahNotes'

/** 最多保留的便签条数；超出的丢掉最旧的。 */
export const NOTE_LIMIT = 20

/** 单条便签正文上限，与 `PLUGIN_API_INPUT_LIMIT` 对齐（入参直接落成正文）。 */
export const NOTE_TEXT_LIMIT = 200

export interface NoteRecord {
  readonly id: string
  readonly text: string
  /** 写入来源（通常是被调用的那侧 providerId），便于日后在界面上标出处。 */
  readonly source: string
  readonly createdAt: number
}

const EMPTY_NOTES: NoteRecord[] = []

export const noteItem = storage.defineItem<NoteRecord[]>(NOTE_STORAGE_KEY, {
  fallback: EMPTY_NOTES,
})

/** 存储里的东西可能是旧版本写的，读出来先过滤，别让一条脏数据带崩整个列表。 */
export function normalizeNotes(raw: unknown): NoteRecord[] {
  if (!Array.isArray(raw)) {
    return []
  }

  return raw.filter(
    (item): item is NoteRecord =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as NoteRecord).id === 'string' &&
      typeof (item as NoteRecord).text === 'string' &&
      typeof (item as NoteRecord).source === 'string' &&
      typeof (item as NoteRecord).createdAt === 'number',
  )
}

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
