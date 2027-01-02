#!/usr/bin/env node
/**
 * 产物断言（N-16）：对 `wxt build` / `wxt build -b firefox` / `wxt zip` 的输出做结构断言。
 *
 * 前置条件：先跑 `npm run build`、`npm run build:firefox`、`npm run zip`、`npm run zip:firefox`。
 * gate 已按该顺序串好，所以本地跑 `npm run gate` 就不会缺产物。
 *
 * 用法：node scripts/check-artifacts.mjs [--target chrome|firefox|all] [--output .output] [--no-zip]
 * 退出码 0 表示全部断言通过；1 表示有失败项（逐条打印，便于判断是哪个产物坏了）。
 *
 * 断言范围：manifest 版本/名称/版本号与 package.json 对齐、权限集合恰为预期、图标五尺寸齐、
 * 双目标结构差异（MV3 service_worker / MV2 background.scripts + gecko id）、词条表双语键集一致、
 * 包体单文件与总体积阈值、zip 体积阈值。不覆盖：运行时行为（由 verify-extension.mjs 负责）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const DEFAULT_OUTPUT = '.output'

/**
 * 权限门控：权限集合不是写死的，而是「基础集合 + 已开门的能力所需权限」。
 *
 * 现在只有 `inject` 一件事需要额外权限，所以只有一道门，取值三态：
 * - `false`：门关，注入相关权限与 host 声明一律禁止出现在产物里；
 * - `true`：门开，两个目标都要求 `scripting` + `optional_host_permissions`；
 * - `'mv3'`：**只在 MV3 目标开**。Firefox 目标是 MV2，没有 `scripting` API，
 *   注入要另写一套 `tabs.executeScript` 的导航期注入，属于独立切片，故 MV2 侧保持门关。
 * M5-8 落地时取 `'mv3'`，断言自动按目标分化，不需要「改写禁令」。
 */
const PLUGIN_ABILITY_GATES = { inject: 'mv3' }

/** 门是否对某个目标打开；`'mv3'` 只在 MV3 目标上算开。 */
function gateOpen(gate, target) {
  const value = PLUGIN_ABILITY_GATES[gate]

  return value === true || (value === 'mv3' && target.manifestVersion === 3)
}
/** 基础权限：与 `wxt.config.ts` 一致，与插件能力无关，加减都要单独说明。 */
const BASE_PERMISSIONS = ['storage', 'contextMenus', 'bookmarks', 'tabs']

/**
 * 随包插件清单：直接读源数据，断言全部从它派生。
 *
 * 上一版这里写死 `PLUGIN_REGISTRY_PROBES = ['noah.ext.reader-pro', 'noah.theme.aqua']`
 * 与 `plugins/reader-pro/reader.css`，等于「每加一条注入插件都要改脚本」，新插件的资源
 * 落不了包也没人拦。现在改成：清单里每个 id 都要在产物里出现、每份注入资源都要落包，
 * 加插件零改断言。读失败时返回空清单，下面的断言会自然报「清单为空」而不是静默通过。
 */
