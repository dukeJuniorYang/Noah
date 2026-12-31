<script setup lang="ts">
/**
 * 顶部菜单栏（对齐 MacDock 顶部 Finder 栏）：左侧品牌与菜单，右侧状态图标与日期时间。
 *
 * 高度 28 DIP、玻璃浓度 0.16、模糊 24 DIP（MacDock `menuBar*` 默认值），描边默认 0。
 * 只做展示与向外抛事件，不持有任何状态。
 */
import type { ClockParts } from '@/core/newtab'
import { copy } from '@/utils/copy'

defineProps<{
  clock: ClockParts
  /** 专注剩余时间（mm:ss）；有值时菜单栏中间出现 MacDock 的灵动胶囊 */
  focus?: string
  focusRunning?: boolean
}>()

const emit = defineEmits<{
  spotlight: []
  launchpad: []
}>()

function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

function openOptions(): void {
  void browser.runtime.openOptionsPage()
}
</script>

<template>
  <header class="newtab__menubar">
    <span class="newtab__brand-logo" aria-hidden="true">N</span>
    <span class="newtab__brand">{{ copy.appName }}</span>

    <nav class="newtab__menus">
      <button class="newtab__menu-item" type="button" @click="emit('spotlight')">
        {{ copy.newtab.spotlight }}
      </button>
      <button class="newtab__menu-item" type="button" @click="emit('launchpad')">
        {{ copy.newtab.launchpad }}
      </button>
      <button class="newtab__menu-item" type="button" @click="openMarket">
        {{ copy.market.name }}
      </button>
      <button class="newtab__menu-item" type="button" @click="openOptions">
        {{ copy.newtab.settings }}
      </button>
    </nav>

    <span class="newtab__menubar-spacer" aria-hidden="true"></span>

    <button
      v-if="focus"
      class="newtab__island"
      :class="{ 'newtab__island--running': focusRunning }"
      type="button"
      :title="copy.newtab.focusTimer"
      @click="emit('spotlight')"
    >
      <span class="newtab__island-dot" aria-hidden="true"></span>
      <span class="newtab__island-label">{{ copy.newtab.focusTimer }} · {{ focus }}</span>
    </button>
    <button
      class="newtab__status-button"
      type="button"
      :title="copy.newtab.spotlight"
      @click="emit('spotlight')"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.4" />
        <path d="M10.3 10.3 14 14" />
      </svg>
    </button>

    <span class="newtab__status" aria-hidden="true">
      <svg class="newtab__status-icon" viewBox="0 0 16 16">
        <path d="M1.6 5.4a9.4 9.4 0 0 1 12.8 0" />
        <path d="M4.2 8a6 6 0 0 1 7.6 0" />
        <path d="M6.6 10.5a2.9 2.9 0 0 1 2.8 0" />
        <circle cx="8" cy="12.9" r="0.9" class="newtab__status-fill" />
      </svg>
      <svg class="newtab__status-icon" viewBox="0 0 16 16">
        <path d="M8.6 2.4 4.4 8.6h3l-0.9 4.9 4.3-6.2h-3z" class="newtab__status-fill" />
      </svg>
      <span class="newtab__battery">
        <span class="newtab__battery-shell"><span class="newtab__battery-fill"></span></span>
        <span class="newtab__battery-tip"></span>
      </span>
    </span>

    <div class="newtab__clock">
      <span class="newtab__clock-date">{{ clock.date }}</span>
      <span class="newtab__clock-time">{{ clock.time }}</span>
    </div>
  </header>
</template>
