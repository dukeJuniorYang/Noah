<script setup lang="ts">
/**
 * 便签管理面（M7-2）：`notes.append` 的落点终于能看得见、删得掉、救得回。
 *
 * 为什么放在设置中心而不是新开页面：便签是插件写下的数据，不是插件本身；
 * 设置中心已经有「项目分区 + 已安装插件」的两段结构，数据管理归项目这一侧。
 *
 * 三条口径：
 * 1. **列表只经协议拿**：`notes/list` 回的是宿主编排后的记录，页面不碰存储键；
 * 2. **上限写出来**：`NOTE_LIMIT` 直接显示在计数行，用户改配置把便签写到 20 条时
 *    至少知道「再写会顶掉最旧的」，而不是数据凭空消失；
 * 3. **删与清都可撤销 5 秒**：删除回带那一条、清空回带整批，撤销走 `notes/restore`
 *    并回去（按原始写入时间重排，位置不会错乱）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { NOTE_LIMIT, type NoteRecord } from '@/core/notes'
import type { PluginView } from '@/core/plugins'
import { request } from '@/runtime/messaging'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

const props = defineProps<{ plugins: readonly PluginView[] }>()

const notes = ref<NoteRecord[]>([])
const status = ref('')
/** 可撤销的那一批记录；空数组即「撤销窗口已关」。 */
const undoRecords = ref<NoteRecord[]>([])
let undoTimer: ReturnType<typeof setTimeout> | null = null

const locale = prefersChinese() ? 'zh-CN' : 'en-US'

const countLabel = computed(() =>
  copy.options.notesCount
    .replace('{count}', String(notes.value.length))
    .replace('{limit}', String(NOTE_LIMIT)),
)

/** 出处：`source` 是 providerId，这里翻成插件名；查不到就原样显示（别把来源藏起来）。 */
function sourceLabelOf(source: string): string {
  return props.plugins.find((plugin) => plugin.id === source)?.name ?? source
}

function timeLabelOf(createdAt: number): string {
  const date = new Date(createdAt)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleString(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function closeUndo(): void {
  if (undoTimer !== null) {
    clearTimeout(undoTimer)
    undoTimer = null
  }
  undoRecords.value = []
}

function armUndo(records: NoteRecord[]): void {
  closeUndo()

  if (records.length === 0) {
    return
  }

  undoRecords.value = records
  undoTimer = setTimeout(() => {
    undoTimer = null
    undoRecords.value = []
  }, 5000)
}

async function load(): Promise<void> {
  const response = await request<{ notes: NoteRecord[] }>({ type: 'notes/list' })

  if (response.ok) {
    notes.value = response.data.notes
  } else {
    status.value = response.message
  }
}

async function removeOne(note: NoteRecord): Promise<void> {
  const response = await request<{ removed: NoteRecord; count: number }>({
    type: 'notes/remove',
    id: note.id,
  })

  if (!response.ok) {
    status.value = response.message
    return
  }

  status.value = copy.options.notesRemoved
  armUndo([response.data.removed])
  await load()
}

async function clearAll(): Promise<void> {
  const response = await request<{ removed: NoteRecord[]; count: number }>({ type: 'notes/clear' })

  if (!response.ok) {
    status.value = response.message
    return
  }

  status.value = copy.options.notesCleared.replace('{count}', String(response.data.removed.length))
  armUndo([...response.data.removed])
  await load()
}

async function undo(): Promise<void> {
  const records = undoRecords.value

  if (records.length === 0) {
    return
  }

  closeUndo()

  const response = await request<{ count: number }>({ type: 'notes/restore', records })

  if (!response.ok) {
    status.value = response.message
    return
  }

  status.value = copy.options.notesRestored.replace('{count}', String(records.length))
  await load()
}

onMounted(load)
onBeforeUnmount(closeUndo)
</script>

<template>
  <div class="notes">
    <p class="notes__count" data-notes-count>{{ countLabel }}</p>

    <ul v-if="notes.length > 0" class="notes__list">
      <li
        v-for="note in notes"
        :key="note.id"
        class="notes__row"
        data-note-row
        :data-note-id="note.id"
      >
        <div class="notes__body">
          <p class="notes__text" data-note-text>{{ note.text }}</p>
          <p class="notes__meta" data-note-meta>
            {{ sourceLabelOf(note.source) }} · {{ timeLabelOf(note.createdAt) }}
          </p>
        </div>
        <button type="button" class="notes__remove" data-note-remove @click="removeOne(note)">
          {{ copy.options.noteRemove }}
        </button>
      </li>
    </ul>

    <p v-else class="notes__empty" data-notes-empty>{{ copy.options.notesEmpty }}</p>

    <div class="notes__actions">
      <button
        type="button"
        class="notes__clear"
        data-notes-clear
        :disabled="notes.length === 0"
        @click="clearAll"
      >
        {{ copy.options.notesClear }}
      </button>
    </div>

    <div class="notes__status-bar">
      <p class="notes__status" data-notes-status>{{ status }}</p>
      <button
        v-if="undoRecords.length > 0"
        type="button"
        class="notes__undo"
        data-notes-undo
        @click="undo"
      >
        {{ copy.popup.undo }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.notes {
  display: flex;
  flex-direction: column;
  gap: var(--noah-space-2);
}

.notes__count,
.notes__empty,
.notes__status {
  margin: 0;
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
  line-height: 1.4;
}

.notes__list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: var(--noah-radius-card);
  background: var(--noah-line);
  overflow: hidden;
}

.notes__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-2);
  padding: 8px 10px;
  background: var(--noah-surface);
}

.notes__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.notes__text {
  margin: 0;
  color: var(--noah-text);
  font-size: var(--noah-font-body);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.notes__meta {
  margin: 0;
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
}

.notes__remove,
.notes__clear,
.notes__undo {
  flex: 0 0 auto;
  height: var(--noah-control-h);
  padding: 0 10px;
  border: 1px solid var(--noah-line);
  border-radius: var(--noah-radius-control);
  background: var(--noah-button-bg);
  color: var(--noah-text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background 120ms ease;
}

.notes__remove:hover,
.notes__clear:hover,
.notes__undo:hover {
  background: var(--noah-button-bg-hover);
}

.notes__clear:disabled {
  color: var(--noah-text-dim);
  cursor: default;
}

.notes__actions {
  display: flex;
  justify-content: flex-end;
}

.notes__status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-2);
  min-height: var(--noah-control-h);
}
</style>