function loadPluginRegistry() {
  const file = join(ROOT, 'src', 'data', 'plugins.json')
  if (!existsSync(file)) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const PLUGIN_REGISTRY = loadPluginRegistry()

/** 清单声明的注入资源，转成产物内相对路径（清单里是 `/plugins/...` 包内绝对路径）。 */
const PLUGIN_INJECT_ASSETS = PLUGIN_REGISTRY.flatMap((plugin) =>
  (plugin.capabilities ?? [])
    .filter((capability) => capability.kind === 'inject')
    .flatMap((capability) => [...(capability.scripts ?? []), ...(capability.styles ?? [])]),
)
  .filter((path) => typeof path === 'string' && path.startsWith('/'))
  .map((path) => path.slice(1).split('/').join(sep))

/** 受门控的 manifest 权限 → 开启它的能力。 */
const GATED_PERMISSIONS = { scripting: 'inject' }
/**
 * 永远禁止的 manifest 键：静态 `content_scripts`（无法按启用态注销）与必授 `host_permissions`
 * （插件一律走 optional 授权）。`optional_host_permissions` 受 inject 门控，不在此列。
 */
const FORBIDDEN_MANIFEST_KEYS = ['host_permissions', 'content_scripts']
/** inject 门打开时，optional host 只允许这一个值：更细的域名声明要等真的有多站点分发场景。 */
const OPTIONAL_HOST_ALLOWLIST = ['<all_urls>']
const EXPECTED_ICON_SIZES = ['16', '32', '48', '96', '128']
const EXPECTED_LOCALES = ['en', 'zh_CN']
const LOCALE_DEFAULT = 'zh_CN'
/** 单张图标上限（超了说明用了未压缩原图）。 */
const ICON_FILE_LIMIT_KB = 10
/** 五张图标合计上限（manifest 图标整体预算）。 */
const ICON_TOTAL_LIMIT_KB = 50
/** 包体单文件上限：当前最大是 Vue 运行时 chunk（约 75 kB）。 */
const LARGEST_FILE_LIMIT_KB = 100
/**
 * 包体总体积上限：M5-7 落地后 chrome-mv3 约 316.3 kB
 * （含随包插件清单 ~10 kB、注入样式资源 ~1.3 kB、跨插件 API 解析层与入参模板展开、
 * 宿主服务层、市场详情的配置段、设置中心的左导航 + 完整插件管理面、新标签页插件小组件）。
 *
 * 设置中心两刀涨得比前几刀都多（M6-0 约 21.5 kB，M6-1 再约 10.2 kB）：新增了导航模型、
 * 左栏组件、彩色图标块、插件动作面（信息/权限/注入/API + 动作条），并把 `PluginSettings`
 * 母版接进了设置页（同一个 chunk 里多了一份用法）。M6-1 后余量只剩约 1 kB，故抬到 330。
 *
 * M5-7（小组件）实测只涨约 4.8 kB：初版把 `core/plugins` 与整份 WXT 存储实现拖进了新标签页
 * chunk（newtab chunk 33.7 kB），把「键名判定」拆成 `core/plugin-keys.ts`、「便签纯判定」
 * 拆成 `core/notes.ts` 后回到 22.5 kB，总量仍是 330 的余量内，因此上限不再抬高。
 */
const TOTAL_SIZE_LIMIT_KB = 340
/**
 * 增长预算：相对已交付基线的增量上限，防「每轮涨一点」的无意识膨胀。
 *
 * M5-13（插件配置母版）实测两端各涨约 12.9 kB，30 kB 的旧上限被顶穿；
 * M5-14（市场 ↔ 配置交互）再涨约 6.9 kB，42 kB 同样被顶穿；
 * M5-15（配置消费通道）再涨约 1.5 kB，抬到 54；
 * M6-0（设置中心）再涨约 21.5 kB，抬到 74；
 * M6-1（完整插件管理面）再涨约 10.2 kB，按「切片预算合计」抬到 86；
 * M5-7（小组件）实测约 4.8 kB（拆出纯键名/便签判定后才压回这个量级），仍在 86 以内；
 * M7-4（widget kind 收敛）删掉 clock 死分支后回落到 82.5 / 82.0，86 未动；
 * M7-2 + M7-3（便签管理面 + 卸载撤销）再吃到 94.3 kB，按「切片预算合计」抬到 96；
 * M7-5（休眠接线）再加 1.65 kB 到 95.9 / 95.5——已只剩 0.1 kB，M8 任一切片都会顶穿，
 * 故一并抬到 100（留 4 kB 余量），同时把总包体上限 330 → 336（当时余量同为 0.49 kB）。
 * M7-6（提醒自动版 + 市场卸载撤销）再涨 4.35 kB 到 100.3 / 99.8——增长上限当场被顶穿 0.26 kB，
 * 抬到 106；总包体上限同步 336 → 340。这一刀涨得比预估多，主因是三张新词条 +
 * 加长后的权限说明文案（两套 locale 各一份）比代码本身占得更多。
 * M7-7（取消休眠，改标签守护）再涨 2.32 kB 到 102.6 / 102.1：删掉 alarms/notifications 两格权限、
 * 两条系统通知词条与整套闹钟接线省下约 1.5 kB，但新增了守护执行层、只读盘点协议与设置中心那一行
 * 摘要（+3 张词条），净额仍是正增长。包体与增长都在原上限内，故 340 / 106 不动；**zip 顶到 119.84**
 * （余量 0.16 kB），ZIP_LIMIT_KB 因此 120 → 124，详见下方 zip 注释。
 * M8-5（商店材料）只把 `extDescription` 从占位话术换成产品一句话（`copy.ts` 回落表与
 * `_locales` 同源），实测 +0.26 / +0.25 kB 到 102.2 / 102.0——上限 340 / 106 不动，
 * 按 DoD 第 5 条记进切片预算（`M8-5 商店材料与描述同源` 1 kB）。
 * M8-3（依赖许可证扫描）纯脚本 + `NOTICE` 文档，产物零变化（0 kB），不进切片预算。
 * 0.1.2（AMO 数据收集声明）firefox 清单多 `gecko.data_collection_permissions` 一个键，
 * 实测 +0.05 kB（335.09 → 335.14），上限不动、不新增切片；新增一条断言把 `required: ['none']` 钉住。
 */
const TOTAL_BASELINE_KB = 233.6
const TOTAL_GROWTH_LIMIT_KB = 106
/** 各切片的包体预算（软预算，超出即报告里点名，便于定位是哪一层吃掉了增长）。 */
const TOTAL_SLICE_BUDGET_KB = {
  'M5-4 主题 + 命令': 6,
  'M5-5 独立更新 + 插件 API': 14,
  'M5-6 宿主服务端点': 12,
  'M5-7 小组件': 6,
  'M5-8 注入': 4,
  'M5-9 稍后读': 1,
  'M5-10 摘要': 3,
  'M5-11 断言派生': 1,
  'M5-12 变异脚本': 1,
  'M5-13 配置母版': 12,
  'M5-14 配置交互': 8,
  'M5-15 配置消费': 4,
  'M6-0 设置中心': 22,
  'M6-1 插件管理面': 12,
  'M7-2 便签管理面': 8,
  'M7-3 卸载撤销': 3,
  'M7-5 休眠接线': 2,
  'M7-6 提醒与市场撤销': 5,
  'M7-7 标签守护': 3,
  'M8-5 商店材料与描述同源': 1,
}
/**
 * zip 体积上限：M5-6 落地后两端 zip 约 96.3 kB（含双语文案表与随包清单）。
 * 上一版定 100 kB 已只剩 3.7 kB，注入切片必然越线，故按「下一刀预留」抬到 120。
 *
 * M7-7 之后 zip 实测 119.84 / 119.70，只剩 0.16 kB——而 zip 的增长大头是双语文案表
 * （150 条 ≈ 5.2 kB 压缩后）与 Vue 运行时并成的共享 chunk（31.1 kB），两者都压不动。
 * 下一刀只要再加两张词条就会变红，故 120 → 124（与总包体 / 增长同一批口径一起抬）。
 */
const ZIP_LIMIT_KB = 124

const TARGETS = {
  chrome: { dir: 'chrome-mv3', manifestVersion: 3, zipSuffix: 'chrome' },
  firefox: { dir: 'firefox-mv2', manifestVersion: 2, zipSuffix: 'firefox' },
}

function parseArgs(argv) {
  const args = { target: 'all', output: DEFAULT_OUTPUT, zip: true }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (flag === '--target' && value) {
      args.target = value
      i += 1
    } else if (flag === '--output' && value) {
      args.output = value
      i += 1
    } else if (flag === '--no-zip') {
      args.zip = false
    }
  }
  return args
}

