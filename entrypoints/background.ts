import {
  errorResponse,
  okResponse,
  type RequestMessage,
  type ResponseMessage,
} from '../src/core/protocol'
import { applySettingsPatch } from '../src/core/settings'
import { onRequest } from '../src/runtime/messaging'
import { createBrowserSettingsRepository } from '../src/runtime/storage'

export default defineBackground(() => {
  const settings = createBrowserSettingsRepository()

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
