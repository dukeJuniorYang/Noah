#!/usr/bin/env node
/**
 * 商店截图：把四个界面按商店要求拍成 PNG（M8-5）。
 *
 * 前置条件与 `verify-extension.mjs` 完全一致：先 `npm run build`，再用带调试端口的
 * **全新 profile** 启动浏览器并侧载 `.output/chrome-mv3`。
 *
 * 用法：
 *   node scripts/capture-store-shots.mjs --port 9373 --locale zh-CN
 *   node scripts/capture-store-shots.mjs --port 9375 --locale en-US
 *
 * 产出（默认写到 `docs/store/screenshots/<locale>/`）：
 *   `01-popup.png`（按页面自身尺寸，popup 本来就不是整页）
 *   `02-options.png` `03-market.png` `04-newtab.png`（1280×800，商店推荐尺寸）
 *
 * 口径：
 *   1. 截图必须在**默认状态**下拍（没有装过插件、没有改过设置）——店面展示的是首次安装的样子；
 *   2. 语言由启动参数决定（`--lang=zh-CN` / `--lang=en-US`），脚本只读 `chrome.i18n` 自检，
 *      不自己选词条表：拍出来的就是浏览器真实渲染的那一版；
 *   3. 不等动画：`document.fonts.ready` + 两帧 rAF + 固定 400ms，够新标签页的壁纸与玻璃层稳定。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PAGES = [
  // popup 是弹窗，不是整页：宽度取 `popup/style.css` 里写死的 320，高度量出来。
  { file: '01-popup.png', path: 'popup.html', full: false, width: 320 },
  // 新标签页只要「有书签」的样子：不能带插件小部件，会和上面的专注计时器撞脸。
  { file: '04-newtab.png', path: 'newtab.html', full: true },
  {
    file: '02-options.png',
    path: 'options.html',
    full: true,
    hash: '#plugin=noah.ext.tab-suspender',
    needsPlugin: true,
  },
  { file: '03-market.png', path: 'market.html', full: true, needsPlugin: true },
]
const FULL_WIDTH = 1280
const FULL_HEIGHT = 800

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function parseArgs(argv) {
  const args = { port: 9373, locale: 'zh-CN', out: null, demo: false }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (flag === '--port') {
      args.port = Number(argv[i + 1])
      i += 1
    } else if (flag === '--locale') {
      args.locale = argv[i + 1]
      i += 1
    } else if (flag === '--out') {
      args.out = argv[i + 1]
      i += 1
    } else if (flag === '--demo') {
      args.demo = true
    }
  }
  return args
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

async function evaluate(client, sessionId, expression) {
  const result = await client.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  )
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? '页面脚本抛错')
  }
  return result.result?.value
}

/** 在扩展页里跑一段脚本：临时开一个 nav 页（后台 service worker 不能 sendMessage 给自己）。 */
async function runInPage(client, extensionId, expression) {
  const { targetId } = await withTimeout(
    client.send('Target.createTarget', { url: `chrome-extension://${extensionId}/options.html` }),
    8000,
    '开演示页',
  )
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true })
  await client.send('Page.enable', {}, sessionId)
  await waitReady(client, sessionId)
  try {
    return await evaluate(client, sessionId, expression)
  } finally {
    await client.send('Target.closeTarget', { targetId })
  }
}

/** 给 CDP 调用加个上限：卡住就报错，别让脚本挂着不吭声。 */
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    sleep(ms).then(() => {
      throw new Error(`${label} 超过 ${ms}ms 没返回`)
    }),
  ])
}

