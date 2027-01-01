/**
 * 依赖许可证扫描（N-04 / M8-3）。
 *
 * 口径：
 *   1. 遍历 `node_modules`（含嵌套的 node_modules），逐个读 `package.json` 取 `name` / `version` / `license`，
 *      不依赖 `npm ls`——少一次子进程、少一次 shell 引号坑，结果只跟磁盘上的实际安装一致；
 *   2. 许可证按 SPDX 归一：`(MIT OR CC0-1.0)` 这类 OR 表达式只要**有一个分支**在白名单里就算通过（双许可可选宽松那支）；
 *      带 `+` 的写法（`GPL-2.0+`）按去号后的 id 判；`SEE LICENSE IN …` 与缺失一律算「未知」，未知即失败；
 *   3. 白名单只收宽松许可与文件级弱 copyleft（MPL-2.0 / ISC / BSD 族 / Apache-2.0 / CC0 / 0BSD / Unlicense / BlueOak）；
 *      强或传染性 copyleft（GPL / AGPL / LGPL / SSPL / BUSL / CC-BY-NC / Commons-Clause）直接红；
 *   4. `NOTICE` 由本脚本生成：`node scripts/check-licenses.mjs --write` 重写，普通模式只校验是否与当前依赖树同步
 *      （依赖一动没重跑 write，NOTICE 就过期，门禁当场红）。
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const NOTICE_FILE = join(ROOT, 'NOTICE')

/** 允许的许可证 id（宽松为主，附文件级弱 copyleft）。 */
const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'Apache-2.0 WITH LLVM-exception',
  'BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'Python-2.0',
  'Unlicense',
  'WTFPL',
  'Zlib',
])

/** 显式禁止：强 / 传染性 copyleft 与「不允许打包分发」的商业许可。 */
const FORBIDDEN = new Set([
  'AGPL-1.0',
  'AGPL-3.0',
  'BUSL-1.1',
  'CC-BY-NC-4.0',
  'CC-BY-NC-SA-4.0',
  'Commons-Clause',
  'GPL-2.0',
  'GPL-3.0',
  'LGPL-2.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'SSPL-1.0',
  'UNLICENSED',
])

/** 只扫本仓自身依赖，跳过这些目录。 */
const SKIP_DIRS = new Set(['.bin', '.cache', '.git', '.vite', '.wxt', '.output'])

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function licenseIdOf(pkg) {
  const raw = pkg.license ?? pkg.licenses
  if (typeof raw === 'string') return raw.trim()
  if (Array.isArray(raw)) {
    // 老式 `licenses: [{ type: 'MIT' }]`
    const ids = raw
      .map((entry) => (typeof entry === 'string' ? entry : entry?.type))
      .filter(Boolean)
    return ids.join(' OR ')
  }
  if (raw && typeof raw === 'object' && typeof raw.type === 'string') return raw.type.trim()
  return ''
}

/** 拆 OR 分支：`(MIT OR CC0-1.0)` → ['MIT','CC0-1.0']；`MIT AND Apache-2.0` 不拆（AND 要全满足，保守按整体判）。 */
function alternativesOf(id) {
  const text = id.replace(/^\(/, '').replace(/\)$/, '').trim()
  if (/\bAND\b/i.test(text)) return [text]
  return text
    .split(/\s+OR\s+/i)
    .map((part) => part.replace(/[()]/g, '').trim())
    .filter(Boolean)
}

function judge(id) {
  if (!id) return { ok: false, reason: '未声明许可证' }
  if (/^SEE LICEN[CS]E IN /i.test(id)) return { ok: false, reason: `未知许可证（${id}）` }
  const alternatives = alternativesOf(id)
  const allowed = alternatives.filter((part) => ALLOWED.has(part.replace(/\+$/, '')))
  const forbidden = alternatives.filter((part) => FORBIDDEN.has(part.replace(/\+$/, '')))
  if (allowed.length > 0) {
    return {
      ok: true,
      reason: allowed.length === alternatives.length ? '白名单' : `白名单（取 ${allowed[0]} 分支）`,
    }
  }
  if (forbidden.length > 0) return { ok: false, reason: `禁止的许可证（${forbidden[0]}）` }
  return { ok: false, reason: `不在白名单（${alternatives[0] ?? id}）` }
}

/** 递归收集 node_modules 里的包（同 name 多版本各自留一条）。 */
function collect(fromDir, found) {
  const modulesDir = join(fromDir, 'node_modules')
  if (!existsSync(modulesDir)) return found
  for (const entry of readdirSync(modulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    if (SKIP_DIRS.has(entry.name)) continue
    const dirs = entry.name.startsWith('@')
      ? readdirSync(join(modulesDir, entry.name), { withFileTypes: true })
          .filter((inner) => inner.isDirectory() || inner.isSymbolicLink())
          .map((inner) => ({
            dir: join(modulesDir, entry.name, inner.name),
            name: `${entry.name}/${inner.name}`,
          }))
      : [{ dir: join(modulesDir, entry.name), name: entry.name }]
    for (const { dir, name } of dirs) {
      const manifest = join(dir, 'package.json')
      if (existsSync(manifest)) {
        try {
          const pkg = readJson(manifest)
          const id = licenseIdOf(pkg)
          found.set(`${pkg.name ?? name}@${pkg.version ?? '?'}`, {
            name: pkg.name ?? name,
            version: pkg.version ?? '?',
            license: id,
            homepage: typeof pkg.homepage === 'string' ? pkg.homepage : '',
          })
        } catch {
          found.set(`${name}@manifest-broken`, { name, version: '?', license: '', homepage: '' })
        }
      }
      collect(dir, found)
    }
  }
  return found
}

function rootPackages() {
  const pkg = readJson(join(ROOT, 'package.json'))
  return {
    own: { name: pkg.name, version: pkg.version, license: pkg.license },
    direct: new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ]),
  }
}

