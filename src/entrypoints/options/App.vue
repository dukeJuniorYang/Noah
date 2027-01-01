<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import PluginSettings from '@/components/PluginSettings.vue'
import SettingRow from '@/components/SettingRow.vue'
import SettingsIconChip from '@/components/SettingsIconChip.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import ThemeSegmented from '@/components/ThemeSegmented.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import UndoBar from '@/components/UndoBar.vue'
import { usePlugins } from '@/composables/usePlugins'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import type { PluginSettingValue } from '@/core/plugin-settings'
import type { PluginView } from '@/core/plugins'
import {
  buildSettingsNav,
  firstTargetOf,
  flattenSettingsNav,
  resolveSettingsHash,
  resolveVisibleTarget,
  sectionTitleOf,
  settingsHashOf,
  settingsSectionTone,
  type SettingsNavTarget,
  type SettingsSectionId,
  type SettingsSectionSource,
} from '@/core/settings-nav'
import {
  GREETING_NAME_MAX_LENGTH,
  UNDO_SECONDS,
  type ThemeMode,
  type UndoSeconds,
} from '@/core/settings'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

/**
 * 设置中心（M6-0）：左导航 + 右面板，替掉原来「单列四张卡」的布局。
 *
 * 三条口径写死在这里，别处不再重复判断：
 * 1. **左栏 = 项目分区 + 已启用插件**。停用与未安装的插件不进左栏，它们归市场管；
 *    插件从「启用」变「停用」时它的导航项会消失，所以选中项必须每次都对可见项复核。
 * 2. **选中即 hash**。`#section=<id>` / `#plugin=<id>` 是唯一的持久化状态，
 *    刷新、分享、从别处深链进来都靠它；界面不另存一份「当前页」。
 * 3. **配置仍走母版**。插件面板只是把 `PluginSettings.vue` 放进卡片里，
 *    改值、锁定、计数、恢复默认全部沿用 M5-13/14 的同一份实现，这里不重写控件。
 */

const { settings, statusText, canUndo, load, patch, undo } = useSettings()

useThemeMode(settings)

const {
  views,
  apply,
  load: loadPlugins,
  setSetting,
  resetSettings,
  customizedCountOf,
} = usePlugins()

const locale = prefersChinese() ? 'zh' : 'en'

/**
 * 分区标题来自 `copy`（当前语言），两种语言字段填同一份文本：
 * 左栏搜索匹配的是**屏幕上看到的字**，用户不会用另一种语言去搜当前界面。
 */
function sectionSource(id: SettingsSectionId, title: string): SettingsSectionSource {
  return { id, title: { zh: title, en: title } }
}

const sections = computed<SettingsSectionSource[]>(() => [
  sectionSource('general', copy.options.general),
  sectionSource('personal', copy.options.personal),
  sectionSource('undo', copy.options.feedback),
  sectionSource('about', copy.options.about),
])

const navQuery = ref('')
const current = ref<SettingsNavTarget>({ kind: 'section', section: 'general' })

const nav = computed(() =>
  buildSettingsNav({
    sections: sections.value,
    plugins: views.value,
    locale,
    query: navQuery.value,
  }),
)

const entries = computed(() => flattenSettingsNav(nav.value))

const currentSection = computed<SettingsSectionId | null>(() =>
  current.value.kind === 'section' ? current.value.section : null,
)

const currentPlugin = computed<PluginView | null>(() => {
  if (current.value.kind !== 'plugin') {
    return null
  }

  const pluginId = current.value.pluginId

  return views.value.find((view) => view.id === pluginId) ?? null
})

const currentTitle = computed(() => {
  if (current.value.kind === 'plugin') {
    return currentPlugin.value?.name ?? ''
  }

  return sectionTitleOf(sections.value, current.value.section, locale)
})

/** 面板顶部的小标签：沿用原有的分区说明文案（原来在卡片标题下，现在挪到卡片上方）。 */
function panelHintOf(section: SettingsSectionId | null): string {
  switch (section) {
    case 'personal':
      return copy.options.personalHint
    case 'undo':
      return copy.options.feedbackHint
    case 'about':
      return copy.options.aboutHint
    default:
      return copy.options.generalHint
  }
}

