import { pluginIdOfMenu } from '@/core/plugin-abilities'
import {
  buildPluginApiCommandChains,
  resolvePluginApiMenuTarget,
  type PluginApiCommandChain,
} from '@/core/plugin-api'
import { applySettingsPatch, DEFAULT_SETTINGS, type Settings } from '@/core/settings'
import type { CommandAction } from '@/core/plugins'
import { currentPluginLocale } from '@/utils/locale'
import { copy } from '@/utils/copy'

import type { PluginRepository } from './plugin-storage'
import { createNoteRepository } from './note-storage'
import { runHostService } from './plugin-host-services'
import { sweepIdleTabs } from './tab-suspender'
import { clampIdleMinutes, SUSPENSION_IDLE_SETTING_KEY } from '@/core/tab-suspender'
import type { SettingsRepository } from './storage'

/**
 * 右键菜单：只有四组动作——总开关、主题、打开设置、打开插件市场。
 *
 * 菜单是「无界面状态」的入口，所以改动直接落库、不提供撤销（撤销只在有 toast 的界面里给）。
 * MV3 的 service worker 每次启动都会重跑注册逻辑，因此统一 removeAll 再建，保证幂等。
 *
 * M5-4 起多加一段：**已启用且声明了 `command` 能力的插件**各出一项（`noah:plugin:<id>`），
 * 点击执行清单里那个预定义动作——插件不提供代码，只声明意图。停用即从菜单消失。
 *
 * M5-5 起再进一步：声明了 `consumes` 的插件，其菜单项变成**父项**，子项是本插件引用的
 * 别家 API（`noah:plugin:<id>:api:<api>`），点击执行的是**提供方**声明的端点。
 *
 * M5-6 起端点分两类：`command` 仍走预定义动作；`service` 由宿主执行内置服务并回值。
 * 菜单点击拿不到返回值可用处，但 `notes.append` 这类**有真实副作用**的服务在菜单里点一下
 * 就是「记一条便签」，副作用本身可观测。
 */

export const CONTEXT_MENU_IDS = {
  toggle: 'noah:toggle',
  theme: 'noah:theme',
  themeAuto: 'noah:theme:auto',
  themeLight: 'noah:theme:light',
  themeDark: 'noah:theme:dark',
  options: 'noah:options',
  market: 'noah:market',
} as const

/** 菜单标题走 `copy`（即当前 locale 的 messages.json），菜单结构本身与语言无关。 */
const MENU_TITLES = {
  toggle: copy.menu.toggle,
  theme: copy.popup.theme,
  themeAuto: copy.popup.themeAuto,
  themeLight: copy.popup.themeLight,
  themeDark: copy.popup.themeDark,
  options: copy.menu.openOptions,
  market: copy.market.openInTab,
} as const

type ContextType = Parameters<typeof browser.contextMenus.create>[0]['contexts']

const CONTEXTS: ContextType = ['action', 'page']

type MenuItem = Parameters<typeof browser.contextMenus.create>[0]

/** 纯函数：给定设置与插件命令生成完整菜单树，便于按状态重建。 */
export function buildContextMenus(
  settings: Settings,
  chains: readonly PluginApiCommandChain[] = [],
): MenuItem[] {
  const items: MenuItem[] = [
    {
      id: CONTEXT_MENU_IDS.toggle,
      title: MENU_TITLES.toggle,
      type: 'checkbox',
      checked: settings.enabled,
      contexts: CONTEXTS,
    },
    {
      id: CONTEXT_MENU_IDS.theme,
      title: MENU_TITLES.theme,
      contexts: CONTEXTS,
    },
    {
      id: CONTEXT_MENU_IDS.themeAuto,
      parentId: CONTEXT_MENU_IDS.theme,
      title: MENU_TITLES.themeAuto,
      type: 'radio',
      checked: settings.theme === 'auto',
      contexts: CONTEXTS,
    },
    {
      id: CONTEXT_MENU_IDS.themeLight,
      parentId: CONTEXT_MENU_IDS.theme,
      title: MENU_TITLES.themeLight,
      type: 'radio',
      checked: settings.theme === 'light',
      contexts: CONTEXTS,
    },
    {
      id: CONTEXT_MENU_IDS.themeDark,
      parentId: CONTEXT_MENU_IDS.theme,
      title: MENU_TITLES.themeDark,
      type: 'radio',
      checked: settings.theme === 'dark',
      contexts: CONTEXTS,
    },
    { id: 'noah:separator', type: 'separator', contexts: CONTEXTS },
    {
      id: CONTEXT_MENU_IDS.options,
      title: MENU_TITLES.options,
      contexts: CONTEXTS,
    },
    {
      id: CONTEXT_MENU_IDS.market,
      title: MENU_TITLES.market,
      contexts: CONTEXTS,
    },
  ]

  if (chains.length > 0) {
    items.push({ id: 'noah:separator:plugins', type: 'separator', contexts: CONTEXTS })

    for (const chain of chains) {
      items.push({
        id: chain.menuId,
        title: chain.title,
        // 有子项时 Chrome 会自动把它渲染成子菜单入口；显式写 type 反而会被拒。
        contexts: CONTEXTS,
      })

      for (const child of chain.children) {
        items.push({
          id: child.menuId,
          parentId: chain.menuId,
          title: child.title,
          contexts: CONTEXTS,
        })
      }
    }
  }

  return items
}

