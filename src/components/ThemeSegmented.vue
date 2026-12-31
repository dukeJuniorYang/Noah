<script lang="ts" setup>
import { useAttrs } from 'vue'

import { THEME_MODES, type ThemeMode } from '@/core/settings'
import { copy } from '@/utils/copy'

/** 三段式主题选择：容器 id 由调用方传（如 `#theme`），`data-value` 反映当前值。 */
defineOptions({ inheritAttrs: false })

defineProps<{ modelValue: ThemeMode }>()

const emit = defineEmits<{ 'update:modelValue': [value: ThemeMode] }>()

const attrs = useAttrs()

const LABELS: Record<ThemeMode, string> = {
  auto: copy.popup.themeAuto,
  light: copy.popup.themeLight,
  dark: copy.popup.themeDark,
}
</script>

<template>
  <div v-bind="attrs" class="segmented" :data-value="modelValue" role="radiogroup">
    <button
      v-for="mode in THEME_MODES"
      :key="mode"
      class="segmented__item"
      :class="{ 'segmented__item--active': mode === modelValue }"
      type="button"
      role="radio"
      :data-mode="mode"
      :aria-checked="mode === modelValue"
      @click="emit('update:modelValue', mode)"
    >
      {{ LABELS[mode] }}
    </button>
  </div>
</template>

<style scoped>
.segmented {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--noah-line);
  border-radius: var(--noah-radius-pill);
  background: var(--noah-glass);
}

.segmented__item {
  padding: 5px 10px;
  border: 0;
  border-radius: var(--noah-radius-pill);
  background: transparent;
  color: var(--noah-text-dim);
  font: inherit;
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
  transition:
    background 120ms ease,
    color 120ms ease;
}

.segmented__item:hover {
  color: var(--noah-text);
}

.segmented__item--active {
  background: var(--noah-accent);
  color: #ffffff;
}

.segmented__item--active:hover {
  background: var(--noah-accent-hover);
}
</style>
