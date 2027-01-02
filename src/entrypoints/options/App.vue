<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import PluginSettings from '@/components/PluginSettings.vue'
import SettingRow from '@/components/SettingRow.vue'
import SettingsIconChip from '@/components/SettingsIconChip.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import ThemeSegmented from '@/components/ThemeSegmented.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import UndoBar from '@/components/UndoBar.vue'
import NotesPanel from '@/components/options/NotesPanel.vue'
import { usePlugins } from '@/composables/usePlugins'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import { hasInjectCapability } from '@/core/plugin-inject'
import type { PluginSettingValue } from '@/core/plugin-settings'
import { isUpdateAvailable, type PluginAction, type PluginView } from '@/core/plugins'
import { GUARD_PLUGIN_ID, type GuardDigest, type GuardWindowDigest } from '@/core/tab-guard'
import {
  buildSettingsNav,
  firstTargetOf,
  flattenSettingsNav,
  pluginManagementOf,
  resolveSettingsHash,
  resolveVisibleTarget,
  sectionTitleOf,
  settingsHashOf,
  settingsSectionTone,
  type SettingsInjectContext,
  type SettingsNavTarget,
  type SettingsSectionId,
  type SettingsSectionSource,
} from '@/core/settings-nav'
import { request } from '@/runtime/messaging'
import {
  GREETING_NAME_MAX_LENGTH,
  UNDO_SECONDS,
  type ThemeMode,
  type UndoSeconds,
} from '@/core/settings'
import { SUPPORTS_INJECT } from '@/runtime/plugin-inject'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

/**
 * 设置中心（M6-0 导航 → M6-1 完整插件管理面）：左导航 + 右面板。
 *
 * 四条口径写死在这里，别处不再重复判断：
 * 1. **左栏 = 项目分区 + 已安装插件**（已启用在前、已停用沉底）。停用不退出左栏——
 *    它的配置还在，用户要能就地重新启用；未安装的插件仍归市场（这里没有可管的东西）。
 * 2. **选中即 hash**。`#section=<id>` / `#plugin=<id>` 是唯一的持久化状态，
 *    刷新、分享、从别处深链进来都靠它；界面不另存一份「当前页」。
 * 3. **动作面由 core 给**。主按钮（更新 / 停用 / 启用）、次要开关、能否卸载、能否授权
 *    全部来自 `pluginManagementOf()`；界面只把 `PluginAction` 交给 `apply()`，不自己拼状态。
 * 4. **配置仍走母版**。插件面板只是把 `PluginSettings.vue` 放进卡片里，
 *    改值、锁定、计数、恢复默认全部沿用 M5-13/14 的同一份实现，这里不重写控件。
 */

const { settings, statusText, canUndo, load, patch, undo } = useSettings()

useThemeMode(settings)

const {
  views,
  busyId,
  apply,
  load: loadPlugins,
  setSetting,
  resetSettings,
  customizedCountOf,
  grantedOrigins,
  injectState,
  grantHostPermission,
  apiBindingOf,
  summaryOf,
  localizedText,
} = usePlugins()

const locale = prefersChinese() ? 'zh' : 'en'

/**
 * 注入能力的判定输入：授权快照与目标能力探测合成一份，左栏徽章与右面板胶囊同源。
 * `SUPPORTS_INJECT` 为假（MV2 / Firefox）时永远不会有「待授权」——那里根本没有 scripting，
 * 四态判定会回落 `unsupported`，不是「等用户点一下」。
 */
const injectContext = computed<SettingsInjectContext>(() => ({
  grantedOrigins: grantedOrigins.value,
  supportsInject: SUPPORTS_INJECT,
}))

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
  sectionSource('notes', copy.options.notes),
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
    inject: injectContext.value,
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
    case 'notes':
      return copy.options.notesHint
    case 'undo':
      return copy.options.feedbackHint
    case 'about':
      return copy.options.aboutHint
    default:
      return copy.options.generalHint
  }
}

