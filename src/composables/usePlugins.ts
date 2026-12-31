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
import { request } from '@/runtime/messaging'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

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
  load(): Promise<void>
  open(view: PluginView): void
  close(): void
  apply(view: PluginView, action: PluginAction): Promise<void>
  primaryActionOf(view: PluginView): PluginActionChoice
  canUninstall(view: PluginView): boolean
  canUpdate(view: PluginView): boolean
  toggleActionOf(view: PluginView): PluginActionChoice
  apiBindingOf(view: PluginView): PluginApiBinding
  summaryOf(view: PluginView): string
  localizedText(text: LocalizedText): string
  capabilityLabel(kind: CapabilityKind): string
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
    load,
    open,
    close,
    apply,
    primaryActionOf,
    canUninstall,
    canUpdate,
    toggleActionOf,
    apiBindingOf,
    summaryOf,
    localizedText,
    capabilityLabel,
  }
}
