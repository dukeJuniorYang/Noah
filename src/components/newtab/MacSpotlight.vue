<script setup lang="ts">
/**
 * 聚焦（对齐 MacDock Spotlight）：居中药丸输入 + 动作 / 书签两组结果。
 *
 * 键盘口径：↑↓ 移动高亮、Enter 执行、Esc 关闭；输入即筛选，无匹配只给提示不跳搜索页。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { filterActions, filterDockItems, type ActionItem, type DockItem } from '@/core/newtab'
import { copy } from '@/utils/copy'

const props = defineProps<{
  items: readonly DockItem[]
  actions: readonly ActionItem[]
}>()

const emit = defineEmits<{
  close: []
  runAction: [action: ActionItem]
  open: [item: DockItem, newTab: boolean]
}>()

const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)

const matchedActions = computed(() => filterActions(props.actions, query.value))
const matchedItems = computed(() => filterDockItems(props.items, query.value))

/** 结果是一条扁平表：先动作后书签，键盘上下键跨组移动。 */
const results = computed(() => [
  ...matchedActions.value.map((action) => ({ type: 'action' as const, action })),
  ...matchedItems.value.map((item) => ({ type: 'bookmark' as const, item })),
])

const showEmpty = computed(() => query.value.trim().length > 0 && results.value.length === 0)

watch(query, () => {
  active.value = 0
})

function move(step: number): void {
  const total = results.value.length

  if (total === 0) return

  active.value = (active.value + step + total) % total
}

function run(index: number): void {
  const entry = results.value[index]

  if (!entry) return

  if (entry.type === 'action') emit('runAction', entry.action)
  else emit('open', entry.item, false)
}

onMounted(async () => {
  await nextTick()
  input.value?.focus()
})
</script>

<template>
  <div class="newtab__spotlight" @click.self="emit('close')">
    <div class="newtab__spotlight-panel" role="dialog" :aria-label="copy.newtab.spotlight">
      <div class="newtab__spotlight-field">
        <svg class="newtab__spotlight-icon" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="8" cy="8" r="4.6" />
          <path d="M11.4 11.4 15 15" />
        </svg>
        <input
          id="newtab-search"
          ref="input"
          v-model="query"
          class="newtab__spotlight-input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="copy.newtab.searchPlaceholder"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="run(active)"
          @keydown.esc.prevent="emit('close')"
        />
        <kbd class="newtab__spotlight-kbd" aria-hidden="true">esc</kbd>
      </div>

      <ul v-if="results.length" class="newtab__spotlight-results">
        <li
          v-for="(entry, index) in results"
          :key="entry.type === 'action' ? `action-${entry.action.id}` : `item-${entry.item.id}`"
          class="newtab__spotlight-row"
          :class="{ 'newtab__spotlight-row--active': index === active }"
          @mouseenter="active = index"
          @click="run(index)"
        >
          <span
            v-if="entry.type === 'action'"
            class="newtab__spotlight-badge newtab__spotlight-badge--action"
          >
            ›
          </span>
          <span v-else class="newtab__spotlight-badge">
            {{ entry.item.host.slice(0, 1).toUpperCase() || '·' }}
          </span>

          <span class="newtab__spotlight-text">
            <span class="newtab__spotlight-name">
              {{ entry.type === 'action' ? entry.action.label : entry.item.title }}
            </span>
            <span class="newtab__spotlight-sub">
              {{ entry.type === 'action' ? entry.action.hint : entry.item.host }}
            </span>
          </span>
        </li>
      </ul>

      <p v-else-if="showEmpty" class="newtab__hint">{{ copy.newtab.noMatch }}</p>
      <p v-else-if="items.length === 0" class="newtab__hint">{{ copy.newtab.emptyHint }}</p>
    </div>
  </div>
</template>
