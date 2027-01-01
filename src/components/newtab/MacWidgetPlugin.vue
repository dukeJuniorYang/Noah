<script setup lang="ts">
/**
 * 桌面小组件 · 插件位（M5-7）：渲染一枚由插件清单声明的小组件。
 *
 * 插件不执行代码，所以「画什么」由清单里的 `widget` 种类决定、内容由宿主提供：
 * - `clock`：与内置时钟同源的时间 + 日期；
 * - `focus`：与本页专注计时同源的剩余时间（只读镜像，控制仍在内置那枚）；
 * - `note`：宿主便签存储里的条数与最新一条（`notes.append` 的落点）。
 *
 * 卡片外观沿用 `.newtab__widget` 的玻璃语言，额外带 `--plugin` 修饰类，
 * 真机脚本靠 `data-plugin-widget` / `data-widget-kind` 认这一枚是谁的。
 */
import { computed } from 'vue'

import type { NoteWidgetFacts, PluginWidgetEntry } from '@/core/plugin-widgets'
import { formatRemaining, type ClockParts } from '@/core/newtab'
import { copy } from '@/utils/copy'

const props = defineProps<{
  entry: PluginWidgetEntry
  clock: ClockParts
  remaining: number
  running: boolean
  note: NoteWidgetFacts
}>()

const focusText = computed(() => formatRemaining(Math.max(0, props.remaining)))

const noteValue = computed(() => copy.newtab.noteCount.replace('{count}', String(props.note.count)))

const noteText = computed(() => props.note.latest ?? copy.newtab.noteEmpty)

const toneClass = computed(() => `is-${props.entry.tone.replace(/^is-/, '')}`)
</script>

<template>
  <section
    class="newtab__widget newtab__widget--plugin"
    :data-plugin-widget="entry.key"
    :data-plugin-id="entry.pluginId"
    :data-widget-kind="entry.kind"
    :aria-label="entry.title"
  >
    <header class="newtab__widget-plugin-head">
      <span class="newtab__widget-plugin-mark" :class="toneClass">{{ entry.mark }}</span>
      <span class="newtab__widget-plugin-title">{{ entry.title }}</span>
    </header>

    <div class="newtab__widget-plugin-body">
      <template v-if="entry.kind === 'clock'">
        <span class="newtab__widget-plugin-value">{{ clock.time }}</span>
        <span class="newtab__widget-plugin-meta">{{ clock.date }}</span>
      </template>

      <template v-else-if="entry.kind === 'focus'">
        <span class="newtab__widget-plugin-value">{{ focusText }}</span>
        <span class="newtab__widget-plugin-meta">
          {{ running ? copy.newtab.focusPause : copy.newtab.focusStart }}
        </span>
      </template>

      <template v-else>
        <span class="newtab__widget-plugin-value" data-widget-note-count>
          {{ noteValue }}
        </span>
        <span class="newtab__widget-plugin-meta" data-widget-note-latest>{{ noteText }}</span>
      </template>
    </div>

    <p class="newtab__widget-label">{{ entry.pluginName }}</p>
  </section>
</template>
