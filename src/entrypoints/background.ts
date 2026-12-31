import {
  errorResponse,
  okResponse,
  type RequestMessage,
  type ResponseMessage,
} from '@/core/protocol'
import { applySettingsPatch } from '@/core/settings'
import { installContextMenus, registerContextMenuHandlers } from '@/runtime/context-menu'
import { onRequest } from '@/runtime/messaging'
import { createSettingsRepository, migrateLegacySettings, settingsItem } from '@/runtime/storage'

export default defineBackground(() => {
  const settings = createSettingsRepository()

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

      default:
        return errorResponse('bad_request', '未处理的消息类型')
    }
  })

  console.log('[Noah] background ready', browser.runtime.id)
})
