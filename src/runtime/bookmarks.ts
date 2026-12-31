/**
 * 书签读取（`bookmarks` 权限）：只负责把浏览器 API 的结果交给纯函数层。
 *
 * 权限缺失、接口抛错（例如被企业策略禁用）时统一返回空数组，
 * 界面落到空态提示，而不是白屏或未捕获的 rejection。
 */

import { DOCK_LIMIT, flattenBookmarks, type BookmarkNode, type DockItem } from '@/core/newtab'

/** 读一次书签树，摊平成 Dock 项。 */
export async function readDockItems(limit = DOCK_LIMIT): Promise<DockItem[]> {
  try {
    const tree = (await browser.bookmarks.getTree()) as unknown as BookmarkNode[]

    return flattenBookmarks(tree, limit)
  } catch {
    return []
  }
}

/**
 * 订阅书签变化（新增 / 删除 / 改名 / 移动），返回取消订阅的函数。
 * 新标签页常在后台标签里开着，Dock 需要跟着书签实时变。
 */
export function watchBookmarks(onChange: () => void): () => void {
  const api = browser.bookmarks
  const handler = (): void => onChange()

  api.onCreated.addListener(handler)
  api.onRemoved.addListener(handler)
  api.onChanged.addListener(handler)
  api.onMoved.addListener(handler)

  return () => {
    api.onCreated.removeListener(handler)
    api.onRemoved.removeListener(handler)
    api.onChanged.removeListener(handler)
    api.onMoved.removeListener(handler)
  }
}
