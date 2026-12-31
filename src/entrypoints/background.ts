import {
  errorResponse,
  okResponse,
  type RequestMessage,
  type ResponseMessage,
} from '@/core/protocol'
import { applySettingsPatch } from '@/core/settings'
import { installContextMenus, registerContextMenuHandlers } from '@/runtime/context-menu'
import { onRequest } from '@/runtime/messaging'
import { createPluginRepository } from '@/runtime/plugin-storage'
import { createSettingsRepository, migrateLegacySettings, settingsItem } from '@/runtime/storage'

/**
 * 构建目标指纹（N-15）：WXT 在构建期注入 `import.meta.env.BROWSER` / `MANIFEST_VERSION`，
 * 运行时打出来才能在控制台直接分辨「当前跑的是 chrome-mv3 还是 firefox-mv2」。
 */
const BUILD_TARGET = {
  browser: import.meta.env.BROWSER,
  manifestVersion: Number(import.meta.env.MANIFEST_VERSION),
} as const

export default defineBackground(() => {
  const settings = createSettingsRepository()
  const plugins = createPluginRepository()

  console.info(
    `[Noah] build target browser=${BUILD_TARGET.browser} manifest=v${BUILD_TARGET.manifestVersion}`,
  )

  // 启动顺序：先把旧键迁到 `local:noahSettings`，再按真实设置建右键菜单。
  void (async () => {
    const migrated = await migrateLegacySettings()

    if (migrated === 'migrated') {
      console.info('[Noah] 设置已从 noah:settings 迁移到 local:noahSettings')
    }

    await installContextMenus(settings)
  })()

  registerContextMenuHandlers(settings)

  // 任何来源（popup / options / 右键菜单）写了设置，都同步菜单勾选态。
  settingsItem.watch(() => {
    void installContextMenus(settings)
  })

  onRequest(async (message: RequestMessage): Promise<ResponseMessage> => {
    switch (message.type) {
      case 'ping':
        return okResponse({ pong: Date.now() })

      case 'settings/get':
        return okResponse(await settings.read())

      case 'settings/patch': {
        const current = await settings.read()

        return okResponse(await settings.write(applySettingsPatch(current, message.patch)))
      }

      case 'plugins/get':
        return okResponse({ plugins: await plugins.list() })

      case 'plugins/action': {
        const result = await plugins.apply(message.id, message.action)

        if (!result) {
          return errorResponse('bad_request', `未知插件：${message.id}`)
        }

        return okResponse({ plugin: result.view, applied: result.applied })
      }

      default:
        return errorResponse('bad_request', '未处理的消息类型')
    }
  })

  console.log('[Noah] background ready', browser.runtime.id)
})