/** 停用后的去向说明：插件从「已启用」掉下来，左栏项消失，必须告诉用户它去哪了。 */
const disabledNotice = ref('')

const version = ref('')
const nameDraft = ref('')
const installedPlugins = ref(0)

const installedLabel = computed(() =>
  copy.options.installedCount.replace('{count}', String(installedPlugins.value)),
)

const pluginSettings = ref<{ configurable: number; customized: number; targets: string[] }>({
  configurable: 0,
  customized: 0,
  targets: [],
})

const pluginSettingsHint = computed(() =>
  copy.options.pluginSettingsHint
    .replace('{settings}', String(pluginSettings.value.configurable))
    .replace('{customized}', String(pluginSettings.value.customized)),
)

const pluginSettingsTarget = computed(() =>
  pluginSettings.value.targets.length === 1 ? pluginSettings.value.targets[0] : null,
)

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

/** 当前插件已自定义条数：唯一判据来自 core（与市场详情、左栏小字同源）。 */
const customizedOfCurrent = computed(() =>
  currentPlugin.value ? customizedCountOf(currentPlugin.value) : 0,
)

const customizedLabel = computed(() =>
  copy.options.navCustomized.replace('{count}', String(customizedOfCurrent.value)),
)

function commitName(): void {
  void patch({ greetingName: nameDraft.value })
}

function selectUndoSeconds(seconds: UndoSeconds): void {
  void patch({ undoSeconds: seconds })
}

function formatSeconds(seconds: number): string {
  return copy.options.seconds.replace('{seconds}', String(seconds))
}

/**
 * 选一项：先对可见项复核，再落到 hash。
 *
 * 复核是必需的——点「恢复默认」不改选中项，但停用插件之后它的项已经不在了，
 * 此时不能把界面临时挂在一个不存在的目标上。
 *
 * `source` 只影响「停用后去向说明」这条提示：用户自己换了导航项才清掉它，
 * 由 watch 兜底的被动回落要保留，否则刚写进去就被清空了。
 */
function select(target: SettingsNavTarget, source: 'user' | 'sync' = 'user'): void {
  const visible = resolveVisibleTarget(entries.value, target)
  const next = visible ?? firstTargetOf(entries.value)

  if (!next) {
    return
  }

  current.value = next
  writeHash()

  if (source === 'user') {
    disabledNotice.value = ''
  }
}

/** `replaceState` 而不是改 `location.hash`：后者会触发一次 `hashchange`，形成回环。 */
function writeHash(): void {
  const hash = settingsHashOf(current.value)

  if (window.location.hash !== hash) {
    window.history.replaceState(null, '', hash)
  }
}

function readHash(): void {
  const parsed = resolveSettingsHash(window.location.hash)
  const visible = parsed ? resolveVisibleTarget(entries.value, parsed) : null
  const next = visible ?? firstTargetOf(entries.value)

  if (next) {
    current.value = next
  }
}

/** 关闭设置页：由扩展打开的标签页可以关掉自己，失败时保持页面不动。 */
function closePage(): void {
  window.close()
}

function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

function openInstalled(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html?installed=1') })
}

function openPluginSettings(): void {
  const search = pluginSettingsTarget.value
    ? `?installed=1&plugin=${encodeURIComponent(pluginSettingsTarget.value)}`
    : '?installed=1'

  void browser.tabs.create({ url: browser.runtime.getURL(`/market.html${search}`) })
}

/** 在市场中打开当前插件的详情：设置中心只负责「配」，装/删仍在市场。 */
function openCurrentInMarket(): void {
  if (current.value.kind !== 'plugin') {
    return
  }

  void browser.tabs.create({
    url: browser.runtime.getURL(
      `/market.html?plugin=${encodeURIComponent(current.value.pluginId)}`,
    ),
  })
}

