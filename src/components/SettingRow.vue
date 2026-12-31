<script lang="ts" setup>
/** 设置行：左侧标题 + 说明，右侧控件（默认插槽）。 */
defineProps<{ title: string; hint?: string }>()
</script>

<template>
  <div class="setting-row">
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
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--noah-space-4);
  padding: var(--noah-space-3) 0;
  border-top: 1px solid var(--noah-line);
}

.setting-row:first-child {
  border-top: 0;
  padding-top: 0;
}

.setting-row:last-child {
  padding-bottom: 0;
}

.setting-row__text {
  min-width: 0;
}

.setting-row__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
}

.setting-row__hint {
  margin: 2px 0 0;
  color: var(--noah-text-dim);
  font-size: 12px;
  line-height: 1.5;
}

.setting-row__control {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--noah-space-2);
}
</style>
