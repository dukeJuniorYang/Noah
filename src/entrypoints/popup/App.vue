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

onMounted(async () => {
  await load()
  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})
</script>

<template>
  <main class="popup">
    <header class="popup__hero">
      <img class="popup__app-icon" :src="appIcon" alt="" width="32" height="32" />
      <div class="popup__hero-text">
        <h1 class="popup__brand">{{ copy.appName }}</h1>
        <p id="greeting" class="popup__greeting">{{ greeting }}</p>
      </div>
    </header>

    <section class="popup__card">
      <div class="popup__row">
        <span class="popup__label">{{ copy.popup.toggle }}</span>
        <ToggleSwitch id="enabled" v-model="enabledModel" />
      </div>
      <div class="popup__row">
        <span class="popup__label">{{ copy.popup.theme }}</span>
        <ThemeSegmented id="theme" v-model="themeModel" />
      </div>
    </section>

    <footer class="popup__footer">
      <button class="popup__link" type="button" @click="openOptions">
        {{ copy.popup.more }}
      </button>
      <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
    </footer>
  </main>
</template>
