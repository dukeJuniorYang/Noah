import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue'

import { filterDockItems, type DockItem } from '@/core/newtab'
import { readDockItems, watchBookmarks } from '@/runtime/bookmarks'

/**
 * Dock 状态：书签读取 + 搜索筛选 + 打开行为。
 *
 * 约定：
 * - 首屏读一次书签树，之后靠 `bookmarks` 事件增量刷新（改名、增删、移动都会触发）；
 * - 打开行为保持「新标签页」的直觉：普通点击在当前标签打开，⌘/Ctrl/Shift 点击开新标签；
 * - 时钟、缩放、图标配色不在这一层，界面组件各自按纯函数算。
 */

export interface UseDock {
  /** 全部 Dock 项（未筛选）。 */
  readonly items: Ref<DockItem[]>
  /** 按搜索词筛选后的 Dock 项，Dock 只渲染这一份。 */
  readonly matched: ComputedRef<DockItem[]>
  /** 首屏是否还在读书签（空态提示要等读完再显示，避免闪一下）。 */
  readonly loading: Ref<boolean>
  reload(): Promise<void>
  open(item: DockItem, newTab?: boolean): void
}

/**
 * @param query 可选的搜索词；不传时 `matched` 就是全部项（MacDock 版新标签页的
 *   搜索框在聚焦面板里自己持有状态，这一层不需要全局 query）。
 */
export function useDock(query?: Ref<string>): UseDock {
  const items = ref<DockItem[]>([])
  const loading = ref(true)

  let stopWatching: (() => void) | undefined

  const matched = computed(() => (query ? filterDockItems(items.value, query.value) : items.value))

  async function reload(): Promise<void> {
    items.value = await readDockItems()
    loading.value = false
  }

  function open(item: DockItem, newTab = false): void {
    if (newTab) {
      void browser.tabs.create({ url: item.url })

      return
    }

    // 新标签页里打开书签就是「离开这一页」，与浏览器自带新标签页的行为一致
    location.href = item.url
  }

  onMounted(() => {
    void reload()
    stopWatching = watchBookmarks(() => void reload())
  })

  onUnmounted(() => stopWatching?.())

  return { items, matched, loading, reload, open }
}
