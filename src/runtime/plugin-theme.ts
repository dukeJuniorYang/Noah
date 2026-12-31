import { resolveThemeApplication, type ThemeApplication } from '@/core/plugin-abilities'
import { isPluginStoreChange, type PluginView } from '@/core/plugins'

import { request } from './messaging'

/**
 * 主题能力落地：把启用的主题插件 token 写到 `document.documentElement`。
 *
 * 撤销靠两件事保证干净：① 逐项 `removeProperty` 上一轮应用过的名字（不整表重置，
 * 免得把 tokens.css 的默认值也删了）；② `data-plugin-theme` 同时移除。
 * 页面侧只做「读视图 → 应用」，不做任何状态判断，判断都在 `src/core/plugin-abilities.ts`。
 *
 * 变更感知走原生 `storage.onChanged` 而不是仓储的 `watch()`：后者会把随包清单
 * 一起链进每个页面 chunk（实测四页共多 23 kB），而这里只需要一个键名判断。
 */

export const THEME_ROOT_ATTRIBUTE = 'data-plugin-theme'

/**
 * 把一次主题计算结果刷到 `<html>` 上，返回本轮真正设置过的 token 名，
 * 供下一轮精确撤销。纯 DOM 操作，不做 I/O。
 */
export function applyThemeToRoot(
  root: HTMLElement,
  application: ThemeApplication,
  previous: readonly string[],
): string[] {
  const next = Object.keys(application.tokens)

  for (const name of previous) {
    if (!next.includes(name)) {
      root.style.removeProperty(name)
    }
  }

  for (const [name, value] of Object.entries(application.tokens)) {
    root.style.setProperty(name, value)
  }

  if (application.ids.length > 0) {
    root.setAttribute(THEME_ROOT_ATTRIBUTE, application.ids.join(' '))
  } else {
    root.removeAttribute(THEME_ROOT_ATTRIBUTE)
  }

  return next
}

async function readPluginViews(): Promise<PluginView[] | null> {
  const response = await request<{ plugins: PluginView[] }>({ type: 'plugins/get' })

  return response.ok ? response.data.plugins : null
}

/**
 * 在页面入口调用一次：立刻按当前安装态应用主题，之后订阅插件存储变化自动重算。
 *
 * 首屏不等消息往返——先同步应用空结果（清掉可能残留的属性），再异步补上真实主题，
 * 避免页面在消息返回前闪一下默认配色。
 */
export function mountPluginTheme(): void {
  let applied: string[] = []

  const sync = async () => {
    const views = await readPluginViews()

    if (!views) {
      return
    }

    applied = applyThemeToRoot(document.documentElement, resolveThemeApplication(views), applied)
  }

  applyThemeToRoot(document.documentElement, { tokens: {}, ids: [] }, applied)
  void sync()

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && isPluginStoreChange(changes as Record<string, unknown>)) {
      void sync()
    }
  })
}