function toKb(bytes) {
  return Math.round((bytes / 1024) * 100) / 100
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function listFiles(dir, base = dir) {
  const entries = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) entries.push(...listFiles(full, base))
    else entries.push({ path: full, relative: full.slice(base.length + 1), size: stat.size })
  }
  return entries
}

/** 断言收集器：统一格式化，失败项在结尾集中汇总。 */
function createReport() {
  const failures = []
  const lines = []
  return {
    ok(scope, message) {
      lines.push(`  ✓ ${scope} ${message}`)
    },
    fail(scope, message, detail) {
      failures.push(`[${scope}] ${message}${detail ? ` — ${detail}` : ''}`)
      lines.push(`  ✗ ${scope} ${message}${detail ? ` — ${detail}` : ''}`)
    },
    /** condition 为真记 ok，否则记 fail；返回是否通过，便于链式跳过后续检查。 */
    expect(scope, condition, message, detail) {
      if (condition) this.ok(scope, message)
      else this.fail(scope, message, detail)
      return Boolean(condition)
    },
    get failures() {
      return failures
    },
    get lines() {
      return lines
    },
  }
}

function checkLocales(bundleDir, scope, report) {
  const localeDir = join(bundleDir, '_locales')
  if (!report.expect(scope, existsSync(localeDir), '_locales 目录存在')) return { name: null }

  const tables = {}
  for (const locale of EXPECTED_LOCALES) {
    const file = join(localeDir, locale, 'messages.json')
    if (!report.expect(scope, existsSync(file), `词条表 ${locale}/messages.json 存在`)) continue
    tables[locale] = readJson(file)
  }
  if (EXPECTED_LOCALES.some((locale) => !tables[locale])) return { name: null }

  const keysOf = (table) => Object.keys(table).sort()
  const [first, ...rest] = EXPECTED_LOCALES
  const firstKeys = keysOf(tables[first])
  for (const locale of rest) {
    const otherKeys = keysOf(tables[locale])
    const missing = firstKeys.filter((key) => !otherKeys.includes(key))
    const extra = otherKeys.filter((key) => !firstKeys.includes(key))
    report.expect(
      scope,
      missing.length === 0 && extra.length === 0,
      `${locale} 键集与 ${first} 完全一致（${firstKeys.length} 条）`,
      `缺 ${missing.join(',') || '无'} / 多 ${extra.join(',') || '无'}`,
    )
  }

  const defaultTable = tables[LOCALE_DEFAULT]
  const extName = defaultTable.extName?.message ?? null
  const extDescription = defaultTable.extDescription?.message ?? null
  report.expect(scope, Boolean(extName), `${LOCALE_DEFAULT} 含 extName 词条`)
  report.expect(scope, Boolean(extDescription), `${LOCALE_DEFAULT} 含 extDescription 词条`)
  return { name: extName, description: extDescription }
}

