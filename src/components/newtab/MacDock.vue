<script setup lang="ts">
/**
 * 程序坞（对齐 MacDock Dock）：玻璃底托 + 固定项 + 分隔线 + 书签 + 系统项。
 *
 * 几何与动效口径取自 MacDock `DockConfig`（见 `core/newtab.ts` 的 `DOCK_METRICS`）：
 * 图标 48 DIP、间距 8、底托内边距 12×7、圆角 18、玻璃 0.22、模糊 30、悬停放大 1.65。
 * 放大用真实宽高而不是 transform，邻居才会被真的推开。
 */
import { computed, ref } from 'vue'

import { DOCK_METRICS, dockScales, tileHue, tileInitial, type DockItem } from '@/core/newtab'
import { copy } from '@/utils/copy'

const props = defineProps<{
  items: readonly DockItem[]
  loading: boolean
  focusRemaining: string
  focusRunning: boolean
}>()

const emit = defineEmits<{
  open: [item: DockItem, newTab: boolean]
  launchpad: []
  market: []
  options: []
  focusToggle: []
}>()

interface Entry {
  readonly key: string
  readonly kind: 'launchpad' | 'bookmark' | 'focus' | 'market' | 'options'
  readonly label: string
  readonly glyph?: string
  readonly item?: DockItem
  readonly divider?: boolean
  readonly wide?: boolean
  readonly tint?: string
}

const hovered = ref<number | null>(null)
const bouncing = ref<string | null>(null)

const entries = computed<Entry[]>(() => {
  const list: Entry[] = [
    { key: 'launchpad', kind: 'launchpad', label: copy.newtab.launchpad, divider: false },
  ]

  props.items.forEach((item, index) => {
    const hue = tileHue(item.host || item.title)

    list.push({
      key: `bookmark-${item.id}`,
      kind: 'bookmark',
      label: item.title,
      glyph: tileInitial(item),
      item,
      divider: index === 0,
      tint: `hsl(${hue} 54% 56%)`,
    })
  })

  list.push({
    key: 'focus',
    kind: 'focus',
    label: copy.newtab.focusTimer,
    divider: true,
    wide: true,
  })
  list.push({ key: 'market', kind: 'market', label: copy.market.name })
  list.push({ key: 'options', kind: 'options', label: copy.newtab.settings })

  return list
})

const scales = computed(() => dockScales(entries.value.length, hovered.value))

/** 底托尺寸随图标基准与间距推导，保证与 MacDock 的 48 + 8 排布一致。 */
const dockStyle = computed(() => ({
  '--newtab-dock-icon': `${DOCK_METRICS.iconSize}px`,
  '--newtab-dock-gap': `${DOCK_METRICS.iconSpacing}px`,
  '--newtab-dock-pad-x': `${DOCK_METRICS.paddingX}px`,
  '--newtab-dock-pad-y': `${DOCK_METRICS.paddingY}px`,
  '--newtab-dock-radius': `${DOCK_METRICS.cornerRadius}px`,
  '--newtab-dock-divider': `${DOCK_METRICS.separatorWidth}px`,
}))

function itemStyle(index: number): Record<string, string> {
  return { '--newtab-item-scale': String(scales.value[index] ?? 1) }
}

function tileStyle(entry: Entry): Record<string, string> {
  return entry.tint ? { '--newtab-tile-tint': entry.tint } : {}
}

function activate(entry: Entry, event: MouseEvent): void {
  bouncing.value = entry.key
  window.setTimeout(() => {
    if (bouncing.value === entry.key) bouncing.value = null
  }, 520)

  if (entry.kind === 'bookmark' && entry.item) {
    emit('open', entry.item, event.metaKey || event.ctrlKey || event.shiftKey)

    return
  }

  if (entry.kind === 'launchpad') emit('launchpad')
  else if (entry.kind === 'market') emit('market')
  else if (entry.kind === 'options') emit('options')
  else emit('focusToggle')
}

function onAuxClick(entry: Entry, event: MouseEvent): void {
  if (event.button === 1 && entry.kind === 'bookmark' && entry.item) {
    emit('open', entry.item, true)
  }
}
</script>

<template>
  <footer class="newtab__dock-area">
    <p v-if="!loading && items.length === 0" class="newtab__empty-title">
      {{ copy.newtab.empty }}
    </p>

    <div class="newtab__dock" :style="dockStyle" @mouseleave="hovered = null">
      <template v-for="(entry, index) in entries" :key="entry.key">
        <span v-if="entry.divider" class="newtab__dock-divider" aria-hidden="true"></span>

        <button
          class="newtab__dock-item"
          :class="{
            'newtab__dock-item--bounce': bouncing === entry.key,
            'newtab__dock-item--wide': entry.wide,
          }"
          type="button"
          :style="itemStyle(index)"
          :title="entry.label"
          @mouseenter="hovered = index"
          @focus="hovered = index"
          @blur="hovered = null"
          @click="activate(entry, $event)"
          @auxclick="onAuxClick(entry, $event)"
        >
          <span class="newtab__dock-label">{{ entry.label }}</span>

          <span
            v-if="entry.wide"
            class="newtab__dock-tile newtab__dock-tile--focus"
            :style="tileStyle(entry)"
          >
            <span class="newtab__focus-ring" aria-hidden="true"></span>
            <span class="newtab__focus-time">{{ focusRemaining }}</span>
            <span class="newtab__focus-state">
              {{ focusRunning ? copy.newtab.focusPause : copy.newtab.focusStart }}
            </span>
          </span>

          <span
            v-else
            class="newtab__dock-tile"
            :class="`newtab__dock-tile--${entry.kind}`"
            :style="tileStyle(entry)"
          >
            <svg
              v-if="entry.kind === 'launchpad'"
              class="newtab__dock-glyph"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="5.4" height="5.4" rx="1.4" />
              <rect x="9.6" y="3" width="5.4" height="5.4" rx="1.4" />
              <rect x="16.2" y="3" width="5.4" height="5.4" rx="1.4" />
              <rect x="3" y="9.6" width="5.4" height="5.4" rx="1.4" />
              <rect x="9.6" y="9.6" width="5.4" height="5.4" rx="1.4" />
              <rect x="16.2" y="9.6" width="5.4" height="5.4" rx="1.4" />
              <rect x="3" y="16.2" width="5.4" height="5.4" rx="1.4" />
              <rect x="9.6" y="16.2" width="5.4" height="5.4" rx="1.4" />
              <rect x="16.2" y="16.2" width="5.4" height="5.4" rx="1.4" />
            </svg>
            <svg
              v-else-if="entry.kind === 'market'"
              class="newtab__dock-glyph"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M5 8h14l-1.2 12H6.2z" />
              <path d="M9 8V6.4a3 3 0 0 1 6 0V8" />
            </svg>
            <svg
              v-else-if="entry.kind === 'options'"
              class="newtab__dock-glyph"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3.2" />
              <path
                d="M12 3.4v2.2M12 18.4v2.2M4.6 12H2.4M21.6 12h-2.2M6.8 6.8 5.2 5.2M18.8 18.8l-1.6-1.6M17.2 6.8l1.6-1.6M5.2 18.8l1.6-1.6"
              />
            </svg>
            <span v-else class="newtab__dock-letter">{{ entry.glyph }}</span>
          </span>

          <span v-if="entry.kind === 'bookmark'" class="newtab__dock-dot"></span>
        </button>
      </template>
    </div>

    <p v-if="!loading && items.length === 0" class="newtab__dock-hint">
      {{ copy.newtab.emptyHint }}
    </p>
  </footer>
</template>