/** 动作结果说明（停用 / 卸载）：两种都会改变左栏构成，必须告诉用户它去哪了。 */
const disabledNotice = ref('')

/**
 * 卸载撤销（M7-3）：卸载是唯一不可逆的动作，误点一次就丢配置与安装时间。
 * 这里只持有「刚卸掉的是谁」与一个 5 秒计时器；能不能还真由后台的时间窗判定，
 * 界面不负责安全，只负责在窗口内给出入口。过期后按钮自己消失。
 */
const undoPlugin = ref<{ id: string; name: string } | null>(null)
let undoPluginTimer: ReturnType<typeof setTimeout> | null = null

function closeUndo(): void {
  if (undoPluginTimer !== null) {
    clearTimeout(undoPluginTimer)
    undoPluginTimer = null
  }

  undoPlugin.value = null
}

function armUndo(id: string, name: string): void {
  closeUndo()
  undoPlugin.value = { id, name }
  undoPluginTimer = setTimeout(() => {
    undoPluginTimer = null
    undoPlugin.value = null
  }, 5000)
}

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

/**
 * 当前插件的动作面：主按钮（更新 / 停用 / 启用）、次要开关、能否卸载、能否授权。
 * 判定全在 `pluginManagementOf()`，本页不出现第二个「什么状态下该显示哪个按钮」的 `if`。
 */
const management = computed(() =>
  currentPlugin.value ? pluginManagementOf(currentPlugin.value, injectContext.value) : null,
)

const primaryLabel = computed(() =>
  management.value ? copy.market.actions[management.value.primary] : '',
)

const toggleLabel = computed(() =>
  management.value?.toggle ? copy.market.actions[management.value.toggle] : '',
)

/** 状态胶囊：与左栏徽章读同一份 `state`，两处不会说两种话。 */
const stateLabel = computed(() => {
  const view = currentPlugin.value

  if (!view) {
    return ''
  }

  return view.state === 'enabled' ? copy.options.pluginEnabled : copy.market.badgeDisabled
})

/** 配置段的状态归因：启用可改，停用保留值——两句都沿用市场详情那一份词条。 */
const settingsEditable = computed(() => currentPlugin.value?.state === 'enabled')

const settingsStateLabel = computed(() =>
  settingsEditable.value
    ? copy.market.detail.settingsStateEnabled
    : copy.market.detail.settingsStateDisabled,
)

/** 「恢复默认」只在可编辑且确有自定义值时可用（与市场详情同一条件）。 */
const resetAvailable = computed(() => settingsEditable.value && customizedOfCurrent.value > 0)

const updateAvailable = computed(() =>
  currentPlugin.value ? isUpdateAvailable(currentPlugin.value) : false,
)

const installedVersion = computed(
  () => currentPlugin.value?.installedVersion ?? currentPlugin.value?.version ?? '',
)

/** 「已装 vX」只在这条版本线确实落后于清单时展示，否则版本行就是一句干净的数字。 */
const updateHint = computed(() =>
  updateAvailable.value
    ? copy.market.detail.installedVersion.replace('{version}', installedVersion.value)
    : '',
)

const summaryText = computed(() => (currentPlugin.value ? summaryOf(currentPlugin.value) : ''))

const usersText = computed(() =>
  currentPlugin.value
    ? copy.market.users.replace('{count}', currentPlugin.value.users.toLocaleString())
    : '',
)

/** 声明式权限：没有 host 声明就是「不碰网页」，比「权限：无」更明确。 */
function permissionLabel(permission: string): string {
  return permission.startsWith('host:') ? copy.market.permissionHostAll : permission
}

const permissionText = computed(() => {
  const view = currentPlugin.value

  if (!view) {
    return ''
  }

  return view.permissions.length > 0
    ? view.permissions.map(permissionLabel).join(' · ')
    : copy.options.pluginNoPermissions
})