function checkIcons(bundleDir, manifest, scope, report) {
  const icons = manifest.icons ?? {}
  const sizes = Object.keys(icons).sort((a, b) => Number(a) - Number(b))
  if (
    !report.expect(
      scope,
      sizes.join(',') === EXPECTED_ICON_SIZES.join(','),
      `icons 为五尺寸 ${EXPECTED_ICON_SIZES.join('/')}`,
      `实际 ${sizes.join(',') || '缺失'}`,
    )
  ) {
    return
  }

  let total = 0
  for (const size of sizes) {
    const file = join(bundleDir, icons[size])
    if (!report.expect(scope, existsSync(file), `图标 icon-${size}.png 落在产物内`)) continue
    const kb = toKb(statSync(file).size)
    total += kb
    report.expect(
      scope,
      kb <= ICON_FILE_LIMIT_KB,
      `icon-${size}.png ${kb} kB ≤ ${ICON_FILE_LIMIT_KB} kB`,
    )
  }
  report.expect(
    scope,
    Math.round(total * 100) / 100 <= ICON_TOTAL_LIMIT_KB,
    `五张图标合计 ${Math.round(total * 100) / 100} kB ≤ ${ICON_TOTAL_LIMIT_KB} kB`,
  )
}

function checkManifest(bundleDir, target, pkg, report) {
  const scope = target.dir
  const manifestPath = join(bundleDir, 'manifest.json')
  if (!report.expect(scope, existsSync(manifestPath), 'manifest.json 存在')) return null
  const manifest = readJson(manifestPath)

  report.expect(
    scope,
    manifest.manifest_version === target.manifestVersion,
    `manifest_version=${target.manifestVersion}`,
    `实际 ${manifest.manifest_version}`,
  )
  report.expect(
    scope,
    manifest.version === pkg.version,
    `version=${pkg.version} 与 package.json 一致`,
    `实际 ${manifest.version}`,
  )
  report.expect(scope, manifest.name === '__MSG_extName__', 'name 走 __MSG_extName__ 词条')
  report.expect(
    scope,
    manifest.description === '__MSG_extDescription__',
    'description 走 __MSG_extDescription__ 词条',
  )
  report.expect(
    scope,
    manifest.default_locale === LOCALE_DEFAULT,
    `default_locale=${LOCALE_DEFAULT}`,
    `实际 ${manifest.default_locale}`,
  )

  // 权限集合 = 基础权限 + 已开门能力所需的权限（门关着就一项都不许多）
  const openGates = Object.entries(GATED_PERMISSIONS)
    .filter(([, gate]) => gateOpen(gate, target))
    .map(([permission]) => permission)
  const expectedPermissions = [...BASE_PERMISSIONS, ...openGates].sort()
  const permissions = [...(manifest.permissions ?? [])].sort()

  report.expect(
    scope,
    permissions.join(',') === expectedPermissions.join(','),
    `permissions 恰为 [${expectedPermissions.join(', ')}]`,
    `实际 [${permissions.join(', ') || '空'}]`,
  )

  for (const [permission, gate] of Object.entries(GATED_PERMISSIONS)) {
    if (gateOpen(gate, target)) {
      continue
    }

    report.expect(
      scope,
      !permissions.includes(permission),
      `不含 ${permission} 权限（${gate} 门对本目标未开）`,
    )
  }

  // 门开着时，脚本注入也必须带上 optional host，否则等于「能注入但没处注入」的半开状态
  const optionalHosts = manifest.optional_host_permissions

  if (gateOpen('inject', target)) {
    report.expect(
      scope,
      Array.isArray(optionalHosts) &&
        optionalHosts.length === OPTIONAL_HOST_ALLOWLIST.length &&
        OPTIONAL_HOST_ALLOWLIST.every((host) => optionalHosts.includes(host)),
      `optional_host_permissions 恰为 [${OPTIONAL_HOST_ALLOWLIST.join(', ')}]（inject 门已开）`,
      `实际 ${JSON.stringify(optionalHosts)}`,
    )
  } else {
    report.expect(
      scope,
      optionalHosts === undefined,
      '不含 optional_host_permissions（inject 门对本目标未开）',
    )
  }

  for (const key of FORBIDDEN_MANIFEST_KEYS) {
    report.expect(scope, manifest[key] === undefined, `不含 ${key}`)
  }

  // 新标签页接管（MacDock 版式）：覆盖页必须指向 newtab.html 且产物里真有这个文件
  const override = manifest.chrome_url_overrides?.newtab
  report.expect(
    scope,
    override === 'newtab.html' && existsSync(join(bundleDir, override)),
    'chrome_url_overrides.newtab 指向存在的 newtab.html',
    `实际 ${override ?? '缺失'}`,
  )

  const popup = manifest.action?.default_popup ?? manifest.browser_action?.default_popup
  report.expect(
    scope,
    Boolean(popup) && existsSync(join(bundleDir, popup)),
    `popup 入口 ${popup} 存在`,
  )
  report.expect(
    scope,
    Boolean(manifest.options_ui?.page) && existsSync(join(bundleDir, manifest.options_ui.page)),
    `options 入口 ${manifest.options_ui?.page} 存在`,
  )
  report.expect(scope, manifest.options_ui?.open_in_tab === true, 'options_ui.open_in_tab=true')

  if (target.manifestVersion === 3) {
    const worker = manifest.background?.service_worker
    report.expect(
      scope,
      Boolean(worker) && existsSync(join(bundleDir, worker)),
      `MV3 service_worker ${worker} 存在`,
    )
    report.expect(scope, manifest.background?.scripts === undefined, 'MV3 不含 background.scripts')
    report.expect(scope, manifest.action !== undefined, 'MV3 用 action 键')
    report.expect(scope, manifest.browser_action === undefined, 'MV3 不含 browser_action')
  } else {
    const scripts = manifest.background?.scripts ?? []
    report.expect(
      scope,
      scripts.length > 0 && scripts.every((script) => existsSync(join(bundleDir, script))),
      `MV2 background.scripts [${scripts.join(', ')}] 存在`,
    )
    report.expect(
      scope,
      manifest.background?.service_worker === undefined,
      'MV2 不含 service_worker',
    )
    report.expect(scope, manifest.browser_action !== undefined, 'MV2 用 browser_action 键')
    report.expect(scope, manifest.action === undefined, 'MV2 不含 action')
    report.expect(
      scope,
      manifest.browser_specific_settings?.gecko?.id === 'noah@futbyte.dev',
      'gecko.id=noah@futbyte.dev（固定 id，Firefox 临时加载不换 UUID）',
      `实际 ${manifest.browser_specific_settings?.gecko?.id}`,
    )
    report.expect(
      scope,
      manifest.browser_specific_settings?.gecko?.strict_min_version === '115.0',
      'gecko.strict_min_version=115.0',
    )
    // AMO 自 2025-11-03 起要求新提交声明数据收集范围（Firefox 140 起读取该键），
    // 缺这项提交端点直接挡下。Noah 不外传任何数据，声明只能是 required: ['none']。
    const collection = manifest.browser_specific_settings?.gecko?.data_collection_permissions
    report.expect(
      scope,
      Array.isArray(collection?.required) &&
        collection.required.length === 1 &&
        collection.required[0] === 'none',
      "gecko.data_collection_permissions.required=['none']（AMO 新提交必备）",
      `实际 ${JSON.stringify(collection)}`,
    )
  }

  checkIcons(bundleDir, manifest, scope, report)
  const locale = checkLocales(bundleDir, scope, report)
  report.expect(
    scope,
    typeof locale.name === 'string' && locale.name.toLowerCase() === pkg.name,
    `extName「${locale.name ?? ''}」与 package.json name「${pkg.name}」对应`,
  )
  checkPlugins(bundleDir, scope, report)
  return manifest
}

