import { computed, ref, type ComputedRef, type Ref } from 'vue'

import {
  filterPlugins,
  isUpdateAvailable,
  type CapabilityKind,
  type LocalizedText,
  type PluginAction,
  type PluginView,
} from '@/core/plugins'
import { resolvePluginApis, type PluginApiBinding } from '@/core/plugin-api'
import type { PluginSettingValue } from '@/core/plugin-settings'
import { countCustomizedSettings } from '@/core/plugin-settings'
import {
  hasInjectCapability,
  injectOriginsOf,
  injectStateOf,
  type InjectState,
} from '@/core/plugin-inject'
import { request } from '@/runtime/messaging'
import { readGrantedOrigins, requestHostPermission, SUPPORTS_INJECT } from '@/runtime/plugin-inject'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'
import { PLUGIN_TRASH_UNDO_MS } from '@/core/plugin-trash'

/**
 * 插件市场状态：清单视图 + 导航/搜索/已安装过滤 + 装删动作。
 *
 * 约定（与 `docs/plugin-system.md` §5 / §7 一致）：
 * - 界面不自己拼 records，安装态一律来自后台 `plugins/get` 的 `PluginView`；
 * - 动作走 `plugins/action`，后台回 `applied=false` 表示状态未变（no-op），此时不刷新列表；
 * - 失败时保留旧视图并给出原因，避免界面与存储不一致。
 */

export type MarketTab = 'discover' | 'extensions' | 'themes'

export interface PluginActionChoice {
  readonly action: PluginAction
  readonly label: string
}

export interface UsePlugins {
  readonly views: Ref<PluginView[]>
  readonly ready: Ref<boolean>
  readonly failed: Ref<boolean>
  readonly busyId: Ref<string | null>
  readonly tab: Ref<MarketTab>
  readonly query: Ref<string>
  readonly installedOnly: Ref<boolean>
  readonly visible: ComputedRef<PluginView[]>
  readonly installedCount: ComputedRef<number>
  readonly updatableCount: ComputedRef<number>
  readonly selected: Ref<PluginView | null>
  readonly notice: Ref<string>
  readonly grantedOrigins: Ref<string[]>
  load(): Promise<void>
  open(view: PluginView): void
  close(): void
  apply(view: PluginView, action: PluginAction): Promise<void>
  setSetting(view: PluginView, key: string, value: PluginSettingValue): Promise<void>
  resetSettings(view: PluginView): Promise<void>
  /** 已自定义条数（`value !== default`），市场列表与详情共用。 */
  customizedCountOf(view: PluginView): number
  primaryActionOf(view: PluginView): PluginActionChoice
  canUninstall(view: PluginView): boolean
  canUpdate(view: PluginView): boolean
  toggleActionOf(view: PluginView): PluginActionChoice
  apiBindingOf(view: PluginView): PluginApiBinding
  summaryOf(view: PluginView): string
  localizedText(text: LocalizedText): string
  capabilityLabel(kind: CapabilityKind): string
  /** 注入能力当前状态：`pending` 表示「已启用但授权没到位，能力挂起」。 */
  injectState(view: PluginView): InjectState
  needsHostPermission(view: PluginView): boolean
  /** 单独补授权：给「已启用但能力挂起」的插件一个不用先停再启的入口。 */
  grantHostPermission(view: PluginView): Promise<void>
  /** 刚卸载的那一个（只留最后一次）：5 秒内可点撤销，过期后入口自己消失。 */
  readonly undoPlugin: Ref<{ id: string; name: string } | null>
  /** 撤销卸载：后台把「记录 + 配置」一起还回去，成功即刷新视图并重新选中那一条。 */
  undoUninstall(): Promise<void>
  /** 关掉撤销入口与它的计时器（离开页面、或又发生了别的动作时调用）。 */
  closeUndo(): void
}

const CAPABILITY_LABELS: Record<CapabilityKind, keyof typeof copy.market.capabilities> = {
  theme: 'theme',
  command: 'command',
  widget: 'widget',
  inject: 'inject',
}

