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

/**
 * 删一条（M7-2）：保序、未知 id 原样返回**同一个引用**（调用方据此判 no-op，不写盘）。
 *
 * 便签列表是「按写入时间正序」的一维表，删中间一条不该让后面的顺序变化——
 * 用户在管理面看到的次序必须与 note 小组件里的「最新一条」一致。
 */
export function removeNote(notes: readonly NoteRecord[], id: string): readonly NoteRecord[] {
  const index = notes.findIndex((note) => note.id === id)

  if (index < 0) {
    return notes
  }

  return [...notes.slice(0, index), ...notes.slice(index + 1)]
}

/**
 * 清空：返回空数组（新判断，调用方按「长度是否变化」决定要不要写盘）。
 */
export function clearNotes(): NoteRecord[] {
  return []
}

/**
 * 把外部给回来的一批便签并回列表（撤销删除 / 撤销清空用）。
 *
 * 规则：按 id 去重（已存在的以存储里的为准，撤销不该覆盖新写入的同 id 记录）、
 * 按 `createdAt` 升序重排（撤销后位置仍等于原始写入次序）、超 `NOTE_LIMIT` 丢最旧的。
 * 未提供有效记录时原样返回同一个引用，便于上层判 no-op。
 */
export function mergeNotes(
  current: readonly NoteRecord[],
  incoming: readonly NoteRecord[],
): readonly NoteRecord[] {
  const known = new Set(current.map((note) => note.id))
  const additions = incoming.filter((note) => !known.has(note.id))

  if (additions.length === 0) {
    return current
  }

  return [...current, ...additions]
    .sort((left, right) => left.createdAt - right.createdAt)
    .slice(-NOTE_LIMIT)
}
