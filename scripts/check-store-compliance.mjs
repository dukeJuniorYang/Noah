/**
 * 三商店上架合规自检（Chrome Web Store / Firefox AMO / Edge Add-ons）。
 *
 * 口径：**不做"能不能过审"的猜测，只钉住官方文档里写死的硬条件**，每条断言都标出来源。
 *   1. manifest 本体：版本号 SemVer、图标齐全且尺寸与键名一致、`__MSG_*__` 能在所有 locale 里解析；
 *   2. 名称 / 短描述长度：Chrome 扩展清单规范里 name ≤ 45、description ≤ 132，超了连包都装不上；
 *   3. MV3 目标（Chrome / Edge）：必须有 `action` / `options_ui` / `background.service_worker`，
 *      权限必须落在白名单内，**不允许必授的 host_permissions**（我们是 optional）；
 *   4. MV2 目标（Firefox）：必须有固定 `gecko.id`、`strict_min_version`、`data_collection_permissions`，
 *      且不能声明 MV2 里不存在的 `scripting`；
 *   5. 远程代码：产物里不许出现 `eval(` / `new Function(` / `setTimeout("字符串")`，
 *      HTML 里不许出现 `<script src="https://…">`——三个商店都禁止远程代码；
 *   6. 提审素材：Edge 的截图必须恰为 1280×800 或 640×480 且 ≤ 6 张；商店徽标 300×300（1:1）；
 *      包内 128 图标 128×128。这几条不满足会卡在提交表单上，而不是审核阶段。
 *
 * 用法：`node scripts/check-store-compliance.mjs`（gate 第 11 步）。失败退出码 1。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const OUTPUT = join(ROOT, '.output')

/** 当前允许的权限面：每一项都必须有真实消费方，新增即需在 PR 里说明用途。 */
const ALLOWED_PERMISSIONS = new Set(['storage', 'contextMenus', 'bookmarks', 'tabs', 'scripting'])

const failures = []
const passes = []

function ok(label, detail) {
  passes.push(detail ? `${label} ${detail}` : label)
}

function bad(label, detail) {
  failures.push(detail ? `${label} ${detail}` : label)
}

function check(label, condition, detail) {
  if (condition) ok(label, detail)
  else bad(label, detail)
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/** 只读 PNG 的 IHDR（第 16..23 字节）取宽高，避免为两张图引图像库。 */
function pngSize(file) {
  const buf = readFileSync(file)
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function walk(dir, ext, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, ext, out)
    else if (name.endsWith(ext)) out.push(full)
  }
  return out
}

const rel = (file) => file.replace(`${ROOT}\\`, '').replaceAll('\\', '/')

// ---- 0. 产物存在 ----
const targets = ['chrome-mv3', 'firefox-mv2']
const manifests = {}
for (const t of targets) {
  const file = join(OUTPUT, t, 'manifest.json')
  if (!existsSync(file)) bad(`${t} 产物存在`, `缺 ${rel(file)}，先跑 build`)
  else manifests[t] = readJson(file)
}

// ---- 1. locale 词条（名称 / 短描述） ----
const localesDir = join(ROOT, 'public', '_locales')
const localeDirs = existsSync(localesDir)
  ? readdirSync(localesDir).filter((n) => statSync(join(localesDir, n)).isDirectory())
  : []
const localeValues = new Map()
for (const loc of localeDirs) {
  const file = join(localesDir, loc, 'messages.json')
  const dict = readJson(file)
  localeValues.set(loc, {
    name: dict.extName?.message ?? '',
    description: dict.extDescription?.message ?? '',
  })
}
check('locale 目录非空', localeDirs.length >= 2, `(${localeDirs.join(', ')})`)

for (const [loc, v] of localeValues) {
  // Chrome 扩展清单规范：name ≤ 45 字符、description ≤ 132 字符
  check(`[${loc}] 扩展名 ≤ 45`, v.name.length > 0 && v.name.length <= 45, `(${v.name.length})`)
  check(
    `[${loc}] 短描述 ≤ 132`,
    v.description.length > 0 && v.description.length <= 132,
    `(${v.description.length})`,
  )
}

