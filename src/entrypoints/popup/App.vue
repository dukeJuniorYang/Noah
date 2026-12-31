<script setup lang="ts">
import { computed, onMounted } from 'vue'

import ThemeSegmented from '@/components/ThemeSegmented.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import UndoBar from '@/components/UndoBar.vue'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import { buildGreeting } from '@/core/greeting'
import type { ThemeMode } from '@/core/settings'
import { copy } from '@/utils/copy'

const { settings, statusText, canUndo, load, patch, undo } = useSettings()

useThemeMode(settings)

const greeting = computed(() =>
  settings.value.greetingEnabled
    ? buildGreeting(settings.value.greetingName, {
        empty: copy.greeting.empty,
        withName: copy.greeting.withName,
      })
    : copy.greeting.disabled,
)

/** 应用图标：macOS 弹窗顶部 32px 徽标，直接用打包后的扩展图标。 */
const appIcon = browser.runtime.getURL('/icon-128.png')

const enabledModel = computed({
  get: () => settings.value.enabled,
  set: (value: boolean) => void patch({ enabled: value }),
})

const themeModel = computed({
  get: () => settings.value.theme,
  set: (value: ThemeMode) => void patch({ theme: value }),
})

function openOptions(): void {
  void browser.runtime.openOptionsPage()
}

/** 插件市场是独立整页（market.html），从 popup 直接开新标签，少一次「先进设置」的绕路。 */
function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

onMounted(async () => {
  await load()
  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})
</script>

<template>
  <main class="popup">
    <!-- MacDock 壁纸：整页铺一张山湖底片，界面元素是浮在上面的玻璃 -->
    <div class="md-wall" aria-hidden="true">
      <span class="md-wall__sky" />
      <span class="md-wall__glow" />
      <span class="md-wall__peaks md-wall__peaks--far" />
      <span class="md-wall__peaks md-wall__peaks--near" />
      <span class="md-wall__reflection" />
      <span class="md-wall__lake" />
      <span class="md-wall__grain" />
    </div>
    <!-- 头部：居中徽标 + 品牌 + 问候 + 次级入口，对应 macOS/Edge 个人资料面板的「头像卡」版式 -->
    <header class="popup__hero md-glass md-rise">
      <img class="popup__app-icon" :src="appIcon" alt="" width="64" height="64" />
      <h1 class="popup__brand">{{ copy.appName }}</h1>
      <p id="greeting" class="popup__greeting">{{ greeting }}</p>
      <div class="popup__links">
        <button class="popup__link" type="button" @click="openOptions">
          {{ copy.popup.more }}
        </button>
        <span class="popup__links-dot" aria-hidden="true">·</span>
        <button class="popup__market" type="button" @click="openMarket">
          {{ copy.market.name }}
        </button>
      </div>
    </header>

    <!-- 设置分组：图标 + 标签 + 右侧控件，行间 hairline 分隔 -->
    <section class="popup__card md-glass md-rise">
      <div class="popup__row">
        <svg class="popup__row-icon" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M9 2.6v4.9" />
          <path d="M13.5 4.9a5.5 5.5 0 1 1-9 0" />
        </svg>
        <span class="popup__label">{{ copy.popup.toggle }}</span>
        <ToggleSwitch id="enabled" v-model="enabledModel" />
      </div>
      <div class="popup__row">
        <svg class="popup__row-icon" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="6" />
          <path class="popup__row-icon-fill" d="M9 3a6 6 0 0 1 0 12Z" />
        </svg>
        <span class="popup__label">{{ copy.popup.theme }}</span>
        <ThemeSegmented id="theme" v-model="themeModel" />
      </div>
    </section>

    <footer class="popup__footer md-glass md-glass--thin">
      <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
    </footer>
  </main>
</template>