export function usePlugins(): UsePlugins {
  const zh = prefersChinese()

  const views = ref<PluginView[]>([])
  const ready = ref(false)
  const failed = ref(false)
  const busyId = ref<string | null>(null)
  const tab = ref<MarketTab>('discover')
  const query = ref('')
  const installedOnly = ref(false)
  const selected = ref<PluginView | null>(null)
  const notice = ref('')
  /** 已授 origin：注入能力的「待授权 / 就绪」判据，全部来自 `permissions.getAll()`。 */
  const grantedOrigins = ref<string[]>([])
  /**
   * 卸载撤销（M7-3 / M7-6）：市场详情页与设置中心共用同一个后台时间窗（`plugin-trash`），
   * 界面这边只持有「刚卸的是谁」与一个本地计时器——能不能还真由后台判，界面不负责安全。
   */
  const undoPlugin = ref<{ id: string; name: string } | null>(null)
  let undoTimer: ReturnType<typeof setTimeout> | null = null

  function closeUndo(): void {
    if (undoTimer !== null) {
      clearTimeout(undoTimer)
      undoTimer = null
    }

    undoPlugin.value = null
  }

  function armUndo(id: string, name: string): void {
    closeUndo()
    undoPlugin.value = { id, name }
    undoTimer = setTimeout(() => {
      undoTimer = null
      undoPlugin.value = null
    }, PLUGIN_TRASH_UNDO_MS)
  }

  async function undoUninstall(): Promise<void> {
    const pending = undoPlugin.value

    if (!pending) {
      return
    }

    closeUndo()

    const response = await request<{ plugin: PluginView }>({ type: 'plugins/undo', id: pending.id })

    if (!response.ok) {
      // 时间窗已过 / 不是刚卸的那一个：把原因说清楚，并刷新视图（存储可能已经变了）
      failed.value = true
      notice.value = copy.options.undoExpired
      await load()

      return
    }

    await load()
    selected.value = response.data.plugin
  }

  async function refreshGrantedOrigins(): Promise<void> {
    try {
      grantedOrigins.value = await readGrantedOrigins()
    } catch (error) {
      // 权限查询失败不应拖垮整个市场页，按「未授权」处理（只会让能力显示为待授权）
      console.warn('[Noah] 读取已授 origin 失败', error)
      grantedOrigins.value = []
    }
  }

  /**
   * 注入型插件的 host 授权只在**用户手势**里能申请到，所以这条判断必须与按钮点击同链路：
   * `apply()` 在发起任何异步动作之前先 request，之后无论用户允许与否都继续安装/启用，
   * 能力挂起与否由 `injectState()` 如实反映，不拿「拒绝授权」去阻断安装。
   */
  function needsHostPermission(view: PluginView): boolean {
    return (
      SUPPORTS_INJECT &&
      hasInjectCapability(view) &&
      injectStateOf(view, grantedOrigins.value) !== 'ready'
    )
  }

  function injectState(view: PluginView): InjectState {
    return injectStateOf(view, grantedOrigins.value, SUPPORTS_INJECT)
  }

  /**
   * 补授权：与 `apply()` 同一要求——这条 `await` 必须是点击处理里的第一条，
   * 否则丢用户手势、弹窗被浏览器静默拒绝。授权后不重新装插件，只刷新授权快照，
   * 注册表由 background 监听 `permissions.onAdded` 重建（见 plugin-system §8.3）。
   */
  async function grantHostPermission(view: PluginView): Promise<void> {
    if (!hasInjectCapability(view)) {
      return
    }

    await requestHostPermission(injectOriginsOf(view))
    await refreshGrantedOrigins()
  }

  const visible = computed(() =>
    filterPlugins(views.value, {
      tab: tab.value,
      query: query.value,
      installedOnly: installedOnly.value,
    }),
  )

  const installedCount = computed(
    () => views.value.filter((view) => view.state !== 'available').length,
  )

  const updatableCount = computed(() => views.value.filter(isUpdateAvailable).length)

  /** 当前插件的 API 绑定：详情里显示「我提供什么 / 我调用谁」以及断链原因。 */
  function apiBindingOf(view: PluginView): PluginApiBinding {
    const found = resolvePluginApis(views.value, zh ? 'zh' : 'en').find(
      (binding) => binding.consumerId === view.id,
    )

    return found ?? { consumerId: view.id, resolved: [], unresolved: [] }
  }

  function syncView(plugin: PluginView): void {
    const index = views.value.findIndex((view) => view.id === plugin.id)

    if (index >= 0) {
      views.value = views.value.map((view, at) => (at === index ? plugin : view))
    }

    if (selected.value?.id === plugin.id) {
      selected.value = plugin
    }
  }

  async function load(): Promise<void> {
    const response = await request<{ plugins: PluginView[] }>({ type: 'plugins/get' })

    await refreshGrantedOrigins()

    if (!response.ok) {
      failed.value = true
      notice.value = response.message

      return
    }

    views.value = response.data.plugins
    failed.value = false
    ready.value = true
  }

  function open(view: PluginView): void {
    selected.value = view
  }

  function close(): void {
    selected.value = null
  }

  async function apply(view: PluginView, action: PluginAction): Promise<void> {
    if (busyId.value !== null) {
      return
    }

    // 授权请求放在最前：这条 await 之前不能插入别的异步动作，否则丢用户手势，
    // 浏览器会直接拒绝弹窗（表现为「点了没反应」）。
    if ((action === 'install' || action === 'enable') && needsHostPermission(view)) {
      await requestHostPermission(injectOriginsOf(view))
      await refreshGrantedOrigins()
    }

    busyId.value = view.id
    notice.value = ''

    const response = await request<{ plugin: PluginView; applied: boolean }>({
      type: 'plugins/action',
      id: view.id,
      action,
    })

    busyId.value = null

    if (!response.ok) {
      failed.value = true
      notice.value = response.message

      return
    }

    failed.value = false
    syncView(response.data.plugin)

    // 卸载是唯一不可逆的动作：成功即挂上撤销入口，5 秒后自己消失。
    // 其余动作（装 / 启 / 停 / 更新）都能再来一次，顺手把上一枚撤销入口收掉。
    if (action === 'uninstall') {
      armUndo(view.id, view.name)
    } else {
      closeUndo()
    }
  }

  /**
   * 改一条插件配置：不占 `busyId`（配置是轻操作，不该让主按钮整段变灰），
   * 成功后用后台回带的完整视图替换本地项——值以存储为准，界面不做乐观更新。
   */
  async function setSetting(
    view: PluginView,
    key: string,
    value: PluginSettingValue,
  ): Promise<void> {
    notice.value = ''

    const response = await request<{ plugin: PluginView; applied: boolean }>({
      type: 'plugins/settings/set',
      id: view.id,
      key,
      value,
    })

    if (!response.ok) {
      failed.value = true
      notice.value = response.message

      return
    }

    failed.value = false
    syncView(response.data.plugin)
  }

  /** 恢复默认：与 `setSetting` 同一条原则——不占 `busyId`，成功用后台回带的视图替换。 */
  async function resetSettings(view: PluginView): Promise<void> {
    notice.value = ''

    const response = await request<{ plugin: PluginView; applied: boolean }>({
      type: 'plugins/settings/reset',
      id: view.id,
    })

    if (!response.ok) {
      failed.value = true
      notice.value = response.message

      return
    }

    failed.value = false
    syncView(response.data.plugin)
  }

  function customizedCountOf(view: PluginView): number {
    return countCustomizedSettings(view.settings)
  }

  /**
   * 主按钮：**可更新优先于启用/停用**——包内清单版本比用户装下的新时，最该做的事是更新。
   * 其余按安装态给装/停/启。
   */
  function primaryActionOf(view: PluginView): PluginActionChoice {
    if (isUpdateAvailable(view)) {
      return { action: 'update', label: copy.market.actions.update }
    }

    switch (view.state) {
      case 'enabled':
        return { action: 'disable', label: copy.market.actions.disable }
      case 'disabled':
        return { action: 'enable', label: copy.market.actions.enable }
      default:
        return { action: 'install', label: copy.market.actions.install }
    }
  }

  function canUninstall(view: PluginView): boolean {
    return view.state !== 'available'
  }

  function canUpdate(view: PluginView): boolean {
    return isUpdateAvailable(view)
  }

  /** 「可更新」时主按钮被更新占走，启用/停用退成次要按钮，由它给出。 */
  function toggleActionOf(view: PluginView): PluginActionChoice {
    return view.state === 'enabled'
      ? { action: 'disable', label: copy.market.actions.disable }
      : { action: 'enable', label: copy.market.actions.enable }
  }

  function summaryOf(view: PluginView): string {
    return zh ? view.summary.zh : view.summary.en
  }

  function localizedText(text: LocalizedText): string {
    return zh ? text.zh : text.en
  }

  function capabilityLabel(kind: CapabilityKind): string {
    return copy.market.capabilities[CAPABILITY_LABELS[kind]]
  }

  return {
    views,
    ready,
    failed,
    busyId,
    tab,
    query,
    installedOnly,
    visible,
    installedCount,
    updatableCount,
    selected,
    notice,
    grantedOrigins,
    load,
    open,
    close,
    apply,
    setSetting,
    resetSettings,
    customizedCountOf,
    primaryActionOf,
    canUninstall,
    canUpdate,
    toggleActionOf,
    apiBindingOf,
    summaryOf,
    localizedText,
    capabilityLabel,
    injectState,
    needsHostPermission,
    grantHostPermission,
    undoPlugin,
    undoUninstall,
    closeUndo,
  }
}