/** 等页面可用：DOM 就绪 + 字体加载完 + 两帧 rAF（壁纸与玻璃层不靠定时器，靠这几帧就稳）。 */
async function waitReady(client, sessionId) {
  for (let i = 0; i < 40; i += 1) {
    const ready = await evaluate(
      client,
      sessionId,
      `(async () => {
        if (document.readyState !== 'complete') return false
        await document.fonts.ready
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        return true
      })()`,
    ).catch(() => false)
    if (ready) return
    await sleep(250)
  }
  throw new Error('页面 10 秒内没有就绪')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const outDir = resolve(
    args.out ?? resolve(import.meta.dirname, '..', 'docs/store/screenshots'),
    args.locale,
  )
  mkdirSync(outDir, { recursive: true })

  const version = await fetch(`http://127.0.0.1:${args.port}/json/version`).then((res) =>
    res.json(),
  )
  const client = createClient(version.webSocketDebuggerUrl)
  await client.opened

  // 扩展 id 不能靠「第一个 chrome-extension:// 目标」猜：Edge 自带的几个内置扩展也有 service worker
  // （实测同一次启动里就有四个）。逐个附上去读 `chrome.runtime.getManifest().name`，认名字才准。
  const { targetInfos } = await client.send('Target.getTargets')
  const candidates = targetInfos.filter((info) =>
    /^chrome-extension:\/\/[a-p]{32}\//.test(info.url),
  )
  if (candidates.length === 0) throw new Error('没找到扩展目标，确认侧载成功且 profile 是全新的')

  let extensionId = null
  let extensionSession = null
  for (const info of candidates) {
    const { sessionId } = await client.send('Target.attachToTarget', {
      targetId: info.targetId,
      flatten: true,
    })
    const name = await evaluate(
      client,
      sessionId,
      `(() => { try { return chrome.runtime.getManifest()?.name ?? null } catch { return null } })()`,
    ).catch(() => null)
    if (name === 'Noah') {
      extensionId = new URL(info.url).host
      extensionSession = sessionId
      break
    }
  }
  if (!extensionId) throw new Error('没认出 Noah 的扩展目标（manifest name 不等于 Noah）')

  const locale = await evaluate(client, extensionSession, `chrome.i18n.getUILanguage()`)
  console.log(`扩展 id：${extensionId}｜界面语言：${locale}｜输出：${outDir}`)

  // --demo：把店面截图调成「有内容」的样子，只影响本次临时 profile；不加就是纯首次安装状态。
  // 分两段做，顺序有讲究：
  //   a) 先放几个书签 —— 新标签页的 Dock 才有内容（此时还没装插件，小部件不会出现）；
  //   b) 装并启用 Tab Suspender —— 设置页才有插件面板、市场才有「已安装」角标。
  let seeded = false
  let installed = false
  const seedBookmarks = async () => {
    if (seeded || !args.demo) return
    seeded = true
    await runInPage(
      client,
      extensionId,
      `(async () => {
        const tree = await chrome.bookmarks.getTree()
        const bar = tree[0]?.children?.[0] ?? tree[0]?.children?.[1]
        if (!bar) return 'no-bar'
        const seeds = [
          ['GitHub', 'https://github.com/'],
          ['Figma', 'https://www.figma.com/'],
          ['Notion', 'https://www.notion.so/'],
          ['MDN', 'https://developer.mozilla.org/'],
          ['Dribbble', 'https://dribbble.com/'],
          ['Bilibili', 'https://www.bilibili.com/'],
        ]
        for (const [title, url] of seeds) await chrome.bookmarks.create({ parentId: bar.id, title, url })
        return 'bookmarks:' + seeds.length
      })()`,
    )
      .then((result) => console.log(`演示态：${result}`))
      .catch((error) => console.error(`演示态失败：${error.message}`))
  }
  const installPlugin = async () => {
    if (installed || !args.demo) return
    installed = true
    await runInPage(
      client,
      extensionId,
      `(async () => {
        const send = (payload) => new Promise((done) => chrome.runtime.sendMessage(payload, done))
        const steps = []
        for (const action of ['install', 'enable']) {
          const result = await send({ type: 'plugins/action', id: 'noah.ext.tab-suspender', action })
          steps.push(action + ':' + (result?.ok ? 'ok' : 'fail'))
        }
        return steps.join(' ')
      })()`,
    )
      .then((result) => console.log(`演示态：${result}`))
      .catch((error) => console.error(`演示态失败：${error.message}`))
  }

  for (const page of PAGES) {
    await seedBookmarks()
    if (page.needsPlugin) await installPlugin()
    const hash = args.demo && page.hash ? page.hash : ''
    const url = `chrome-extension://${extensionId}/${page.path}${hash}`
    const { targetId } = await client.send('Target.createTarget', { url })
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true })
    await client.send('Page.enable', {}, sessionId)
    await waitReady(client, sessionId)
    await sleep(400)

    // popup 按页面自身宽度（320）量内容高度，其余三页按商店推荐的 1280×800。
    let clip = null
    if (page.full) {
      await client.send(
        'Emulation.setDeviceMetricsOverride',
        { width: FULL_WIDTH, height: FULL_HEIGHT, deviceScaleFactor: 2, mobile: false },
        sessionId,
      )
      await sleep(350)
    } else {
      // 视口给足够高（不触发滚动条），再用 clip 只截内容区——直接压视口会逼出滚动条。
      await client.send(
        'Emulation.setDeviceMetricsOverride',
        { width: page.width, height: 900, deviceScaleFactor: 2, mobile: false },
        sessionId,
      )
      await sleep(350)
      const measured = await evaluate(
        client,
        sessionId,
        `(() => {
          // popup 的 html/body 是「撑满视口」的高度，scrollHeight 只会等于视口 → 量内容本身。
          // 只算 header / section 这两块：底部 footer 是空的撤销条，留在截图里像没画完。
          const nodes = [...document.querySelectorAll('main > header, main > section')]
          const bottom = Math.max(0, ...nodes.map((node) => node.getBoundingClientRect().bottom))
          return Math.ceil(bottom + 6)
        })()`,
      )
      clip = { x: 0, y: 0, width: page.width, height: measured, scale: 1 }
    }

    // 整页截图里如果有滚动条，会像没画完：渲染期临时藏掉（不改仓库样式，也不影响功能）。
    await evaluate(
      client,
      sessionId,
      `(() => {
        const style = document.createElement('style')
        style.textContent = '::-webkit-scrollbar{display:none!important}html{scrollbar-width:none!important}'
        document.head.append(style)
        return true
      })()`,
    )

    const shot = await client.send(
      'Page.captureScreenshot',
      clip
        ? { format: 'png', fromSurface: true, clip }
        : { format: 'png', fromSurface: true, captureBeyondViewport: false },
      sessionId,
    )
    const file = resolve(outDir, page.file)
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    const box = clip ?? { width: FULL_WIDTH, height: FULL_HEIGHT }
    console.log(`✓ ${page.file}  ${box.width}×${box.height}（@2x）`)

    await client.send('Target.closeTarget', { targetId })
  }

  client.ws.close()
}

main().catch((error) => {
  console.error(`截图中断：${error.message}`)
  // 失败时 CDP 的 WebSocket 还开着，事件循环不会自己退出；直接退出，别让脚本挂死。
  process.exit(1)
})
