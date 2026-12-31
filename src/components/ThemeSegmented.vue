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
/* macOS NSSegmentedControl：总高 22，容器 2px 内边距，选中段为浅灰/白底而非蓝底。 */
.segmented {
  display: inline-flex;
  align-items: center;
  height: var(--noah-control-h);
  padding: 2px;
  border-radius: 6px;
  background: var(--noah-fill);
}

.segmented__item {
  height: 18px;
  padding: 0 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--noah-text);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 120ms ease,
    color 120ms ease;
}

.segmented__item:hover {
  background: var(--noah-glass-hover);
}

.segmented__item--active,
.segmented__item--active:hover {
  background: var(--noah-seg-active-bg);
  color: var(--segmented-active-ink, var(--noah-text));
  box-shadow: var(--noah-shadow-control);
}

.segmented__item:focus-visible {
  box-shadow: var(--noah-focus-ring);
}
</style>
