#!/usr/bin/env node
/**
 * 真实浏览器环境验证：popup ↔ background ↔ chrome.storage 链路。
 *
 * 前置条件：
 *   1. 已 `npm run build`，产物在 .output/chrome-mv3；
 *   2. 浏览器已带 `--remote-debugging-port` 启动；
 *   3. Edge 需额外加 `--enable-unsafe-extension-debugging`，否则本脚本的
 *      Extensions.loadUnpacked 会被拒绝（Edge 159 起已忽略 --load-extension 侧载）。
 *
 * 用法：node scripts/verify-extension.mjs [--port 9333] [--extension .output/chrome-mv3]
 * 退出码 0 表示全部断言通过；1 表示有失败项。
 *
 * 覆盖范围：改动即落库、patch 不全量覆盖、关闭重开仍能回读。
 * 不覆盖：默认值口径（由 tests/settings.test.ts 断言 DEFAULT_SETTINGS 与归一规则）。
 */
import { resolve } from 'node:path'

const DEFAULT_PORT = 9333
const DEFAULT_EXTENSION = '.output/chrome-mv3'
const STORAGE_KEY = 'noah:settings'

function parseArgs(argv) {
  const args = { port: DEFAULT_PORT, extension: DEFAULT_EXTENSION }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (flag === '--port' && value) {
      args.port = Number(value)
      i += 1
    } else if (flag === '--extension' && value) {
      args.extension = value
      i += 1
    }
  }
  return args
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function createClient(wsUrl) {
  const ws = new WebSocket(wsUrl)
  let nextId = 1
  const pending = new Map()

  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(`${message.error.message} (${message.error.code})`))
    else entry.resolve(message.result)
  })

  const opened = new Promise((done, fail) => {
    ws.addEventListener('open', () => done())
    ws.addEventListener('error', () => fail(new Error('CDP 连接失败，确认浏览器已开远程调试端口')))
  })

  function send(method, params = {}, sessionId) {
    const id = nextId
    nextId += 1
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    ws.send(JSON.stringify(payload))
    return new Promise((resolveSend, rejectSend) => {
      pending.set(id, { resolve: resolveSend, reject: rejectSend })
    })
  }

  return { ws, opened, send }
}

const READ_DOM = `(() => ({
  greeting: document.querySelector('#greeting')?.textContent ?? null,
  enabled: document.querySelector('#enabled')?.checked ?? null,
  theme: document.querySelector('#theme')?.value ?? null,
  status: document.querySelector('#status')?.textContent ?? null,
  themeOptions: [...document.querySelectorAll('#theme option')].map((node) => node.value),
}))()`

const READ_STORAGE = `(async () => (await chrome.storage.local.get(null)))()`

const PING_BACKGROUND = `(async () => {
  const reply = await chrome.runtime.sendMessage({ type: 'ping' })
  return reply
})()`

const SET_THEME = (value) => `(() => {
  const el = document.querySelector('#theme')
  el.value = ${JSON.stringify(value)}
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return el.value
})()`

const SET_ENABLED = (value) => `(() => {
  const el = document.querySelector('#enabled')
  el.checked = ${value ? 'true' : 'false'}
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return el.checked
})()`

const RESTORE = (snapshot) => `(async () => {
  if (${JSON.stringify(snapshot)} === null) {
    await chrome.storage.local.remove(${JSON.stringify(STORAGE_KEY)})
    return 'removed'
  }
  await chrome.storage.local.set(${JSON.stringify(snapshot)})
  return 'restored'
})()`

async function evaluate(client, sessionId, expression) {
  const result = await client.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  )
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text
    throw new Error(detail)
  }
  return result.result.value
}

async function openPopup(client, extensionId) {
  const created = await client.send('Target.createTarget', {
    url: `chrome-extension://${extensionId}/popup.html`,
  })
  const attached = await client.send('Target.attachToTarget', {
    targetId: created.targetId,
    flatten: true,
  })
  await client.send('Runtime.enable', {}, attached.sessionId)
  await sleep(1200)
  return { targetId: created.targetId, sessionId: attached.sessionId }
}

