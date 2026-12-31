import { describe, expect, it } from 'vitest'

import { errorResponse, okResponse, parseRequest } from '../src/core/protocol'

describe('parseRequest', () => {
  it('接受已知消息类型', () => {
    expect(parseRequest({ type: 'ping' })).toEqual({ type: 'ping' })
    expect(parseRequest({ type: 'settings/get' })).toEqual({ type: 'settings/get' })
  })

  it('patch 必须是普通对象', () => {
    expect(parseRequest({ type: 'settings/patch', patch: { theme: 'dark' } })).toEqual({
      type: 'settings/patch',
      patch: { theme: 'dark' },
    })
    expect(parseRequest({ type: 'settings/patch', patch: [] })).toBeNull()
    expect(parseRequest({ type: 'settings/patch' })).toBeNull()
  })

  it('拒绝非法结构', () => {
    expect(parseRequest(null)).toBeNull()
    expect(parseRequest('ping')).toBeNull()
    expect(parseRequest({ type: 'unknown' })).toBeNull()
    expect(parseRequest({})).toBeNull()
  })

  it('plugins/get 无载荷', () => {
    expect(parseRequest({ type: 'plugins/get' })).toEqual({ type: 'plugins/get' })
  })

  it('plugins/action 要求非空 id 与白名单动作', () => {
    expect(
      parseRequest({ type: 'plugins/action', id: 'noah.ext.reader-pro', action: 'install' }),
    ).toEqual({ type: 'plugins/action', id: 'noah.ext.reader-pro', action: 'install' })

    expect(parseRequest({ type: 'plugins/action', id: '', action: 'install' })).toBeNull()
    expect(
      parseRequest({ type: 'plugins/action', id: 'noah.ext.reader-pro', action: 'upgrade' }),
    ).toBeNull()
    expect(parseRequest({ type: 'plugins/action', id: 42, action: 'install' })).toBeNull()
    expect(parseRequest({ type: 'plugins/action', action: 'install' })).toBeNull()
  })
})

describe('响应构造', () => {
  it('成功响应携带数据', () => {
    expect(okResponse({ pong: 1 })).toEqual({ ok: true, data: { pong: 1 } })
  })

  it('失败响应携带错误码与说明', () => {
    expect(errorResponse('bad_request', '未知的消息类型')).toEqual({
      ok: false,
      code: 'bad_request',
      message: '未知的消息类型',
    })
  })
})
