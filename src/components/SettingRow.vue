<script lang="ts" setup>
/** 设置行：可选 18px 图标 + 标题 + 说明，右侧控件（默认插槽）。 */
defineProps<{ title: string; hint?: string }>()
</script>

<template>
  <div class="setting-row">
    <div v-if="$slots.icon" class="setting-row__icon">
      <slot name="icon" />
    </div>
    <div class="setting-row__text">
      <p class="setting-row__title">{{ title }}</p>
      <p v-if="hint" class="setting-row__hint">{{ hint }}</p>
    </div>
    <div class="setting-row__control">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* macOS 设置行：正文 13、辅助 11、最小高 32，行间用 separator 分隔且左侧留 0（整宽）。 */
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-4);
  min-height: var(--noah-row-min-h);
  padding: var(--noah-space-2) 0;
  border-top: 1px solid var(--noah-line);
}

.setting-row:first-of-type {
  border-top: 0;
  padding-top: 0;
}

.setting-row:last-of-type {
  padding-bottom: 0;
}

/* 行图标与 popup 的图标行同口径：18px、1.4 描边、secondary 色。 */
.setting-row__icon {
  display: flex;
  flex: 0 0 auto;
  color: var(--noah-text-dim);
}

.setting-row__icon :deep(svg) {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.setting-row__text {
  flex: 1 1 auto;
  min-width: 0;
}

.setting-row__title {
  margin: 0;
  font-size: var(--noah-font-body);
  font-weight: 400;
  line-height: 1.35;
}

.setting-row__hint {
  margin: 2px 0 0;
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
  line-height: 1.4;
}

.setting-row__control {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--noah-space-2);
}
</style>
