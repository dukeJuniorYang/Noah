/**
 * 宿主便签的**纯判定与常量**（新标签页 note 小组件、服务端点、回归脚本共用）。
 *
 * 这里不放读写：写入是 `notes.append` 服务的事（`runtime/note-storage.ts`），
 * 页面侧只需要「键名 + 把存储里那坨东西过滤成合法记录」，不该为一个字符串
 * 去引整个仓储（那会把 WXT 存储实现拖进新标签页 chunk）。
 */

/** 便签存储的键（WXT 写法；真实落盘会掉 `local:` 前缀）。 */
export const NOTE_STORAGE_KEY = 'local:noahNotes'

/** `storage.onChanged` 里的键名会掉 `local:` 前缀，两种都算命中。 */
export const NOTE_STORAGE_KEY_ALIASES = ['noahNotes', 'local:noahNotes'] as const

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