/** 只有声明了 inject 的插件才出「页面注入」行，非注入型插件不显示一个永远不变的状态。 */
const injectDeclared = computed(() =>
  currentPlugin.value ? hasInjectCapability(currentPlugin.value) : false,
)

/** 注入四态（`none` / `pending` / `ready` / `unsupported`）：与左栏「待授权」徽章同一份判定。 */
const currentInjectState = computed(() =>
  currentPlugin.value ? injectState(currentPlugin.value) : 'none',
)

const injectLabel = computed(() => {
  const state = currentInjectState.value

  if (state === 'ready') {
    return copy.market.detail.injectReady
  }

  if (state === 'pending') {
    return copy.market.detail.injectPending
  }

  if (state === 'unsupported') {
    return copy.market.detail.injectUnsupported
  }

  // `none`：停用或未声明。行只在声明了 inject 时出现，所以这里就是「停用中不注入」
  return copy.market.badgeDisabled
})

/** 当前插件的 API 绑定（我提供什么 / 我调用谁，含断链原因）。 */
const binding = computed(() => (currentPlugin.value ? apiBindingOf(currentPlugin.value) : null))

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

/** 在市场里看这个插件：完整能力面与装删之外的信息仍以市场详情为准。 */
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

/**
 * 执行一个插件动作（`install` 之外的五种都在这里）：装/删/启停/更新走同一条 `plugins/action`。
 *
 * 停用**不再**把选中项挪走——项留在左栏标「已停用」，配置转只读；
 * 卸载会让它从「已安装」掉成「available」，左栏项消失，由 entries watcher 回落并保留这条说明。
 */
async function runPluginAction(action: PluginAction): Promise<void> {
  const view = currentPlugin.value

  if (!view || busyId.value !== null) {
    return
  }

  const name = view.name

  await apply(view, action)

  if (action === 'disable') {
    closeUndo()
    disabledNotice.value = copy.options.pluginDisabledNotice.replace('{name}', name)

    return
  }

  if (action === 'uninstall') {
    disabledNotice.value = copy.options.pluginUninstallUndo.replace('{name}', name)
    armUndo(view.id, name)

    return
  }

  closeUndo()
  disabledNotice.value = ''
}

/**
 * 撤销刚才那次卸载：后台把「记录 + 配置」一起还回去，这里只刷新视图并回到那一项。
 *
 * 超时（窗口已过）时后台回 `bad_request`，这里把提示换成「撤销窗口已过」——
 * 不给用户一个「点了没反应」的按钮。
 */
async function undoUninstall(): Promise<void> {
  const pending = undoPlugin.value

  if (!pending) {
    return
  }

  closeUndo()

  const response = await request<{ plugin: PluginView }>({ type: 'plugins/undo', id: pending.id })

  if (!response.ok) {
    disabledNotice.value = copy.options.undoExpired

    return
  }

  await loadPlugins()
  current.value = { kind: 'plugin', pluginId: pending.id }
  writeHash()
  disabledNotice.value = ''
}

/**
 * 单独补一次 host 授权：`grantHostPermission()` 的第一条 `await` 就是 `permissions.request()`，
 * 所以这里不再前置任何异步动作，否则会丢用户手势、弹窗被静默拒绝。
 */
async function grantCurrentPermission(): Promise<void> {
  const view = currentPlugin.value

  if (!view) {
    return
  }

  disabledNotice.value = ''
  await grantHostPermission(view)
}

async function onSettingChange(key: string, value: PluginSettingValue): Promise<void> {
  const view = currentPlugin.value

  if (view && view.state === 'enabled') {
    await setSetting(view, key, value)
    // 改了「闲置阈值」或「阻止自动丢弃」之后，面板上的两个数字与守护状态都要跟着刷新。
    await loadGuardDigest()
  }
}

async function onResetSettings(): Promise<void> {
  const view = currentPlugin.value

  if (view && resetAvailable.value) {
    await resetSettings(view)
  }
}

