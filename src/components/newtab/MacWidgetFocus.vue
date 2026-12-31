<script setup lang="ts">
/**
 * 桌面小组件 · 专注（对齐 MacDock `pomodoro` 小组件）：进度环 + 倒计时 + 开始 / 重置。
 *
 * 计时状态由上层的 `App.vue` 持有，这里只负责画环与接按钮事件；
 * 环用 `stroke-dasharray` 表达剩余比例，默认 25 分钟，可按住 Shift 点击 +1 分钟。
 */
import { computed } from 'vue'

import { copy } from '@/utils/copy'

const props = defineProps<{
  remaining: number
  totalSeconds: number
  running: boolean
}>()

const emit = defineEmits<{
  toggle: []
  reset: []
  addMinute: []
}>()

const RADIUS = 26
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const text = computed(() => {
  const safe = Math.max(0, props.remaining)
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})

const ratio = computed(() => {
  if (!Number.isFinite(props.totalSeconds) || props.totalSeconds <= 0) return 0

  return Math.min(1, Math.max(0, props.remaining / props.totalSeconds))
})

const dashOffset = computed(() => CIRCUMFERENCE * (1 - ratio.value))
</script>

<template>
  <section class="newtab__widget newtab__widget--focus" :aria-label="copy.newtab.focusTimer">
    <div class="newtab__widget-focus">
      <svg class="newtab__focus-gauge" viewBox="0 0 60 60" aria-hidden="true">
        <circle class="newtab__focus-gauge-track" cx="30" cy="30" :r="RADIUS" />
        <circle
          class="newtab__focus-gauge-fill"
          cx="30"
          cy="30"
          :r="RADIUS"
          :stroke-dasharray="CIRCUMFERENCE"
          :stroke-dashoffset="dashOffset"
        />
      </svg>

      <div class="newtab__widget-focus-text">
        <span class="newtab__widget-focus-time">{{ text }}</span>
        <span class="newtab__widget-focus-state">
          {{ running ? copy.newtab.focusPause : copy.newtab.focusStart }}
        </span>
      </div>
    </div>

    <div class="newtab__widget-focus-actions">
      <button class="newtab__widget-button" type="button" @click="emit('toggle')">
        {{ running ? copy.newtab.focusPause : copy.newtab.focusStart }}
      </button>
      <button class="newtab__widget-button" type="button" @click="emit('addMinute')">+1</button>
      <button class="newtab__widget-button" type="button" @click="emit('reset')">
        {{ copy.newtab.focusReset }}
      </button>
    </div>

    <p class="newtab__widget-label">{{ copy.newtab.focusTimer }}</p>
  </section>
</template>
