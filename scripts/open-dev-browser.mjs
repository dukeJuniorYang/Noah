#!/usr/bin/env node
/**
 * 开发期一键装载：把 dev 产物装进浏览器并打开 popup。
 *
 * 为什么需要它：本机只有 Edge，且 Edge 159 起忽略 `--load-extension`，
 * `wxt dev`（web-ext）无法自动侧载扩展，只会提示手动「加载已解压的扩展」。
 * 本脚本用 CDP `Extensions.loadUnpacked` 完成装载，让 dev 产物与 HMR 可用。
 *
 * 用法（先在一个终端跑 `npm run dev:edge`，再在另一个终端）：
 *   node scripts/open-dev-browser.mjs [--port 9334] [--extension .output/edge-mv3-dev]
 *
 * 行为：若 CDP 不可达则自行拉起 Edge（独立 profile，不影响日常浏览器），
 *      装载扩展、打开 popup 后退出；浏览器与 dev server 保持运行。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const DEFAULT_PORT = 9334
const DEFAULT_EXTENSION = '.output/edge-mv3-dev'
const DEFAULT_EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

function parseArgs(argv) {
  const args = { port: DEFAULT_PORT, extension: DEFAULT_EXTENSION, edge: DEFAULT_EDGE }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (!value) break
    if (flag === '--port') {
      args.port = Number(value)
      i += 1
    } else if (flag === '--extension') {
      args.extension = value
      i += 1
    } else if (flag === '--edge') {
      args.edge = value
      i += 1
    }
  }
  return args
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function fetchVersion(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(1500),
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

async function ensureBrowser({ port, edge }) {
  const existing = await fetchVersion(port)
  if (existing) return existing

  if (!existsSync(edge)) throw new Error(`找不到浏览器：${edge}`)

  const profile = resolve(process.cwd(), '.wxt/dev-profile')
  const child = spawn(
    edge,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore' },
  )
  child.unref()

  for (let i = 0; i < 20; i += 1) {
    const version = await fetchVersion(port)
    if (version) return version
    await sleep(500)
  }
  throw new Error(`浏览器启动了但 ${port} 端口未就绪，检查 ${edge} 是否可执行`)
}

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
    ws.addEventListener('error', () => fail(new Error('CDP 连接失败')))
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

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const extensionPath = resolve(process.cwd(), args.extension)

  if (!existsSync(extensionPath)) {
    throw new Error(`dev 产物不存在：${extensionPath}（先在另一个终端跑 npm run dev:edge）`)
  }

  const version = await ensureBrowser(args)
  console.log(`浏览器：${version.Browser}  端口：${args.port}`)

  const client = createClient(version.webSocketDebuggerUrl)
  await client.opened

  let extensionId
  try {
    const loaded = await client.send('Extensions.loadUnpacked', { path: extensionPath })
    extensionId = loaded.id
  } catch (error) {
    throw new Error(
      `装载失败：${error.message}（确认 Edge 带 --enable-unsafe-extension-debugging）`,
      { cause: error },
    )
  }

  const { targetId } = await client.send('Target.createTarget', {
    url: `chrome-extension://${extensionId}/popup.html`,
  })
  await client.send('Target.activateTarget', { targetId })
  client.ws.close()

  console.log(`扩展 ID：${extensionId}`)
  console.log(`popup：chrome-extension://${extensionId}/popup.html`)
  console.log('dev server 与浏览器保持运行；改 App.vue 后由 HMR 推送到这个 popup。')
}

main().catch((error) => {
  console.error(`中断：${error.message}`)
  process.exitCode = 1
})