async function toggleCurrentPlugin(): Promise<void> {
  const view = currentPlugin.value

  if (!view) {
    return
  }

  const action = view.state === 'enabled' ? 'disable' : 'enable'
  await apply(view, action)

  if (action === 'disable') {
    // 停用后该项已不在左栏，主动回落到首个分区并说明去向（watch 也会兜一次）
    disabledNotice.value = copy.options.pluginDisabledNotice.replace('{name}', view.name)
    select({ kind: 'section', section: 'general' }, 'sync')
  }
}

async function onSettingChange(key: string, value: PluginSettingValue): Promise<void> {
  const view = currentPlugin.value

  if (view) {
    await setSetting(view, key, value)
  }
}

async function onResetSettings(): Promise<void> {
  const view = currentPlugin.value

  if (view) {
    await resetSettings(view)
  }
}

/** 已安装计数：与市场页同源（视图里非 available 的条数），读失败那次返回空数组时自然是 0。 */
function countInstalledPlugins(): number {
  return views.value.filter((view) => view.state !== 'available').length
}

function refreshPluginSettingsStats(): void {
  const configurable = views.value.filter(
    (plugin) => plugin.state !== 'available' && plugin.settings.length > 0,
  )

  pluginSettings.value = {
    configurable: configurable.length,
    customized: configurable.reduce((total, plugin) => total + customizedCountOf(plugin), 0),
    targets: configurable
      .filter((plugin) => customizedCountOf(plugin) > 0)
      .map((plugin) => plugin.id),
  }
}

watch(
  () => settings.value.greetingName,
  (value) => {
    nameDraft.value = value
  },
)

// 视图变化后左栏会重算：插件被停用/卸载时当前项可能已经不可见，回落而不是挂在空面板上。
watch(entries, (list) => {
  if (list.length > 0 && !resolveVisibleTarget(list, current.value)) {
    select(firstTargetOf(list) ?? current.value, 'sync')
  }
})

// 搜索把当前项过滤掉时同样回落，避免右面板显示一个左栏看不见的页。
watch(navQuery, () => {
  const list = entries.value

  if (list.length > 0 && !resolveVisibleTarget(list, current.value)) {
    select(firstTargetOf(list) ?? current.value)
  }
})

watch(
  () => views.value,
  () => {
    installedPlugins.value = countInstalledPlugins()
    refreshPluginSettingsStats()
  },
)

function onHashChange(): void {
  readHash()
}

onMounted(async () => {
  await load()

  nameDraft.value = settings.value.greetingName
  version.value = browser.runtime.getManifest().version

  await loadPlugins()
  installedPlugins.value = countInstalledPlugins()
  refreshPluginSettingsStats()

  readHash()
  writeHash()

  window.addEventListener('hashchange', onHashChange)

  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})