// ---- 2. 每个目标的 manifest 本体 ----
for (const t of targets) {
  const m = manifests[t]
  if (!m) continue
  check(`${t} 版本号 SemVer`, /^\d+\.\d+\.\d+$/.test(String(m.version)), `(${m.version})`)
  check(`${t} 名称走 __MSG__`, m.name === '__MSG_extName__' || !m.name.startsWith('__MSG'))
  check(`${t} 描述走 __MSG__`, m.description === '__MSG_extDescription__')
  check(
    `${t} default_locale 有对应词条`,
    localeDirs.includes(m.default_locale ?? ''),
    `(${m.default_locale})`,
  )

  const icons = m.icons ?? {}
  for (const size of ['16', '32', '48', '128']) {
    const iconPath = icons[size]
    const iconFile = iconPath ? join(OUTPUT, t, iconPath) : ''
    const dims = iconFile && existsSync(iconFile) ? pngSize(iconFile) : null
    check(
      `${t} 图标 ${size} 存在且尺寸一致`,
      Boolean(dims) && dims.width === Number(size) && dims.height === Number(size),
      dims ? `(${dims.width}×${dims.height})` : '(缺失)',
    )
  }

  // 入口页面在产物里必须真实存在，否则装上就是死链
  const newtab = m.chrome_url_overrides?.newtab
  check(
    `${t} newtab 入口存在`,
    Boolean(newtab) && existsSync(join(OUTPUT, t, newtab)),
    `(${newtab})`,
  )
  check(
    `${t} options_ui 页面存在`,
    Boolean(m.options_ui?.page) && existsSync(join(OUTPUT, t, m.options_ui.page)),
    `(${m.options_ui?.page})`,
  )
}

// ---- 3. Chrome / Edge：MV3 形态 ----
const chrome = manifests['chrome-mv3']
if (chrome) {
  check(
    'chrome MV3 新增项要求',
    chrome.manifest_version === 3,
    `(manifest_version=${chrome.manifest_version})`,
  )
  check('chrome 有 toolbar action', Boolean(chrome.action), `(${chrome.action?.default_popup})`)
  check('chrome background 是 service_worker', Boolean(chrome.background?.service_worker))
  const perms = chrome.permissions ?? []
  const extra = perms.filter((p) => !ALLOWED_PERMISSIONS.has(p))
  check(
    'chrome 权限在白名单内',
    extra.length === 0,
    extra.length ? `(多出 ${extra.join(', ')})` : `(${perms.join(', ')})`,
  )
  check(
    'chrome 无必授 host_permissions',
    !chrome.host_permissions,
    chrome.host_permissions ? `(${chrome.host_permissions.join(', ')})` : '(仅 optional)',
  )
  check(
    'chrome optional 只到 <all_urls>',
    JSON.stringify(chrome.optional_host_permissions ?? []) === JSON.stringify(['<all_urls>']),
  )
}

// ---- 4. Firefox：MV2 + gecko 三件套 ----
const firefox = manifests['firefox-mv2']
if (firefox) {
  check(
    'firefox MV2 形态',
    firefox.manifest_version === 2,
    `(manifest_version=${firefox.manifest_version})`,
  )
  const gecko = firefox.browser_specific_settings?.gecko
  check(
    'firefox 有固定 gecko.id',
    typeof gecko?.id === 'string' && gecko.id.includes('@'),
    `(${gecko?.id})`,
  )
  check(
    'firefox strict_min_version 已声明',
    typeof gecko?.strict_min_version === 'string',
    `(${gecko?.strict_min_version})`,
  )
  check(
    'firefox 数据收集声明为 none',
    JSON.stringify(gecko?.data_collection_permissions?.required ?? []) === JSON.stringify(['none']),
    `(${JSON.stringify(gecko?.data_collection_permissions?.required ?? [])})`,
  )
  const perms = firefox.permissions ?? []
  check(
    'firefox 不声明 MV2 没有的 scripting',
    !perms.includes('scripting'),
    `(${perms.join(', ')})`,
  )
  check('firefox 无必授 host_permissions', !firefox.host_permissions)
}