async function loadExtension(client, extensionPath) {
  try {
    const loaded = await client.send('Extensions.loadUnpacked', { path: extensionPath })
    return { id: loaded.id, mode: 'loadUnpacked' }
  } catch (error) {
    // 已加载过或浏览器不允许热加载时，退回到目标列表里逐个试探 popup.html
    const { targetInfos } = await client.send('Target.getTargets')
    const candidates = [
      ...new Set(
        targetInfos
          .map((info) => info.url)
          .filter((url) => url.startsWith('chrome-extension://'))
          .map((url) => url.split('/')[2]),
      ),
    ]
    for (const candidate of candidates) {
      const probe = await openPopup(client, candidate)
      const found = await evaluate(
        client,
        probe.sessionId,
        `Boolean(document.querySelector('#theme') && document.querySelector('#greeting'))`,
      )
      await client.send('Target.closeTarget', { targetId: probe.targetId })
      if (found) return { id: candidate, mode: 'discovered' }
    }
    throw new Error(`无法定位扩展：${error.message}`, { cause: error })
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const extensionPath = resolve(process.cwd(), args.extension)

  const versionResponse = await fetch(`http://127.0.0.1:${args.port}/json/version`)
  const version = await versionResponse.json()
  console.log(`浏览器：${version.Browser}  端口：${args.port}`)

  const client = createClient(version.webSocketDebuggerUrl)
  await client.opened
  const run = (sessionId, expression) => evaluate(client, sessionId, expression)

  const checks = []
  const record = (name, passed, detail) => {
    checks.push({ name, passed, detail })
    console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  }

  let page = null
  let snapshot

  try {
    const loaded = await loadExtension(client, extensionPath)
    console.log(`扩展 ID：${loaded.id}（${loaded.mode}）`)

    page = await openPopup(client, loaded.id)

    const rawSnapshot = await run(page.sessionId, READ_STORAGE)
    snapshot = rawSnapshot[STORAGE_KEY] ?? null
    const initial = await run(page.sessionId, READ_DOM)

    record(
      'popup 初始渲染结构合理',
      Array.isArray(initial.themeOptions) &&
        initial.themeOptions.length === 3 &&
        initial.themeOptions.includes('auto') &&
        typeof initial.enabled === 'boolean' &&
        typeof initial.greeting === 'string' &&
        initial.greeting.length > 0,
      `theme=${initial.theme} enabled=${initial.enabled} status=${JSON.stringify(initial.status)}`,
    )

    record(
      '初始渲染与已有存储一致',
      snapshot === null ||
        (initial.theme === snapshot.theme && initial.enabled === snapshot.enabled),
      snapshot === null
        ? '存储为空，走默认值'
        : `存储 theme=${snapshot.theme} enabled=${snapshot.enabled}`,
    )

    const pong = await run(page.sessionId, PING_BACKGROUND)
    record(
      'popup → background 请求有响应',
      Boolean(pong && pong.ok === true && typeof pong.data?.pong === 'number'),
      JSON.stringify(pong),
    )

    const targetTheme = initial.theme === 'dark' ? 'light' : 'dark'
    await run(page.sessionId, SET_THEME(targetTheme))
    await sleep(800)
    const afterThemeDom = await run(page.sessionId, READ_DOM)
    const afterThemeStore = (await run(page.sessionId, READ_STORAGE))[STORAGE_KEY] ?? null

    record(
      '改主题后状态提示已保存',
      afterThemeDom.status === '已保存',
      `status=${JSON.stringify(afterThemeDom.status)}`,
    )
    record(
      '改主题后写入存储',
      Boolean(afterThemeStore) && afterThemeStore.theme === targetTheme,
      `存储 theme=${afterThemeStore ? afterThemeStore.theme : 'null'}`,
    )
    record(
      '改主题不清空其他字段',
      Boolean(afterThemeStore) &&
        typeof afterThemeStore.greetingName === 'string' &&
        afterThemeDom.greeting === initial.greeting,
      `greeting=${JSON.stringify(afterThemeDom.greeting)} 存储 greetingName=${afterThemeStore ? afterThemeStore.greetingName : 'null'}`,
    )

    const targetEnabled = !afterThemeStore.enabled
    await run(page.sessionId, SET_ENABLED(targetEnabled))
    await sleep(800)
    const afterToggleDom = await run(page.sessionId, READ_DOM)
    const afterToggleStore = (await run(page.sessionId, READ_STORAGE))[STORAGE_KEY] ?? null

    record(
      '改勾选后状态提示已保存',
      afterToggleDom.status === '已保存',
      `status=${JSON.stringify(afterToggleDom.status)}`,
    )
    record(
      '改勾选后写入存储且保留主题',
      Boolean(afterToggleStore) &&
        afterToggleStore.enabled === targetEnabled &&
        afterToggleStore.theme === targetTheme,
      `存储 enabled=${afterToggleStore ? afterToggleStore.enabled : 'null'} theme=${afterToggleStore ? afterToggleStore.theme : 'null'}`,
    )

    await client.send('Target.closeTarget', { targetId: page.targetId })
    page = await openPopup(client, loaded.id)
    const reopened = await run(page.sessionId, READ_DOM)
    const reopenedStore = (await run(page.sessionId, READ_STORAGE))[STORAGE_KEY] ?? null

    record(
      '重开 popup 回读已落库的值',
      reopened.theme === reopenedStore.theme && reopened.enabled === reopenedStore.enabled,
      `渲染 theme=${reopened.theme} enabled=${reopened.enabled}`,
    )
    record(
      '重开 popup 未出现读取失败',
      typeof reopened.status === 'string' && !reopened.status.startsWith('读取失败'),
      `status=${JSON.stringify(reopened.status)}`,
    )

    const restoreResult = await run(page.sessionId, RESTORE(snapshot))
    console.log(`存储恢复：${restoreResult}`)
  } finally {
    if (page) {
      await client.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {})
    }
    client.ws.close()
  }

  const failed = checks.filter((check) => !check.passed)
  console.log(`\n结果：${checks.length - failed.length}/${checks.length} 项通过`)
  if (failed.length > 0) {
    console.log(`失败项：${failed.map((check) => check.name).join('、')}`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(`验证中断：${error.message}`)
  process.exitCode = 1
})