/** 已安装计数：与市场页同源（视图里非 available 的条数），读失败那次返回空数组时自然是 0。 */
function countInstalledPlugins(): number {
  return views.value.filter((view) => view.state !== 'available').length
}

/**
 * 标签守护的盘点数字（M7-7）：只在选中 tab-suspender 且它启用时读一次。
 *
 * `tabs/guard` 是**只读**协议——打开设置页看一眼不该顺手改动浏览器状态，真正的守护发生在
 * 后台（插件启用、新标签出现）与右键菜单那条命令里。
 */
const guardDigest = ref<(GuardDigest & { readonly idleMinutes: number }) | null>(null)

async function loadGuardDigest(): Promise<void> {
  const view = currentPlugin.value

  if (!view || view.id !== GUARD_PLUGIN_ID || view.state !== 'enabled') {
    guardDigest.value = null

    return
  }

  const response = await request<GuardDigest & { readonly idleMinutes: number }>({
    type: 'tabs/guard',
  })

  guardDigest.value = response.ok ? response.data : null
}

const guardDigestText = computed(() => {
  const digest = guardDigest.value

  if (!digest) {
    return ''
  }

  return copy.options.guardValue
    .replace('{total}', String(digest.total))
    .replace('{idle}', String(digest.idle))
    .replace('{minutes}', String(digest.idleMinutes))
})

/**
 * 每个窗口一行的文案（M7-8 / Issue #87）。
 *
 * 序号用展示位次而不是 `windowId`：Chrome 的窗口 id 是内部自增的，可能从 700 多开始，
 * 摆到界面上只会让人以为「窗口 731 是什么」。
 */
function guardWindowText(digest: GuardWindowDigest, index: number): string {
  return copy.options.guardWindow
    .replace('{index}', String(index + 1))
    .replace('{total}', String(digest.total))
    .replace('{idle}', String(digest.idle))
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
    void loadGuardDigest()
  },
)

