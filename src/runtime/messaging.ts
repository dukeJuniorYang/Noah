import {
  errorResponse,
  isResponseMessage,
  parseRequest,
  type RequestMessage,
  type ResponseMessage,
} from '../core/protocol'

/**
 * 消息适配层：入口之间的唯一通道。
 *
 * 出站统一走 `request`，入站统一走 `onRequest`；两侧都不直接碰
 * `browser.runtime`，便于以后替换成 content / options 上下文复用。
 */

export type RequestHandler = (message: RequestMessage) => Promise<ResponseMessage> | ResponseMessage

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 发请求；后台无响应或抛错时收敛成 `internal` 失败，不向上抛。 */
export async function request<T = unknown>(message: RequestMessage): Promise<ResponseMessage<T>> {
  try {
    const response: unknown = await browser.runtime.sendMessage(message)

    if (!isResponseMessage(response)) {
      return errorResponse('internal', '后台返回结构非法')
    }

    return response as ResponseMessage<T>
  } catch (error) {
    return errorResponse('internal', toErrorMessage(error))
  }
}

/** 注册入站处理；结构不合法的消息直接回 `bad_request`，不进业务分支。 */
export function onRequest(handler: RequestHandler): void {
  browser.runtime.onMessage.addListener((raw: unknown) => {
    const parsed = parseRequest(raw)

    if (!parsed) {
      return Promise.resolve(errorResponse('bad_request', '未知的消息类型'))
    }

    return Promise.resolve(handler(parsed))
  })
}
