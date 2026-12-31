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
import type { PluginView } from '@/core/plugins'
import { request } from '@/runtime/messaging'

const { settings, statusText, canUndo, load, patch, undo } = useSettings()

useThemeMode(settings)

const version = ref('')
const nameDraft = ref('')
/** 「关于」里的已安装计数：与市场页同源（`plugins/get` 的视图里非 available 的条数）。 */
const installedPlugins = ref(0)
const installedLabel = computed(() =>
  copy.options.installedCount.replace('{count}', String(installedPlugins.value)),
)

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

/** 「已安装插件 N 个」直接落到市场的已安装筛选，比让用户进去再点一次省一步。 */
function openInstalled(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html?installed=1') })
}

/** 插件计数只看安装记录，读失败就当 0（设置页不该因为有插件而打不开）。 */
async function countInstalledPlugins(): Promise<number> {
  const response = await request<{ plugins: PluginView[] }>({ type: 'plugins/get' })

  if (!response.ok) {
    return 0
  }

  return response.data.plugins.filter((plugin) => plugin.state !== 'available').length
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
  installedPlugins.value = await countInstalledPlugins()
  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})
</script>

<template>
  <main class="options">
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
    <header class="options__hero md-glass md-rise">
      <img class="options__app-icon" :src="appIcon" alt="" width="48" height="48" />
      <div class="options__heading">
        <h1 class="options__title">{{ copy.options.title }}</h1>
        <p class="options__subtitle">{{ subtitle }}</p>
      </div>
      <button class="options__button" type="button" @click="openMarket">
        {{ copy.market.name }}
      </button>
    </header>

    <section class="options__card md-glass md-rise">
      <h2 class="options__section">{{ copy.options.general }}</h2>
      <p class="options__section-hint">{{ copy.options.generalHint }}</p>

      <SettingRow :title="copy.options.toggle" :hint="copy.options.toggleHint">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M9 2.6v4.9" />
            <path d="M13.5 4.9a5.5 5.5 0 1 1-9 0" />
          </svg>
        </template>
        <ToggleSwitch id="enabled" v-model="enabledModel" />
      </SettingRow>

      <SettingRow :title="copy.options.theme" :hint="copy.options.themeHint">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6" />
            <path class="options__row-icon-fill" d="M9 3a6 6 0 0 1 0 12Z" />
          </svg>
        </template>
        <ThemeSegmented id="theme" v-model="themeModel" />
      </SettingRow>
    </section>

    <section class="options__card md-glass md-rise">
      <h2 class="options__section">{{ copy.options.personal }}</h2>
      <p class="options__section-hint">{{ copy.options.personalHint }}</p>

      <SettingRow :title="copy.options.greetingToggle" :hint="copy.options.greetingHint">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 4.4h12v7.8H8.6L5.4 15v-2.8H3Z" />
          </svg>
        </template>
        <ToggleSwitch id="greeting-enabled" v-model="greetingEnabledModel" />
      </SettingRow>

      <SettingRow :title="copy.options.greetingName" :hint="copy.options.greetingNameHint">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="6.3" r="2.6" />
            <path d="M4 15c0-2.7 2.2-4.3 5-4.3s5 1.6 5 4.3" />
          </svg>
        </template>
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

    <section class="options__card md-glass md-rise">
      <h2 class="options__section">{{ copy.options.feedback }}</h2>
      <p class="options__section-hint">{{ copy.options.feedbackHint }}</p>

      <SettingRow :title="copy.options.undoWindow" :hint="copy.options.undoWindowHint">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6" />
            <path d="M9 5.6V9l2.4 1.6" />
          </svg>
        </template>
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

    <section class="options__card md-glass md-rise">
      <h2 class="options__section">{{ copy.options.about }}</h2>
      <p class="options__section-hint">{{ copy.options.aboutHint }}</p>

      <SettingRow :title="copy.market.name" :hint="copy.market.openInTab">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 7.2h12v7H3Z" />
            <path d="M3 7.2 4.7 3.8h8.6L15 7.2" />
            <path d="M7.2 14.2v-3.4h3.6v3.4" />
          </svg>
        </template>
        <button id="open-market" class="options__button" type="button" @click="openMarket">
          {{ copy.market.openInTab }}
        </button>
      </SettingRow>

      <SettingRow :title="copy.market.badgeInstalled" :hint="copy.market.filterInstalled">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M9 2.6 15.4 6v6L9 15.4 2.6 12V6Z" />
            <path d="m6.7 9.1 1.6 1.6 3-3" />
          </svg>
        </template>
        <button id="installed-count" class="options__button" type="button" @click="openInstalled">
          {{ installedLabel }}
        </button>
      </SettingRow>

      <SettingRow :title="copy.options.version">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6" />
            <path d="M9 8.2v4" />
            <circle cx="9" cy="5.9" r="0.6" />
          </svg>
        </template>
        <code class="options__code" id="version">{{ version }}</code>
      </SettingRow>

      <SettingRow :title="copy.options.permissions" :hint="copy.options.permissionsValue">
        <template #icon>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <rect x="3.8" y="8" width="10.4" height="6.6" rx="1.6" />
            <path d="M6.4 8V6.5a2.6 2.6 0 0 1 5.2 0V8" />
          </svg>
        </template>
      </SettingRow>
    </section>

    <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
  </main>
</template>
