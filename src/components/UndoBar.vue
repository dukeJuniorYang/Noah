<script lang="ts" setup>
import { copy } from '@/utils/copy'

/** 底部状态 + 撤销条：`#status` 文本、`#undo` 按钮是稳定契约。 */
defineProps<{ status: string; canUndo: boolean }>()

const emit = defineEmits<{ undo: [] }>()
</script>

<template>
  <div class="undo-bar">
    <p id="status" class="undo-bar__status" role="status" aria-live="polite">{{ status }}</p>
    <button v-if="canUndo" id="undo" class="undo-bar__button" type="button" @click="emit('undo')">
      {{ copy.popup.undo }}
    </button>
  </div>
</template>

<style scoped>
/* macOS push button：高 22、圆角 5、1px 描边、浅色底。 */
.undo-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-2);
  min-height: var(--noah-control-h);
}

.undo-bar__status {
  margin: 0;
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
  line-height: 1.4;
}

.undo-bar__button {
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

.undo-bar__button:hover {
  background: var(--noah-button-bg-hover);
}

.undo-bar__button:active {
  background: var(--noah-button-bg-active);
}
</style>