// 换页（左栏点到别的插件、或从插件切回分区）时重算守护盘点：只有 tab-suspender 那一页需要它。
watch(currentPlugin, () => {
  void loadGuardDigest()
})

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
  await loadGuardDigest()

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
          <span data-panel-notice-text>{{ disabledNotice }}</span>
          <!-- 卸载撤销（M7-3）：5 秒内可点；过期后按钮自己消失，不留一个点了没反应的入口 -->
          <button
            v-if="undoPlugin"
            type="button"
            class="hub__notice-undo"
            data-plugin-undo="1"
            @click="undoUninstall"
          >
            {{ copy.popup.undo }}
          </button>
        </p>

        <!-- 便签（M7-2）：插件写下的数据要能被看到、删掉、重写 -->
        <div v-show="currentSection === 'notes'" class="hub__group" data-panel-section="notes">
          <p class="hub__group-label">{{ panelHintOf('notes') }}</p>
          <div class="hub__card">
            <NotesPanel :plugins="views" />
          </div>
        </div>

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
          <div class="hub__card" data-plugin-info="1">
            <p class="hub__summary" data-plugin-summary="1">
              {{ summaryText }}
              <span class="hub__summary-meta">{{ usersText }}</span>
            </p>

            <SettingRow :title="copy.options.pluginState" :hint="currentPlugin.author">
              <template #icon>
                <SettingsIconChip
                  :tone="currentPlugin.tone"
                  :label="currentPlugin.mark"
                  size="sm"
                />
              </template>
              <span
                class="hub__pill"
                :class="settingsEditable ? 'hub__pill--on' : 'hub__pill--off'"
                :data-plugin-state="currentPlugin.state"
              >
                {{ stateLabel }}
              </span>
            </SettingRow>

            <SettingRow :title="copy.market.detail.version" :hint="updateHint">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9.6 2.8H15v5.4l-6.2 6.2-5.4-5.4Z" />
                    <circle cx="12.4" cy="5.4" r="0.9" />
                  </svg>
                </SettingsIconChip>
              </template>
              <code class="options__code" data-plugin-version="1">{{ installedVersion }}</code>
              <span v-if="updateAvailable" class="hub__pill hub__pill--warn" data-plugin-update="1">
                {{ copy.market.badgeUpdate }}
              </span>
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

            <SettingRow :title="copy.options.permissions">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <rect x="3.8" y="8" width="10.4" height="6.6" rx="1.6" />
                    <path d="M6.4 8V6.5a2.6 2.6 0 0 1 5.2 0V8" />
                  </svg>
                </SettingsIconChip>
              </template>
              <span class="hub__capabilities" data-plugin-permissions="1">{{
                permissionText
              }}</span>
            </SettingRow>

            <!-- 标签守护的盘点数字（M7-7）：只读，不关闭任何标签；数字由 tabs/guard 现场算 -->
            <SettingRow
              v-if="guardDigest"
              :title="copy.options.guardTitle"
              :hint="copy.options.guardHint"
            >
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9 2.8 4.4 4.6v4.2c0 3 1.9 5.4 4.6 6.4 2.7-1 4.6-3.4 4.6-6.4V4.6Z" />
                    <path d="m7 9 1.6 1.6L11.4 7.4" />
                  </svg>
                </SettingsIconChip>
              </template>
              <div class="guard">
                <span
                  class="hub__capabilities"
                  data-guard-digest="1"
                  :data-guard-total="guardDigest.total"
                  :data-guard-idle="guardDigest.idle"
                  :data-guard-guarded="guardDigest.guarded"
                  :data-guard-minutes="guardDigest.idleMinutes"
                >
                  {{ guardDigestText }}
                </span>
                <!-- 按窗口分组（M7-8 / #87）：仍然是只读统计，不提供「关掉」入口 -->
                <ul
                  v-if="guardDigest.windows.length > 1"
                  class="guard__windows"
                  data-guard-windows="1"
                >
                  <li
                    v-for="(windowDigest, index) in guardDigest.windows"
                    :key="windowDigest.windowId"
                    class="guard__window"
                    data-guard-window="1"
                    :data-guard-window-total="windowDigest.total"
                    :data-guard-window-idle="windowDigest.idle"
                  >
                    {{ guardWindowText(windowDigest, index) }}
                  </li>
                </ul>
              </div>
            </SettingRow>

            <SettingRow v-if="injectDeclared" :title="copy.market.capabilities.inject">
              <template #icon>
                <SettingsIconChip :tone="currentPlugin.tone" size="sm">
                  <svg viewBox="0 0 18 18" aria-hidden="true">
                    <path d="M9 2.8v4.4M9 10.8v4.4M2.8 9h4.4M10.8 9h4.4" />
                    <circle cx="9" cy="9" r="2.2" />
                  </svg>
                </SettingsIconChip>
              </template>
              <span
                class="hub__pill"
                :class="{
                  'hub__pill--on': currentInjectState === 'ready',
                  'hub__pill--warn': currentInjectState === 'pending',
                  'hub__pill--off':
                    currentInjectState !== 'ready' && currentInjectState !== 'pending',
                }"
                :data-inject-state="currentInjectState"
                :data-inject-flag="currentInjectState"
              >
                {{ injectLabel }}
              </span>
            </SettingRow>
          </div>

          <!-- API 面：我提供什么 / 我调谁，断链项按原因标注（与市场详情同一套判据） -->
          <div
            v-if="currentPlugin.provides.length > 0"
            class="hub__api-block"
            data-plugin-provides="1"
          >
            <p class="hub__group-label">{{ copy.market.detail.provides }}</p>
            <div class="hub__card">
              <ul class="hub__api">
                <li
                  v-for="endpoint in currentPlugin.provides"
                  :key="endpoint.api"
                  class="hub__api-row"
                  data-api-role="provide"
                  :data-api-kind="endpoint.kind"
                >
                  <span class="hub__api-name">
                    {{ endpoint.api }}
                    <em v-if="endpoint.kind === 'service'" class="hub__api-tag">
                      {{ copy.market.detail.serviceTag }}
                    </em>
                  </span>
                  <span class="hub__api-meta">{{ localizedText(endpoint.title) }}</span>
                </li>
              </ul>
            </div>
          </div>

          <div
            v-if="currentPlugin.consumes.length > 0"
            class="hub__api-block"
            data-plugin-consumes="1"
          >
            <p class="hub__group-label">{{ copy.market.detail.consumes }}</p>
            <div class="hub__card">
              <ul class="hub__api">
                <li
                  v-for="item in binding?.resolved ?? []"
                  :key="item.api"
                  class="hub__api-row"
                  data-api-role="consume"
                  :data-api-kind="item.kind"
                >
                  <span class="hub__api-name">{{ item.api }}</span>
                  <span class="hub__api-meta">{{ item.title }}</span>
                </li>
                <li
                  v-for="item in binding?.unresolved ?? []"
                  :key="`${item.api}-${item.reason}`"
                  class="hub__api-row hub__api-row--pending"
                  data-api-role="consume"
                  :data-api-reason="item.reason"
                >
                  <span class="hub__api-name">{{ item.api }}</span>
                  <span class="hub__api-meta">{{ copy.market.badgeDisabled }}</span>
                </li>
              </ul>
            </div>
          </div>

          <p class="hub__group-label">{{ copy.market.detail.settings }}</p>
          <div class="hub__card" data-plugin-settings="1">
            <div class="hub__setting-head">
              <span
                class="hub__pill"
                :class="settingsEditable ? 'hub__pill--on' : 'hub__pill--off'"
                :data-setting-state="settingsEditable ? 'enabled' : 'disabled'"
              >
                {{ settingsStateLabel }}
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
                :disabled="!resetAvailable"
                @click="onResetSettings"
              >
                {{ copy.market.detail.settingsReset }}
              </button>
            </div>

            <PluginSettings
              v-if="currentPlugin.settings.length > 0"
              :settings="currentPlugin.settings"
              :locked="!settingsEditable"
              @change="onSettingChange"
            />
            <p v-else class="hub__empty" data-setting-empty="1">
              {{ copy.options.pluginNoSettings }}
            </p>
          </div>

          <!-- 动作条：装/删/启停/更新/授权都收在这一行，顺序按「先做事、后破坏、最后外跳」 -->
          <div class="hub__actions" data-plugin-actions="1">
            <button
              class="options__button options__button--primary"
              type="button"
              :disabled="busyId !== null"
              :data-action="management?.primary"
              data-plugin-primary="1"
              :data-plugin-toggle="management?.primary !== 'update' ? '1' : undefined"
              @click="management && runPluginAction(management.primary)"
            >
              {{ primaryLabel }}
            </button>
            <button
              v-if="management?.toggle"
              class="options__button"
              type="button"
              :disabled="busyId !== null"
              :data-action="management.toggle"
              data-plugin-toggle="1"
              @click="runPluginAction(management.toggle)"
            >
              {{ toggleLabel }}
            </button>
            <button
              v-if="management?.canAuthorize"
              class="options__button options__button--warn"
              type="button"
              data-plugin-grant="1"
              @click="grantCurrentPermission"
            >
              {{ copy.options.pluginGrant }}
            </button>
            <button
              v-if="management?.canUninstall"
              class="options__button options__button--danger"
              type="button"
              :disabled="busyId !== null"
              data-plugin-uninstall="1"
              data-action="uninstall"
              @click="runPluginAction('uninstall')"
            >
              {{ copy.market.actions.uninstall }}
            </button>
            <button
              class="options__button options__button--ghost"
              type="button"
              data-plugin-market="1"
              @click="openCurrentInMarket"
            >
              {{ copy.options.pluginMarket }}
            </button>
          </div>
        </div>
      </div>

      <UndoBar :status="statusText" :can-undo="canUndo" @undo="undo" />
    </section>
  </main>
</template>
