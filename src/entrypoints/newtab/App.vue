<script setup lang="ts">
/**
 * 新标签页（MacDock 版式）：壁纸 + 顶部菜单栏 + 聚焦 / 启动台 + 桌面小组件 + 程序坞。
 *
 * 全部是网页能做到的桌面比喻：不碰原生窗口、不做 Stage Manager、不发任何网络请求；
 * 书签读 `bookmarks` 权限、专注计时只在本页内存里走，不写任何存储。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'

import MacDock from '@/components/newtab/MacDock.vue'
import MacLaunchpad from '@/components/newtab/MacLaunchpad.vue'
import MacMenuBar from '@/components/newtab/MacMenuBar.vue'
import MacSpotlight from '@/components/newtab/MacSpotlight.vue'
import MacWidgetClock from '@/components/newtab/MacWidgetClock.vue'
import MacWidgetFocus from '@/components/newtab/MacWidgetFocus.vue'
import MacWidgetPlugin from '@/components/newtab/MacWidgetPlugin.vue'
import { useDock } from '@/composables/useDock'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import {
  advanceFocus,
  formatClock,
  formatRemaining,
  POMODORO_MINUTES,
  type ActionItem,
  type DockItem,
} from '@/core/newtab'
import { isPluginStoreChange } from '@/core/plugin-keys'
import { normalizeNotes, NOTE_STORAGE_KEY_ALIASES, type NoteRecord } from '@/core/notes'
import {
  noteWidgetFacts,
  resolvePluginWidgets,
  type PluginWidgetEntry,
} from '@/core/plugin-widgets'
import type { PluginView } from '@/core/plugins'
import { request } from '@/runtime/messaging'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

const { settings, load } = useSettings()

// 新标签页不提供设置控件，但整页配色必须跟随用户的主题选择（与市场页同口径）。
useThemeMode(settings)

const { items, loading, open } = useDock()

/** 当前打开的面板：聚焦 / 启动台，同一时刻只开一个（Esc 关闭）。 */
const panel = ref<'spotlight' | 'launchpad' | null>(null)

const now = ref(new Date())
const uiLocale = browser.i18n.getUILanguage()
const clock = computed(() => formatClock(now.value, uiLocale))

/** 专注计时：默认 25 分钟，只在本页内存里走（刷新即重置，不写存储）。 */
const totalSeconds = ref(POMODORO_MINUTES * 60)
const remaining = ref(totalSeconds.value)
const running = ref(false)
const focusRemaining = computed(() => formatRemaining(remaining.value))

/**
 * 插件小组件（M5-7）：只收「已启用」插件声明的 widget 能力。
 *
 * 判定全在 core（`resolvePluginWidgets`），本页只渲染；安装态变化走原生
 * `storage.onChanged` 重算，不订阅仓储（仓储会把随包清单拖进这个 chunk）。
 */
const pluginWidgets = ref<PluginWidgetEntry[]>([])

/** 便签存储：note 小组件的数据源（`notes.append` 的落点，见 `runtime/note-storage.ts`）。 */
const notes = ref<NoteRecord[]>([])
const noteFacts = computed(() => noteWidgetFacts(notes.value))

async function syncPluginWidgets(): Promise<void> {
  const response = await request<{ plugins: PluginView[] }>({ type: 'plugins/get' })

  if (!response.ok) {
    return
  }

  pluginWidgets.value = resolvePluginWidgets(response.data.plugins, prefersChinese() ? 'zh' : 'en')
}

/**
 * 读便签：直接用 `storage.local.get` + core 的 `normalizeNotes`。
 *
 * 走仓储（`createNoteRepository`）会把 WXT 存储实现拖进这个 chunk，而这里只需要「读一次」；
 * 写入仍然只发生在后台的 `notes.append` 服务端点。
 */
async function syncNotes(): Promise<void> {
  try {
    const raw = await browser.storage.local.get([...NOTE_STORAGE_KEY_ALIASES])
    const stored = NOTE_STORAGE_KEY_ALIASES.map((key) => raw[key]).find(
      (value) => value !== undefined,
    )

    notes.value = normalizeNotes(stored)
  } catch {
    // 读便签失败不该拖垮整页，note 小组件按「还没有便签」渲染
    notes.value = []
  }
}

function onStorageChanged(changes: Record<string, unknown>, areaName: string): void {
  if (areaName !== 'local') {
    return
  }

  if (isPluginStoreChange(changes)) {
    void syncPluginWidgets()
  }

  if (NOTE_STORAGE_KEY_ALIASES.some((key) => key in changes)) {
    void syncNotes()
  }
}

let tickTimer: ReturnType<typeof setInterval> | undefined