/** 平台专用二进制（`lightningcss-win32-x64-msvc`、`@rollup/rollup-linux-x64-gnu`…）随安装环境不同，
 *  Windows 与 Linux 装出来的集合不一样——它们照样扫、照样判许可证，但不进 NOTICE 表，否则文件一跨平台就「过期」。 */
const PLATFORM_SEGMENT =
  /(^|[-/@])(win32|windows|linux|darwin|freebsd|openbsd|android|sunos|wasm32)([-@]|$)/

function buildNotice(packages, own) {
  const lines = []
  const portable = packages.filter((item) => !PLATFORM_SEGMENT.test(item.name))
  const skipped = packages.length - portable.length
  lines.push('# NOTICE')
  lines.push('')
  lines.push(
    '本文件由 `node scripts/check-licenses.mjs --write` 生成，记录本仓第三方依赖的许可证分布；',
  )
  lines.push('手改会在 `npm run check:licenses` 时被判过期，依赖有增减请重跑生成命令。')
  lines.push('')
  lines.push(`## ${own.name} 自身`)
  lines.push('')
  lines.push(
    `- \`${own.name}\` 采用**源码可见专有许可**（\`SEE LICENSE IN LICENSE\`，非 SPDX 标准 id）：` +
      '源码公开仅为便于检视，使用、修改、分发、商用、托管或嵌入分发均需版权方书面授权。',
  )
  lines.push('')
  lines.push('## 第三方依赖（含传递依赖，按名称排序）')
  lines.push('')
  lines.push('| 包 | 版本 | 许可证 |')
  lines.push('| --- | --- | --- |')
  for (const item of portable) {
    lines.push(`| \`${item.name}\` | ${item.version} | ${item.license || '未声明'} |`)
  }
  lines.push('')
  lines.push('## 说明')
  lines.push('')
  if (skipped > 0) {
    lines.push(
      '- 平台专用二进制（`*-win32-*` / `@rollup/rollup-linux-*` 这类）随安装环境不同而不一致，不列在上表；' +
        '扫描时仍逐个判许可证。',
    )
  }
  lines.push(
    '- 上表全部为宽松许可或文件级弱 copyleft（MIT / ISC / BSD / Apache-2.0 / MPL-2.0 / CC0 / 0BSD / Unlicense / BlueOak）。',
  )
  lines.push(
    '- 白名单与禁止清单写死在 `scripts/check-licenses.mjs`；新增依赖若带强 copyleft（GPL / AGPL / LGPL / SSPL / BUSL / CC-BY-NC）会直接让门禁失败。',
  )
  lines.push('- 打包产物（`npm run zip`）只含本仓源码与运行时依赖，开发依赖不进包。')
  lines.push('')
  return lines.join('\n')
}

function main() {
  const args = process.argv.slice(2)
  const write = args.includes('--write')
  const { own, direct } = rootPackages()
  const found = collect(ROOT, new Map())
  const packages = [...found.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  )

  const failures = []
  const counts = new Map()
  for (const item of packages) {
    const verdict = judge(item.license)
    const key = (item.license || '未声明').replace(/^\(/, '').replace(/\)$/, '')
    counts.set(key, (counts.get(key) ?? 0) + 1)
    if (!verdict.ok) failures.push({ ...item, reason: verdict.reason })
  }

  console.log(`扫描 ${packages.length} 个第三方包（直接依赖 ${direct.size} 个）`)
  for (const [license, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  · ${license}：${count}`)
  }

  const forbiddenFailure = failures.filter((item) =>
    /禁止的许可证|未知许可证|未声明/.test(item.reason),
  )
  for (const item of failures) {
    console.error(`  ✗ ${item.name}@${item.version}：${item.reason}`)
  }
  if (failures.length > 0) {
    console.error(
      `许可证扫描未通过：${failures.length} 个包越界（其中禁止/未知 ${forbiddenFailure.length} 个）`,
    )
    process.exit(1)
  }

  if (write) {
    writeFileSync(NOTICE_FILE, buildNotice(packages, own), 'utf8')
    console.log(`已写入 NOTICE（${packages.length} 条依赖）`)
    return
  }

  if (!existsSync(NOTICE_FILE)) {
    console.error('缺 NOTICE：先跑 `node scripts/check-licenses.mjs --write` 生成')
    process.exit(1)
  }
  const current = readFileSync(NOTICE_FILE, 'utf8')
  const expected = buildNotice(packages, own)
  if (current !== expected) {
    console.error(
      'NOTICE 与当前依赖树不同步：依赖有增减，重跑 `node scripts/check-licenses.mjs --write` 后一起提交',
    )
    process.exit(1)
  }
  console.log('许可证扫描通过：无强 copyleft，NOTICE 与依赖树一致')
}

main()
