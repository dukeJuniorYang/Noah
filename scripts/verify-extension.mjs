#!/usr/bin/env node
/**
 * 真实浏览器环境验证：popup ↔ options ↔ background ↔ storage 链路。
 *
 * 前置条件：
 *   1. 已 `npm run build`，产物在 .output/chrome-mv3；
 *   2. 浏览器已带 `--remote-debugging-port` **且用带时间戳的全新 profile** 启动；
 *   3. 侧载与 `Extensions.loadUnpacked` 都要求干净 profile：同一个 profile 二次侧载会被
 *      Edge 判成 `ERR_BLOCKED_BY_CLIENT`（页面变 `chrome-error://chromewebdata/`、
 *      `chrome.i18n` 为 undefined）。启动形态：
 *      `--remote-debugging-port=9333 --user-data-dir=%TEMP%\noah-verify-<时间戳>
 *       --load-extension=<绝对路径>\.output\chrome-mv3 --disable-extensions-except=<同路径>`；
 *      脚本在首条断言前会探 `chrome.i18n`，缺失即报 `EXTENSION_BLOCKED` 而不是崩在 undefined 上。
 *
 * 用法：node scripts/verify-extension.mjs [--port 9333] [--extension .output/chrome-mv3]
 * 退出码 0 表示全部断言通过；1 表示有失败项。
 *
 * 覆盖范围：即改即存、撤销回滚、patch 不全量覆盖、旧键迁移后无残留、设置页可读写、
 * 插件市场页结构与文案、新标签页（菜单栏 / 时钟 / 聚焦搜索 / Dock 与空态互斥）、
 * i18n（词条表双语一致 + 界面文案取自当前浏览器语言）。
 * 不覆盖：默认值口径与归一规则（由 tests/settings.test.ts、tests/storage.test.ts 断言）；
 * 鱼眼放大比例与书签读取细节（由 tests/newtab.test.ts 断言）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const DEFAULT_PORT = 9333
const DEFAULT_EXTENSION = '.output/chrome-mv3'
/** `wxt/utils/storage` 的键去掉 `local:` 前缀后落盘。 */
const STORAGE_KEY_CANDIDATES = ['noahSettings', 'local:noahSettings']
const LEGACY_KEY = 'noah:settings'
/** 插件安装记录独立成键，与设置互不影响（`src/runtime/plugin-storage.ts`）；
 *  WXT 的 `defineItem('local:…')` 在真实 storage 里会去掉 `local:` 前缀，两种都探测。 */
const PLUGIN_STORAGE_CANDIDATES = ['noahPlugins', 'local:noahPlugins']

function pluginRecords(store) {
  for (const key of PLUGIN_STORAGE_CANDIDATES) {
    const records = store?.[key]?.records
    if (records) return records
  }
  return {}
}
/** 随包清单：插件命令的标题来自这里（不走 `_locales`，见 plugin-system §3）。 */
const PLUGIN_REGISTRY = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '..', 'src/data/plugins.json'), 'utf8'),
)

function pluginCommandTitle(pluginId, locale) {
  const plugin = PLUGIN_REGISTRY.find((item) => item.id === pluginId)
  const command = plugin?.capabilities?.find((capability) => capability.kind === 'command')
  if (!command) return null
  return locale === 'en' ? command.title.en : command.title.zh
}

/**
 * 插件清单的读取助手：所有与「清单里声明了什么」有关的期望都从这里求，
 * 断言里不再写死条数、能力列表、API 名与入参文案——加插件 / 改声明只改清单。
 */
const manifestOf = (pluginId) => PLUGIN_REGISTRY.find((item) => item.id === pluginId)
const capabilitiesOf = (pluginId, kind) =>
  (manifestOf(pluginId)?.capabilities ?? []).filter((capability) => capability.kind === kind)
/** 新标签页小组件的标题取自清单里该 widget 能力的 `title`（与命令标题同源）。 */
function widgetTitleOf(pluginId, locale) {
  const widget = capabilitiesOf(pluginId, 'widget')[0]
  if (!widget) return null
  return locale === 'en' ? widget.title.en : widget.title.zh
}
/**
 * 新标签页自带的常驻小组件数（时钟 + 专注）。
 *
 * 插件小组件是叠加在这两枚之外的：断言里用「内置 + 已启用插件 widget 数」派生总数，
 * 不写死一个数字——清单里多装一枚 widget 插件不该让这条断言变红。
 */
const BUILTIN_NEWTAB_WIDGETS = 2
/** 便签上限（core/notes.ts 的 `NOTE_LIMIT`）：条数文案里的「上限 N 条」按它派生。 */
const NOTE_LIMIT = 20
/**
 * 声明了 `widget` 的插件在清单里的先后（`resolvePluginWidgets` 就是按这个顺序输出的）。
 *
 * 真机断言拿它给「已启用的几枚」排序，于是断言检查的是「顺序等于清单顺序」这件事本身，
 * 而不是「quick-note 排第一」这种会随清单调整而失效的写死结论。
 */
const WIDGET_PLUGIN_REGISTRY_ORDER = PLUGIN_REGISTRY.filter((item) =>
  (item.capabilities ?? []).some((capability) => capability.kind === 'widget'),
).map((item) => item.id)
const widgetOrderOf = (pluginIds) =>
  WIDGET_PLUGIN_REGISTRY_ORDER.filter((pluginId) => pluginIds.includes(pluginId))
const consumesOf = (pluginId) => manifestOf(pluginId)?.consumes ?? []
const providesOf = (pluginId) => manifestOf(pluginId)?.provides ?? []
/** 某个插件消费的 API 名，排好序便于与菜单子项集合比对。 */
const consumedApisOf = (pluginId) =>
  consumesOf(pluginId)
    .map((item) => item.api)
    .sort()
/**
 * 清单里为该消费关系声明的入参，按占位规则展开后的文案。
 *
 * M5-15 起 `input` 可以是模板（`本周攒了 {batch-size} 篇…`）：宿主执行前用该消费方
 * **自己的配置值**替换占位。这里按同一口径从清单的默认值展开——配置没改过时，
 * 服务收到的就是它；`overrides` 用来算「把某一项改成探针值之后」的期望文案。
 */
const inputOf = (pluginId, api, overrides = {}) => {
  const template = consumesOf(pluginId).find((item) => item.api === api)?.input
  if (template === undefined) return null
  const values = Object.fromEntries(
    (manifestOf(pluginId)?.settings ?? []).map((spec) => [spec.key, spec.default]),
  )
  const merged = { ...values, ...overrides }
  const text = template
    .replace(/\{([a-z0-9]+(?:-[a-z0-9]+)*)\}/g, (_match, key) => String(merged[key]))
    .trim()
  return text.length === 0 ? null : text
}
const permissionsOf = (pluginId) => manifestOf(pluginId)?.permissions ?? []
/**
 * 面板摘要 = 清单 `summary[locale]` + 一条「{count} 位用户」（M6-1 起设置中心也显示用户数）。
 *
 * 用户数用 `toLocaleString('en-US')` 固定千分位：zh_CN 与 en 的分组规则一致，
 * 写成 en-US 是为了不受跑脚本这台机器的默认 locale 影响。
 */
const summaryOf = (pluginId, locale, text) => {
  const plugin = manifestOf(pluginId)
  if (!plugin) return null
  const summary = locale === 'en' ? plugin.summary?.en : plugin.summary?.zh
  const users = textOf(text, 'marketCardUsers').replace(
    '{count}',
    Number(plugin.users ?? 0).toLocaleString('en-US'),
  )
  return `${summary} ${users}`
}
/** 面板权限文案：无声明 → 「不需要额外权限」；有声明 → 逐条映射（host:* 归成一句）后以 ` · ` 连接。 */
const permissionTextOf = (pluginId, text) => {
  const permissions = permissionsOf(pluginId)
  return permissions.length > 0
    ? permissions
        .map((permission) =>
          permission.startsWith('host:') ? textOf(text, 'marketPermissionHostAll') : permission,
        )
        .join(' · ')
    : textOf(text, 'optionsPluginNoPermissions')
}
/** 菜单 id 的拼法：`noah:plugin:<id>` 与 `noah:plugin:<消费方>:api:<api>`。 */
const menuIdOf = (pluginId) => `noah:plugin:${pluginId}`
const apiMenuIdOf = (consumerId, api) => `${menuIdOf(consumerId)}:api:${api}`
/** 主题插件声明的 token（断言不写死色值，改配色就改清单）。 */
const themeTokensOf = (pluginId) => capabilitiesOf(pluginId, 'theme')[0]?.tokens ?? {}
const UNDO_SECONDS = [3, 5, 10]
/** 与 manifest.default_locale 一致；en 用于英文界面实测。 */
const LOCALES = ['zh_CN', 'en']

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

/** 读取 public/_locales/<locale>/messages.json，作为断言期望文案的唯一来源。 */
function loadLocales(root) {
  const table = {}
  for (const locale of LOCALES) {
    const file = resolve(root, 'public', '_locales', locale, 'messages.json')
    table[locale] = JSON.parse(readFileSync(file, 'utf8'))
  }
  return table
}

/** `chrome.i18n.getUILanguage()` → 词条表 locale。 */
function resolveLocale(uiLanguage) {
  return String(uiLanguage ?? '')
    .toLowerCase()
    .startsWith('zh')
    ? 'zh_CN'
    : 'en'
}

/** 取词条文本；缺失返回空串，便于断言直接失败而不是抛错。 */
function textOf(table, key) {
  return table?.[key]?.message ?? ''
}

