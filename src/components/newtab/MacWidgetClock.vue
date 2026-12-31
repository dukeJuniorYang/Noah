<script setup lang="ts">
/**
 * 桌面小组件 · 时钟（对齐 MacDock `clock` 小组件）：模拟表盘 + 大号时间 + 日期行。
 *
 * 小组件玻璃浓度 0.36、圆角 14（MacDock `widgetOpacity` / `radius::sheet`）。
 */
import { computed } from 'vue'

import type { ClockParts } from '@/core/newtab'
import { copy } from '@/utils/copy'

const props = defineProps<{
  clock: ClockParts
  now: Date
}>()

/** 三根指针的角度：秒针按 6°/秒，分针带秒的偏移，时针带分的偏移（观感连续）。 */
const hands = computed(() => {
  const seconds = props.now.getSeconds()
  const minutes = props.now.getMinutes() + seconds / 60
  const hours = (props.now.getHours() % 12) + minutes / 60

  return {
    hour: (hours / 12) * 360,
    minute: (minutes / 60) * 360,
    second: (seconds / 60) * 360,
  }
})
</script>

<template>
  <section class="newtab__widget newtab__widget--clock" :aria-label="copy.newtab.clockWidget">
    <div class="newtab__widget-clock">
      <svg class="newtab__clockface" viewBox="0 0 100 100" aria-hidden="true">
        <circle class="newtab__clockface-bg" cx="50" cy="50" r="46" />
        <template v-for="tick in 12" :key="tick">
          <rect
            class="newtab__clockface-tick"
            :class="{ 'newtab__clockface-tick--major': tick % 3 === 1 }"
            :x="49.2"
            :y="6"
            :width="1.6"
            :height="tick % 3 === 1 ? 8 : 5"
            :rx="0.8"
            :transform="`rotate(${tick * 30} 50 50)`"
          />
        </template>
        <line
          class="newtab__clockface-hand newtab__clockface-hand--hour"
          x1="50"
          y1="50"
          x2="50"
          y2="29"
          :transform="`rotate(${hands.hour} 50 50)`"
        />
        <line
          class="newtab__clockface-hand newtab__clockface-hand--minute"
          x1="50"
          y1="50"
          x2="50"
          y2="20"
          :transform="`rotate(${hands.minute} 50 50)`"
        />
        <line
          class="newtab__clockface-hand newtab__clockface-hand--second"
          x1="50"
          y1="56"
          x2="50"
          y2="18"
          :transform="`rotate(${hands.second} 50 50)`"
        />
        <circle class="newtab__clockface-pin" cx="50" cy="50" r="2.4" />
      </svg>

      <div class="newtab__widget-clock-text">
        <span class="newtab__widget-clock-time">{{ clock.time }}</span>
        <span class="newtab__widget-clock-date">{{ clock.date }}</span>
      </div>
    </div>
    <p class="newtab__widget-label">{{ copy.newtab.clockWidget }}</p>
  </section>
</template>
