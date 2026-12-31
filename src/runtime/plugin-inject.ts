import { browser } from 'wxt/browser'

import {
  buildInjectRegistrations,
  pluginIdOfRegistration,
  type InjectRegistration,
} from '@/core/plugin-inject'
import type { PluginView } from '@/core/plugins'

/**
 * 注入能力的执行层：把 `buildInjectRegistrations()` 的结果落到 `browser.scripting`。
 *
 * 三件事必须同时成立才算「干净」：启用即注册、停用/卸载即注销、每次重建前先清掉
 * 上一轮带前缀的注册——`contextMenus` 的老路（removeAll 再建）在这里换成「按前缀删」，
 * 因为我们不能误删别的扩展/静态注册项。
 *
 * **MV2（Firefox）没有 `scripting` API**，所以这一层在 MV2 上返回 `supported: false`：
 * 注入能力保持挂起而不是假装成功。MV2 要的是导航期 `tabs.executeScript` 的另一套实现，
 * 见 `docs/plugin-system.md` §8.2。
 */

/** MV3 才有 `scripting.registerContentScripts`；MV2 走另一套（本期不做）。 */
export const SUPPORTS_INJECT = Number(import.meta.env.MANIFEST_VERSION) === 3

/**
 * 注册表接口：把 `browser.scripting` 收窄成三个动作，测试可以直接给内存实现，
 * 不必 mock 整个 `browser`。
 */
export interface ContentScriptRegistry {
  list(): Promise<string[]>
  unregister(ids: readonly string[]): Promise<void>
  register(items: readonly InjectRegistration[]): Promise<void>
}

/** 真实实现；MV2 返回 null，调用方据此判「不支持」。 */
export function createScriptingRegistry(): ContentScriptRegistry | null {
  if (!SUPPORTS_INJECT) {
    return null
  }

  return {
    async list() {
      const registered = await browser.scripting.getRegisteredContentScripts()

      return registered.map((item) => item.id)
    },

    async unregister(ids) {
      if (ids.length === 0) {
        return
      }

      await browser.scripting.unregisterContentScripts({ ids: [...ids] })
    },

    async register(items) {
      if (items.length === 0) {
        return
      }

      // `world` 显式写死 ISOLATED：插件脚本不该拿到页面的 JS 环境。
      // 清单允许「只有样式」或「只有脚本」，而 `RegisteredContentScript` 要求至少命中
      // 一个内容字段，所以空的那侧干脆不写，而不是递一个空数组过去。
      const scripts = items.map((item) => {
        const base = {
          id: item.id,
          matches: [...item.matches],
          runAt: 'document_idle' as const,
          world: 'ISOLATED' as const,
          persistAcrossSessions: true,
        }

        return item.js.length > 0
          ? { ...base, js: [...item.js], ...(item.css.length > 0 ? { css: [...item.css] } : {}) }
          : { ...base, css: [...item.css] }
      })

      await browser.scripting.registerContentScripts(scripts)
    },
  }
}

export interface InjectSyncResult {
  readonly supported: boolean
  readonly registered: readonly string[]
}

/**
 * 按当前插件安装态与已授 origin 重建注册表（幂等）。
 *
 * 顺序固定为「先注销全部旧项，再注册新项」：`registerContentScripts` 对已存在的 id 会报错，
 * 且先删后建能保证 `matches` / `js` / `css` 与清单完全一致，不留下旧版本的残留。
 */
export async function syncPluginInjections(
  views: readonly PluginView[],
  registry: ContentScriptRegistry | null = createScriptingRegistry(),
  granted: readonly string[] | null = null,
): Promise<InjectSyncResult> {
  if (!registry) {
    return { supported: false, registered: [] }
  }

  const origins = granted ?? (await readGrantedOrigins())
  const registrations = buildInjectRegistrations(views, origins, true)
  const stale = (await registry.list()).filter((id) => pluginIdOfRegistration(id) !== null)

  await registry.unregister(stale)
  await registry.register(registrations)

  return { supported: true, registered: registrations.map((item) => item.id) }
}

/** 已授 origin 列表；`permissions.getAll()` 的 `origins` 就是 `matches` 的授权形态。 */
export async function readGrantedOrigins(): Promise<string[]> {
  const all = await browser.permissions.getAll()

  return [...(all.origins ?? [])]
}

/**
 * 申请一组 origin 授权。**必须在用户手势里调用**（按钮点击链路），
 * background 的自动触发一律不会成功。
 */
export async function requestHostPermission(origins: readonly string[]): Promise<boolean> {
  if (origins.length === 0) {
    return true
  }

  try {
    return await browser.permissions.request({ origins: [...origins] })
  } catch (error) {
    console.warn('[Noah] permissions.request 失败', error)

    return false
  }
}
