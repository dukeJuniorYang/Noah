<script setup lang="ts">
/**
 * 启动台（对齐 MacDock Launchpad）：整块液态玻璃面板 + 图标网格。
 *
 * 面板口径取自 MacDock `launchpad*` 默认值：1080×684 DIP 上限、玻璃 0.22、模糊 15、圆角 14；
 * 图标沿用程序坞的 48 DIP 基准与主机名色相，保证同一站点在两处长得一样。
 */
import { computed } from 'vue'

import { tileHue, tileInitial, type ActionItem, type DockItem } from '@/core/newtab'
import { copy } from '@/utils/copy'

const props = defineProps<{
  items: readonly DockItem[]
  actions: readonly ActionItem[]
}>()

const emit = defineEmits<{
  close: []
  open: [item: DockItem, newTab: boolean]
  runAction: [action: ActionItem]
}>()

interface Tile {
  readonly key: string
  readonly label: string
  readonly glyph: string
  readonly tint: string
  readonly item?: DockItem
  readonly action?: ActionItem
}

const tiles = computed<Tile[]>(() => [
  ...props.items.map((item) => ({
    key: `bookmark-${item.id}`,
    label: item.title,
    glyph: tileInitial(item),
    tint: `hsl(${tileHue(item.host || item.title)} 54% 56%)`,
    item,
  })),
  ...props.actions.map((action) => ({
    key: `action-${action.id}`,
    label: action.label,
    glyph: action.label.slice(0, 1),
    tint: 'rgba(255, 255, 255, 0.16)',
    action,
  })),
])

function activate(tile: Tile, event: MouseEvent): void {
  if (tile.item) emit('open', tile.item, event.metaKey || event.ctrlKey || event.shiftKey)
  else if (tile.action) emit('runAction', tile.action)
}
</script>

<template>
  <div class="newtab__launchpad" @click.self="emit('close')">
    <div class="newtab__launchpad-panel" role="dialog" :aria-label="copy.newtab.launchpad">
      <header class="newtab__launchpad-head">
        <span class="newtab__launchpad-title">{{ copy.newtab.launchpad }}</span>
        <button class="newtab__launchpad-close" type="button" @click="emit('close')">
          {{ copy.newtab.close }}
        </button>
      </header>

      <ul v-if="tiles.length" class="newtab__launchpad-grid">
        <li v-for="tile in tiles" :key="tile.key" class="newtab__launchpad-cell">
          <button class="newtab__launchpad-tile" type="button" @click="activate(tile, $event)">
            <span class="newtab__launchpad-icon" :style="{ '--newtab-tile-tint': tile.tint }">
              {{ tile.glyph }}
            </span>
            <span class="newtab__launchpad-label">{{ tile.label }}</span>
          </button>
        </li>
      </ul>

      <p v-else class="newtab__hint">{{ copy.newtab.emptyHint }}</p>
    </div>
  </div>
</template>