onUnmounted(() => {
  window.removeEventListener('hashchange', onHashChange)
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

    <aside class="hub__sidebar md-glass md-rise" aria-label="设置导航">
      <SettingsNav
        :groups="nav"
        :current="current"
        :query="navQuery"
        @update:query="navQuery = $event"
        @select="select"
      />
    </aside>

    <section class="hub__panel md-glass md-rise" role="tabpanel" :aria-label="currentTitle">
      <header class="hub__panel-bar">
        <h2 class="hub__panel-title" data-panel-title="1">{{ currentTitle }}</h2>
        <button
          class="hub__close"
          type="button"
          :aria-label="copy.newtab.close"
          data-panel-close="1"
          @click="closePage"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4.4 4.4 7.2 7.2M11.6 4.4l-7.2 7.2" />
          </svg>
        </button>
      </header>

      <div class="hub__panel-body">
        <p v-if="disabledNotice" class="hub__notice" data-panel-notice="1">
          {{ disabledNotice }}
        </p>

        <!-- 通用 -->
        <div v-show="currentSection === 'general'" class="hub__group" data-panel-section="general">
          <p class="hub__group-label">{{ panelHintOf('general') }}</p>
          <div class="hub__card">
            <SettingRow :title="copy.options.toggle" :hint="copy.options.toggleHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('general')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9 2.6v4.9" />
                    <path d="M13.5 4.9a5.5 5.5 0 1 1-9 0" />
                  </svg>
                </SettingsIconChip>
              </template>
              <ToggleSwitch id="enabled" v-model="enabledModel" />
            </SettingRow>

            <SettingRow :title="copy.options.theme" :hint="copy.options.themeHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('general')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="9" r="6" />
                    <path class="options__row-icon-fill" d="M9 3a6 6 0 0 1 0 12Z" />
                  </svg>
                </SettingsIconChip>
              </template>
              <ThemeSegmented id="theme" v-model="themeModel" />
            </SettingRow>
          </div>
        </div>

        <!-- 个性化 -->
        <div
          v-show="currentSection === 'personal'"
          class="hub__group"
          data-panel-section="personal"
        >
          <p class="hub__group-label">{{ panelHintOf('personal') }}</p>
          <div class="hub__card">
            <SettingRow :title="copy.options.greetingToggle" :hint="copy.options.greetingHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('personal')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M3 4.4h12v7.8H8.6L5.4 15v-2.8H3Z" />
                  </svg>
                </SettingsIconChip>
              </template>
              <ToggleSwitch id="greeting-enabled" v-model="greetingEnabledModel" />
            </SettingRow>

            <SettingRow :title="copy.options.greetingName" :hint="copy.options.greetingNameHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('personal')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="6.3" r="2.6" />
                    <path d="M4 15c0-2.7 2.2-4.3 5-4.3s5 1.6 5 4.3" />
                  </svg>
                </SettingsIconChip>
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
          </div>
        </div>

        <!-- 撤销窗口 -->
        <div v-show="currentSection === 'undo'" class="hub__group" data-panel-section="undo">
          <p class="hub__group-label">{{ panelHintOf('undo') }}</p>
          <div class="hub__card">
            <SettingRow :title="copy.options.undoWindow" :hint="copy.options.undoWindowHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('undo')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="9" r="6" />
                    <path d="M9 5.6V9l2.4 1.6" />
                  </svg>
                </SettingsIconChip>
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
          </div>
        </div>

        <!-- 关于 -->
        <div v-show="currentSection === 'about'" class="hub__group" data-panel-section="about">
          <p class="hub__group-label">{{ panelHintOf('about') }}</p>
          <div class="hub__card">
            <SettingRow :title="copy.market.name" :hint="copy.market.openInTab">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('about')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M3 7.2h12v7H3Z" />
                    <path d="M3 7.2 4.7 3.8h8.6L15 7.2" />
                    <path d="M7.2 14.2v-3.4h3.6v3.4" />
                  </svg>
                </SettingsIconChip>
              </template>
              <button id="open-market" class="options__button" type="button" @click="openMarket">
                {{ copy.market.openInTab }}
              </button>
            </SettingRow>

            <SettingRow :title="copy.market.badgeInstalled" :hint="copy.market.filterInstalled">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('about')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9 2.6 15.4 6v6L9 15.4 2.6 12V6Z" />
                    <path d="m6.7 9.1 1.6 1.6 3-3" />
                  </svg>
                </SettingsIconChip>
              </template>
              <button
                id="installed-count"
                class="options__button"
                type="button"
                @click="openInstalled"
              >
                {{ installedLabel }}
              </button>
            </SettingRow>

            <SettingRow :title="copy.options.pluginSettings" :hint="pluginSettingsHint">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('about')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="9" r="2.4" />
                    <path
                      d="M9 2.8v2M9 13.2v2M2.8 9h2M13.2 9h2M4.6 4.6l1.4 1.4M12 12l1.4 1.4M13.4 4.6 12 6M6 12l-1.4 1.4"
                    />
                  </svg>
                </SettingsIconChip>
              </template>
              <button
                id="open-plugin-settings"
                class="options__button"
                type="button"
                @click="openPluginSettings"
              >
                {{ copy.options.pluginSettingsOpen }}
              </button>
            </SettingRow>

            <SettingRow :title="copy.options.version">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('about')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="9" r="6" />
                    <path d="M9 8.2v4" />
                    <circle cx="9" cy="5.9" r="0.6" />
                  </svg>
                </SettingsIconChip>
              </template>
              <code class="options__code" id="version">{{ version }}</code>
            </SettingRow>

            <SettingRow :title="copy.options.permissions" :hint="copy.options.permissionsValue">
              <template #icon>
                <SettingsIconChip :tone="settingsSectionTone('about')" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <rect x="3.8" y="8" width="10.4" height="6.6" rx="1.6" />
                    <path d="M6.4 8V6.5a2.6 2.6 0 0 1 5.2 0V8" />
                  </svg>
                </SettingsIconChip>
              </template>
            </SettingRow>
          </div>
        </div>

        <!-- 插件面板：只在选中已启用插件时渲染（未选中时 DOM 里也不存在，行图标计数因此稳定） -->
        <div
          v-if="currentPlugin"
          class="hub__group"
          data-panel-plugin="1"
          :data-plugin-id="currentPlugin.id"
        >
          <p class="hub__group-label">{{ copy.options.pluginInfo }}</p>
          <div class="hub__card">
            <SettingRow :title="copy.options.pluginState" :hint="currentPlugin.author">
              <template #icon>
                <SettingsIconChip
                  :tone="currentPlugin.tone"
                  :label="currentPlugin.mark"
                  size="sm"
                />
              </template>
              <span class="hub__pill hub__pill--on" data-plugin-state="enabled">
                {{ copy.options.pluginEnabled }}
              </span>
              <button
                class="options__button"
                type="button"
                data-plugin-toggle="1"
                @click="toggleCurrentPlugin"
              >
                {{ copy.market.actions.disable }}
              </button>
            </SettingRow>

            <SettingRow :title="copy.market.detail.version">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9.6 2.8H15v5.4l-6.2 6.2-5.4-5.4Z" />
                    <circle cx="12.4" cy="5.4" r="0.9" />
                  </svg>
                </SettingsIconChip>
              </template>
              <code class="options__code" data-plugin-version="1">
                {{ currentPlugin.installedVersion ?? currentPlugin.version }}
              </code>
            </SettingRow>

            <SettingRow :title="copy.market.detail.capabilities">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M10.2 2.6 5.4 10h3.3l-1 5.4L12.6 8H9.2Z" />
                  </svg>
                </SettingsIconChip>
              </template>
              <span class="hub__capabilities" data-plugin-capabilities="1">
                {{
                  currentPlugin.capabilities
                    .map((item) => copy.market.capabilities[item.kind])
                    .join(' · ')
                }}
              </span>
            </SettingRow>

            <SettingRow :title="copy.options.pluginMarket">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M3 7.2h12v7H3Z" />
                    <path d="M3 7.2 4.7 3.8h8.6L15 7.2" />
                    <path d="M7.2 14.2v-3.4h3.6v3.4" />
                  </svg>
                </SettingsIconChip>
              </template>
              <button
                class="options__button"
                type="button"
                data-plugin-market="1"
                @click="openCurrentInMarket"
              >
                {{ copy.options.pluginSettingsOpen }}
              </button>
            </SettingRow>
          </div>

          <p class="hub__group-label">{{ copy.market.detail.settings }}</p>
          <div class="hub__card" data-plugin-settings="1">
            <div class="hub__setting-head">
              <span class="hub__pill hub__pill--on" data-setting-state="enabled">
                {{ copy.market.detail.settingsStateEnabled }}
              </span>
              <span
                class="hub__pill"
                :data-setting-customized="customizedOfCurrent"
                data-setting-customized-pill="1"
              >
                {{ customizedLabel }}
              </span>
              <button
                class="hub__pill hub__pill--action"
                type="button"
                data-setting-reset="1"
                :disabled="customizedOfCurrent === 0"
                @click="onResetSettings"
              >
                {{ copy.market.detail.settingsReset }}
              </button>
            </div>

            <PluginSettings
              v-if="currentPlugin.settings.length > 0"
              :settings="currentPlugin.settings"
              @change="onSettingChange"
            />
            <p v-else class="hub__empty" data-setting-empty="1">
              {{ copy.options.pluginNoSettings }}
            </p>
          </div>
        </div>
      </div>

      <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
    </section>
  </main>
</template>