/**
 * 插件清单随包内联进 JS chunk（不是独立 JSON 文件），因此按内容探测：
 * 产物里搜不到清单 id 就说明清单没进包，界面届时会拿到空列表。
 */
function checkPlugins(bundleDir, scope, report) {
  const sources = listFiles(bundleDir).filter((file) => file.relative.endsWith('.js'))
  const haystack = sources.map((file) => readFileSync(file.path, 'utf8')).join('\n')
  const pluginIds = PLUGIN_REGISTRY.map((plugin) => plugin.id).filter(
    (id) => typeof id === 'string',
  )
  const missing = pluginIds.filter((id) => !haystack.includes(id))

  report.expect(
    scope,
    pluginIds.length > 0 && missing.length === 0,
    `内置插件清单已内联（${pluginIds.length} 条全部命中）`,
    pluginIds.length === 0 ? '清单为空或读取失败' : `缺 ${missing.join(', ')}`,
  )

  // 注入资源必须随包：清单声明了却不在产物里，装上去只会静默失效
  const missingAssets = PLUGIN_INJECT_ASSETS.filter((asset) => !existsSync(join(bundleDir, asset)))

  report.expect(
    scope,
    PLUGIN_INJECT_ASSETS.length > 0 && missingAssets.length === 0,
    `注入资源全部落包（${PLUGIN_INJECT_ASSETS.length} 份）`,
    missingAssets.length > 0 ? `缺 ${missingAssets.join(', ')}` : '清单未声明注入资源',
  )
}

