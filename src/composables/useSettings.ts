import { computed, onUnmounted, ref, type ComputedRef, type Ref } from 'vue'

import { buildUndoPatch, DEFAULT_SETTINGS, type Settings } from '@/core/settings'
import { request } from '@/runtime/messaging'
import { copy } from '@/utils/copy'

/**
 * 设置状态机：即改即存 + 可撤销。
 *
 * 约定：
 * - 每次 `patch` 立即写库，成功后把「变更前的值」收成反向 patch；
 * - 撤销窗口长度取**服务端返回的最新设置**里的 `undoSeconds`，改时长后立刻生效；
 * - 任何一次新改动都会重置窗口，失败则回读真实值，避免界面与库不一致。
 */

export type SaveState = 'idle' | 'saving' | 'saved' | 'undone' | 'failed'

export interface UseSettings {
  readonly settings: Ref<Settings>
  readonly state: Ref<SaveState>
  readonly statusText: ComputedRef<string>
  readonly canUndo: ComputedRef<boolean>
  load(): Promise<void>
  patch(next: Record<string, unknown>): Promise<void>
  undo(): Promise<void>
}

export function useSettings(): UseSettings {
  const settings = ref<Settings>({ ...DEFAULT_SETTINGS })
  const state = ref<SaveState>('idle')
  const errorMessage = ref('')
  const undoPatch = ref<Record<string, unknown> | null>(null)

  let undoTimer: ReturnType<typeof setTimeout> | undefined
  let noticeTimer: ReturnType<typeof setTimeout> | undefined

  const canUndo = computed(() => undoPatch.value !== null)

  const statusText = computed(() => {
    switch (state.value) {
      case 'saving':
        return copy.popup.saving
      case 'saved':
        return copy.popup.saved
      case 'undone':
        return copy.popup.undoDone
      case 'failed':
        return errorMessage.value
          ? `${copy.popup.saveFailed}：${errorMessage.value}`
          : copy.popup.saveFailed
      default:
        return ''
    }
  })

  function stopUndoTimer(): void {
    if (undoTimer !== undefined) {
      clearTimeout(undoTimer)
      undoTimer = undefined
    }
  }

  function stopNoticeTimer(): void {
    if (noticeTimer !== undefined) {
      clearTimeout(noticeTimer)
      noticeTimer = undefined
    }
  }

  function closeUndo(): void {
    stopUndoTimer()
    undoPatch.value = null
  }

  function startUndoTimer(seconds: number): void {
    stopUndoTimer()
    undoTimer = setTimeout(
      () => {
        undoPatch.value = null

        if (state.value === 'saved') {
          state.value = 'idle'
        }
      },
      Math.max(1, seconds) * 1000,
    )
  }

  function startNoticeTimer(): void {
    stopNoticeTimer()
    noticeTimer = setTimeout(() => {
      if (state.value === 'undone') {
        state.value = 'idle'
      }
    }, 1500)
  }

  async function load(): Promise<void> {
    const response = await request<Settings>({ type: 'settings/get' })

    if (response.ok) {
      settings.value = response.data
      errorMessage.value = ''

      return
    }

    state.value = 'failed'
    errorMessage.value = response.message
  }

  async function patch(next: Record<string, unknown>): Promise<void> {
    const previous = settings.value

    state.value = 'saving'

    const response = await request<Settings>({ type: 'settings/patch', patch: next })

    if (!response.ok) {
      state.value = 'failed'
      errorMessage.value = response.message
      // 以库为准回读，避免界面停在未生效的取值上
      await load()

      return
    }

    settings.value = response.data
    state.value = 'saved'
    errorMessage.value = ''
    undoPatch.value = buildUndoPatch(previous, next)
    startUndoTimer(response.data.undoSeconds)
  }

  async function undo(): Promise<void> {
    const inverse = undoPatch.value

    if (!inverse) {
      return
    }

    closeUndo()
    state.value = 'saving'

    const response = await request<Settings>({ type: 'settings/patch', patch: inverse })

    if (!response.ok) {
      state.value = 'failed'
      errorMessage.value = response.message

      return
    }

    settings.value = response.data
    state.value = 'undone'
    errorMessage.value = ''
    startNoticeTimer()
  }

  onUnmounted(() => {
    stopUndoTimer()
    stopNoticeTimer()
  })

  return { settings, state, statusText, canUndo, load, patch, undo }
}
