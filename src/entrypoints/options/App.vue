<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import SettingRow from '@/components/SettingRow.vue'
import ThemeSegmented from '@/components/ThemeSegmented.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import UndoBar from '@/components/UndoBar.vue'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import {
  GREETING_NAME_MAX_LENGTH,
  UNDO_SECONDS,
  type ThemeMode,
  type UndoSeconds,
} from '@/core/settings'
import { copy } from '@/utils/copy'

const { settings, statusText, canUndo, load, patch, undo } = useSettings()

useThemeMode(settings)

const version = ref('')
const nameDraft = ref('')

/** 应用图标：macOS 设置页标题左侧 48px 徽标，直接用打包后的扩展图标。 */
const appIcon = browser.runtime.getURL('/icon-128.png')

const subtitle = computed(() =>
  copy.options.subtitle.replace('{seconds}', String(settings.value.undoSeconds)),
)

const enabledModel = computed({
  get: () => settings.value.enabled,
  set: (value: boolean) => void patch({ enabled: value }),
})

const themeModel = computed({
  get: () => settings.value.theme,
  set: (value: ThemeMode) => void patch({ theme: value }),
})

const greetingEnabledModel = computed({
  get: () => settings.value.greetingEnabled,
  set: (value: boolean) => void patch({ greetingEnabled: value }),
})

/** 称呼走草稿：失焦或回车才落库，避免逐字触发写盘。 */
function commitName(): void {
  void patch({ greetingName: nameDraft.value })
}

function selectUndoSeconds(seconds: UndoSeconds): void {
  void patch({ undoSeconds: seconds })
}

function formatSeconds(seconds: number): string {
  return copy.options.seconds.replace('{seconds}', String(seconds))
}

/** 插件市场是独立的整页入口（market.html），从设置页开新标签打开，避免挤进 1040 宽的单页。 */
function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

watch(
  () => settings.value.greetingName,
  (value) => {
    nameDraft.value = value
  },
)

onMounted(async () => {
  await load()

  nameDraft.value = settings.value.greetingName
  version.value = browser.runtime.getManifest().version
  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})
</script>

<template>
  <main class="options">
    <header class="options__header">
      <img class="options__app-icon" :src="appIcon" alt="" width="48" height="48" />
      <div class="options__heading">
        <h1 class="options__title">{{ copy.options.title }}</h1>
        <p class="options__subtitle">{{ subtitle }}</p>
      </div>
    </header>

    <section class="options__card">
      <h2 class="options__section">{{ copy.options.general }}</h2>
      <p class="options__section-hint">{{ copy.options.generalHint }}</p>

      <SettingRow :title="copy.options.toggle" :hint="copy.options.toggleHint">
        <ToggleSwitch id="enabled" v-model="enabledModel" />
      </SettingRow>

      <SettingRow :title="copy.options.theme" :hint="copy.options.themeHint">
        <ThemeSegmented id="theme" v-model="themeModel" />
      </SettingRow>
    </section>

    <section class="options__card">
      <h2 class="options__section">{{ copy.options.personal }}</h2>
      <p class="options__section-hint">{{ copy.options.personalHint }}</p>

      <SettingRow :title="copy.options.greetingToggle" :hint="copy.options.greetingHint">
        <ToggleSwitch id="greeting-enabled" v-model="greetingEnabledModel" />
      </SettingRow>

      <SettingRow :title="copy.options.greetingName" :hint="copy.options.greetingNameHint">
        <input
          id="greeting-name"
          v-model="nameDraft"
          class="options__input"
          type="text"
          :maxlength="GREETING_NAME_MAX_LENGTH"
          autocomplete="off"
          @change="commitName"
        />
      </SettingRow>
    </section>

    <section class="options__card">
      <h2 class="options__section">{{ copy.options.feedback }}</h2>
      <p class="options__section-hint">{{ copy.options.feedbackHint }}</p>

      <SettingRow :title="copy.options.undoWindow" :hint="copy.options.undoWindowHint">
        <div id="undo-seconds" class="options__radios">
          <label v-for="seconds in UNDO_SECONDS" :key="seconds" class="options__radio">
            <input
              type="radio"
              name="undoSeconds"
              :value="seconds"
              :checked="settings.undoSeconds === seconds"
              @change="selectUndoSeconds(seconds)"
            />
            <span>{{ formatSeconds(seconds) }}</span>
          </label>
        </div>
      </SettingRow>
    </section>

    <section class="options__card">
      <h2 class="options__section">{{ copy.options.about }}</h2>
      <p class="options__section-hint">{{ copy.options.aboutHint }}</p>

      <SettingRow :title="copy.market.name" :hint="copy.market.openInTab">
        <button id="open-market" class="options__button" type="button" @click="openMarket">
          {{ copy.market.openInTab }}
        </button>
      </SettingRow>

      <SettingRow :title="copy.options.version">
        <code class="options__code" id="version">{{ version }}</code>
      </SettingRow>

      <SettingRow :title="copy.options.permissions" :hint="copy.options.permissionsValue" />
    </section>

    <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
  </main>
</template>