function checkSize(bundleDir, scope, report) {
  const files = listFiles(bundleDir)
  const total = files.reduce((sum, file) => sum + file.size, 0)
  const largest = files.reduce((max, file) => (file.size > max.size ? file : max), files[0])
  report.expect(
    scope,
    toKb(largest.size) <= LARGEST_FILE_LIMIT_KB,
    `最大单文件 ${largest.relative} ${toKb(largest.size)} kB ≤ ${LARGEST_FILE_LIMIT_KB} kB`,
  )
  report.expect(
    scope,
    toKb(total) <= TOTAL_SIZE_LIMIT_KB,
    `包体合计 ${toKb(total)} kB ≤ ${TOTAL_SIZE_LIMIT_KB} kB（${files.length} 个文件，余量 ${Math.round((TOTAL_SIZE_LIMIT_KB - toKb(total)) * 100) / 100} kB）`,
  )

  // 增长预算：不只看「是否超上限」，还看「相对已交付基线涨了多少」——
  // 否则每次切片都只涨一点点，上限永远够用，膨胀就没人拦。
  const growth = Math.round((toKb(total) - TOTAL_BASELINE_KB) * 100) / 100
  const sliceTotal = Object.values(TOTAL_SLICE_BUDGET_KB).reduce((sum, kb) => sum + kb, 0)

  report.expect(
    scope,
    growth <= TOTAL_GROWTH_LIMIT_KB,
    `相对基线 ${TOTAL_BASELINE_KB} kB 增长 ${growth} kB ≤ ${TOTAL_GROWTH_LIMIT_KB} kB（切片预算合计 ${sliceTotal} kB）`,
  )
}

