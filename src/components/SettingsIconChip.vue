<script lang="ts" setup>
import type { PluginTone } from '@/core/plugins'

/**
 * 设置中心的彩色图标块：22px 圆角方块 + 白色线描图标（或字母）。
 *
 * macOS 系统设置的行图标是「彩色圆角方块」，而 Noah 的分区图标原本是 18px 灰线描。
 * 这里把两者合起来：底色取系统语义色的 tone 梯度，图形本身仍是 1.4 描边的白线，
 * 于是「项目分区」和「插件」在左栏与卡片里长得像同一套图标，只有颜色区分来源。
 */
defineProps<{
  tone: PluginTone
  /** 没有图标时显示的首字母（插件清单里的 `mark`）。 */
  label?: string
  /** `sm` 用于 22px 行图标，`md` 用于 28px 导航图标。 */
  size?: 'sm' | 'md'
}>()
</script>

<template>
  <span
    class="icon-chip"
    :class="[tone, size === 'md' ? 'icon-chip--md' : 'icon-chip--sm']"
    aria-hidden="true"
  >
    <slot>
      <span class="icon-chip__mark">{{ label }}</span>
    </slot>
  </span>
</template>

<style scoped>
.icon-chip {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  color: #fff;
  line-height: 1;
  overflow: hidden;
}

.icon-chip--sm {
  width: 22px;
  height: 22px;
  border-radius: 6px;
}

.icon-chip--md {
  width: 28px;
  height: 28px;
  border-radius: 8px;
}

/* 图标沿用 SettingRow 的 18px / 1.4 描边口径，换到白线后仍与行文字同一视觉重量。 */
.icon-chip :deep(svg) {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.icon-chip--md :deep(svg) {
  width: 16px;
  height: 16px;
}

.icon-chip__mark {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.icon-chip--md .icon-chip__mark {
  font-size: 13px;
}

/* 五种 tone 对应清单里的 PLUGIN_TONES；亮/暗各一条，保持「同一语义色、不同明度」。 */
.is-blue {
  background: linear-gradient(180deg, #4a9bff, #0a84ff);
}

.is-green {
  background: linear-gradient(180deg, #4ed07a, #30b356);
}

.is-violet {
  background: linear-gradient(180deg, #b28cff, #8b5cf6);
}

.is-amber {
  background: linear-gradient(180deg, #ffc056, #f59e0b);
}

.is-ink {
  background: linear-gradient(180deg, #8e8e93, #5a5a5f);
}
</style>