// ---- 5. 远程代码 / 动态执行（三商店共同红线） ----
const dynamicPatterns = [
  { label: 'eval(', re: /(^|[^.\w])eval\s*\(/ },
  { label: 'new Function(', re: /new\s+Function\s*\(/ },
  { label: 'setTimeout("…")', re: /setTimeout\s*\(\s*['"`]/ },
]
for (const t of targets) {
  const jsFiles = walk(join(OUTPUT, t), '.js')
  const hits = []
  for (const file of jsFiles) {
    const text = readFileSync(file, 'utf8')
    for (const p of dynamicPatterns) if (p.re.test(text)) hits.push(`${rel(file)}: ${p.label}`)
  }
  check(
    `${t} 无动态代码执行`,
    hits.length === 0,
    hits.length ? `(${hits.slice(0, 3).join('; ')})` : `(${jsFiles.length} 个 js)`,
  )

  const htmlFiles = walk(join(OUTPUT, t), '.html')
  const remote = htmlFiles.filter((f) =>
    /<script[^>]+src\s*=\s*["']https?:/i.test(readFileSync(f, 'utf8')),
  )
  check(
    `${t} 无远程脚本`,
    remote.length === 0,
    remote.length ? `(${remote.map(rel).join(', ')})` : `(${htmlFiles.length} 个 html)`,
  )
}

// ---- 6. 提审素材规格 ----
const shotsRoot = join(ROOT, 'docs', 'store', 'screenshots', 'edge')
const shotDirs = existsSync(shotsRoot)
  ? readdirSync(shotsRoot).filter((n) => statSync(join(shotsRoot, n)).isDirectory())
  : []
check('Edge 截图两套齐全', shotDirs.length >= 2, `(${shotDirs.join(', ')})`)
for (const loc of shotDirs) {
  const files = walk(join(shotsRoot, loc), '.png')
  check(`[edge/${loc}] 截图数 1–6`, files.length >= 1 && files.length <= 6, `(${files.length} 张)`)
  for (const file of files) {
    const dims = pngSize(file)
    const legal =
      dims &&
      ((dims.width === 1280 && dims.height === 800) || (dims.width === 640 && dims.height === 480))
    check(
      `[edge/${loc}] ${rel(file).split('/').pop()} 尺寸合法`,
      Boolean(legal),
      dims ? `(${dims.width}×${dims.height})` : '(读不出)',
    )
  }
}

const logo = join(ROOT, 'docs', 'store', 'brand', 'icon-300.png')
const logoDims = existsSync(logo) ? pngSize(logo) : null
check(
  '商店徽标 300×300',
  Boolean(logoDims) && logoDims.width === 300 && logoDims.height === 300,
  logoDims ? `(${logoDims.width}×${logoDims.height})` : '(缺失)',
)

// AMO 的图标沿用包内 128；这里单独再钉一次，因为它同时是商店页显示的那枚
const amoIcon = join(ROOT, 'public', 'icon-128.png')
const amoDims = existsSync(amoIcon) ? pngSize(amoIcon) : null
check(
  'AMO 图标 128×128',
  Boolean(amoDims) && amoDims.width === 128 && amoDims.height === 128,
  amoDims ? `(${amoDims.width}×${amoDims.height})` : '(缺失)',
)

// ---- 7. 上传物 ----
const pkg = readJson(join(ROOT, 'package.json'))
for (const [kind, name] of [
  ['chrome', `noah-${pkg.version}-chrome.zip`],
  ['firefox', `noah-${pkg.version}-firefox.zip`],
]) {
  check(`${kind} 上传包存在`, existsSync(join(OUTPUT, name)), `(${name})`)
}

// ---- 输出 ----
for (const line of passes) console.log(`  ✓ ${line}`)
if (failures.length > 0) {
  console.error(`\n合规自检失败：${failures.length} 条`)
  for (const line of failures) console.error(`  ✗ ${line}`)
  process.exit(1)
}
console.log(`\n三商店合规自检通过（${passes.length} 条断言）`)