/** 词条里的 `{placeholder}` 集合。 */
function placeholdersOf(message) {
  return [...String(message).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
}

/** 存储里取设置对象：兼容带前缀与不带前缀两种键名。 */
function pickSettings(store) {
  for (const key of STORAGE_KEY_CANDIDATES) {
    if (store && store[key] !== undefined) return store[key]
  }
  return null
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

const READ_POPUP = `(() => ({
  brand: document.querySelector('.popup__brand')?.textContent?.trim() ?? null,
  greeting: document.querySelector('#greeting')?.textContent?.trim() ?? null,
  labels: [...document.querySelectorAll('.popup__label')].map((node) => node.textContent.trim()),
  more: document.querySelector('.popup__link')?.textContent?.trim() ?? null,
  market: document.querySelector('.popup__market')?.textContent?.trim() ?? null,
  hasLinksDot: Boolean(document.querySelector('.popup__links-dot')),
  enabled: document.querySelector('#enabled')?.checked ?? null,
  theme: document.querySelector('#theme')?.dataset?.value ?? null,
  themeModes: [...document.querySelectorAll('#theme [data-mode]')].map((node) => node.dataset.mode),
  status: document.querySelector('#status')?.textContent?.trim() ?? null,
  undoVisible: Boolean(document.querySelector('#undo')),
}))()`

const READ_OPTIONS = `(() => ({
  title: document.querySelector('.options__title')?.textContent?.trim() ?? null,
  hasHero: Boolean(document.querySelector('.options__hero')),
  heroButton: document.querySelector('.options__hero .options__button')?.textContent?.trim() ?? null,
  rowIcons: document.querySelectorAll('.setting-row__icon svg').length,
  hasGreetingName: Boolean(document.querySelector('#greeting-name')),
  hasUndoSegment: Boolean(document.querySelector('#undo-seconds')),
  version: document.querySelector('#version')?.textContent?.trim() ?? null,
  installedCount: document.querySelector('#installed-count')?.textContent?.trim() ?? null,
  pluginSettingsHint:
    document.querySelector('#open-plugin-settings')?.closest('.setting-row')?.querySelector(
      '.setting-row__hint',
    )?.textContent?.trim() ?? null,
  hasPluginSettingsEntry: Boolean(document.querySelector('#open-plugin-settings')),
  theme: document.querySelector('#theme')?.dataset?.value ?? null,
  enabled: document.querySelector('#enabled')?.checked ?? null,
  undoSeconds: document.querySelector('#undo-seconds input:checked')?.value ?? null,
}))()`

const READ_MARKET = `(() => {
  const dots = [...document.querySelectorAll('.market__dot')]
  return {
    brand: document.querySelector('.market__brand-name')?.textContent?.trim() ?? null,
    tabs: [...document.querySelectorAll('.market__tab')].map((node) => node.textContent.trim()),
    searchPlaceholder: document.querySelector('.market__search-input')?.placeholder ?? null,
    slideTitles: [...document.querySelectorAll('.hero-card__title')].map((node) =>
      node.textContent.trim(),
    ),
    cta: document.querySelector('.hero-card__cta')?.textContent?.trim() ?? null,
    shortcutTitles: [...document.querySelectorAll('.shortcut__title')].map((node) =>
      node.textContent.trim(),
    ),
    sectionTitles: [...document.querySelectorAll('.market__section-title')].map((node) =>
      node.textContent.trim(),
    ),
    gridSizes: [...document.querySelectorAll('.market__grid')].map(
      (grid) => grid.querySelectorAll('.ext-card').length,
    ),
    cardNames: [...document.querySelectorAll('.ext-card__name')].map((node) =>
      node.textContent.trim(),
    ),
    cardSubs: [...document.querySelectorAll('.ext-card__sub')].map((node) =>
      node.textContent.trim(),
    ),
    dots: dots.length,
    activeDot: dots.findIndex((node) => node.classList.contains('market__dot--active')),
    empty: document.querySelector('.market__empty')?.textContent?.trim() ?? null,
    notice: document.querySelector('.market__notice')?.textContent?.trim() ?? null,
    activeTab: document.querySelector('.market__tab--active')?.textContent?.trim() ?? null,
    sectionIds: [...document.querySelectorAll('.market__section')].map((node) =>
      node.dataset.section,
    ),
    cardStates: [...document.querySelectorAll('.ext-card')].map((node) => node.dataset.state),
    badges: [...document.querySelectorAll('.market__badge')].map((node) =>
      node.textContent.trim(),
    ),
    filterInstalled: document.querySelector('.market__filter-installed')?.textContent?.trim() ?? null,
    filterOn: Boolean(document.querySelector('.market__filter-installed--on')),
    detailOpen: Boolean(document.querySelector('.market__detail')),
    detailName: document.querySelector('.market__detail-name')?.textContent?.trim() ?? null,
    detailVersion: document.querySelector('.market__detail-fact dd')?.textContent?.trim() ?? null,
    detailAction: document.querySelector('.market__detail-action')?.textContent?.trim() ?? null,
    detailActionKind:
      document.querySelector('.market__detail-action')?.dataset?.action ?? null,
    detailCaps: [...document.querySelectorAll('.market__detail-capability')].map(
      (node) => node.dataset.kind,
    ),
    detailPerms: [...document.querySelectorAll('.market__detail-permission')].map((node) =>
      node.textContent.trim(),
    ),
  }
})()`

const READ_STORAGE = `(async () => (await chrome.storage.local.get(null)))()`
const PING_BACKGROUND = `(async () => await chrome.runtime.sendMessage({ type: 'ping' }))()`

const READ_NEWTAB = `(() => ({
  brand: document.querySelector('.newtab__brand')?.textContent?.trim() ?? null,
  clockTime: document.querySelector('.newtab__clock-time')?.textContent?.trim() ?? null,
  clockDate: document.querySelector('.newtab__clock-date')?.textContent?.trim() ?? null,
  placeholder: document.querySelector('#newtab-search')?.placeholder ?? null,
  menuItems: [...document.querySelectorAll('.newtab__menu-item')].map((node) =>
    node.textContent.trim(),
  ),
  dockItems: document.querySelectorAll('.newtab__dock-item').length,
  emptyTitle: document.querySelector('.newtab__empty-title')?.textContent?.trim() ?? null,
  hint: document.querySelector('.newtab__hint')?.textContent?.trim() ?? null,
  rows: document.querySelectorAll('.newtab__spotlight-row').length,
  widgets: document.querySelectorAll('.newtab__widget').length,
  focusTime: document.querySelector('.newtab__widget-focus-time')?.textContent?.trim() ?? null,
  pluginWidgets: [...document.querySelectorAll('[data-plugin-widget]')].map((node) => ({
    key: node.dataset.pluginWidget ?? null,
    pluginId: node.dataset.pluginId ?? null,
    kind: node.dataset.widgetKind ?? null,
    title: node.querySelector('.newtab__widget-plugin-title')?.textContent?.trim() ?? null,
    pluginName: node.querySelector('.newtab__widget-label')?.textContent?.trim() ?? null,
    mark: node.querySelector('.newtab__widget-plugin-mark')?.textContent?.trim() ?? null,
    value: node.querySelector('.newtab__widget-plugin-value')?.textContent?.trim() ?? null,
    meta: node.querySelector('.newtab__widget-plugin-meta')?.textContent?.trim() ?? null,
    noteCount: node.querySelector('[data-widget-note-count]')?.textContent?.trim() ?? null,
    noteLatest: node.querySelector('[data-widget-note-latest]')?.textContent?.trim() ?? null,
  })),
}))()`

/** 聚焦与启动台改为按需渲染：先从菜单栏点开「聚焦」，页面里才有 #newtab-search。 */
const OPEN_NEWTAB_PANEL = (index) => `(() => {
  const items = [...document.querySelectorAll('.newtab__menu-item')]
  const target = items[${index}]
  if (!target) throw new Error('未找到新标签页菜单项：${index}')
  target.click()
  return target.textContent.trim()
})()`

const SEARCH_NEWTAB = (value) => `(() => {
  const el = document.querySelector('#newtab-search')
  if (!el) throw new Error('未找到新标签页搜索框')
  el.value = ${JSON.stringify(value)}
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return el.value
})()`

/**
 * 存活探针：真实扩展页面里 `chrome.i18n` 一定可用；它不在，说明这一页不是扩展页
 * 而是 `chrome-error://chromewebdata/`（扩展被浏览器判为「已阻止」）。
 * 放在首条断言之前，把「Cannot read properties of undefined」换成可执行的结论。
 */
const PROBE_EXTENSION_ALIVE = `(() => {
  try {
    return {
      alive: typeof chrome.i18n?.getUILanguage === 'function',
      href: location.href,
    }
  } catch {
    return { alive: false, href: location.href }
  }
})()`

const READ_UI_LANGUAGE = `(() => ({
  uiLanguage: chrome.i18n.getUILanguage(),
  message: chrome.i18n.getMessage('popupToggle'),
}))()`

const SET_THEME = (value) => `(() => {
  const el = document.querySelector('#theme [data-mode="${value}"]')
  if (!el) throw new Error('未找到主题按钮：${value}')
  el.click()
  return true
})()`

const SET_ENABLED = (value) => `(() => {
  const el = document.querySelector('#enabled')
  if (!el) throw new Error('未找到启用开关')
  if (el.checked !== ${value ? 'true' : 'false'}) el.click()
  return el.checked
})()`

const SET_UNDO_SECONDS = (value) => `(() => {
  const el = document.querySelector('#undo-seconds input[value="${value}"]')
  if (!el) throw new Error('未找到撤销时长选项：${value}')
  el.click()
  return el.checked
})()`

const CLICK_UNDO = `(() => {
  const el = document.querySelector('#undo')
  if (!el) return false
  el.click()
  return true
})()`

const CLICK_MARKET_TAB = (index) => `(() => {
  const el = document.querySelectorAll('.market__tab')[${index}]
  if (!el) throw new Error('未找到市场导航项')
  el.click()
  return true
})()`

const SEARCH_MARKET = (value) => `(() => {
  const el = document.querySelector('.market__search-input')
  if (!el) throw new Error('未找到市场搜索框')
  el.value = ${JSON.stringify(value)}
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return el.value
})()`

const RESTORE = (payload) => `(async () => {
  const payload = ${JSON.stringify(payload)}
  await chrome.storage.local.remove(${JSON.stringify(STORAGE_KEY_CANDIDATES)})
  await chrome.storage.local.remove(${JSON.stringify(LEGACY_KEY)})
  await chrome.storage.local.remove(${JSON.stringify(PLUGIN_STORAGE_CANDIDATES)})
  await chrome.storage.local.remove(${JSON.stringify(PLUGIN_SETTINGS_STORAGE_CANDIDATES)})
  if (payload) await chrome.storage.local.set(payload)
  return payload ? 'restored' : 'cleared'
})()`

const CLICK_CARD = (index) => `(() => {
  const el = document.querySelectorAll('.ext-card')[${index}]
  if (!el) throw new Error('未找到市场卡片')
  el.click()
  return true
})()`

const CLICK_DETAIL_ACTION = `(() => {
  const el = document.querySelector('.market__detail-action')
  if (!el) throw new Error('未找到详情主按钮')
  el.click()
  return el.dataset.action
})()`

const CLICK_UNINSTALL = `(() => {
  const el = document.querySelector('.market__detail-action[data-action="uninstall"]')
  if (!el) throw new Error('未找到卸载按钮')
  el.click()
  return true
})()`

const CLICK_FILTER_INSTALLED = `(() => {
  const el = document.querySelector('.market__filter-installed')
  if (!el) throw new Error('未找到已安装筛选按钮')
  el.click()
  return true
})()`

const CLOSE_DETAIL = `(() => {
  const el = document.querySelector('.market__detail-close')
  if (!el) throw new Error('未找到详情关闭按钮')
  el.click()
  return true
})()`

/** 主题能力：`<html>` 上的内联 token 与 `data-plugin-theme` 标记（M5-4 的可见证据）。 */
const THEME_TOKENS = ['--noah-accent', '--noah-bg', '--noah-surface']

const READ_THEME = `(() => {
  const root = document.documentElement
  const computed = getComputedStyle(root)
  const inline = {}
  for (const name of ${JSON.stringify(THEME_TOKENS)}) {
    inline[name] = root.style.getPropertyValue(name).trim()
  }
  return {
    attr: root.getAttribute('data-plugin-theme'),
    inline,
    computedAccent: computed.getPropertyValue('--noah-accent').trim(),
    computedBg: computed.getPropertyValue('--noah-bg').trim(),
  }
})()`

const SEND_PLUGIN_ACTION = (id, action) =>
  `(async () => await chrome.runtime.sendMessage({ type: 'plugins/action', id: ${JSON.stringify(id)}, action: ${JSON.stringify(action)} }))()`

const READ_PLUGIN_COMMANDS = `(async () => await chrome.runtime.sendMessage({ type: 'plugins/commands' }))()`

const READ_PLUGIN_VIEWS = `(async () => await chrome.runtime.sendMessage({ type: 'plugins/get' }))()`

/**
 * 标签守护的只读盘点（M7-7）：与 `tabs/protect` 分开，前者只看不做。
 * 阈值显式传入，宿主不写回配置——真机要把「多久算闲置」钉在 0 与 60 两个极端上。
 */
const GUARD_DIGEST = (idleMinutes) =>
  `(async () => await chrome.runtime.sendMessage({ type: 'tabs/guard', idleMinutes: ${idleMinutes} }))()`

/** 真的动手那一格：把所有普通标签设成「不被自动丢弃」。 */
const PROTECT_TABS = `(async () => await chrome.runtime.sendMessage({ type: 'tabs/protect' }))()`

/** 读标签的六件事：判定与守护状态都看 id / active / pinned / discarded / autoDiscardable / url。 */
const READ_TABS = `(async () => {
  const tabs = await chrome.tabs.query({})
  return tabs.map((tab) => ({
    id: tab.id ?? null,
    active: Boolean(tab.active),
    pinned: Boolean(tab.pinned),
    discarded: Boolean(tab.discarded),
    autoDiscardable: tab.autoDiscardable ?? null,
    lastAccessed: tab.lastAccessed ?? null,
    url: tab.url ?? null,
  }))
})()`

/** 设置中心插件面板上的守护摘要（M7-7）：数字挂在 data-* 上，文案另外读。 */
const READ_GUARD_DIGEST = `(() => {
  const node = document.querySelector('[data-guard-digest]')
  return {
    present: Boolean(node),
    text: node?.textContent?.trim() ?? null,
    total: node?.getAttribute('data-guard-total') ?? null,
    idle: node?.getAttribute('data-guard-idle') ?? null,
    guarded: node?.getAttribute('data-guard-guarded') ?? null,
    minutes: node?.getAttribute('data-guard-minutes') ?? null,
  }
})()`

/** 守护摘要下面按窗口分的那几行（M7-8 / #87）：每行的总数、闲置与展开后的文案。 */
const READ_GUARD_WINDOWS = `(() => {
  const list = document.querySelector('[data-guard-windows]')
  const rows = [...document.querySelectorAll('[data-guard-window]')]
  return {
    present: Boolean(list),
    rows: rows.map((row) => ({
      text: row.textContent?.trim() ?? null,
      total: row.getAttribute('data-guard-window-total') ?? null,
      idle: row.getAttribute('data-guard-window-idle') ?? null,
    })),
  }
})()`

/** 市场详情里的卸载撤销入口（M7-6）：入口在不在、文案是否按模板展开、撤销后的插件态。 */
const READ_MARKET_UNDO = `(() => {
  const notice = document.querySelector('[data-market-undo]')
  const state = document.querySelector('.market__detail-setting-state')
  return {
    present: Boolean(notice),
    text: notice?.querySelector('[data-market-undo-text]')?.textContent?.trim() ?? null,
    label: notice?.querySelector('[data-market-undo-action]')?.textContent?.trim() ?? null,
    action: document.querySelector('.market__detail-action')?.getAttribute('data-action') ?? null,
    pluginState: state?.getAttribute('data-setting-state') ?? null,
    customized: state?.getAttribute('data-setting-customized') ?? null,
    idle: document.querySelector('[data-setting-input="idle-minutes"]')?.value ?? null,
  }
})()`

const CLICK_MARKET_UNDO = `(() => {
  const el = document.querySelector('[data-market-undo-action]')
  if (!el) return false
  el.click()
  return true
})()`
/** 插件间 API 的服务端点调用：只给消费方 id 与 API 名，入参由清单里的 `consumes.input` 决定。 */
const CALL_PLUGIN_API = (consumerId, api) =>
  `(async () => await chrome.runtime.sendMessage({ type: 'plugins/api', consumerId: ${JSON.stringify(consumerId)}, api: ${JSON.stringify(api)} }))()`

/** 便签存储的两种键名（WXT 在真实 storage 里会去掉 `local:` 前缀，两种都探测）。 */
const NOTE_STORAGE_CANDIDATES = ['noahNotes', 'local:noahNotes']

const READ_NOTES = `(async () => {
  const keys = ${JSON.stringify(NOTE_STORAGE_CANDIDATES)}
  const raw = await chrome.storage.local.get(keys)
  for (const key of keys) {
    if (Array.isArray(raw[key])) return raw[key]
  }
  return []
})()`

/**
 * 把某条安装记录的 version 改写成旧版本，模拟「扩展升级带来新清单、旧记录还停在老版本」。
 *
 * 必须在页面上下文里写 storage：WXT 的 `defineItem` 只在扩展上下文可解析键名，
 * 而且这样能顺带验证「宿主只靠记录与清单比对就能判出可更新」，不需要任何远端。
 */
const REWRITE_PLUGIN_VERSION = (id, version) => `(async () => {
  const keys = ${JSON.stringify(PLUGIN_STORAGE_CANDIDATES)}
  const raw = await chrome.storage.local.get(keys)
  const key = raw[keys[0]] !== undefined ? keys[0] : keys[1]
  const store = raw[key] ?? { schemaVersion: 1, records: {} }
  const records = { ...store.records }
  records[${JSON.stringify(id)}] = {
    enabled: true,
    installedAt: Date.now(),
    ...(records[${JSON.stringify(id)}] ?? {}),
    version: ${JSON.stringify(version)},
  }
  await chrome.storage.local.set({ [key]: { schemaVersion: 1, records } })
  return { key, version: records[${JSON.stringify(id)}].version }
})()`

/** 读市场卡片上的角标（可更新标记走 `data-update`，与「已安装 / 已停用」区分开）。 */ const READ_PLUGIN_CARD =
  (id) => `(() => {
  const card = document.querySelector('[data-plugin="${id}"]')
  if (!card) return null
  const badge = card.querySelector('[data-update], .market__badge')
  return {
    state: card.getAttribute('data-state'),
    update: badge?.getAttribute('data-update') ?? null,
    badge: badge?.textContent?.trim() ?? null,
  }
})()`

/** 按插件 id 点开详情抽屉（卡片带 `data-plugin`），比按下标点更抗筛选态变化。 */
const OPEN_DETAIL_BY_ID = (id) => `(() => {
  const el = document.querySelector('[data-plugin="${id}"]')
  if (!el) throw new Error('未找到插件卡片：${id}')
  el.click()
  return true
})()`

/** 关掉详情抽屉；没开时静默返回 false（`CLOSE_DETAIL` 找不到按钮会抛异常）。 */
const CLOSE_DETAIL_SAFE = `(() => {
  const el = document.querySelector('.market__detail-close')
  if (!el) return false
  el.click()
  return true
})()`

/**
 * 读详情里「注入」能力那一行的状态（M5-8）。
 *
 * `data-inject-state` 是能力级判定（none / pending / ready / unsupported），
 * `data-inject-flag` 是那一枚状态胶囊，两者都要读——只读文案会在改词条时误判。
 */
const READ_INJECT_ROW = `(() => {
  const row = document.querySelector('.market__detail-capability[data-kind="inject"]')
  if (!row) return null
  const flag = row.querySelector('[data-inject-flag]')
  return {
    state: row.getAttribute('data-inject-state'),
    flag: flag?.getAttribute('data-inject-flag') ?? null,
    text: flag?.textContent?.trim() ?? null,
  }
})()`

/** 浏览器当前是否已授 `<all_urls>`：注入授权是 optional，未授权应为 false。 */
const READ_ALL_URLS_GRANTED = `(async () => {
  if (!chrome.permissions?.contains) return { supported: false, granted: null }
  const granted = await chrome.permissions.contains({ origins: ['<all_urls>'] })
  return { supported: true, granted }
})()`

/** 当前已注册的动态 content script：只认我们自己的 `noah:plugin:` 前缀。 */
const READ_REGISTERED_SCRIPTS = `(async () => {
  if (!chrome.scripting?.getRegisteredContentScripts) return { supported: false, ids: [] }
  const items = await chrome.scripting.getRegisteredContentScripts()
  return { supported: true, ids: items.map((item) => item.id) }
})()`

/**
 * 读详情里的插件间 API 行（对外提供 / 引用他人）。
 *
 * 一行分三种：`provide` 是「我提供的端点」，`consume` 是「我引用的端点」，
 * 其中缺少提供方或被停用会落成 `data-api-reason` 的挂起态。断言读属性而不是文案，
 * 改词条不会误判。
 */
const READ_DETAIL_APIS = `(() => {
  const rows = [...document.querySelectorAll('.market__detail-api')].map((el) => ({
    role: el.getAttribute('data-api-role'),
    kind: el.getAttribute('data-api-kind'),
    reason: el.getAttribute('data-api-reason'),
    name: (el.querySelector('.market__detail-api-name')?.textContent ?? '').trim(),
  }))
  return { rows }
})()`

/**
 * 插件配置母版（M5-13）：行的 key / kind / 当前值 / 是否禁用全部读 DOM 属性，不读文案。
 *
 * 属性才是契约：母版的四类控件由清单 `kind` 决定，改文案不该让断言变红，
 * 而「行数、行顺序、控件类型、锁定态、值」都必须与清单逐项对得上。
 */
const READ_SETTING_ROWS = `(() => {
  const rows = [...document.querySelectorAll('.setting-row[data-setting-key]')]
  return {
    locked: Boolean(document.querySelector('[data-setting-locked]')),
    rows: rows.map((el) => {
      const kind = el.getAttribute('data-setting-kind')
      const checkbox = el.querySelector('input[type="checkbox"]')
      const segment = el.querySelector('.plugin-settings__segment--active')
      const text = el.querySelector('input[type="text"]')
      const slider = el.querySelector('input[type="range"]')
      const badge = el.querySelector('[data-setting-value]')
      let value = null
      let disabled = false
      if (kind === 'switch') {
        value = checkbox ? checkbox.checked : null
        disabled = Boolean(checkbox && checkbox.disabled)
      } else if (kind === 'select') {
        value = segment ? segment.getAttribute('data-setting-option') : null
        disabled = Boolean(segment && segment.disabled)
      } else if (kind === 'text') {
        value = text ? text.value : null
        disabled = Boolean(text && text.disabled)
      } else if (kind === 'range') {
        value = badge ? badge.getAttribute('data-setting-value') : null
        disabled = Boolean(slider && slider.disabled)
      }
      return { key: el.getAttribute('data-setting-key'), kind, value, disabled }
    }),
  }
})()`

/** 配置段的状态归因与「已自定义」信号（M5-14）：全部读 data-* 属性，不读文案。 */
const READ_SETTING_SECTION = `(() => {
  const state = document.querySelector('[data-setting-state]')
  const count = document.querySelector('[data-setting-customized]')
  const reset = document.querySelector('[data-setting-reset]')
  return {
    state: state ? state.getAttribute('data-setting-state') : null,
    customized: count ? Number(count.getAttribute('data-setting-customized')) : null,
    reset: Boolean(reset),
  }
})()`

/** 点「恢复默认」：按钮只在「可编辑且有自定义项」时存在，找不到就说明两种前置条件没成立。 */
const CLICK_SETTING_RESET = `(() => {
  const el = document.querySelector('[data-setting-reset]')
  if (!el) throw new Error('未找到恢复默认按钮')
  el.click()
  return true
})()`

/**
 * 设置中心左栏 + 右面板的读点（M6-0 导航，M6-1 起扩到完整插件管理面）：
 * 选中态、分组、面板标题、插件信息面（状态/版本/权限/注入/API）、配置段状态与动作条。
 */
const READ_HUB = `(() => {
  const items = [...document.querySelectorAll('.settings-nav__item')]
  const textOfNode = (node) => node?.textContent?.trim() ?? null
  return {
    items: items.map((node) => ({
      id: node.getAttribute('data-nav-id'),
      kind: node.getAttribute('data-nav-kind'),
      selected: node.getAttribute('aria-selected') === 'true',
      badge: node.querySelector('[data-nav-badge]')?.getAttribute('data-nav-badge') ?? null,
      customizedBadge: node.querySelector('[data-nav-customized]')?.getAttribute('data-nav-customized') ?? null,
    })),
    groups: [...document.querySelectorAll('[data-nav-group]')].map((node) =>
      node.getAttribute('data-nav-group'),
    ),
    title: document.querySelector('[data-panel-title]')?.textContent?.trim() ?? null,
    close: Boolean(document.querySelector('[data-panel-close]')),
    pluginId: document.querySelector('[data-panel-plugin]')?.getAttribute('data-plugin-id') ?? null,
    settingRows: document.querySelectorAll('.setting-row[data-setting-key]').length,
    customized: document
      .querySelector('[data-setting-customized]')
      ?.getAttribute('data-setting-customized') ?? null,
    notice: textOfNode(document.querySelector('[data-panel-notice-text]')),
    undoUninstall: Boolean(document.querySelector('[data-plugin-undo]')),
    emptyNav: Boolean(document.querySelector('[data-nav-empty]')),
    visibleSections: [...document.querySelectorAll('[data-panel-section]')]
      .filter((node) => node.offsetParent !== null)
      .map((node) => node.getAttribute('data-panel-section')),
    hash: location.hash,
    panel: {
      state: document.querySelector('[data-plugin-state]')?.getAttribute('data-plugin-state') ?? null,
      version: textOfNode(document.querySelector('[data-plugin-version]')),
      summary: textOfNode(document.querySelector('[data-plugin-summary]')),
      update: textOfNode(document.querySelector('[data-plugin-update]')),
      permissions: textOfNode(document.querySelector('[data-plugin-permissions]')),
      inject: document.querySelector('[data-inject-state]')?.getAttribute('data-inject-state') ?? null,
      provides: document.querySelectorAll('[data-plugin-provides] [data-api-role="provide"]').length,
      consumes: document.querySelectorAll('[data-plugin-consumes] [data-api-role="consume"]').length,
      apiBroken: document.querySelectorAll('[data-plugin-consumes] [data-api-reason]').length,
      settingState:
        document.querySelector('[data-setting-state]')?.getAttribute('data-setting-state') ?? null,
      locked: Boolean(document.querySelector('[data-setting-locked]')),
      primary: document.querySelector('[data-plugin-primary]')?.getAttribute('data-action') ?? null,
      primaryLabel: textOfNode(document.querySelector('[data-plugin-primary]')),
      toggle: document.querySelector('[data-plugin-toggle]')?.getAttribute('data-action') ?? null,
      grant: Boolean(document.querySelector('[data-plugin-grant]')),
      uninstall: Boolean(document.querySelector('[data-plugin-uninstall]')),
      market: Boolean(document.querySelector('[data-plugin-market]')),
    },
  }
})()`

/** 点左栏某一项。按 data-nav-id 定位，插件的 id 与分区名不会撞。 */
const CLICK_NAV = (id) => `(() => {
  const el = document.querySelector('.settings-nav__item[data-nav-id="${id}"]')
  if (!el) throw new Error('未找到导航项：${id}')
  el.click()
  return true
})()`

/** 在左栏搜索框里输入：与用户打字同一条 input 事件链路。 */
const SEARCH_NAV = (value) => `(() => {
  const el = document.querySelector('[data-nav-search]')
  if (!el) throw new Error('未找到设置搜索框')
  el.value = ${JSON.stringify(value)}
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return el.value
})()`

/** 点插件面板的「恢复默认」：无自定义项时它是禁用态，点不动要如实返回 false。 */
const CLICK_HUB_RESET = `(() => {
  const el = document.querySelector('[data-setting-reset]')
  if (!el || el.disabled) return false
  el.click()
  return true
})()`

/** 点插件面板的停用按钮（保留旧钩子：主按钮就是启停时它也带 data-plugin-toggle）。 */
const CLICK_HUB_TOGGLE = `(() => {
  const el = document.querySelector('[data-plugin-toggle]')
  if (!el) throw new Error('未找到插件停用按钮')
  el.click()
  return true
})()`

/** 点动作条主按钮，返回它此刻的 data-action（更新 / 停用 / 启用三选一）。 */
const CLICK_HUB_PRIMARY = `(() => {
  const el = document.querySelector('[data-plugin-primary]')
  if (!el || el.disabled) return null
  const action = el.getAttribute('data-action')
  el.click()
  return action
})()`

/** 点动作条里的卸载。破坏性动作，但真机断言只验证「项消失 + 回落 + 提示」，不弹二次确认。 */
const CLICK_HUB_UNINSTALL = `(() => {
  const el = document.querySelector('[data-plugin-uninstall]')
  if (!el || el.disabled) return null
  const id = document.querySelector('[data-panel-plugin]')?.getAttribute('data-plugin-id') ?? null
  el.click()
  return id
})()`

/** 点提示条上的「撤销」（M7-3）：窗口过了按钮就不在 DOM 里，点不到要如实返回 false。 */
const CLICK_HUB_UNDO = `(() => {
  const el = document.querySelector('[data-plugin-undo]')
  if (!el) return false
  el.click()
  return true
})()`

/** 便签管理面（M7-2）：条数、空态、每行正文/出处、状态行、清空按钮与撤销入口。 */
const READ_NOTES_PANEL = `(() => {
  const textOfNode = (node) => node?.textContent?.trim() ?? null
  const rows = [...document.querySelectorAll('[data-note-row]')]
  return {
    count: textOfNode(document.querySelector('[data-notes-count]')),
    empty: textOfNode(document.querySelector('[data-notes-empty]')),
    status: textOfNode(document.querySelector('[data-notes-status]')),
    rows: rows.map((node) => ({
      id: node.getAttribute('data-note-id'),
      text: textOfNode(node.querySelector('[data-note-text]')),
      meta: textOfNode(node.querySelector('[data-note-meta]')),
    })),
    clearDisabled: Boolean(document.querySelector('[data-notes-clear]')?.disabled),
    canUndo: Boolean(document.querySelector('[data-notes-undo]')),
    sectionVisible: [...document.querySelectorAll('[data-panel-section]')]
      .filter((node) => node.offsetParent !== null)
      .map((node) => node.getAttribute('data-panel-section')),
  }
})()`

/** 点第 N 条便签的「删除」按钮（0 起）。 */
const CLICK_NOTE_REMOVE = (index) => `(() => {
  const el = [...document.querySelectorAll('[data-note-row]')][${index}]?.querySelector('[data-note-remove]')
  if (!el) throw new Error('未找到第 ${index} 条便签的删除按钮')
  el.click()
  return true
})()`

const CLICK_NOTES_CLEAR = `(() => {
  const el = document.querySelector('[data-notes-clear]')
  if (!el || el.disabled) return false
  el.click()
  return true
})()`

const CLICK_NOTES_UNDO = `(() => {
  const el = document.querySelector('[data-notes-undo]')
  if (!el) return false
  el.click()
  return true
})()`

/** 按 key 改一行配置：四种控件的提交方式与母版一致（开关/胶囊点击，文本/滑块走 change）。 */
const SET_SETTING = (
  key,
  value,
) => `(() => {  const row = document.querySelector('.setting-row[data-setting-key="${key}"]')
  if (!row) throw new Error('未找到配置行：${key}')
  const kind = row.getAttribute('data-setting-kind')
  if (kind === 'switch') {
    const el = row.querySelector('input[type="checkbox"]')
    if (el.checked !== ${value === true ? 'true' : 'false'}) el.click()
  } else if (kind === 'select') {
    const el = row.querySelector('[data-setting-option="${value}"]')
    if (!el) throw new Error('未找到候选值：${value}')
    el.click()
  } else if (kind === 'text') {
    const el = row.querySelector('input[type="text"]')
    el.value = ${JSON.stringify(value)}
    el.dispatchEvent(new Event('change', { bubbles: true }))
  } else {
    const el = row.querySelector('input[type="range"]')
    el.value = String(${JSON.stringify(value)})
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return kind
})()`

/** 配置值的存储键（WXT 落盘会掉 `local:` 前缀，两种都探测）。 */
const PLUGIN_SETTINGS_STORAGE_CANDIDATES = ['noahPluginSettings', 'local:noahPluginSettings']

const READ_PLUGIN_SETTINGS = `(async () => {
  const keys = ${JSON.stringify(PLUGIN_SETTINGS_STORAGE_CANDIDATES)}
  const raw = await chrome.storage.local.get(keys)
  for (const key of keys) {
    if (raw[key] !== undefined) return raw[key]
  }
  return null
})()`

/**
 * 一个配置项的「与该默认值不同的合法探针值」：四种 kind 各一支，全部从清单算出来，
 * 断言里不出现任何具体插件的键名或数值。
 */
function probeValueOf(spec) {
  if (spec.kind === 'switch') {
    return !(spec.default === true)
  }

  if (spec.kind === 'select') {
    return (
      (spec.options ?? []).find((option) => option.value !== spec.default)?.value ?? spec.default
    )
  }

  if (spec.kind === 'text') {
    const limit = spec.maxLength ?? 60
    const suffix =
      spec.default.length + 1 <= limit
        ? `${spec.default}!`
        : `${spec.default.slice(0, Math.max(0, limit - 1))}!`
    return suffix
  }

  const min = spec.min ?? 0
  const max = spec.max ?? 0
  const step = spec.step ?? 1
  for (let candidate = min; candidate <= max; candidate += step) {
    if (candidate !== spec.default) return candidate
  }
  return spec.default
}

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

async function openPage(client, extensionId, path) {
  const url = `chrome-extension://${extensionId}/${path}`
  const created = await client.send('Target.createTarget', { url })
  const attached = await client.send('Target.attachToTarget', {
    targetId: created.targetId,
    flatten: true,
  })
  await client.send('Runtime.enable', {}, attached.sessionId)
  await sleep(600)
  const page = { targetId: created.targetId, sessionId: attached.sessionId }
  // chrome_url_overrides.newtab 生效后，新开 target 可能先落到 newtab.html 再导航到目标页，
  // 只等 noahReady 会读到「就绪但错页」，所以必须同时校验路径；超时后再补一次导航兜底。
  if (!(await waitForReady(client, page.sessionId, path))) {
    await client.send('Page.navigate', { url }, page.sessionId)
    await waitForReady(client, page.sessionId, path)
  }
  return page
}

/** 等首屏数据加载完成（后台首次冷启动可能要秒级），避免与默认值比较造成假失败。 */
async function waitForReady(client, sessionId, path, timeoutMs = 8000) {
  const expectPath = path ? `location.pathname.endsWith(${JSON.stringify(`/${path}`)}) && ` : ''
  const readyExpression = `${expectPath}document.documentElement.dataset.noahReady === '1'`
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const ready = await evaluate(client, sessionId, readyExpression).catch(() => false)
    if (ready) return true
    await sleep(150)
  }
  return false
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
      const probe = await openPage(client, candidate, 'popup.html')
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
  const messages = loadLocales(process.cwd())

  const checks = []
  const record = (name, passed, detail) => {
    checks.push({ name, passed, detail })
    console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  }

  // 静态断言：两套词条表 key 与占位符必须一一对应，且值确实本地化（纯文本 key 除外）
  const zhKeys = Object.keys(messages.zh_CN).sort()
  const enKeys = Object.keys(messages.en).sort()
  const keySame = zhKeys.join(',') === enKeys.join(',')
  const emptyKeys = zhKeys.filter(
    (key) => !textOf(messages.zh_CN, key) || !textOf(messages.en, key),
  )
  const placeholderSame = zhKeys.filter(
    (key) =>
      placeholdersOf(textOf(messages.zh_CN, key)).join(',') !==
      placeholdersOf(textOf(messages.en, key)).join(','),
  )
  // extName 两语同形（品牌名），其余词条必须给出不同译文
  const untranslated = zhKeys.filter(
    (key) => key !== 'extName' && textOf(messages.zh_CN, key) === textOf(messages.en, key),
  )
  record(
    '双语文案表 key 一致、占位符一致且已本地化',
    keySame && emptyKeys.length === 0 && placeholderSame.length === 0 && untranslated.length === 0,
    `keys=${zhKeys.length} empty=${JSON.stringify(emptyKeys)} placeholderMismatch=${JSON.stringify(placeholderSame)} untranslated=${JSON.stringify(untranslated)}`,
  )

  const versionResponse = await fetch(`http://127.0.0.1:${args.port}/json/version`)
  const version = await versionResponse.json()
  console.log(`浏览器：${version.Browser}  端口：${args.port}`)

  const client = createClient(version.webSocketDebuggerUrl)
  await client.opened
  const run = (sessionId, expression) => evaluate(client, sessionId, expression)

  let page = null
  let optionsPage = null
  let marketPage = null
  let newtabPage = null
  let snapshot

  try {
    const loaded = await loadExtension(client, extensionPath)
    console.log(`扩展 ID：${loaded.id}（${loaded.mode}）`)

    page = await openPage(client, loaded.id, 'popup.html')

    const probe = await run(page.sessionId, PROBE_EXTENSION_ALIVE)
    if (!probe.alive) {
      throw new Error(
        `EXTENSION_BLOCKED：${probe.href} 里 chrome.i18n 不可用——扩展被浏览器判为已阻止（常见于复用旧 profile：同一 profile 二次侧载会触发 ERR_BLOCKED_BY_CLIENT）。` +
          ' 请用带时间戳的全新 profile 重启浏览器后重跑：' +
          '--remote-debugging-port=9333 --user-data-dir=%TEMP%\\noah-verify-<时间戳> ' +
          '--load-extension=<绝对路径>\\.output\\chrome-mv3 --disable-extensions-except=<同路径>',
      )
    }

    const ui = await run(page.sessionId, READ_UI_LANGUAGE)
    const locale = resolveLocale(ui.uiLanguage)
    const text = messages[locale]
    console.log(
      `界面语言：${ui.uiLanguage} → 词条表 ${locale}  getMessage('popupToggle')=${JSON.stringify(ui.message)}`,
    )

    const store = await run(page.sessionId, READ_STORAGE)
    snapshot = pickSettings(store)
      ? Object.fromEntries(
          STORAGE_KEY_CANDIDATES.filter((key) => store[key] !== undefined).map((key) => [
            key,
            store[key],
          ]),
        )
      : null
    const initial = await run(page.sessionId, READ_POPUP)

    record(
      'popup 新界面结构完整',
      initial.brand === textOf(text, 'extName') &&
        Array.isArray(initial.themeModes) &&
        initial.themeModes.join(',') === 'auto,light,dark' &&
        typeof initial.enabled === 'boolean' &&
        ['auto', 'light', 'dark'].includes(initial.theme) &&
        typeof initial.greeting === 'string' &&
        initial.greeting.length > 0,
      `brand=${initial.brand} theme=${initial.theme} modes=${JSON.stringify(initial.themeModes)} status=${JSON.stringify(initial.status)}`,
    )

    record(
      'popup 文案取自当前 locale',
      initial.labels.length === 2 &&
        initial.labels[0] === textOf(text, 'popupToggle') &&
        initial.labels[1] === textOf(text, 'popupTheme') &&
        initial.more === textOf(text, 'popupMore'),
      `locale=${locale} labels=${JSON.stringify(initial.labels)} more=${JSON.stringify(initial.more)}`,
    )

    record(
      'popup 有插件市场入口',
      initial.market === textOf(text, 'marketName') && initial.hasLinksDot === true,
      `market=${JSON.stringify(initial.market)} dot=${initial.hasLinksDot}`,
    )

    record(
      '初始渲染与已有存储一致',
      snapshot === null ||
        (initial.theme === pickSettings(store).theme &&
          initial.enabled === pickSettings(store).enabled),
      snapshot === null ? '存储为空，走默认值' : `存储 theme=${pickSettings(store).theme}`,
    )

    const pong = await run(page.sessionId, PING_BACKGROUND)
    record(
      'popup → background 请求有响应',
      Boolean(pong && pong.ok === true && typeof pong.data?.pong === 'number'),
      JSON.stringify(pong),
    )

    const originalTheme = initial.theme
    const targetTheme = originalTheme === 'dark' ? 'light' : 'dark'
    await run(page.sessionId, SET_THEME(targetTheme))
    await sleep(600)
    const afterThemeDom = await run(page.sessionId, READ_POPUP)
    const afterThemeStore = pickSettings(await run(page.sessionId, READ_STORAGE))

    record(
      '点主题分段后状态提示已保存',
      afterThemeDom.status === textOf(text, 'statusSaved'),
      `status=${JSON.stringify(afterThemeDom.status)} 期望=${JSON.stringify(textOf(text, 'statusSaved'))}`,
    )
    record(
      '改主题后写入存储且界面同步',
      Boolean(afterThemeStore) &&
        afterThemeStore.theme === targetTheme &&
        afterThemeDom.theme === targetTheme,
      `存储 theme=${afterThemeStore ? afterThemeStore.theme : 'null'} 界面 theme=${afterThemeDom.theme}`,
    )
    record(
      '改主题不清空其他字段',
      Boolean(afterThemeStore) &&
        typeof afterThemeStore.greetingName === 'string' &&
        typeof afterThemeStore.greetingEnabled === 'boolean' &&
        initial.greeting === afterThemeDom.greeting,
      `greeting=${JSON.stringify(afterThemeDom.greeting)}`,
    )
    record(
      '改动后出现撤销入口',
      afterThemeDom.undoVisible === true,
      `undo=${afterThemeDom.undoVisible}`,
    )

    const undoSecurity = await run(page.sessionId, CLICK_UNDO)
    await sleep(600)
    const afterUndoDom = await run(page.sessionId, READ_POPUP)
    const afterUndoStore = pickSettings(await run(page.sessionId, READ_STORAGE))

    record(
      '撤销回滚主题与存储',
      undoSecurity === true &&
        afterUndoStore?.theme === originalTheme &&
        afterUndoDom.theme === originalTheme,
      `存储 theme=${afterUndoStore ? afterUndoStore.theme : 'null'} 界面 theme=${afterUndoDom.theme}`,
    )
    record(
      '撤销后状态提示已撤销',
      afterUndoDom.status === textOf(text, 'statusUndone'),
      `status=${JSON.stringify(afterUndoDom.status)} 期望=${JSON.stringify(textOf(text, 'statusUndone'))}`,
    )

    // 撤销窗口内连续操作：撤销后立刻再改一次主题，后续断言以落库值为准
    await run(page.sessionId, SET_THEME(targetTheme))
    await sleep(600)

    const currentEnabled = (await run(page.sessionId, READ_POPUP)).enabled
    await run(page.sessionId, SET_ENABLED(!currentEnabled))
    await sleep(600)
    const afterToggleDom = await run(page.sessionId, READ_POPUP)
    const afterToggleStore = pickSettings(await run(page.sessionId, READ_STORAGE))

    record(
      '切换开关后写入存储且保留主题',
      Boolean(afterToggleStore) &&
        afterToggleStore.enabled === !currentEnabled &&
        afterToggleStore.theme === targetTheme,
      `存储 enabled=${afterToggleStore ? afterToggleStore.enabled : 'null'} theme=${afterToggleStore ? afterToggleStore.theme : 'null'}`,
    )
    record(
      '开关状态与界面一致',
      afterToggleDom.enabled === !currentEnabled,
      `界面 enabled=${afterToggleDom.enabled}`,
    )

    await client.send('Target.closeTarget', { targetId: page.targetId })
    page = await openPage(client, loaded.id, 'popup.html')
    const reopened = await run(page.sessionId, READ_POPUP)
    const reopenedStore = pickSettings(await run(page.sessionId, READ_STORAGE))

    record(
      '重开 popup 回读已落库的值',
      Boolean(reopenedStore) &&
        reopened.theme === reopenedStore.theme &&
        reopened.enabled === reopenedStore.enabled,
      `渲染 theme=${reopened.theme} enabled=${reopened.enabled}`,
    )
    record(
      '重开 popup 未出现读取失败',
      typeof reopened.status === 'string' &&
        reopened.status !== textOf(text, 'statusLoadFailed') &&
        !reopened.status.startsWith(textOf(text, 'statusSaveFailed')),
      `status=${JSON.stringify(reopened.status)}`,
    )

    // 设置页（options 以独立标签页打开）
    optionsPage = await openPage(client, loaded.id, 'options.html')
    const options = await run(optionsPage.sessionId, READ_OPTIONS)

    record(
      'options 页渲染完整',
      options.hasGreetingName === true &&
        options.hasUndoSegment === true &&
        typeof options.version === 'string' &&
        options.version.length > 0 &&
        ['auto', 'light', 'dark'].includes(options.theme) &&
        UNDO_SECONDS.includes(Number(options.undoSeconds)),
      `version=${options.version} theme=${options.theme} undoSeconds=${options.undoSeconds}`,
    )
    record(
      'options 标题取自当前 locale',
      options.title === textOf(text, 'optionsTitle'),
      `title=${JSON.stringify(options.title)} 期望=${JSON.stringify(textOf(text, 'optionsTitle'))}`,
    )
    record(
      'options 头部 hero 与行图标齐备',
      options.hasHero === true &&
        options.heroButton === textOf(text, 'marketName') &&
        // 行数随「关于」里的入口增减：市场 / 已安装 / 插件配置 / 版本 / 权限 + 通用 4 行
        options.rowIcons === 10,
      `hero=${options.hasHero} button=${JSON.stringify(options.heroButton)} icons=${options.rowIcons}`,
    )
    // 计数期望值取存储里的真实记录数，profile 复用时也不会因残留记录误报
    const pluginsBeforeMarket = await run(optionsPage.sessionId, READ_STORAGE)
    const pluginInstalledCount = Object.keys(pluginRecords(pluginsBeforeMarket)).length
    record(
      'options 已安装计数从 plugins/get 派生',
      options.installedCount ===
        textOf(text, 'optionsInstalledCount').replace('{count}', String(pluginInstalledCount)),
      `count=${JSON.stringify(options.installedCount)} 期望=${pluginInstalledCount}`,
    )
    record(
      'options 页与 popup 共享同一份设置',
      options.theme === reopened.theme && options.enabled === reopened.enabled,
      `options theme=${options.theme} popup theme=${reopened.theme}`,
    )

    // 插件配置聚合入口（M5-14）：行存在，且 hint 里的两个占位符都被真实数字替换掉
    // （具体数值取决于 profile 残留，断言只认「已派生渲染」这件事）。
    record(
      'options 插件配置入口存在且统计已派生渲染',
      options.hasPluginSettingsEntry === true &&
        typeof options.pluginSettingsHint === 'string' &&
        options.pluginSettingsHint.length > 0 &&
        !/\{(settings|customized)\}/.test(options.pluginSettingsHint),
      `entry=${options.hasPluginSettingsEntry} hint=${JSON.stringify(options.pluginSettingsHint)}`,
    )

    const targetUndoSeconds = UNDO_SECONDS.find(
      (seconds) => seconds !== Number(options.undoSeconds),
    )
    await run(optionsPage.sessionId, SET_UNDO_SECONDS(targetUndoSeconds))
    await sleep(600)
    const afterUndoSecondsStore = pickSettings(await run(optionsPage.sessionId, READ_STORAGE))
    record(
      'options 页改撤销时长即时落库',
      afterUndoSecondsStore?.undoSeconds === targetUndoSeconds,
      `存储 undoSeconds=${afterUndoSecondsStore ? afterUndoSecondsStore.undoSeconds : 'null'}`,
    )

    const finalStore = await run(optionsPage.sessionId, READ_STORAGE)
    record(
      '旧键 noah:settings 已清理',
      finalStore[LEGACY_KEY] === undefined,
      `legacy=${JSON.stringify(finalStore[LEGACY_KEY] ?? null)}`,
    )

    // 插件市场页（独立整页入口 market.html）
    marketPage = await openPage(client, loaded.id, 'market.html')
    // 市场段以「没有安装记录」为基线：先清插件键，避免复用 profile 时残留记录让角标断言误判
    await run(
      marketPage.sessionId,
      `(async () => { await chrome.storage.local.remove(${JSON.stringify(PLUGIN_STORAGE_CANDIDATES)}); return true })()`,
    )
    await client.send('Page.reload', {}, marketPage.sessionId)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    const market = await run(marketPage.sessionId, READ_MARKET)
    const marketTabs = [
      textOf(text, 'marketTabDiscover'),
      textOf(text, 'marketTabExtensions'),
      textOf(text, 'marketTabThemes'),
    ]
    const usersSuffix = textOf(text, 'marketCardUsers').replace('{count}', '')
    // 卡片数与分组宽度的期望一律从真实视图派生：加一条内置插件不需要改脚本
    const registryResponse = await run(marketPage.sessionId, READ_PLUGIN_VIEWS)
    const registryViews = registryResponse?.data?.plugins ?? []
    const pluginTotal = registryViews.length
    const extensionTotal = registryViews.filter((view) => view.category === 'extension').length
    const themeTotal = registryViews.filter((view) => view.category === 'theme').length
    const discoverGrid = `${extensionTotal},${themeTotal}`
    const marketSectionTitles = [
      textOf(text, 'marketSectionFeatured'),
      textOf(text, 'marketSectionThemes'),
    ]

    record(
      'market 页渲染完整',
      market.brand === textOf(text, 'marketName') &&
        market.dots === 5 &&
        market.activeDot === 0 &&
        market.slideTitles.length === 5 &&
        market.shortcutTitles.length === 3 &&
        pluginTotal > 0 &&
        market.gridSizes.join(',') === discoverGrid &&
        market.cardNames.length === pluginTotal &&
        market.cardSubs.length === pluginTotal &&
        market.cardSubs.every((sub) => sub.includes(usersSuffix)) &&
        // 全新 profile 没有安装记录：卡片状态全是 available，也没有角标
        market.cardStates.every((state) => state === 'available') &&
        market.badges.length === 0,
      `brand=${JSON.stringify(market.brand)} dots=${market.dots}/${market.activeDot} plugins=${pluginTotal}(${extensionTotal}+${themeTotal}) grids=${JSON.stringify(market.gridSizes)} states=${market.cardStates.length} badges=${market.badges.length} notice=${JSON.stringify(market.notice)}`,
    )
    record(
      'market 文案取自当前 locale',
      market.tabs.join('|') === marketTabs.join('|') &&
        market.searchPlaceholder === textOf(text, 'marketSearchPlaceholder') &&
        market.cta === textOf(text, 'marketHeroCta') &&
        market.sectionTitles.join('|') === marketSectionTitles.join('|'),
      `locale=${locale} tabs=${JSON.stringify(market.tabs)} sections=${JSON.stringify(market.sectionTitles)} cta=${JSON.stringify(market.cta)}`,
    )

    await run(marketPage.sessionId, CLICK_MARKET_TAB(1))
    await sleep(250)
    const marketExtensions = await run(marketPage.sessionId, READ_MARKET)
    await run(marketPage.sessionId, CLICK_MARKET_TAB(2))
    await sleep(250)
    const marketThemes = await run(marketPage.sessionId, READ_MARKET)
    await run(marketPage.sessionId, CLICK_MARKET_TAB(0))
    await sleep(250)
    const marketBack = await run(marketPage.sessionId, READ_MARKET)

    record(
      'market 导航切换分组生效',
      marketExtensions.gridSizes.join(',') === `${extensionTotal}` &&
        marketExtensions.sectionIds.join(',') === 'extensions' &&
        marketExtensions.activeTab === marketTabs[1] &&
        marketThemes.gridSizes.join(',') === `${themeTotal}` &&
        marketThemes.sectionIds.join(',') === 'themes' &&
        marketThemes.activeTab === marketTabs[2] &&
        marketBack.gridSizes.join(',') === discoverGrid &&
        marketBack.activeTab === marketTabs[0],
      `extensions=${JSON.stringify(marketExtensions.gridSizes)}/${marketExtensions.sectionIds} themes=${JSON.stringify(marketThemes.gridSizes)}/${marketThemes.sectionIds} back=${JSON.stringify(marketBack.gridSizes)} expect=${discoverGrid}`,
    )

    const hitNeedle = market.cardNames[0].slice(0, 3)
    await run(marketPage.sessionId, SEARCH_MARKET(hitNeedle))
    await sleep(250)
    const marketHit = await run(marketPage.sessionId, READ_MARKET)
    await run(marketPage.sessionId, SEARCH_MARKET('zzzz-no-hit'))
    await sleep(250)
    const marketNoHit = await run(marketPage.sessionId, READ_MARKET)
    await run(marketPage.sessionId, SEARCH_MARKET(''))
    await sleep(250)
    const marketReset = await run(marketPage.sessionId, READ_MARKET)

    record(
      'market 搜索过滤与空态',
      marketHit.cardNames.length > 0 &&
        marketHit.cardNames.length < pluginTotal &&
        // 搜索覆盖名称、作者与双语简介，命中集合里必须包含被搜的那张卡
        marketHit.cardNames.includes(market.cardNames[0]) &&
        marketNoHit.cardNames.length === 0 &&
        marketNoHit.empty === textOf(text, 'marketEmpty') &&
        marketReset.cardNames.length === pluginTotal &&
        marketReset.empty === null,
      `hit=${JSON.stringify(hitNeedle)}→${marketHit.cardNames.length}(${JSON.stringify(marketHit.cardNames)}) noHit=${marketNoHit.cardNames.length}/${JSON.stringify(marketNoHit.empty)} reset=${marketReset.cardNames.length}`,
    )

    // M5-3：卡片 → 详情抽屉 → 安装 / 停用 / 卸载 的完整回路（首张卡是 reader-pro，带三类能力与 host:all 权限）
    await run(marketPage.sessionId, CLICK_CARD(0))
    await sleep(250)
    const detailOpened = await run(marketPage.sessionId, READ_MARKET)

    record(
      'market 点卡片打开详情抽屉',
      detailOpened.detailOpen === true &&
        detailOpened.detailName === market.cardNames[0] &&
        detailOpened.detailActionKind === 'install' &&
        detailOpened.detailAction === textOf(text, 'marketActionInstall') &&
        /^v\d+\.\d+\.\d+$/.test(detailOpened.detailVersion ?? ''),
      `open=${detailOpened.detailOpen} name=${JSON.stringify(detailOpened.detailName)} action=${JSON.stringify(detailOpened.detailAction)}/${detailOpened.detailActionKind} version=${JSON.stringify(detailOpened.detailVersion)}`,
    )
    record(
      'market 详情列出能力与权限',
      // 首张卡是 reader-pro：能力种类与权限条数都从清单求，不写死 'command,widget,inject' 与 1
      detailOpened.detailCaps.join(',') ===
        (manifestOf('noah.ext.reader-pro')?.capabilities ?? [])
          .map((capability) => capability.kind)
          .join(',') &&
        detailOpened.detailPerms.length === permissionsOf('noah.ext.reader-pro').length &&
        detailOpened.detailPerms[0] === textOf(text, 'marketPermissionHostAll'),
      `caps=${JSON.stringify(detailOpened.detailCaps)} perms=${JSON.stringify(detailOpened.detailPerms)}`,
    )

    await run(marketPage.sessionId, CLICK_DETAIL_ACTION)
    await sleep(350)
    const afterInstall = await run(marketPage.sessionId, READ_MARKET)
    const afterInstallStore = await run(marketPage.sessionId, READ_STORAGE)
    const installedIds = Object.keys(pluginRecords(afterInstallStore))

    record(
      'market 安装后角标与主按钮翻转',
      afterInstall.badges.length === 1 &&
        afterInstall.badges[0] === textOf(text, 'marketBadgeInstalled') &&
        afterInstall.detailActionKind === 'disable' &&
        afterInstall.detailAction === textOf(text, 'marketActionDisable') &&
        afterInstall.cardStates[0] === 'enabled' &&
        installedIds.join(',') === 'noah.ext.reader-pro',
      `badges=${JSON.stringify(afterInstall.badges)} action=${afterInstall.detailActionKind} state=${afterInstall.cardStates[0]} records=${JSON.stringify(installedIds)}`,
    )

    await run(marketPage.sessionId, CLICK_DETAIL_ACTION)
    await sleep(350)
    const afterDisable = await run(marketPage.sessionId, READ_MARKET)

    await run(marketPage.sessionId, CLICK_UNINSTALL)
    await sleep(350)
    const afterUninstall = await run(marketPage.sessionId, READ_MARKET)
    const afterUninstallStore = await run(marketPage.sessionId, READ_STORAGE)

    record(
      'market 停用与卸载回落到可安装态',
      afterDisable.badges[0] === textOf(text, 'marketBadgeDisabled') &&
        afterDisable.detailActionKind === 'enable' &&
        afterUninstall.badges.length === 0 &&
        afterUninstall.detailActionKind === 'install' &&
        afterUninstall.cardStates[0] === 'available' &&
        Object.keys(pluginRecords(afterUninstallStore)).length === 0,
      `disable=${JSON.stringify(afterDisable.badges)}/${afterDisable.detailActionKind} uninstall=${JSON.stringify(afterUninstall.badges)}/${afterUninstall.detailActionKind}`,
    )

    await run(marketPage.sessionId, CLOSE_DETAIL)
    await sleep(200)

    // 「只看已安装」：装一个后筛选命中 1 张，空态文案换成 installedEmpty，再关掉筛选回到全量
    await run(marketPage.sessionId, CLICK_CARD(1))
    await sleep(200)
    await run(marketPage.sessionId, CLICK_DETAIL_ACTION)
    await sleep(350)
    await run(marketPage.sessionId, CLOSE_DETAIL)
    await sleep(200)
    await run(marketPage.sessionId, CLICK_FILTER_INSTALLED)
    await sleep(250)
    const marketInstalledOnly = await run(marketPage.sessionId, READ_MARKET)

    await run(marketPage.sessionId, CLICK_CARD(0))
    await sleep(200)
    await run(marketPage.sessionId, CLICK_UNINSTALL)
    await sleep(350)
    await run(marketPage.sessionId, CLOSE_DETAIL)
    await sleep(200)
    const marketInstalledEmpty = await run(marketPage.sessionId, READ_MARKET)

    await run(marketPage.sessionId, CLICK_FILTER_INSTALLED)
    await sleep(250)
    const marketUnfiltered = await run(marketPage.sessionId, READ_MARKET)

    record(
      'market 只看已安装筛选与空态',
      marketInstalledOnly.filterOn === true &&
        marketInstalledOnly.cardNames.length === 1 &&
        marketInstalledOnly.cardNames[0] === market.cardNames[1] &&
        marketInstalledEmpty.empty === textOf(text, 'marketInstalledEmpty') &&
        marketUnfiltered.filterOn === false &&
        marketUnfiltered.cardNames.length === pluginTotal,
      `only=${marketInstalledOnly.cardNames.length}/${marketInstalledOnly.filterOn} empty=${JSON.stringify(marketInstalledEmpty.empty)} back=${marketUnfiltered.cardNames.length}/${marketUnfiltered.filterOn}`,
    )

    // M5-4：能力落地。主题走 <html> 上的 inline token + data-plugin-theme，命令走右键菜单的
    // 宿主侧权威清单（plugins/commands）——菜单本身不可枚举，这条消息就是它的可观测代理。
    await run(
      marketPage.sessionId,
      `(async () => { await chrome.storage.local.remove(${JSON.stringify(PLUGIN_STORAGE_CANDIDATES)}); return true })()`,
    )
    await client.send('Page.reload', {}, marketPage.sessionId)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await sleep(300)
    const themeBaseline = await run(marketPage.sessionId, READ_THEME)

    record(
      'theme 未启用插件时不留 token 与标记',
      themeBaseline.attr === null &&
        THEME_TOKENS.every((name) => themeBaseline.inline[name] === ''),
      `attr=${JSON.stringify(themeBaseline.attr)} inline=${JSON.stringify(themeBaseline.inline)} accent=${themeBaseline.computedAccent}`,
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.theme.aqua', 'install'))
    await sleep(600)
    const themeApplied = await run(marketPage.sessionId, READ_THEME)
    const themeBaselineAccent = themeBaseline.computedAccent

    record(
      'theme 启用后 token 覆盖生效',
      // 期望 token 直接取清单：改配色只改 plugins.json，这里不跟
      themeApplied.attr === 'noah.theme.aqua' &&
        THEME_TOKENS.every(
          (name) => themeApplied.inline[name] === themeTokensOf('noah.theme.aqua')[name],
        ) &&
        themeApplied.computedAccent.toLowerCase() ===
          (themeTokensOf('noah.theme.aqua')['--noah-accent'] ?? '').toLowerCase() &&
        themeApplied.computedAccent !== themeBaselineAccent,
      `attr=${JSON.stringify(themeApplied.attr)} unconverted=${JSON.stringify(themeApplied.inline)} accent=${themeApplied.computedAccent}≤基线 ${themeBaselineAccent}`,
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.theme.aqua', 'disable'))
    await sleep(600)
    const themeRevoked = await run(marketPage.sessionId, READ_THEME)

    record(
      'theme 停用后 token 逐项撤销',
      themeRevoked.attr === null &&
        THEME_TOKENS.every((name) => themeRevoked.inline[name] === '') &&
        themeRevoked.computedAccent === themeBaselineAccent,
      `attr=${JSON.stringify(themeRevoked.attr)} inline=${JSON.stringify(themeRevoked.inline)} accent=${themeRevoked.computedAccent}`,
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'install'))
    await sleep(400)
    const commandsOn = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'disable'))
    await sleep(400)
    const commandsOff = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)

    const commandIdsOn = (commandsOn?.data?.commands ?? []).map((item) => item.menuId)
    const commandIdsOff = (commandsOff?.data?.commands ?? []).map((item) => item.menuId)
    const tabTidyTitle = (commandsOn?.data?.commands ?? [])[0]?.title ?? null

    record(
      'command 启用即出项、停用即消失',
      commandIdsOn.join(',') === menuIdOf('noah.ext.tab-tidy') &&
        commandIdsOff.length === 0 &&
        tabTidyTitle === pluginCommandTitle('noah.ext.tab-tidy', locale),
      `on=${JSON.stringify(commandIdsOn)} off=${JSON.stringify(commandIdsOff)} title=${JSON.stringify(tabTidyTitle)}`,
    )

    // 插件间 API：Session Saver 引用 Tab Tidy 的 tab-tidy.sweep，菜单上体现为父项下的子项。
    /**
     * 期望子项 = 清单里该消费方声明的 consumes 中「提供方此刻处于启用」的那些。
     * 不能直接用 consumes 总数：session-saver 还引用了 palette.theme，而 palette 这一段没装，
     * 未解析的引用按实现口径本来就不进菜单。必须在停用提供方**之前**取快照。
     */
    const resolvedConsumesOf = async (consumerId) => {
      const payload = await run(marketPage.sessionId, READ_PLUGIN_VIEWS)
      const enabledIds = new Set(
        (payload?.data?.plugins ?? [])
          .filter((view) => view.state === 'enabled')
          .map((view) => view.id),
      )
      return consumesOf(consumerId)
        .map((item) => item.api)
        .filter((api) => {
          const provider = PLUGIN_REGISTRY.find((plugin) =>
            (plugin.provides ?? []).some((endpoint) => endpoint.api === api),
          )
          return provider !== undefined && enabledIds.has(provider.id)
        })
    }

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'install'))
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.session-saver', 'install'))
    await sleep(500)
    const chainOn = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    const saverResolved = await resolvedConsumesOf('noah.ext.session-saver')
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'disable'))
    await sleep(500)
    const chainOff = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)

    const childrenOf = (payload, id) =>
      (payload?.data?.commands ?? []).find((item) => item.pluginId === id)?.children ?? []

    const chainChildrenOn = childrenOf(chainOn, 'noah.ext.session-saver')
    const chainChildrenOff = childrenOf(chainOff, 'noah.ext.session-saver')

    record(
      'plugin API 提供方启用即挂子项、停用即摘掉',
      saverResolved.length > 0 &&
        chainChildrenOn.length === saverResolved.length &&
        chainChildrenOn.every(
          (child, index) =>
            child.api === saverResolved[index] &&
            child.menuId === apiMenuIdOf('noah.ext.session-saver', child.api),
        ) &&
        chainChildrenOff.length === 0,
      `on=${JSON.stringify(chainChildrenOn)} off=${JSON.stringify(chainChildrenOff)} expect=${JSON.stringify(saverResolved)}`,
    )

    // 独立更新：把记录版本改成 0.0.1 → 市场卡显示「可更新」→ update 只抬版本、不动启用态。
    const tidyManifest = PLUGIN_REGISTRY.find((item) => item.id === 'noah.ext.tab-tidy')
    await run(marketPage.sessionId, REWRITE_PLUGIN_VERSION('noah.ext.tab-tidy', '0.0.1'))
    await client.send('Page.reload', {}, marketPage.sessionId)
    await waitForReady(client, marketPage.sessionId, 'market.html')

    const staleCard = await run(marketPage.sessionId, READ_PLUGIN_CARD('noah.ext.tab-tidy'))
    const staleViews = await run(marketPage.sessionId, READ_PLUGIN_VIEWS)
    const staleView = (staleViews?.data?.plugins ?? []).find(
      (item) => item.id === 'noah.ext.tab-tidy',
    )

    record(
      '装着的版本旧于清单版本 → 卡片标可更新',
      staleView?.installedVersion === '0.0.1' &&
        staleView?.version === tidyManifest.version &&
        staleView?.state === 'disabled' &&
        staleCard?.update === '1' &&
        staleCard?.badge === textOf(text, 'marketBadgeUpdate'),
      `installedVersion=${staleView?.installedVersion} version=${staleView?.version} state=${staleView?.state} card=${JSON.stringify(staleCard)}`,
    )

    const updated = await run(
      marketPage.sessionId,
      SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'update'),
    )
    await sleep(300)
    const updatedViews = await run(marketPage.sessionId, READ_PLUGIN_VIEWS)
    const updatedView = (updatedViews?.data?.plugins ?? []).find(
      (item) => item.id === 'noah.ext.tab-tidy',
    )

    record(
      'update 只抬版本、保留停用态',
      updated?.data?.applied === true &&
        updatedView?.installedVersion === tidyManifest.version &&
        updatedView?.state === 'disabled',
      `applied=${updated?.data?.applied} installedVersion=${updatedView?.installedVersion} state=${updatedView?.state}`,
    )

    // 服务端点：被调用时宿主真的执行一件事并回值，而不是「触发一个菜单动作」。
    // ① Session Saver 调 Palette 的 palette.theme（kind=service / theme.read）
    const blockedByProvider = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.session-saver', 'palette.theme'),
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.palette', 'install'))
    await sleep(500)
    const themeViaApi = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.session-saver', 'palette.theme'),
    )

    record(
      'service 端点：提供方停用回 provider_disabled、启用后返回主题 token',
      blockedByProvider?.code === 'provider_disabled' &&
        themeViaApi?.ok === true &&
        themeViaApi?.data?.providerId === 'noah.ext.palette' &&
        themeViaApi?.data?.value?.tokens?.['--noah-accent'] === '#8b5cf6' &&
        (themeViaApi?.data?.value?.ids ?? []).includes('noah.ext.palette'),
      `blocked=${JSON.stringify(blockedByProvider)} ok=${JSON.stringify(themeViaApi?.data)}`,
    )

    // ② Tab Tidy 调同一条 API：它没声明这条 consumes（先把启用态抬回来，证明不是「停用」挡的）
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'enable'))
    await sleep(300)
    const notConsumed = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.tab-tidy', 'palette.theme'),
    )

    record(
      'service 端点：消费方没声明引用即 forbidden',
      notConsumed?.code === 'forbidden',
      JSON.stringify(notConsumed),
    )

    // ③ Reader Pro 调 quick-note.append（notes.append）：真写一条便签，正文取自清单里声明的 input
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.quick-note', 'install'))
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.reader-pro', 'install'))
    await sleep(500)
    const appended = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.reader-pro', 'quick-note.append'),
    )
    await sleep(300)
    const notes = await run(marketPage.sessionId, READ_NOTES)
    const lastNote = notes[notes.length - 1] ?? null

    record(
      'service 端点：写便签落库、正文等于消费方声明的 input',
      appended?.ok === true &&
        appended?.data?.providerId === 'noah.ext.quick-note' &&
        appended?.data?.value?.count === notes.length &&
        lastNote?.text === '读到好句子，先存一条便签' &&
        lastNote?.source === 'noah.ext.quick-note',
      `api=${JSON.stringify(appended?.data)} last=${JSON.stringify(lastNote)} notes=${notes.length}`,
    )

    // ④ 内置清单新加的第 13 条（Read Later）：加插件不该改任何断言——
    // 上面的卡片数与分组宽度都是从视图派生的，这里再单向验一遍新插件自己的链路。
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.read-later', 'install'))
    await sleep(500)
    const readLaterViews = await run(marketPage.sessionId, READ_PLUGIN_VIEWS)
    const readLaterView = (readLaterViews?.data?.plugins ?? []).find(
      (view) => view.id === 'noah.ext.read-later',
    )
    const readLaterCommands = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    const readLaterMenu = (readLaterCommands?.data?.commands ?? []).find(
      (item) => item.pluginId === 'noah.ext.read-later',
    )
    const readLaterChildren = (readLaterMenu?.children ?? []).map((child) => child.api).sort()
    // 子项集合从清单的 consumes 派生：read-later 目前声明几条引用就有几条子项
    const readLaterConsumedApis = consumedApisOf('noah.ext.read-later')

    record(
      '新插件：装完即启用、命令项与 API 子项同时出现',
      readLaterView?.state === 'enabled' &&
        readLaterMenu?.menuId === menuIdOf('noah.ext.read-later') &&
        readLaterConsumedApis.length > 0 &&
        readLaterChildren.join(',') === readLaterConsumedApis.join(','),
      `state=${readLaterView?.state} menu=${readLaterMenu?.menuId} children=${JSON.stringify(readLaterMenu?.children ?? [])} expect=${JSON.stringify(readLaterConsumedApis)}`,
    )

    const pushed = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.read-later', 'quick-note.append'),
    )
    await sleep(300)
    const notesAfterPush = await run(marketPage.sessionId, READ_NOTES)
    const pushedNote = notesAfterPush[notesAfterPush.length - 1] ?? null

    record(
      '新插件：服务端点调通、正文取自己声明的 input',
      pushed?.ok === true &&
        pushed?.data?.providerId === 'noah.ext.quick-note' &&
        pushed?.data?.value?.count === notesAfterPush.length &&
        // 用服务返回的 id 认「这一条」，而不是用长度 +1：便签有 20 条上限，满了会裁剪，
        // 长度不再增长，但落库的那一条依然可以按 id 唯一确认。
        pushedNote?.id === pushed?.data?.value?.id &&
        pushedNote?.text === inputOf('noah.ext.read-later', 'quick-note.append'),
      `api=${JSON.stringify(pushed?.data)} last=${JSON.stringify(pushedNote)} notes=${notesAfterPush.length}`,
    )

    // 详情里的两个 API 区块：对外提供的端点、引用的端点，数量与名称都从清单求
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.read-later'))
    await sleep(400)
    const readLaterApis = await run(marketPage.sessionId, READ_DETAIL_APIS)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    const provideRows = (readLaterApis?.rows ?? []).filter((row) => row.role === 'provide')
    const consumeRows = (readLaterApis?.rows ?? []).filter((row) => row.role === 'consume')
    const readLaterProvides = providesOf('noah.ext.read-later')
    const readLaterConsumes = consumesOf('noah.ext.read-later')

    record(
      '新插件：详情显示对外端点与已解析引用（数量取自清单）',
      readLaterProvides.length > 0 &&
        provideRows.length === readLaterProvides.length &&
        provideRows.every(
          (row, index) =>
            row.name.startsWith(readLaterProvides[index].api) &&
            row.kind === readLaterProvides[index].kind,
        ) &&
        consumeRows.length === readLaterConsumes.length &&
        consumeRows.every((row) => row.reason === null) &&
        readLaterConsumes.every((item) => consumeRows.some((row) => row.name.startsWith(item.api))),
      `provide=${JSON.stringify(provideRows)} consume=${JSON.stringify(consumeRows)}`,
    )

    // ⑤ 提供方被真实消费：Digest → read-later.push → notes.append 的两级链路。
    // 上一段的 read-later.push 只验了「提供了没人调」，这里补上「有人调」的那一侧。
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.digest', 'install'))
    await sleep(500)
    const digestCommands = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    const digestMenu = (digestCommands?.data?.commands ?? []).find(
      (item) => item.pluginId === 'noah.ext.digest',
    )
    const digestChildren = digestMenu?.children ?? []
    const digestConsumes = consumesOf('noah.ext.digest')

    record(
      '提供方被消费：Digest 菜单按清单挂出引用子项',
      digestConsumes.length > 0 &&
        digestChildren.length === digestConsumes.length &&
        digestChildren.every(
          (child, index) =>
            child.api === digestConsumes[index].api &&
            child.menuId === apiMenuIdOf('noah.ext.digest', child.api),
        ) &&
        digestConsumes.every((item) => {
          const child = digestChildren.find((entry) => entry.api === item.api)
          // providerId 由清单反查：谁 provides 了这个 api，界面就该指向谁
          const provider = PLUGIN_REGISTRY.find((plugin) =>
            (plugin.provides ?? []).some((endpoint) => endpoint.api === item.api),
          )
          return child !== undefined && child.providerId === provider?.id
        }),
      `menu=${digestMenu?.menuId} children=${JSON.stringify(digestChildren)}`,
    )

    const digestPush = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.digest', 'read-later.push'),
    )
    await sleep(300)
    const notesAfterDigest = await run(marketPage.sessionId, READ_NOTES)
    const digestNote = notesAfterDigest[notesAfterDigest.length - 1] ?? null

    record(
      '提供方被消费：正文取消费者的 input、source 记提供方',
      digestPush?.ok === true &&
        digestPush?.data?.providerId === 'noah.ext.read-later' &&
        digestPush?.data?.value?.count === notesAfterDigest.length &&
        // 同 read-later 那条：按 id 认领这一条，避开 20 条上限后的裁剪
        digestNote?.id === digestPush?.data?.value?.id &&
        digestNote?.text === inputOf('noah.ext.digest', 'read-later.push') &&
        digestNote?.source === 'noah.ext.read-later',
      `api=${JSON.stringify(digestPush?.data)} last=${JSON.stringify(digestNote)} notes=${notesAfterDigest.length}`,
    )

    // 停掉中间提供方：消费方子项立刻摘掉，再调一次回 provider_disabled（链路是两级的，断在中间）
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.read-later', 'disable'))
    await sleep(400)
    const digestAfterStop = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    const digestResolvedAfterStop = await resolvedConsumesOf('noah.ext.digest')
    const digestMenuAfterStop = (digestAfterStop?.data?.commands ?? []).find(
      (item) => item.pluginId === 'noah.ext.digest',
    )
    const digestPushAfterStop = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.digest', 'read-later.push'),
    )
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.read-later', 'enable'))
    await sleep(300)

    record(
      '提供方被消费：停用中间提供方后子项消失且调用回 provider_disabled',
      // 停用后剩下的子项同样按「提供方仍启用」派生，不写死 0：
      // 万一以后 digest 还消费了别人的端点，这条断言不该跟着红。
      (digestMenuAfterStop?.children ?? []).map((child) => child.api).join(',') ===
        digestResolvedAfterStop.join(',') &&
        !digestResolvedAfterStop.includes('read-later.push') &&
        digestPushAfterStop?.code === 'provider_disabled',
      `children=${JSON.stringify(digestMenuAfterStop?.children ?? [])} expect=${JSON.stringify(digestResolvedAfterStop)} call=${JSON.stringify(digestPushAfterStop)}`,
    )

    // 注入能力（M5-8）：注册只发生在「已启用 + 已授权」，未授权时能力挂起而不是静默注入。
    // 注意 CDP 点不了浏览器的权限弹窗，所以真机只覆盖「未授权挂起」这一支；
    // 「点允许之后注册真的生效」由 tests/plugin-inject.test.ts 的 fake registry 覆盖。
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.reader-pro', 'install'))
    await sleep(300)
    // 市场页的视图是 `load()` 时取的快照，直连消息不会刷新它：reload 后再开详情，
    // 读到的才是「已启用 + 待授权」的真实投影，否则会读到安装前的 available 视图。
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.reader-pro'))
    await sleep(400)
    const injectRow = await run(marketPage.sessionId, READ_INJECT_ROW)
    const allUrls = await run(marketPage.sessionId, READ_ALL_URLS_GRANTED)
    const registeredBefore = await run(marketPage.sessionId, READ_REGISTERED_SCRIPTS)

    record(
      '注入能力：未授权时详情标「待授权」，授权状态仍是 false',
      injectRow?.state === 'pending' &&
        injectRow?.flag === 'pending' &&
        injectRow?.text === textOf(text, 'marketDetailInjectPending') &&
        allUrls?.supported === true &&
        allUrls?.granted === false,
      `row=${JSON.stringify(injectRow)} allUrls=${JSON.stringify(allUrls)}`,
    )

    record(
      '注入能力：已启用但未授权不注册 content script',
      registeredBefore?.supported === true &&
        !registeredBefore.ids.some((id) => id.startsWith('noah:plugin:')),
      `ids=${JSON.stringify(registeredBefore?.ids)}`,
    )

    // 非注入型插件（palette）：详情里不该出现注入状态行，否则等于给每个插件都标「待授权」。
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.palette', 'install'))
    await sleep(300)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.palette'))
    await sleep(400)
    const paletteInjectRow = await run(marketPage.sessionId, READ_INJECT_ROW)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    record(
      '注入能力：非注入型插件详情不出现注入状态行',
      paletteInjectRow === null,
      `row=${JSON.stringify(paletteInjectRow)}`,
    )

    // 插件配置母版（M5-13）：四类控件由清单 kind 决定，写值走同一条 plugins/settings/set。
    // 期望全部派生：行的 key/kind、探针值、锁定态都与清单对齐，加一个配置项不该改断言。
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    // 前提清理：这一段验证「未安装 = 显示默认值」，而配置存储是跨轮次持久的（停用保留、
    // 上次运行也可能留下值）。不清就没有确定前提，第一条断言会读到历史探针值而假红。
    await run(
      marketPage.sessionId,
      `(async () => { await chrome.storage.local.remove(${JSON.stringify(PLUGIN_SETTINGS_STORAGE_CANDIDATES)}); return true })()`,
    )
    await sleep(200)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')

    // 每种 kind 各取第一个声明它的配置项，这样四种控件都有真机证据，
    // 又不把断言绑死在某一个插件上。
    const probeCases = []
    for (const plugin of PLUGIN_REGISTRY) {
      for (const spec of plugin.settings ?? []) {
        if (!probeCases.some((item) => item.spec.kind === spec.kind)) {
          probeCases.push({ plugin, spec })
        }
      }
    }

    const firstProbe = probeCases[0]
    const lockedPlugin = firstProbe?.plugin
    const lockedSpecs = lockedPlugin?.settings ?? []

    // ① 未安装：配置行照常显示（值 = 默认值），但整段锁定。
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(lockedPlugin?.id ?? ''))
    await sleep(300)
    const lockedRows = await run(marketPage.sessionId, READ_SETTING_ROWS)
    const lockedSection = await run(marketPage.sessionId, READ_SETTING_SECTION)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    record(
      '配置母版：未安装时行数与清单一致、值取默认、整段只读',
      lockedRows.rows.length === lockedSpecs.length &&
        lockedRows.rows.every(
          (row, index) =>
            row.key === lockedSpecs[index].key &&
            row.kind === lockedSpecs[index].kind &&
            String(row.value) === String(lockedSpecs[index].default) &&
            row.disabled === true,
        ) &&
        lockedRows.locked === true,
      `rows=${JSON.stringify(lockedRows.rows)} locked=${lockedRows.locked}`,
    )

    // 未安装时段的归因是「安装后可配置」，且没有自定义项、没有恢复默认按钮。
    record(
      '配置交互：未安装时段状态为 available、计数 0、无恢复默认',
      lockedSection.state === 'available' &&
        lockedSection.customized === 0 &&
        lockedSection.reset === false,
      JSON.stringify(lockedSection),
    )

    // ② 无配置项的插件：详情里不该出现配置段（母版不是每张详情都套一层空壳）。
    const plainPlugin = PLUGIN_REGISTRY.find(
      (plugin) => (plugin.settings ?? []).length === 0 && (plugin.capabilities?.length ?? 0) > 0,
    )
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(plainPlugin?.id ?? ''))
    await sleep(300)
    const plainRows = await run(marketPage.sessionId, READ_SETTING_ROWS)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    record(
      '配置母版：没有声明 settings 的插件不出现配置段',
      plainPlugin !== undefined && plainRows.rows.length === 0 && plainRows.locked === false,
      `plugin=${plainPlugin?.id} rows=${plainRows.rows.length} locked=${plainRows.locked}`,
    )

    // ③ 逐个 kind 写值：启用后解锁 → 改值 → 存储与视图同时变。
    for (const { plugin } of probeCases) {
      await run(marketPage.sessionId, SEND_PLUGIN_ACTION(plugin.id, 'install'))
    }
    await sleep(400)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')

    const settingWrites = []

    for (const { plugin, spec } of probeCases) {
      const probe = probeValueOf(spec)

      await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(plugin.id))
      await sleep(250)
      const before = await run(marketPage.sessionId, READ_SETTING_ROWS)
      await run(marketPage.sessionId, SET_SETTING(spec.key, probe))
      await sleep(350)
      const after = await run(marketPage.sessionId, READ_SETTING_ROWS)
      const stored = await run(marketPage.sessionId, READ_PLUGIN_SETTINGS)
      await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

      const beforeRow = before.rows.find((row) => row.key === spec.key)
      const afterRow = after.rows.find((row) => row.key === spec.key)

      settingWrites.push({
        plugin: plugin.id,
        kind: spec.kind,
        key: spec.key,
        probe,
        unlocked: after.locked === false && afterRow?.disabled === false,
        viewChanged:
          String(afterRow?.value) === String(probe) && String(beforeRow?.value) !== String(probe),
        storedValue: stored?.values?.[plugin.id]?.[spec.key] ?? null,
      })
    }

    record(
      '配置母版：启用后四类控件都能写，值与存储同步',
      settingWrites.length === probeCases.length &&
        probeCases.length > 0 &&
        settingWrites.every(
          (item) =>
            item.unlocked && item.viewChanged && String(item.storedValue) === String(item.probe),
        ),
      JSON.stringify(settingWrites),
    )

    // ④ 停用不清配置：值留着，但整段回到只读——「配置跟着插件状态走，不跟着值走」。
    const retained = settingWrites[0]
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION(retained?.plugin ?? '', 'disable'))
    await sleep(400)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(retained?.plugin ?? ''))
    await sleep(300)
    const disabledRows = await run(marketPage.sessionId, READ_SETTING_ROWS)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    const retainedRow = disabledRows.rows.find((row) => row.key === retained?.key)

    record(
      '配置母版：停用后值保留、整段回到只读',
      disabledRows.locked === true &&
        retainedRow?.disabled === true &&
        String(retainedRow?.value) === String(retained?.probe),
      `locked=${disabledRows.locked} row=${JSON.stringify(retainedRow)} probe=${JSON.stringify(retained?.probe)}`,
    )

    // ⑤ 恢复默认：重新启用后点一次「恢复默认」，值回到清单默认、计数归零、按钮消失。
    // 期望里的默认值从清单取，不写死 30 / "5" 这类具体数字。
    const retainedSpecs =
      PLUGIN_REGISTRY.find((plugin) => plugin.id === retained?.plugin)?.settings ?? []
    const retainedSpec = retainedSpecs.find((spec) => spec.key === retained?.key)

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION(retained?.plugin ?? '', 'enable'))
    await sleep(400)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(retained?.plugin ?? ''))
    await sleep(300)
    const beforeReset = await run(marketPage.sessionId, READ_SETTING_SECTION)
    await run(marketPage.sessionId, CLICK_SETTING_RESET)
    await sleep(400)
    const afterReset = await run(marketPage.sessionId, READ_SETTING_SECTION)
    const afterResetRows = await run(marketPage.sessionId, READ_SETTING_ROWS)
    const afterResetStored = await run(marketPage.sessionId, READ_PLUGIN_SETTINGS)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    const resetRow = afterResetRows.rows.find((row) => row.key === retained?.key)

    record(
      '配置交互：改过值后出现恢复默认，重置后值回清单默认且计数归零',
      beforeReset.customized >= 1 &&
        beforeReset.reset === true &&
        afterReset.customized === 0 &&
        afterReset.reset === false &&
        String(resetRow?.value) === String(retainedSpec?.default) &&
        afterResetStored?.values?.[retained?.plugin ?? ''] === undefined,
      `before=${JSON.stringify(beforeReset)} after=${JSON.stringify(afterReset)} row=${JSON.stringify(resetRow)} default=${JSON.stringify(retainedSpec?.default)}`,
    )

    // ⑥ 深链：market.html?installed=1&plugin=<id> 要直接打开该插件详情（设置页「插件配置」入口靠它）。
    const deepPage = await openPage(
      client,
      loaded.id,
      `market.html?installed=1&plugin=${retained?.plugin ?? ''}`,
    )
    const deep = await run(
      deepPage.sessionId,
      `(() => ({
        id: document.querySelector('.market__detail-panel')?.getAttribute('data-plugin-id') ?? null,
        rows: document.querySelectorAll('.setting-row[data-setting-key]').length,
      }))()`,
    )

    record(
      '配置交互：?plugin= 深链直接打开该插件详情并落在配置段',
      deep.id === retained?.plugin && deep.rows === retainedSpecs.length,
      `id=${deep.id} rows=${deep.rows} expect=${retained?.plugin}/${retainedSpecs.length}`,
    )
    await client.send('Target.closeTarget', { targetId: deepPage.targetId })

    // ⑦ 配置消费通道（M5-15）：配置值进入插件间 API 的入参——改配置就改行为，不再是「存了没人读」。
    // 期望全部派生：探针值来自 probeValueOf，期望文案由清单模板按同一占位规则展开。
    for (const id of ['noah.ext.quick-note', 'noah.ext.read-later', 'noah.ext.digest']) {
      await run(marketPage.sessionId, SEND_PLUGIN_ACTION(id, 'install'))
    }
    await sleep(500)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')

    const consumeChain = 'quick-note.append'
    const reviewSpec = (manifestOf('noah.ext.read-later')?.settings ?? []).find(
      (spec) => spec.kind === 'text',
    )
    const reviewProbe = reviewSpec ? probeValueOf(reviewSpec) : null

    // a) 没改过配置时行为与本轮之前完全一致：正文 = 模板按默认值展开。
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.read-later'))
    await sleep(300)
    await run(marketPage.sessionId, CLICK_SETTING_RESET)
    await sleep(400)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    const defaultPush = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.read-later', consumeChain),
    )
    await sleep(300)
    const notesAtDefault = await run(marketPage.sessionId, READ_NOTES)
    const defaultNote = notesAtDefault[notesAtDefault.length - 1] ?? null

    record(
      '配置消费：未改配置时入参按默认值展开，行为与模板化之前一致',
      reviewSpec !== undefined &&
        defaultPush?.ok === true &&
        defaultNote?.id === defaultPush?.data?.value?.id &&
        defaultNote?.text === inputOf('noah.ext.read-later', consumeChain),
      `note=${JSON.stringify(defaultNote)} expect=${JSON.stringify(inputOf('noah.ext.read-later', consumeChain))}`,
    )

    // b) 改掉这一项 → 同一条调用链路的正文立刻跟着变。
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.read-later'))
    await sleep(300)
    await run(marketPage.sessionId, SET_SETTING(reviewSpec?.key ?? '', reviewProbe))
    await sleep(400)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    const probePush = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.read-later', consumeChain),
    )
    await sleep(300)
    const notesAtProbe = await run(marketPage.sessionId, READ_NOTES)
    const probeNote = notesAtProbe[notesAtProbe.length - 1] ?? null

    record(
      '配置消费：改配置后同一链路正文随之变化（配置真的驱动入参）',
      probePush?.ok === true &&
        probeNote?.id === probePush?.data?.value?.id &&
        probeNote?.text ===
          inputOf('noah.ext.read-later', consumeChain, {
            [reviewSpec?.key ?? '']: reviewProbe,
          }) &&
        probeNote?.text !== defaultNote?.text,
      `note=${JSON.stringify(probeNote)} expect=${JSON.stringify(
        inputOf('noah.ext.read-later', consumeChain, { [reviewSpec?.key ?? '']: reviewProbe }),
      )}`,
    )

    // c) 另一个消费方、另一条链路：Digest 的 select 决定它推给 read-later 的入参，
    //    顺带验证菜单子项显示的是展开后的文案而不是模板原文。
    const batchSpec = (manifestOf('noah.ext.digest')?.settings ?? []).find(
      (spec) => spec.kind === 'select',
    )
    const batchProbe = batchSpec ? probeValueOf(batchSpec) : null

    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID('noah.ext.digest'))
    await sleep(300)
    await run(marketPage.sessionId, SET_SETTING(batchSpec?.key ?? '', batchProbe))
    await sleep(400)
    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)
    const batchPush = await run(
      marketPage.sessionId,
      CALL_PLUGIN_API('noah.ext.digest', 'read-later.push'),
    )
    await sleep(300)
    const notesAtBatch = await run(marketPage.sessionId, READ_NOTES)
    const batchNote = notesAtBatch[notesAtBatch.length - 1] ?? null
    const commandsAtBatch = await run(marketPage.sessionId, READ_PLUGIN_COMMANDS)
    const digestChildAtBatch = (commandsAtBatch?.data?.commands ?? [])
      .find((item) => item.pluginId === 'noah.ext.digest')
      ?.children?.find((child) => child.api === 'read-later.push')
    const batchExpected = inputOf('noah.ext.digest', 'read-later.push', {
      [batchSpec?.key ?? '']: batchProbe,
    })

    record(
      '配置消费：另一条链路同样被配置驱动，菜单子项展示展开后的文案',
      batchSpec !== undefined &&
        batchPush?.ok === true &&
        batchNote?.id === batchPush?.data?.value?.id &&
        batchNote?.text === batchExpected &&
        batchExpected !== inputOf('noah.ext.digest', 'read-later.push') &&
        digestChildAtBatch?.input === batchExpected,
      `note=${JSON.stringify(batchNote)} expect=${JSON.stringify(batchExpected)} child=${JSON.stringify(digestChildAtBatch)}`,
    )

    // ⑧ 设置中心（M6-0 导航 → M6-1 完整插件管理面）：左栏 = 项目四分区 + 已安装插件
    //    （已启用在前、已停用沉底），选中即 hash；右面板给出信息面（状态/版本/权限/注入/API）
    //    与动作面（更新/启停/授权/卸载/外跳），配置仍复用同一份母版。
    //    这一段用的是 ⑦ 已经装起来的插件（reader-pro / palette / quick-note / read-later / digest），
    //    只改 digest 与 palette 的安装态，收尾统一由下面的 RESTORE 清存储。
    const hubPage = await openPage(client, loaded.id, 'options.html')
    const hub = await run(hubPage.sessionId, READ_HUB)
    const hubSections = hub.items.filter((item) => item.kind === 'section').map((item) => item.id)
    const hubPlugins = hub.items.filter((item) => item.kind === 'plugin').map((item) => item.id)
    const hubSelected = hub.items.find((item) => item.selected)?.id ?? null

    record(
      '设置中心：左栏 = 项目五分区 + 已安装插件，默认落在「通用」',
      hubSections.length === 5 &&
        hubSections[0] === 'general' &&
        hubSections.includes('notes') &&
        hub.groups.includes('project') &&
        hub.groups.includes('plugin') &&
        hubPlugins.includes('noah.ext.digest') &&
        hubPlugins.includes('noah.ext.read-later') &&
        hubSelected === 'general' &&
        hub.title === textOf(text, 'sectionGeneral') &&
        hub.close === true &&
        hub.visibleSections.length === 1 &&
        hub.visibleSections[0] === 'general' &&
        hub.pluginId === null,
      `sections=${JSON.stringify(hubSections)} plugins=${JSON.stringify(hubPlugins)} selected=${JSON.stringify(hubSelected)} title=${JSON.stringify(hub.title)} visible=${JSON.stringify(hub.visibleSections)}`,
    )

    // 左栏小字：一个位置只放最高优先的一条 —— 待授权、已自定义、已停用、无徽章四种同框出现。
    // ⑦ 刚把 digest 的 batch-size 改成探针值，reader-pro 装而未授权，主题 aqua 在前面被停用，
    // 三者的徽章因此都有真机证据；palette 装而未改配置，作为「无徽章」的对照。
    const hubBadges = Object.fromEntries(hub.items.map((item) => [item.id, item.badge || null]))
    const digestNavEntry = hub.items.find((item) => item.id === 'noah.ext.digest')

    record(
      '设置中心：左栏小字按优先级显示（待授权 / 已自定义 N / 已停用 / 无）',
      hubBadges['noah.ext.reader-pro'] === 'pending' &&
        hubBadges['noah.ext.digest'] === 'customized' &&
        hubBadges['noah.theme.aqua'] === 'disabled' &&
        hubBadges['noah.ext.palette'] === null &&
        hubBadges['general'] === null &&
        digestNavEntry?.customizedBadge === '1',
      `badges=${JSON.stringify(hubBadges)} digest=${JSON.stringify(digestNavEntry)}`,
    )

    // 深链：`#section=<id>` 打开就落在该分区（刷新、分享、从别处跳进来都靠它）。
    const aboutHubPage = await openPage(client, loaded.id, 'options.html#section=about')
    const aboutHub = await run(aboutHubPage.sessionId, READ_HUB)
    record(
      '设置中心：#section= 深链直达该分区，标题与选中态同源',
      aboutHub.items.find((item) => item.selected)?.id === 'about' &&
        aboutHub.title === textOf(text, 'sectionAbout') &&
        aboutHub.visibleSections.join(',') === 'about' &&
        aboutHub.hash === '#section=about',
      `selected=${JSON.stringify(aboutHub.items.find((item) => item.selected)?.id)} title=${JSON.stringify(aboutHub.title)} visible=${JSON.stringify(aboutHub.visibleSections)} hash=${JSON.stringify(aboutHub.hash)}`,
    )
    await client.send('Target.closeTarget', { targetId: aboutHubPage.targetId })

    // 搜索：匹配当前语言的分区名；当前项被过滤掉时回落到首个可见项，右面板不会停在看不见的页。
    await run(hubPage.sessionId, SEARCH_NAV(textOf(text, 'sectionAbout')))
    await sleep(250)
    const filteredHub = await run(hubPage.sessionId, READ_HUB)
    record(
      '设置中心：搜索按当前语言过滤左栏，当前项被过滤时回落到首项',
      filteredHub.items.length === 1 &&
        filteredHub.items[0]?.id === 'about' &&
        filteredHub.items[0]?.selected === true &&
        filteredHub.title === textOf(text, 'sectionAbout') &&
        filteredHub.emptyNav === false,
      `items=${JSON.stringify(filteredHub.items)} title=${JSON.stringify(filteredHub.title)}`,
    )
    await run(hubPage.sessionId, SEARCH_NAV(''))

    // 便签管理面（M7-2）：插件写下的数据从「只能写」变成「看得见、删得掉、救得回」。
    // 先往存储里种两条（正文与来源都取真机探针值），再走进「便签」分区。
    const noteProbeA = '真机探针便签 A：先删我'
    const noteProbeB = '真机探针便签 B：留着'
    await run(
      hubPage.sessionId,
      `(async () => { await chrome.storage.local.set({ ${JSON.stringify(NOTE_STORAGE_CANDIDATES[0])}: [{ id: 'probe-a', text: ${JSON.stringify(noteProbeA)}, source: 'noah.ext.quick-note', createdAt: Date.now() - 2000 }, { id: 'probe-b', text: ${JSON.stringify(noteProbeB)}, source: 'noah.ext.quick-note', createdAt: Date.now() - 1000 }] }); return true })()`,
    )
    await run(hubPage.sessionId, `(() => { location.hash = '#section=notes'; return true })()`)
    await run(hubPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, hubPage.sessionId, 'options.html')
    await run(hubPage.sessionId, CLICK_NAV('notes'))
    await sleep(400)
    const notesPanel = await run(hubPage.sessionId, READ_NOTES_PANEL)
    const notesCountExpect = textOf(text, 'optionsNotesCount')
      .replace('{count}', '2')
      .replace('{limit}', String(NOTE_LIMIT))
    const quickNoteName = manifestOf('noah.ext.quick-note')?.name ?? ''

    record(
      '设置中心：便签分区可打开，条数与存储一致且标出上限',
      notesPanel.sectionVisible.join(',') === 'notes' &&
        notesPanel.rows.length === 2 &&
        notesPanel.rows[0]?.text === noteProbeA &&
        (notesPanel.rows[0]?.meta ?? '').includes(quickNoteName) &&
        notesPanel.count === notesCountExpect &&
        notesPanel.clearDisabled === false &&
        notesPanel.empty === null,
      `visible=${JSON.stringify(notesPanel.sectionVisible)} rows=${JSON.stringify(notesPanel.rows)} count=${JSON.stringify(notesPanel.count)} expect=${JSON.stringify(notesCountExpect)}`,
    )

    // 删一条：少一条、状态说清楚、给撤销入口；点撤销后按原始写入次序还原（A 在 B 前面）。
    await run(hubPage.sessionId, CLICK_NOTE_REMOVE(0))
    await sleep(350)
    const afterRemove = await run(hubPage.sessionId, READ_NOTES_PANEL)
    const notesUndoClicked = await run(hubPage.sessionId, CLICK_NOTES_UNDO)
    await sleep(350)
    const afterNoteUndo = await run(hubPage.sessionId, READ_NOTES_PANEL)

    record(
      '设置中心：删一条便签后条数减一，撤销按原次序还原',
      afterRemove.rows.length === 1 &&
        afterRemove.rows[0]?.text === noteProbeB &&
        afterRemove.status === textOf(text, 'optionsNotesRemoved') &&
        afterRemove.canUndo === true &&
        notesUndoClicked === true &&
        afterNoteUndo.rows.map((row) => row.text).join('|') === `${noteProbeA}|${noteProbeB}` &&
        afterNoteUndo.status === textOf(text, 'optionsNotesRestored').replace('{count}', '1'),
      `afterRemove=${JSON.stringify(afterRemove.rows)} status=${JSON.stringify(afterRemove.status)} undo=${notesUndoClicked} restored=${JSON.stringify(afterNoteUndo.rows)}`,
    )

    // 清空：整批消失、给空态文案、清空按钮转禁用。
    const notesClearClicked = await run(hubPage.sessionId, CLICK_NOTES_CLEAR)
    await sleep(350)
    const afterClear = await run(hubPage.sessionId, READ_NOTES_PANEL)

    record(
      '设置中心：清空全部后列表转空态，条数归零且清空按钮禁用',
      notesClearClicked === true &&
        afterClear.rows.length === 0 &&
        afterClear.empty === textOf(text, 'optionsNotesEmpty') &&
        afterClear.count ===
          textOf(text, 'optionsNotesCount')
            .replace('{count}', '0')
            .replace('{limit}', String(NOTE_LIMIT)) &&
        afterClear.clearDisabled === true &&
        afterClear.status === textOf(text, 'optionsNotesCleared').replace('{count}', '2'),
      `cleared=${notesClearClicked} rows=${afterClear.rows.length} empty=${JSON.stringify(afterClear.empty)} count=${JSON.stringify(afterClear.count)} status=${JSON.stringify(afterClear.status)}`,
    )

    // 撤销清空：整批还回来，次序不变——用户看到的列表顺序就是原写入顺序。
    const clearUndoClicked = await run(hubPage.sessionId, CLICK_NOTES_UNDO)
    await sleep(350)
    const afterClearUndo = await run(hubPage.sessionId, READ_NOTES_PANEL)

    record(
      '设置中心：撤销清空把整批便签按原次序还回来',
      clearUndoClicked === true &&
        afterClearUndo.rows.map((row) => row.text).join('|') === `${noteProbeA}|${noteProbeB}` &&
        afterClearUndo.status === textOf(text, 'optionsNotesRestored').replace('{count}', '2'),
      `undo=${clearUndoClicked} rows=${JSON.stringify(afterClearUndo.rows)} status=${JSON.stringify(afterClearUndo.status)}`,
    )

    // 插件面板：选中已启用插件 → 右面板给出完整信息面与动作条；改一项 → 「已自定义」跟着变；
    // 恢复默认 → 回到 0 且按钮禁用。
    const hubBatchSpec = (manifestOf('noah.ext.digest')?.settings ?? [])[0]
    const hubBatchProbe = hubBatchSpec ? probeValueOf(hubBatchSpec) : null
    const digestManifest = manifestOf('noah.ext.digest')
    /** 面板标题与停用提示里的插件名都来自清单 `name`——改名不该让断言变红（M6-1 变异 `plugin-name`）。 */
    const digestName = digestManifest?.name ?? ''
    await run(hubPage.sessionId, CLICK_NAV('noah.ext.digest'))
    await sleep(300)
    // ⑦ 刚刚把 batch-size 改成了探针值，先恢复默认，让「改动 → 计数」这段从 0 起算。
    await run(hubPage.sessionId, CLICK_HUB_RESET)
    await sleep(400)
    const digestHub = await run(hubPage.sessionId, READ_HUB)

    // 信息面：状态 / 版本 / 权限 / API / 注入行（非注入型不该有）/ 摘要；
    // 动作面：主按钮=停用、卸载与市场入口都在，无新版时不给更新按钮、非注入型不给授权按钮。
    // 摘要与权限文案从清单派生（M6-1）：改用户数或权限声明，这里的期望自己会跟着变。
    record(
      '设置中心：插件面板给出状态、版本、权限、API 与整组动作（无新版时不出现更新按钮）',
      digestHub.pluginId === 'noah.ext.digest' &&
        digestHub.panel.state === 'enabled' &&
        digestHub.panel.version === digestManifest?.version &&
        digestHub.panel.permissions === permissionTextOf('noah.ext.digest', text) &&
        digestHub.panel.consumes === (digestManifest?.consumes ?? []).length &&
        digestHub.panel.apiBroken === 0 &&
        digestHub.panel.inject === null &&
        digestHub.panel.update === null &&
        digestHub.panel.settingState === 'enabled' &&
        digestHub.panel.primary === 'disable' &&
        digestHub.panel.toggle === 'disable' &&
        digestHub.panel.uninstall === true &&
        digestHub.panel.market === true &&
        digestHub.panel.grant === false &&
        digestHub.panel.locked === false &&
        digestHub.panel.summary === summaryOf('noah.ext.digest', locale, text),
      `panel=${JSON.stringify(digestHub.panel)} summaryExpect=${JSON.stringify(summaryOf('noah.ext.digest', locale, text))} permissionsExpect=${JSON.stringify(permissionTextOf('noah.ext.digest', text))}`,
    )

    await run(hubPage.sessionId, SET_SETTING(hubBatchSpec?.key ?? '', hubBatchProbe))
    await sleep(400)
    const customizedHub = await run(hubPage.sessionId, READ_HUB)
    const hubResetClicked = await run(hubPage.sessionId, CLICK_HUB_RESET)
    await sleep(400)
    const resetHub = await run(hubPage.sessionId, READ_HUB)
    const resetHubDisabled = await run(
      hubPage.sessionId,
      `(() => { const el = document.querySelector('[data-setting-reset]'); return el ? el.disabled : null })()`,
    )

    record(
      '设置中心：插件面板复用同一份配置母版，改值后「已自定义」随之变化',
      digestHub.pluginId === 'noah.ext.digest' &&
        digestHub.title === digestName &&
        digestHub.hash === '#plugin=noah.ext.digest' &&
        digestHub.settingRows === (manifestOf('noah.ext.digest')?.settings ?? []).length &&
        digestHub.customized === '0' &&
        customizedHub.customized === '1' &&
        hubResetClicked === true &&
        resetHub.customized === '0' &&
        resetHubDisabled === true,
      `panel=${JSON.stringify(digestHub.pluginId)} rows=${digestHub.settingRows} before=${JSON.stringify(digestHub.customized)} after=${JSON.stringify(customizedHub.customized)} reset=${JSON.stringify(resetHub.customized)} hash=${JSON.stringify(digestHub.hash)} disabled=${JSON.stringify(resetHubDisabled)}`,
    )

    // 停用：项**留在左栏**并标「已停用」，面板转只读、给启用入口（M6-1 改了 M6-0「项消失」的口径）。
    const hubStopClicked = await run(hubPage.sessionId, CLICK_HUB_TOGGLE)
    await sleep(700)
    const afterDisableHub = await run(hubPage.sessionId, READ_HUB)
    const disabledDigestNav = afterDisableHub.items.find((item) => item.id === 'noah.ext.digest')
    record(
      '设置中心：停用后项留在左栏并标「已停用」，配置转只读且给出启用入口',
      hubStopClicked === true &&
        Boolean(disabledDigestNav) &&
        disabledDigestNav?.badge === 'disabled' &&
        afterDisableHub.items.find((item) => item.selected)?.id === 'noah.ext.digest' &&
        afterDisableHub.pluginId === 'noah.ext.digest' &&
        afterDisableHub.panel.state === 'disabled' &&
        afterDisableHub.panel.settingState === 'disabled' &&
        afterDisableHub.panel.locked === true &&
        afterDisableHub.panel.primary === 'enable' &&
        afterDisableHub.panel.uninstall === true &&
        afterDisableHub.hash === '#plugin=noah.ext.digest' &&
        afterDisableHub.notice ===
          textOf(text, 'optionsPluginDisabledNotice').replace('{name}', digestName),
      `plugins=${JSON.stringify(afterDisableHub.items.filter((item) => item.kind === 'plugin').map((item) => item.id))} badge=${JSON.stringify(disabledDigestNav?.badge)} state=${JSON.stringify(afterDisableHub.panel.state)} locked=${afterDisableHub.panel.locked} primary=${JSON.stringify(afterDisableHub.panel.primary)} notice=${JSON.stringify(afterDisableHub.notice)} hash=${JSON.stringify(afterDisableHub.hash)}`,
    )

    // 就地重新启用：选中项不动，面板回到可编辑，提示与徽章一起清掉。
    const hubEnableAction = await run(hubPage.sessionId, CLICK_HUB_PRIMARY)
    await sleep(700)
    const afterEnableHub = await run(hubPage.sessionId, READ_HUB)
    record(
      '设置中心：就地重新启用后回到可编辑，徽章与提示一起清掉',
      hubEnableAction === 'enable' &&
        afterEnableHub.panel.state === 'enabled' &&
        afterEnableHub.panel.settingState === 'enabled' &&
        afterEnableHub.panel.locked === false &&
        afterEnableHub.panel.primary === 'disable' &&
        afterEnableHub.items.find((item) => item.id === 'noah.ext.digest')?.badge === null &&
        afterEnableHub.notice === null,
      `action=${JSON.stringify(hubEnableAction)} state=${JSON.stringify(afterEnableHub.panel.state)} locked=${afterEnableHub.panel.locked} badge=${JSON.stringify(afterEnableHub.items.find((item) => item.id === 'noah.ext.digest')?.badge)} notice=${JSON.stringify(afterEnableHub.notice)}`,
    )

    // 更新：把记录版本压回 0.0.1（模拟清单已升级、记录还停在老版本），刷新后左栏标「可更新」，
    // 主按钮变成更新、启停退成次要按钮；点更新后版本抬回清单值、徽章消失。
    await run(hubPage.sessionId, REWRITE_PLUGIN_VERSION('noah.ext.digest', '0.0.1'))
    await run(hubPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, hubPage.sessionId, 'options.html')
    await run(hubPage.sessionId, CLICK_NAV('noah.ext.digest'))
    await sleep(400)
    const staleHub = await run(hubPage.sessionId, READ_HUB)
    const staleNav = staleHub.items.find((item) => item.id === 'noah.ext.digest')
    const hubUpdateAction = await run(hubPage.sessionId, CLICK_HUB_PRIMARY)
    await sleep(900)
    const updatedHub = await run(hubPage.sessionId, READ_HUB)
    record(
      '设置中心：记录版本落后时标「可更新」并出现更新按钮，更新后抬回清单版本',
      staleNav?.badge === 'update' &&
        staleHub.panel.version === '0.0.1' &&
        staleHub.panel.update === textOf(text, 'marketBadgeUpdate') &&
        staleHub.panel.primary === 'update' &&
        staleHub.panel.toggle === 'disable' &&
        hubUpdateAction === 'update' &&
        updatedHub.panel.version === digestManifest?.version &&
        updatedHub.panel.update === null &&
        updatedHub.panel.primary === 'disable' &&
        updatedHub.items.find((item) => item.id === 'noah.ext.digest')?.badge === null,
      `stale=${JSON.stringify(staleHub.panel)} badge=${JSON.stringify(staleNav?.badge)} action=${JSON.stringify(hubUpdateAction)} updated=${JSON.stringify(updatedHub.panel)}`,
    )

    // 授权面：注入型插件「已启用但没授 host 权限」→ 左栏标「待授权」+ 面板给授权按钮。
    // CDP 点不了浏览器的权限弹窗，所以真机只覆盖「未授权挂起」这一支；
    // 点允许之后注册真的生效由 tests/plugin-inject.test.ts 的 fake registry 覆盖。
    await run(hubPage.sessionId, CLICK_NAV('noah.ext.reader-pro'))
    await sleep(400)
    const readerHub = await run(hubPage.sessionId, READ_HUB)
    record(
      '设置中心：注入型插件未授权时标「待授权」，面板给出授权按钮与注入状态',
      readerHub.pluginId === 'noah.ext.reader-pro' &&
        readerHub.items.find((item) => item.id === 'noah.ext.reader-pro')?.badge === 'pending' &&
        readerHub.panel.inject === 'pending' &&
        readerHub.panel.permissions === permissionTextOf('noah.ext.reader-pro', text) &&
        readerHub.panel.grant === true &&
        readerHub.panel.primary === 'disable' &&
        readerHub.panel.uninstall === true &&
        readerHub.settingRows === 0,
      `panel=${JSON.stringify(readerHub.panel)} rows=${readerHub.settingRows} badge=${JSON.stringify(readerHub.items.find((item) => item.id === 'noah.ext.reader-pro')?.badge)}`,
    )

    // 卸载（M7-3）：卸载是唯一不可逆的动作，这一版给它 5 秒反悔窗口。
    // 先把 digest 的一项配置改成非默认值（`customized` 因此是 1），卸载后撤销，
    // 撤销必须把「记录 + 配置」一起还回来——只还记录会让这条红。
    const digestBatchKey = (manifestOf('noah.ext.digest')?.settings ?? [])[0]?.key ?? ''
    await run(hubPage.sessionId, CLICK_NAV('noah.ext.digest'))
    await sleep(300)
    await run(hubPage.sessionId, SET_SETTING(digestBatchKey, hubBatchProbe))
    await sleep(400)
    const hubUninstallId = await run(hubPage.sessionId, CLICK_HUB_UNINSTALL)
    await sleep(900)
    const afterUninstallHub = await run(hubPage.sessionId, READ_HUB)
    const uninstallNotice = textOf(text, 'optionsPluginUninstallUndo').replace('{name}', digestName)

    record(
      '设置中心：卸载后项消失、回落到首个分区，并给出 5 秒撤销入口',
      hubUninstallId === 'noah.ext.digest' &&
        !afterUninstallHub.items.some((item) => item.id === 'noah.ext.digest') &&
        afterUninstallHub.items.find((item) => item.selected)?.id === 'general' &&
        afterUninstallHub.pluginId === null &&
        afterUninstallHub.visibleSections.join(',') === 'general' &&
        afterUninstallHub.hash === '#section=general' &&
        afterUninstallHub.undoUninstall === true &&
        afterUninstallHub.notice === uninstallNotice,
      `clicked=${JSON.stringify(hubUninstallId)} selected=${JSON.stringify(afterUninstallHub.items.find((item) => item.selected)?.id)} undo=${afterUninstallHub.undoUninstall} notice=${JSON.stringify(afterUninstallHub.notice)} expect=${JSON.stringify(uninstallNotice)} hash=${JSON.stringify(afterUninstallHub.hash)}`,
    )

    // 撤销：左栏项回来、选中回到它、配置仍是刚才那个非默认值（`customized` 从存储派生）。
    const hubUndoClicked = await run(hubPage.sessionId, CLICK_HUB_UNDO)
    await sleep(900)
    const afterUndoHub = await run(hubPage.sessionId, READ_HUB)

    record(
      '设置中心：撤销卸载后项回左栏，配置值原样还在',
      hubUndoClicked === true &&
        afterUndoHub.items.some((item) => item.id === 'noah.ext.digest') &&
        afterUndoHub.pluginId === 'noah.ext.digest' &&
        afterUndoHub.hash === '#plugin=noah.ext.digest' &&
        afterUndoHub.panel.state === 'enabled' &&
        afterUndoHub.settingRows === (manifestOf('noah.ext.digest')?.settings ?? []).length &&
        afterUndoHub.customized === '1' &&
        afterUndoHub.undoUninstall === false,
      `undo=${hubUndoClicked} plugins=${JSON.stringify(afterUndoHub.items.filter((item) => item.kind === 'plugin').map((item) => item.id))} panel=${JSON.stringify(afterUndoHub.pluginId)} rows=${afterUndoHub.settingRows} customized=${JSON.stringify(afterUndoHub.customized)} hash=${JSON.stringify(afterUndoHub.hash)}`,
    )

    // 超出窗口：再卸一次，等 5 秒窗口过去，撤销按钮自己消失（不留一个点了没反应的入口）。
    await run(hubPage.sessionId, CLICK_HUB_UNINSTALL)
    await sleep(700)
    const undoBarAlive = await run(hubPage.sessionId, READ_HUB)
    await sleep(5200)
    const undoBarExpired = await run(hubPage.sessionId, READ_HUB)

    record(
      '设置中心：撤销窗口过后入口自行消失',
      undoBarAlive.undoUninstall === true && undoBarExpired.undoUninstall === false,
      `alive=${undoBarAlive.undoUninstall} expired=${undoBarExpired.undoUninstall} notice=${JSON.stringify(undoBarExpired.notice)}`,
    )
    await client.send('Target.closeTarget', { targetId: hubPage.targetId })

    // 筛选改动过存储，复验前的清理交给下面 newtab 段之后的 RESTORE 统一处理
    // 便签也一起清掉：note 小组件要验证「空态文案」与「写入后跟着变」两段，起点必须是空存储
    await run(
      marketPage.sessionId,
      `(async () => { await chrome.storage.local.remove(${JSON.stringify([...PLUGIN_STORAGE_CANDIDATES, ...PLUGIN_SETTINGS_STORAGE_CANDIDATES, ...NOTE_STORAGE_CANDIDATES])}); return true })()`,
    )

    // 新标签页（chrome_url_overrides.newtab → newtab.html）：菜单栏 + 小组件 + 程序坞 + 聚焦 / 启动台
    newtabPage = await openPage(client, loaded.id, 'newtab.html')
    const newtab = await run(newtabPage.sessionId, READ_NEWTAB)

    record(
      'newtab 页渲染完整',
      newtab.brand === 'Noah' &&
        /^\d{2}:\d{2}$/.test(newtab.clockTime ?? '') &&
        Boolean(newtab.clockDate) &&
        newtab.menuItems.includes(textOf(text, 'newtabSettings')) &&
        newtab.menuItems.includes(textOf(text, 'newtabSpotlight')) &&
        // 程序坞固定项：启动台 + 专注卡 + 市场 + 设置（书签可有可无）
        newtab.dockItems >= 4 &&
        // 清空插件存储后只剩内置两枚（时钟 + 专注），插件小组件一枚都不该冒出来
        newtab.pluginWidgets.length === 0 &&
        newtab.widgets === BUILTIN_NEWTAB_WIDGETS,
      `brand=${JSON.stringify(newtab.brand)} clock=${JSON.stringify(newtab.clockTime)}+${JSON.stringify(newtab.clockDate)} menu=${JSON.stringify(newtab.menuItems)} dock=${newtab.dockItems} widgets=${newtab.widgets} plugins=${JSON.stringify(newtab.pluginWidgets)}`,
    )
    // 程序坞固定项 4 个（启动台 / 专注 / 市场 / 设置），多出来的才是书签
    const bookmarkCount = newtab.dockItems - 4
    record(
      'newtab 空态只跟书签数量走',
      (bookmarkCount === 0 && newtab.emptyTitle === textOf(text, 'newtabEmpty')) ||
        (bookmarkCount > 0 && newtab.emptyTitle === null),
      `dock=${newtab.dockItems} bookmarks=${bookmarkCount} empty=${JSON.stringify(newtab.emptyTitle)}`,
    )

    // 插件小组件（M5-7 + M7-4）：装两枚 widget 插件（note 型 + focus 型），
    // 期望的顺序、标题、种类全部从清单求，既不写死条数，也不写死谁在前。
    const widgetPluginIds = ['noah.ext.quick-note', 'noah.ext.tab-tidy']
    for (const pluginId of widgetPluginIds) {
      await run(marketPage.sessionId, SEND_PLUGIN_ACTION(pluginId, 'install'))
    }
    await client.send('Target.closeTarget', { targetId: newtabPage.targetId })
    newtabPage = await openPage(client, loaded.id, 'newtab.html')
    let newtabWidgets = await run(newtabPage.sessionId, READ_NEWTAB)

    const expectOrder = widgetOrderOf(widgetPluginIds)
    const widgetOf = (pluginId) =>
      newtabWidgets.pluginWidgets.find((item) => item.pluginId === pluginId)
    const noteWidget = widgetOf('noah.ext.quick-note')
    const focusWidget = widgetOf('noah.ext.tab-tidy')
    const noteWidgetManifest = manifestOf('noah.ext.quick-note')

    record(
      'newtab 插件小组件：启用后出现，顺序 / 标题 / 出处都从清单派生',
      newtabWidgets.pluginWidgets.map((item) => item.pluginId).join(',') ===
        expectOrder.join(',') &&
        newtabWidgets.pluginWidgets.every((item) => {
          const manifest = manifestOf(item.pluginId)
          return (
            item.key === `${item.pluginId}:${item.kind}` &&
            item.title === widgetTitleOf(item.pluginId, locale) &&
            item.pluginName === manifest?.name &&
            item.mark === manifest?.mark
          )
        }) &&
        // 插件小组件叠加在内置时钟 + 专注之外，总数按「内置 + 已启用 widget 数」派生
        newtabWidgets.widgets === BUILTIN_NEWTAB_WIDGETS + widgetPluginIds.length,
      `widgets=${newtabWidgets.widgets} order=${newtabWidgets.pluginWidgets.map((item) => `${item.pluginId}:${item.kind}`).join(',')} expect=${expectOrder.join(',')} titleExpect=${JSON.stringify(widgetTitleOf('noah.ext.quick-note', locale))} markExpect=${JSON.stringify(noteWidgetManifest?.mark)}`,
    )

    // focus 型只读镜像：值必须等于本页内置专注卡上的剩余时间（同源，不另起一份计时）
    record(
      'newtab focus 小组件：只读镜像内置专注的剩余时间',
      Boolean(newtabWidgets.focusTime) &&
        focusWidget?.kind === 'focus' &&
        focusWidget?.value === newtabWidgets.focusTime &&
        focusWidget?.meta === textOf(text, 'newtabFocusStart'),
      `builtin=${JSON.stringify(newtabWidgets.focusTime)} plugin=${JSON.stringify(focusWidget?.value)}+${JSON.stringify(focusWidget?.meta)}`,
    )

    // 内容由宿主给：便签为空时说「还没有便签」，写一条进存储后序号与正文就地跟着变
    record(
      'newtab note 小组件：便签为空时给空态文案',
      noteWidget?.noteCount === textOf(text, 'newtabNoteCount').replace('{count}', '0') &&
        noteWidget?.noteLatest === textOf(text, 'newtabNoteEmpty'),
      `count=${JSON.stringify(noteWidget?.noteCount)} latest=${JSON.stringify(noteWidget?.noteLatest)}`,
    )

    const noteProbe = '真机探针便签：小组件应显示这一条'
    await run(
      newtabPage.sessionId,
      `(async () => { await chrome.storage.local.set({ ${JSON.stringify(NOTE_STORAGE_CANDIDATES[0])}: [{ id: 'verify-note-1', text: ${JSON.stringify(noteProbe)}, source: 'noah.ext.quick-note', createdAt: Date.now() }] }); return true })()`,
    )
    await sleep(350)
    newtabWidgets = await run(newtabPage.sessionId, READ_NEWTAB)
    const noteWidgetAfter = newtabWidgets.pluginWidgets.find(
      (item) => item.pluginId === 'noah.ext.quick-note',
    )

    record(
      'newtab note 小组件：条数与最新一条跟着存储走（storage.onChanged 就地更新）',
      noteWidgetAfter?.noteCount === textOf(text, 'newtabNoteCount').replace('{count}', '1') &&
        noteWidgetAfter?.noteLatest === noteProbe,
      `count=${JSON.stringify(noteWidgetAfter?.noteCount)} latest=${JSON.stringify(noteWidgetAfter?.noteLatest)} expectCount=${JSON.stringify(textOf(text, 'newtabNoteCount').replace('{count}', '1'))}`,
    )

    // 逐个停用：每停一个就少一枚，其余那枚的位置不受影响（顺序仍按清单，不按安装先后）
    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.quick-note', 'disable'))
    await sleep(400)
    newtabWidgets = await run(newtabPage.sessionId, READ_NEWTAB)

    record(
      'newtab 插件小组件：停用一枚只少一枚，剩下的仍是清单里那枚 focus',
      newtabWidgets.pluginWidgets.length === 1 &&
        newtabWidgets.pluginWidgets[0]?.pluginId === 'noah.ext.tab-tidy' &&
        newtabWidgets.pluginWidgets[0]?.kind === 'focus' &&
        newtabWidgets.widgets === BUILTIN_NEWTAB_WIDGETS + 1,
      `widgets=${newtabWidgets.widgets} plugins=${JSON.stringify(newtabWidgets.pluginWidgets.map((item) => item.key))}`,
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION('noah.ext.tab-tidy', 'disable'))
    await sleep(400)
    newtabWidgets = await run(newtabPage.sessionId, READ_NEWTAB)

    record(
      'newtab 插件小组件：全部停用后不再渲染，总数回到内置两枚',
      newtabWidgets.pluginWidgets.length === 0 && newtabWidgets.widgets === BUILTIN_NEWTAB_WIDGETS,
      `widgets=${newtabWidgets.widgets} plugins=${JSON.stringify(newtabWidgets.pluginWidgets)}`,
    )

    // 聚焦面板：菜单栏第一项「聚焦」→ 面板里才有搜索框
    await run(newtabPage.sessionId, OPEN_NEWTAB_PANEL(0))
    await sleep(250)
    const newtabSpotlight = await run(newtabPage.sessionId, READ_NEWTAB)

    record(
      'newtab 聚焦面板可打开',
      newtabSpotlight.placeholder === textOf(text, 'newtabSearchPlaceholder') &&
        newtabSpotlight.rows > 0,
      `placeholder=${JSON.stringify(newtabSpotlight.placeholder)} rows=${newtabSpotlight.rows}`,
    )

    await run(newtabPage.sessionId, SEARCH_NEWTAB('zzzz-no-hit'))
    await sleep(250)
    const newtabNoHit = await run(newtabPage.sessionId, READ_NEWTAB)
    await run(newtabPage.sessionId, SEARCH_NEWTAB(''))

    record(
      'newtab 搜索无匹配提示',
      newtabNoHit.rows === 0 && newtabNoHit.hint === textOf(text, 'newtabNoMatch'),
      `rows=${newtabNoHit.rows} hint=${JSON.stringify(newtabNoHit.hint)}`,
    )

    // 启动台：菜单栏第二项，面板里应出现图标网格
    await run(newtabPage.sessionId, OPEN_NEWTAB_PANEL(1))
    await sleep(300)
    const launchpad = await run(
      newtabPage.sessionId,
      `(() => ({
        cells: document.querySelectorAll('.newtab__launchpad-tile').length,
        title: document.querySelector('.newtab__launchpad-title')?.textContent?.trim() ?? null,
      }))()`,
    )

    record(
      'newtab 启动台可打开',
      launchpad.cells >= 4 && launchpad.title === textOf(text, 'newtabLaunchpad'),
      `cells=${launchpad.cells} title=${JSON.stringify(launchpad.title)}`,
    )
    await run(
      newtabPage.sessionId,
      `document.querySelector('.newtab__launchpad-close')?.click() ?? true`,
    )

    // 标签守护（M7-7）：这一版**不再休眠任何标签**——反过来把所有普通标签设成「不被自动丢弃」，
    // 内存只做只读盘点与提示，关不关由用户决定。三条断言按「守护生效 → 盘点只读 →
    // 候选数只数不关」走，全部用浏览器自己的字段（`autoDiscardable` / `discarded`）观测。
    const SUSPENSION_ID = 'noah.ext.tab-suspender'

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION(SUSPENSION_ID, 'install'))
    await sleep(600)
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')

    // 探针：一枚普通网页标签，用来证明「闲置候选」确实被数到，同时证明它既没被关也没被睡。
    const guardProbe = await client.send('Target.createTarget', {
      url: 'data:text/html,<title>noah-guard-probe</title>',
    })
    await client.send('Target.activateTarget', { targetId: optionsPage.targetId })
    await sleep(600)

    /** 「普通网页标签」按协议判，不比对 id 也不比对 url：脚本自带的多是 about:/chrome-extension:。 */
    const isNormalPage = (tab) =>
      /^(https?|data):/.test(String(tab.url ?? '')) || String(tab.url ?? '') === ''
    const tabsGuarded = await run(optionsPage.sessionId, READ_TABS)
    const normalTabs = tabsGuarded.filter(isNormalPage)

    record(
      '守护：启用插件后所有普通标签都被设成不被自动丢弃',
      guardProbe !== undefined &&
        normalTabs.length >= 1 &&
        normalTabs.every((tab) => tab.autoDiscardable === false),
      `tabs=${JSON.stringify(tabsGuarded)}`,
    )

    // 盘点只读：阈值 60 分钟时闲置候选应为 0，`guarded` 等于普通页数；关键是「盘点没有睡任何标签」。
    const digest60 = await run(optionsPage.sessionId, GUARD_DIGEST(60))
    const tabsAfterDigest = await run(optionsPage.sessionId, READ_TABS)

    record(
      '守护：tabs/guard 只读盘点，阈值 60 分钟时候选为 0 且一格都没睡',
      digest60?.ok === true &&
        digest60.data.idle === 0 &&
        digest60.data.guarded === normalTabs.length &&
        digest60.data.total >= tabsGuarded.length &&
        tabsAfterDigest.every((tab) => tab.discarded === false),
      `digest=${JSON.stringify(digest60)} tabs=${JSON.stringify(tabsAfterDigest)}`,
    )

    // 阈值 0：探针进候选，但它既没被关、也没被 discard —— 这正是与 M7-5 的分界。
    const digestNow = await run(optionsPage.sessionId, GUARD_DIGEST(0))
    const tabsAfterZero = await run(optionsPage.sessionId, READ_TABS)

    record(
      '守护：阈值 0 时候选数上升，但页面照样在、没被休眠',
      digestNow?.ok === true &&
        digestNow.data.idle >= 1 &&
        digestNow.data.idle <= normalTabs.length &&
        tabsAfterZero.filter((tab) => tab.discarded === true).length === 0 &&
        tabsAfterZero.length === tabsAfterDigest.length,
      `digest=${JSON.stringify(digestNow)} tabs=${JSON.stringify(tabsAfterZero)}`,
    )

    // 关掉「阻止自动丢弃」后 `tabs/protect` 不再动手：`targets=0` 就是「一格都没碰」。
    // 已经设上的不会被回滚（回滚需要逐标签 update，属另一件事），所以这里只验「开关关掉即不写状态」。
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(SUSPENSION_ID))
    await sleep(300)
    await run(marketPage.sessionId, SET_SETTING('idle-minutes', 15))
    await sleep(400)
    await run(marketPage.sessionId, SET_SETTING('protect', false))
    await sleep(400)

    const protectOff = await run(optionsPage.sessionId, PROTECT_TABS)

    record(
      '守护：关掉「阻止自动丢弃」后 tabs/protect 不再写任何标签状态',
      protectOff?.ok === true &&
        protectOff.data.guard.targets === 0 &&
        protectOff.data.guard.guarded === 0 &&
        protectOff.data.guard.failed === 0,
      `protect=${JSON.stringify(protectOff)}`,
    )

    // 放回默认（守护开），随后的撤销断言里 `customized` 才只剩阈值那一项。
    await run(marketPage.sessionId, SET_SETTING('protect', true))
    await sleep(400)

    // 设置中心那行摘要（M7-7）：数字必须与 `tabs/guard` 同源，文案按模板展开。
    // 按窗口分组（M7-8 / #87）需要至少两个窗口才看得见，这里先开一个新窗口再重载面板。
    await client.send('Target.createTarget', {
      url: 'data:text/html,<title>noah-guard-window</title>',
      newWindow: true,
    })
    await sleep(600)
    await run(optionsPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, optionsPage.sessionId, 'options.html')
    await run(optionsPage.sessionId, CLICK_NAV(SUSPENSION_ID))
    await sleep(500)
    const digestPanelSource = await run(optionsPage.sessionId, GUARD_DIGEST(15))
    const guardPanel = await run(optionsPage.sessionId, READ_GUARD_DIGEST)
    const guardExpectedText = textOf(text, 'optionsGuardValue')
      .replace('{total}', String(digestPanelSource?.data?.total ?? -1))
      .replace('{idle}', String(digestPanelSource?.data?.idle ?? -1))
      .replace('{minutes}', '15')

    record(
      '设置中心显示标签守护的盘点：总数与闲置数与协议同源',
      digestPanelSource?.ok === true &&
        guardPanel.present === true &&
        guardPanel.total === String(digestPanelSource.data.total) &&
        guardPanel.idle === String(digestPanelSource.data.idle) &&
        guardPanel.minutes === '15' &&
        guardPanel.text === guardExpectedText,
      `panel=${JSON.stringify(guardPanel)} digest=${JSON.stringify(digestPanelSource)} expect=${JSON.stringify(guardExpectedText)}`,
    )

    // 按窗口分组（M7-8 / #87）：两行以上、每行文案按模板展开、各行合计等于总结数字。
    const guardWindows = await run(optionsPage.sessionId, READ_GUARD_WINDOWS)
    const windowRows = guardWindows?.rows ?? []
    const windowTemplate = textOf(text, 'optionsGuardWindow')
    const windowTextsOk = windowRows.every((row, index) => {
      const expected = windowTemplate
        .replace('{index}', String(index + 1))
        .replace('{total}', String(row.total))
        .replace('{idle}', String(row.idle))

      return row.text === expected
    })
    const windowTotalSum = windowRows.reduce((sum, row) => sum + Number(row.total), 0)
    const windowIdleSum = windowRows.reduce((sum, row) => sum + Number(row.idle), 0)

    record(
      '设置中心按窗口分组：行数与文案对得上，各行标签/闲置合计等于总数',
      guardWindows?.present === true &&
        windowRows.length >= 2 &&
        windowTextsOk &&
        windowTotalSum === digestPanelSource?.data?.total &&
        windowIdleSum === digestPanelSource?.data?.idle,
      `windows=${JSON.stringify(guardWindows)} sum=${windowTotalSum}/${windowIdleSum} digest=${JSON.stringify(digestPanelSource?.data)}`,
    )

    await run(marketPage.sessionId, SEND_PLUGIN_ACTION(SUSPENSION_ID, 'enable'))
    await sleep(600)

    // 卸载撤销：同一 5 秒窗口，卸载后市场详情里立刻给出入口，撤销要把「记录 + 配置」一起还回。
    // 阈值 15 是刚改的非默认值，撤销回来若配置丢了这里就会读回 30。
    await run(marketPage.sessionId, `(() => { location.reload(); return true })()`)
    await waitForReady(client, marketPage.sessionId, 'market.html')
    await run(marketPage.sessionId, OPEN_DETAIL_BY_ID(SUSPENSION_ID))
    await sleep(300)

    const beforeUninstall = await run(marketPage.sessionId, READ_MARKET_UNDO)
    await run(marketPage.sessionId, CLICK_UNINSTALL)
    await sleep(500)
    const afterSuspendedUninstall = await run(marketPage.sessionId, READ_MARKET_UNDO)
    const suspensionName = manifestOf(SUSPENSION_ID)?.name ?? ''

    record(
      'market 卸载后出现 5 秒撤销入口，文案按模板展开',
      beforeUninstall.customized === '1' &&
        beforeUninstall.idle === '15' &&
        afterSuspendedUninstall.present === true &&
        afterSuspendedUninstall.action === 'install' &&
        afterSuspendedUninstall.text ===
          textOf(text, 'marketUninstallUndo').replace('{name}', suspensionName) &&
        afterSuspendedUninstall.label === textOf(text, 'actionUndo'),
      `before=${JSON.stringify(beforeUninstall)} after=${JSON.stringify(afterSuspendedUninstall)}`,
    )

    await run(marketPage.sessionId, CLICK_MARKET_UNDO)
    await sleep(800)
    const afterUndo = await run(marketPage.sessionId, READ_MARKET_UNDO)

    record(
      'market 撤销卸载：插件回启用态，改过的配置一起回来',
      afterUndo.present === false &&
        afterUndo.action === 'disable' &&
        afterUndo.pluginState === 'enabled' &&
        afterUndo.customized === '1' &&
        afterUndo.idle === '15',
      `afterUndo=${JSON.stringify(afterUndo)}`,
    )

    await run(marketPage.sessionId, CLOSE_DETAIL_SAFE)

    const restoreResult = await run(optionsPage.sessionId, RESTORE(snapshot))
    console.log(`存储恢复：${restoreResult}`)
  } finally {
    if (page) {
      await client.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {})
    }
    if (optionsPage) {
      await client.send('Target.closeTarget', { targetId: optionsPage.targetId }).catch(() => {})
    }
    if (marketPage) {
      await client.send('Target.closeTarget', { targetId: marketPage.targetId }).catch(() => {})
    }
    if (newtabPage) {
      await client.send('Target.closeTarget', { targetId: newtabPage.targetId }).catch(() => {})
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