/** 按当前设置与插件安装态（重建）菜单树。 */
export async function installContextMenus(
  repository: SettingsRepository,
  plugins: PluginRepository,
): Promise<void> {
  const settings = await repository.read()
  const chains = buildPluginApiCommandChains(await plugins.list(), currentPluginLocale())

  await browser.contextMenus.removeAll()

  for (const item of buildContextMenus(settings, chains)) {
    try {
      browser.contextMenus.create(item)
    } catch (error) {
      // 单条创建失败（重复 id 等）不应阻断其余菜单项
      console.warn('[Noah] contextMenus.create 失败', item.id, error)
    }
  }
}

/** 注册点击处理：总开关 / 主题 / 打开设置 / 打开插件市场 / 插件命令；改动后按最新状态重建菜单。 */
export function registerContextMenuHandlers(
  repository: SettingsRepository,
  plugins: PluginRepository,
): void {
  browser.contextMenus.onClicked.addListener((info) => {
    void handleContextMenuClick(repository, plugins, String(info.menuItemId))
  })
}

export async function handleContextMenuClick(
  repository: SettingsRepository,
  plugins: PluginRepository,
  menuItemId: string,
): Promise<void> {
  const chains = buildPluginApiCommandChains(await plugins.list(), currentPluginLocale())
  const apiTarget = resolvePluginApiMenuTarget(menuItemId, chains)

  if (apiTarget) {
    if (apiTarget.kind === 'command' && apiTarget.action) {
      await executeCommandAction(apiTarget.action, repository, plugins, apiTarget.consumerId)

      return
    }

    if (apiTarget.kind === 'service' && apiTarget.service) {
      // 服务可能写宿主存储（便签），但菜单点击后没有可展示结果的界面，静默执行即可
      const result = await runHostService(apiTarget.service, {
        settings: await repository.read(),
        views: await plugins.list(),
        input: apiTarget.input,
        source: apiTarget.providerId,
        notes: createNoteRepository(),
      })

      if (!result.ok) {
        console.warn('[Noah] 插件服务执行失败', apiTarget.api, result.error)
      }
    }

    return
  }

  const pluginId = pluginIdOfMenu(menuItemId)

  if (pluginId) {
    await runPluginCommand(plugins, pluginId, repository)

    return
  }

  if (menuItemId === CONTEXT_MENU_IDS.options) {
    await browser.runtime.openOptionsPage()

    return
  }

  if (menuItemId === CONTEXT_MENU_IDS.market) {
    await browser.tabs.create({ url: browser.runtime.getURL('/market.html') })

    return
  }

  const themeByMenuId: Record<string, Settings['theme']> = {
    [CONTEXT_MENU_IDS.themeAuto]: 'auto',
    [CONTEXT_MENU_IDS.themeLight]: 'light',
    [CONTEXT_MENU_IDS.themeDark]: 'dark',
  }

  const current = await repository.read()

  if (menuItemId === CONTEXT_MENU_IDS.toggle) {
    await repository.write(applySettingsPatch(current, { enabled: !current.enabled }))
  } else if (menuItemId in themeByMenuId) {
    await repository.write(applySettingsPatch(current, { theme: themeByMenuId[menuItemId] }))
  } else {
    return
  }

  await installContextMenus(repository, plugins)
}

/**
 * 执行插件声明的预定义动作。**插件不提供代码**，四个动作都是宿主既有能力：
 * 打开设置页 / 打开市场页 / 翻转总开关 / 恢复默认设置。
 *
 * 未知 id（插件已从包内移除但菜单还没重建）直接忽略，不抛错。
 */
export async function runPluginCommand(
  plugins: PluginRepository,
  pluginId: string,
  settings: SettingsRepository,
): Promise<void> {
  const chain = buildPluginApiCommandChains(await plugins.list(), currentPluginLocale()).find(
    (item) => item.pluginId === pluginId,
  )

  if (!chain) {
    return
  }

  await executeCommandAction(chain.action, settings, plugins, pluginId)
}

/** 四个预定义动作的唯一执行点：顶层菜单项与跨插件 API 子项都从这里出去。 */
async function executeCommandAction(
  action: CommandAction,
  settings: SettingsRepository,
  plugins: PluginRepository,
  pluginId?: string,
): Promise<void> {
  switch (action) {
    case 'open-options':
      await browser.runtime.openOptionsPage()

      return

    case 'open-market':
      await browser.tabs.create({ url: browser.runtime.getURL('/market.html') })

      return

    case 'toggle-enabled': {
      const current = await settings.read()

      await settings.write(applySettingsPatch(current, { enabled: !current.enabled }))

      break
    }

    case 'reset-settings': {
      await settings.write(DEFAULT_SETTINGS)

      break
    }

    // 整理闲置标签（M7-5）：唯一一个「真的动了浏览器状态」的预定义动作。
    // 阈值取发起这条命令的插件自己的 idle-minutes，缺省由 clampIdleMinutes 收敛。
    case 'sweep-idle-tabs': {
      const views = await plugins.list()
      const configured = views
        .find((view) => view.id === pluginId)
        ?.settings.find((setting) => setting.key === SUSPENSION_IDLE_SETTING_KEY)?.value

      await sweepIdleTabs(clampIdleMinutes(configured))

      break
    }

    default:
      return
  }

  await installContextMenus(settings, plugins)
}
