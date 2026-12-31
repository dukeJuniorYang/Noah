<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { useDock } from '@/composables/useDock'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import { dockScales, formatClock, tileHue, tileInitial, type DockItem } from '@/core/newtab'
import { copy } from '@/utils/copy'

const { settings, load } = useSettings()

// 新标签页不提供设置控件，但整页配色必须跟随用户的主题选择（与市场页同口径）。
useThemeMode(settings)

const query = ref('')
const hovered = ref<number | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)

const { items, matched, loading, open } = useDock(query)

/** 应用图标：菜单栏左侧 18px 品牌标，与 popup / market 一致用打包后的扩展图标。 */
const appIcon = browser.runtime.getURL('/icon-128.png')

/** 顶栏时钟：与 macOS 菜单栏同口径（日期 + 24 小时制时间），每秒刷新保证不滞后。 */
const now = ref(new Date())
const uiLocale = browser.i18n.getUILanguage()
const clock = computed(() => formatClock(now.value, uiLocale))

let clockTimer: ReturnType<typeof setInterval> | undefined

/** 整排 Dock 的缩放：只有悬停项附近几格放大，远处保持原尺寸。 */
const scales = computed(() => dockScales(matched.value.length, hovered.value))

const showNoMatch = computed(() => query.value.trim().length > 0 && matched.value.length === 0)
const showEmptyHint = computed(
  () => !loading.value && items.value.length === 0 && !showNoMatch.value,
)

function itemStyle(index: number): Record<string, string> {
  return { '--newtab-item-scale': String(scales.value[index] ?? 1) }
}

/** Dock 图标底色是内容色（按主机名推导色相），不是主题色；明暗两套主题下都保持可辨识。 */
function tileStyle(item: DockItem): Record<string, string> {
  const hue = tileHue(item.host || item.title)

  return {
    '--newtab-tile-from': `hsl(${hue} 52% 55%)`,
    '--newtab-tile-to': `hsl(${(hue + 20) % 360} 48% 36%)`,
  }
}

function focusSearch(): void {
  searchInput.value?.focus()
  searchInput.value?.select()
}

function openOptions(): void {
  void browser.runtime.openOptionsPage()
}

function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

/** 回车的语义：打开当前匹配的第一项；没有匹配时什么都不做，只在下方提示。 */
function submit(): void {
  const first = matched.value[0]

  if (first) open(first)
}

/** 普通点击在当前标签打开；⌘/Ctrl/Shift 点击按浏览器习惯开新标签。 */
function onClick(event: MouseEvent, item: DockItem): void {
  open(item, event.metaKey || event.ctrlKey || event.shiftKey)
}

function onAuxClick(event: MouseEvent, item: DockItem): void {
  if (event.button === 1) open(item, true)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    query.value = ''
    hovered.value = null

    return
  }

  // 「/」快速聚焦（与 GitHub、聚焦搜索同类习惯）；已经在输入框里时不拦截
  if (event.key === '/' && document.activeElement !== searchInput.value) {
    event.preventDefault()
    focusSearch()
  }
}

watch(query, () => {
  hovered.value = null
})

onMounted(async () => {
  await load()

  clockTimer = setInterval(() => {
    now.value = new Date()
  }, 1000)

  window.addEventListener('keydown', onKeydown)

  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})

onUnmounted(() => {
  if (clockTimer !== undefined) clearInterval(clockTimer)

  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <main class="newtab">
    <!-- 顶部菜单栏：左侧品牌与入口，右侧日期时间；液态玻璃底 -->
    <header class="newtab__menubar">
      <img class="newtab__brand-icon" :src="appIcon" alt="" width="18" height="18" />
      <span class="newtab__brand">{{ copy.appName }}</span>
      <button class="newtab__menu-item" type="button" @click="openMarket">
        {{ copy.market.name }}
      </button>
      <button class="newtab__menu-item" type="button" @click="openOptions">
        {{ copy.newtab.settings }}
      </button>
      <span class="newtab__menubar-spacer" aria-hidden="true"></span>
      <div class="newtab__clock">
        <span class="newtab__clock-date">{{ clock.date }}</span>
        <span class="newtab__clock-time">{{ clock.time }}</span>
      </div>
    </header>

    <!-- 中部：灵动岛式聚焦搜索，输入即筛 Dock，回车打开首个匹配 -->
    <section class="newtab__stage">
      <div class="newtab__spotlight">
        <svg class="newtab__search-icon" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="8" cy="8" r="4.6" />
          <path d="M11.4 11.4 15 15" />
        </svg>
        <input
          id="newtab-search"
          ref="searchInput"
          v-model="query"
          class="newtab__search-input"
          type="search"
          autocomplete="off"
          spellcheck="false"
          :placeholder="copy.newtab.searchPlaceholder"
          @keydown.enter.prevent="submit"
        />
        <kbd class="newtab__shortcut" aria-hidden="true">/</kbd>
      </div>
      <p v-if="showNoMatch" class="newtab__hint">{{ copy.newtab.noMatch }}</p>
      <p v-else-if="showEmptyHint" class="newtab__hint">{{ copy.newtab.emptyHint }}</p>
    </section>

    <!-- 底部 Dock：书签即图标，悬停鱼眼放大，⌘/Ctrl 点击开新标签 -->
    <footer class="newtab__dock-area">
      <p v-if="showEmptyHint" class="newtab__empty-title">{{ copy.newtab.empty }}</p>
      <div v-else-if="matched.length" class="newtab__dock" @mouseleave="hovered = null">
        <button
          v-for="(item, index) in matched"
          :key="item.id"
          class="newtab__dock-item"
          type="button"
          :style="itemStyle(index)"
          :title="item.host"
          @mouseenter="hovered = index"
          @focus="hovered = index"
          @blur="hovered = null"
          @click="onClick($event, item)"
          @auxclick="onAuxClick($event, item)"
        >
          <span class="newtab__dock-label">{{ item.title }}</span>
          <span class="newtab__dock-tile" :style="tileStyle(item)">{{ tileInitial(item) }}</span>
        </button>
      </div>
    </footer>
  </main>
</template>
