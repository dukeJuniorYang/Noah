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
.undo-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-2);
  min-height: 24px;
}

.undo-bar__status {
  margin: 0;
  color: var(--noah-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.undo-bar__button {
  flex: 0 0 auto;
  padding: 3px 10px;
  border: 1px solid var(--noah-line);
  border-radius: var(--noah-radius-pill);
  background: var(--noah-accent-soft);
  color: var(--noah-accent-strong);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.undo-bar__button:hover {
  border-color: var(--noah-accent);
}
</style>
