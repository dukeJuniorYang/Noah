import { applySettingsPatch, type Settings } from '@/core/settings'
import { copy } from '@/utils/copy'

import type { SettingsRepository } from './storage'

/**
 * 右键菜单：不引入新权限以外的能力，只有四组动作——总开关、主题、打开设置、打开插件市场。
 *
 * 菜单是「无界面状态」的入口，所以改动直接落库、不提供撤销（撤销只在有 toast 的界面里给）。
 * MV3 的 service worker 每次启动都会重跑注册逻辑，因此统一 removeAll 再建，保证幂等。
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

/** 纯函数：给定设置生成完整菜单树，便于按状态重建。 */
export function buildContextMenus(settings: Settings): MenuItem[] {
  return [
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
}

/** 按当前设置（重建）菜单树。 */
export async function installContextMenus(repository: SettingsRepository): Promise<void> {
  const settings = await repository.read()

  await browser.contextMenus.removeAll()

  for (const item of buildContextMenus(settings)) {
    try {
      browser.contextMenus.create(item)
    } catch (error) {
      // 单条创建失败（重复 id 等）不应阻断其余菜单项
      console.warn('[Noah] contextMenus.create 失败', item.id, error)
    }
  }
}

/** 注册点击处理：总开关 / 主题 / 打开设置 / 打开插件市场；每次改动后按最新设置重建菜单勾选态。 */
export function registerContextMenuHandlers(repository: SettingsRepository): void {
  browser.contextMenus.onClicked.addListener((info) => {
    void handleContextMenuClick(repository, String(info.menuItemId))
  })
}

export async function handleContextMenuClick(
  repository: SettingsRepository,
  menuItemId: string,
): Promise<void> {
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

  await installContextMenus(repository)
}