/** 聚焦里能直接执行的动作（与书签结果一起参与键盘上下选择）。 */
const actions = computed<ActionItem[]>(() => [
  {
    id: 'market',
    label: copy.market.name,
    hint: browser.runtime.getURL('/market.html'),
    keywords: 'market 市场 扩展 主题 商店',
  },
  {
    id: 'options',
    label: copy.newtab.settings,
    hint: copy.appName,
    keywords: 'settings 设置 选项 偏好',
  },
  {
    id: 'launchpad',
    label: copy.newtab.launchpad,
    hint: copy.appName,
    keywords: 'launchpad 启动台 应用 网格',
  },
  {
    id: 'focus',
    label: copy.newtab.focusTimer,
    hint: focusRemaining.value,
    keywords: 'focus 专注 番茄 计时 pomodoro',
  },
])

function openMarket(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/market.html') })
}

function openOptions(): void {
  void browser.runtime.openOptionsPage()
}

function toggleFocus(): void {
  if (remaining.value === 0) resetFocus()
  running.value = !running.value
}

function resetFocus(): void {
  totalSeconds.value = POMODORO_MINUTES * 60
  remaining.value = totalSeconds.value
  running.value = false
}

/** +1 分钟：同时抬高总时长与剩余，进度环不会被拉到 100% 以上。 */
function addMinute(): void {
  totalSeconds.value += 60
  remaining.value += 60
}

function runAction(action: ActionItem): void {
  panel.value = null

  if (action.id === 'market') openMarket()
  else if (action.id === 'options') openOptions()
  else if (action.id === 'launchpad') panel.value = 'launchpad'
  else toggleFocus()
}

function openDockItem(item: DockItem, newTab: boolean): void {
  panel.value = null
  open(item, newTab)
}

/** 键盘：⌘/Ctrl+K 与「/」开聚焦，Esc 关闭面板。 */
function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    panel.value = 'spotlight'

    return
  }

  if (event.key === 'Escape') {
    panel.value = null

    return
  }

  if (event.key === '/' && !typing) {
    event.preventDefault()
    panel.value = 'spotlight'
  }
}

onMounted(async () => {
  await load()
  await syncPluginWidgets()
  await syncNotes()

  tickTimer = setInterval(() => {
    now.value = new Date()

    if (running.value) {
      remaining.value = advanceFocus(remaining.value, 1)

      if (remaining.value === 0) running.value = false
    }
  }, 1000)

  window.addEventListener('keydown', onKeydown)
  browser.storage.onChanged.addListener(onStorageChanged)

  // 供真机脚本判断首屏数据已就绪（scripts/verify-extension.mjs 轮询该标记）
  document.documentElement.dataset.noahReady = '1'
})

onUnmounted(() => {
  if (tickTimer !== undefined) clearInterval(tickTimer)

  window.removeEventListener('keydown', onKeydown)
  browser.storage.onChanged.removeListener(onStorageChanged)
})
</script>

<template>
  <main class="newtab">
    <!-- 壁纸：夜空 → 雪山剪影 → 湖面倒影，纯 CSS 渐变与 clip-path，不加载任何图片 -->
    <div class="md-wall" aria-hidden="true">
      <span class="md-wall__sky"></span>
      <span class="md-wall__glow"></span>
      <span class="md-wall__peaks md-wall__peaks--far"></span>
      <span class="md-wall__peaks md-wall__peaks--near"></span>
      <span class="md-wall__reflection"></span>
      <span class="md-wall__lake"></span>
      <span class="md-wall__grain"></span>
    </div>

    <MacMenuBar
      :clock="clock"
      :focus="focusRemaining"
      :focus-running="running"
      @spotlight="panel = 'spotlight'"
      @launchpad="panel = 'launchpad'"
    />

    <MacSpotlight
      v-if="panel === 'spotlight'"
      :items="items"
      :actions="actions"
      @close="panel = null"
      @run-action="runAction"
      @open="openDockItem"
    />

    <MacLaunchpad
      v-else-if="panel === 'launchpad'"
      :items="items"
      :actions="actions"
      @close="panel = null"
      @run-action="runAction"
      @open="openDockItem"
    />

    <aside class="newtab__widgets">
      <MacWidgetClock :clock="clock" :now="now" />
      <MacWidgetFocus
        :remaining="remaining"
        :total-seconds="totalSeconds"
        :running="running"
        @toggle="toggleFocus"
        @reset="resetFocus"
        @add-minute="addMinute"
      />
      <MacWidgetPlugin
        v-for="entry in pluginWidgets"
        :key="entry.key"
        :entry="entry"
        :clock="clock"
        :remaining="remaining"
        :running="running"
        :note="noteFacts"
      />
    </aside>

    <MacDock
      :items="items"
      :loading="loading"
      :focus-remaining="focusRemaining"
      :focus-running="running"
      @open="openDockItem"
      @launchpad="panel = 'launchpad'"
      @market="openMarket"
      @options="openOptions"
      @focus-toggle="toggleFocus"
    />
  </main>
</template>