/**
 * 只读 ZIP 中央目录，取条目名与压缩前体积——避免为一个断言引入 zip 解析依赖。
 * 结构：EOCD（签名 0x06054b50）给出中央目录偏移与条目数，再逐条读 0x02014b50 记录。
 */
function listZipEntries(file) {
  const buffer = readFileSync(file)
  const EOCD_SIGNATURE = 0x06054b50
  const CENTRAL_SIGNATURE = 0x02014b50
  let eocd = -1
  for (let i = buffer.length - 22; i >= 0; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error(`${file} 不是合法 zip：找不到中央目录结尾`)

  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  const entries = []
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error(`${file} 中央目录第 ${index} 条记录签名不合法`)
    }
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const size = buffer.readUInt32LE(offset + 24)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    entries.push({ name, size })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function checkZip(outputDir, target, pkg, report) {
  const scope = `${target.zipSuffix}.zip`
  const name = `${pkg.name}-${pkg.version}-${target.zipSuffix}.zip`
  const file = join(outputDir, name)
  if (!report.expect(scope, existsSync(file), `${name} 已生成`)) return
  const kb = toKb(statSync(file).size)
  report.expect(scope, kb <= ZIP_LIMIT_KB, `${name} ${kb} kB ≤ ${ZIP_LIMIT_KB} kB`)

  let entries
  try {
    entries = listZipEntries(file)
  } catch (error) {
    report.fail(scope, 'zip 可解析', error.message)
    return
  }
  const names = entries.map((entry) => entry.name)
  report.expect(scope, names.includes('manifest.json'), 'zip 内含 manifest.json')
  report.expect(
    scope,
    names.every((entry) => !entry.startsWith('node_modules/') && !entry.startsWith('.git/')),
    'zip 不含 node_modules 与 .git',
  )
  // 注入资源必须随包：清单声明了却不在 zip 里，装上去只会静默失效
  const missingAssets = PLUGIN_INJECT_ASSETS.filter(
    (asset) => !names.includes(asset.split(sep).join('/')),
  )

  report.expect(
    scope,
    PLUGIN_INJECT_ASSETS.length > 0 && missingAssets.length === 0,
    `zip 内含插件注入资源（${PLUGIN_INJECT_ASSETS.length} 份）`,
    missingAssets.length > 0 ? `缺 ${missingAssets.join(', ')}` : '清单未声明注入资源',
  )
}

/** Firefox 商店要求提交 sources zip；只在 firefox 目标下断言，避免 chrome 单独跑时误报。 */
function checkSourcesZip(outputDir, pkg, report) {
  const scope = 'sources.zip'
  const name = `${pkg.name}-${pkg.version}-sources.zip`
  const file = join(outputDir, name)
  if (!report.expect(scope, existsSync(file), `${name} 已生成（npm run zip:firefox 产出）`)) return

  let entries
  try {
    entries = listZipEntries(file)
  } catch (error) {
    report.fail(scope, 'sources zip 可解析', error.message)
    return
  }
  const names = entries.map((entry) => entry.name)
  report.expect(
    scope,
    names.some((entry) => entry === 'package.json'),
    '含 package.json',
  )
  report.expect(
    scope,
    names.some((entry) => entry.startsWith('src/')),
    '含 src/ 源码树',
  )
  const leaked = names.filter(
    (entry) => /\/(\.env|\.env\.[^/]+)$/.test(entry) || entry.startsWith('.env'),
  )
  report.expect(scope, leaked.length === 0, '不含 .env 文件', `命中 ${leaked.join(', ')}`)
  report.expect(
    scope,
    names.every((entry) => !entry.startsWith('node_modules/')),
    '不含 node_modules',
  )
  report.expect(
    scope,
    names.every((entry) => !entry.startsWith('.git/')),
    '不含 .git',
  )
  report.expect(
    scope,
    names.every((entry) => !entry.startsWith('.output/') && !entry.startsWith('.wxt/')),
    '不含本地构建缓存 .output / .wxt',
  )
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const outputDir = resolve(ROOT, args.output)
  const pkg = readJson(join(ROOT, 'package.json'))
  const targets =
    args.target === 'all' ? Object.values(TARGETS) : [TARGETS[args.target]].filter(Boolean)

  if (targets.length === 0) {
    console.error(`未知目标：${args.target}（可选 chrome / firefox / all）`)
    process.exit(1)
  }

  const report = createReport()
  console.log(`产物断言 @ ${args.output}（package.json ${pkg.version}）`)
  for (const target of targets) {
    const bundleDir = join(outputDir, target.dir)
    if (!report.expect(target.dir, existsSync(bundleDir), `${target.dir} 已构建`)) continue
    const manifest = checkManifest(bundleDir, target, pkg, report)
    if (manifest) checkSize(bundleDir, target.dir, report)
    if (args.zip) checkZip(outputDir, target, pkg, report)
  }
  if (args.zip && targets.some((target) => target.manifestVersion === 2)) {
    checkSourcesZip(outputDir, pkg, report)
  }

  console.log(report.lines.join('\n'))

  if (report.failures.length > 0) {
    console.error(`\n${report.failures.length} 项断言失败：`)
    for (const failure of report.failures) console.error(`  - ${failure}`)
    process.exit(1)
  }
  console.log(`\n全部断言通过（${targets.length} 个目标${args.zip ? ' + zip' : ''}）`)
}

main()
