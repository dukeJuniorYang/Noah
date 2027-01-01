#!/usr/bin/env node
/**
 * 变异验证（mutation check）：证明真机断言**真的跟着清单走**，而不是把「这一版清单长什么样」写死在脚本里。
 *
 * 原理是 Manifest Mutation Testing：每次只动一处「界面上看得见」的清单事实，重建后跑
 * `scripts/verify-extension.mjs`，期望**一行断言都不用改**仍然全绿；一旦变红，就说明那处期望
 * 又被写死了——这正是 M5-9 ~ M5-11 想根治的问题。
 *
 * 为什么必须「改源清单 + 重建」，而不是直接改产物里内联的那份清单：真机脚本的期望值有一半来自
 * `src/data/plugins.json`（`manifestOf` 那一族助手），运行时数据则来自扩展自己读到的清单。只改产物
 * 会让这两边对不上，红的就不是「断言写死」而是「期望与运行时不同源」。所以每条变异都从源清单改起、
 * 重新构建一次，让两边重新一致，绿了才算断言真派生。
 *
 * 两个维度分开判，避免把「变异没生效」误读成「断言写死了」：
 *   - 变异生效：变异时把目标插件版本改成哨兵号 `9.9.<n>`，重建后必须在 `background.js` 里找得到；
 *   - 断言派生：真机 100% 通过。
 * 只有「哨兵进包 + 真机全绿」才算 ok；哨兵缺失记 stale（结论不可信），绿不了记 brittle（有硬编码）。
 *
 * 前置条件：
 *   1. 仓库里清单之外没有别的未提交改动（脚本会改写并还原 `src/data/plugins.json`）；
 *   2. 浏览器已带 `--remote-debugging-port` 启动（同 verify-extension 的要求）。
 *
 * 用法：
 *   node scripts/mutation-check.mjs                  # 跑全部变异，默认端口 9333
 *   node scripts/mutation-check.mjs --list           # 只列出变异，不执行
 *   node scripts/mutation-check.mjs --only add-plugin,theme-tokens
 *   node scripts/mutation-check.mjs --port 9335
 * 每条变异约一次构建（4 秒）+ 一轮真机（一分多钟）。跑完无论成败都会还原清单并重建一次，
 * 保证 `.output` 与工作区回到干净状态。
 * 退出码：0 全部 ok；1 存在 brittle / stale / error；2 前置条件不满足。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const MANIFEST_PATH = resolve(ROOT, 'src/data/plugins.json')
const OUTPUT_DIR = resolve(ROOT, '.output/chrome-mv3')
/** 清单被内联进 background 的 bundle——页面侧一律走 `plugins/get`，自己不内联一份。 */
const BUNDLE_PATH = join(OUTPUT_DIR, 'background.js')
const WXT_BIN = resolve(ROOT, 'node_modules/wxt/bin/wxt.mjs')
const VERIFY_SCRIPT = resolve(ROOT, 'scripts/verify-extension.mjs')
const DEFAULT_PORT = 9333
/** 真机一轮的上限：84 项断言里含多次页面重载与 300ms 等待，8 分钟足够宽裕。 */
const VERIFY_TIMEOUT_MS = 8 * 60 * 1000
const BUILD_TIMEOUT_MS = 5 * 60 * 1000
/** 哨兵号：既一定随清单进产物，又不会被任何断言写死，是最省事的「变异已生效」凭据。 */
const sentinelVersion = (serial) => `9.9.${serial}`

/** 取一条插件的深拷贝，交给变异函数改，改完再塞回注册表。 */
function editPlugin(registry, pluginId, apply) {
  const index = registry.findIndex((item) => item.id === pluginId)
  if (index < 0) throw new Error(`目标插件 ${pluginId} 不在清单里`)
  const mutated = JSON.parse(JSON.stringify(registry[index]))
  apply(mutated)
  registry[index] = mutated
  return mutated
}

/**
 * 变异表：每条只动一处「界面上看得见」的清单事实，覆盖最容易又被写死的几类派生：
 * 条数、主题 token、消费关系集合、命令标题、服务入参、配置默认值、用量文案、插件名、小组件标题与顺序。
 */
const MUTATIONS = [
  {
    id: 'add-plugin',
    title: '清单多一条插件（条数、分组计数、市场卡片数都该跟着变）',
    target: 'noah.ext.mutation-probe',
    patch(registry) {
      registry.push({
        id: 'noah.ext.mutation-probe',
        name: 'Mutation Probe',
        author: 'Noah Labs',
        version: '0.0.0',
        category: 'extension',
        summary: {
          zh: '变异验证用的临时插件。',
          en: 'Temporary plugin used by the mutation check.',
        },
        users: 10,
        tone: 'is-blue',
        mark: 'M',
        capabilities: [
          {
            kind: 'command',
            action: 'open-options',
            title: { zh: '变异探针', en: 'Mutation probe' },
          },
        ],
      })
    },
  },
  {
    id: 'theme-tokens',
    title: 'Aqua 主题三个 token 换成另一组色值',
    target: 'noah.theme.aqua',
    patch(registry) {
      editPlugin(registry, 'noah.theme.aqua', (item) => {
        const theme = item.capabilities.find((capability) => capability.kind === 'theme')
        theme.tokens = {
          '--noah-accent': '#118a82',
          '--noah-bg': '#0a2022',
          '--noah-surface': '#123032',
        }
      })
    },
  },
  {
    id: 'extra-consume',
    title: 'Digest 多声明一条 consumes（菜单子项 + 详情 API 行数）',
    target: 'noah.ext.digest',
    patch(registry) {
      editPlugin(registry, 'noah.ext.digest', (item) => {
        item.consumes.push({ api: 'quick-note.capture', input: '变异验证：多挂一条消费' })
      })
    },
  },
  {
    id: 'command-title',
    title: 'Tab Tidy 的命令标题双语改写（右键菜单文案）',
    target: 'noah.ext.tab-tidy',
    patch(registry) {
      editPlugin(registry, 'noah.ext.tab-tidy', (item) => {
        const command = item.capabilities.find((capability) => capability.kind === 'command')
        command.title = { zh: '整理标签规则（变异）', en: 'Tab tidy rules (mutated)' }
      })
    },
  },
  {
    id: 'service-input',
    title: 'Read Later 的 quick-note.append 入参模板改写（便签正文，占位保留）',
    target: 'noah.ext.read-later',
    patch(registry) {
      editPlugin(registry, 'noah.ext.read-later', (item) => {
        const consume = item.consumes.find((entry) => entry.api === 'quick-note.append')
        // 必须保留 `{review-note}`：M5-15 起「改配置 → 入参变化」是断言本身的一部分，
        // 把占位删掉会让那条断言合法地变红（那是行为变了，不是断言写死了）。
        consume.input = '变异验证：{review-note}（这一条来自清单）'
      })
    },
  },
  {
    id: 'setting-default',
    title: 'Tab Suspender 的 idle-minutes 默认值 30 → 20（配置行数与默认值）',
    target: 'noah.ext.tab-suspender',
    patch(registry) {
      editPlugin(registry, 'noah.ext.tab-suspender', (item) => {
        const setting = item.settings.find((entry) => entry.key === 'idle-minutes')
        setting.default = 20
      })
    },
  },
  {
    id: 'plugin-users',
    title: 'Digest 的用户数 7600 → 43210（设置中心面板摘要里的用量文案，M6-1）',
    target: 'noah.ext.digest',
    patch(registry) {
      editPlugin(registry, 'noah.ext.digest', (item) => {
        item.users = 43210
      })
    },
  },
  {
    id: 'plugin-name',
    title: 'Digest 改名成 Weekly Recap（设置中心面板标题与停用提示里的插件名，M6-1）',
    target: 'noah.ext.digest',
    patch(registry) {
      editPlugin(registry, 'noah.ext.digest', (item) => {
        item.name = 'Weekly Recap'
      })
    },
  },
  {
    id: 'widget-title',
    title: 'Quick Note 的小组件标题双语改写（新标签页那枚 note 卡的标题，M7-4）',
    target: 'noah.ext.quick-note',
    patch(registry) {
      editPlugin(registry, 'noah.ext.quick-note', (item) => {
        const widget = item.capabilities.find((capability) => capability.kind === 'widget')
        if (!widget) throw new Error('quick-note 没有声明 widget 能力')
        widget.title = { zh: '闪念便签（变异）', en: 'Jot (mutated)' }
      })
    },
  },
  {
    id: 'widget-order',
    title: '清单里把 Tab Tidy 挪到 Quick Note 之后（小组件顺序该跟着清单走，M7-4）',
    target: 'noah.ext.tab-tidy',
    patch(registry) {
      // 两枚都声明了 widget 且都能同时启用：调换它们在清单里的先后，就该看到新标签页里
      // 两枚插件小组件跟着换位——断言若不派生顺序，这条会红。
      const from = registry.findIndex((item) => item.id === 'noah.ext.tab-tidy')
      const to = registry.findIndex((item) => item.id === 'noah.ext.quick-note')
      if (from < 0 || to < 0) throw new Error('清单里找不到 tab-tidy 或 quick-note')
      const [moved] = registry.splice(from, 1)
      registry.splice(to > from ? to - 1 : to, 0, moved)
    },
  },
]

function parseArgs(argv) {
  const args = { port: DEFAULT_PORT, only: null, list: false }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (flag === '--port' && value) {
      args.port = Number(value)
      i += 1
    } else if (flag === '--only' && value) {
      args.only = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      i += 1
    } else if (flag === '--list') {
      args.list = true
    }
  }
  return args
}

function run(command, commandArgs, timeout) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf8', timeout })
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error?.message ?? null,
  }
}

/**
 * 直接调 wxt 的可执行入口，不经 `npm run`：Windows 上 npm 是 `.cmd`，只能经 shell 起，
 * 而 shell 层会吞掉退出码与 stderr，一旦构建没真正落盘就表现为「构建成功但产物没变」。
 */
function buildOnce() {
  return run(process.execPath, [WXT_BIN, 'build'], BUILD_TIMEOUT_MS)
}

async function portReachable(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) return null
    const body = await response.json()
    return body.Browser ?? 'unknown'
  } catch {
    return null
  }
}

/** 从真机脚本输出里取「结果：N/M 项通过」与失败项，两者都没有则视为脚本本身崩了。 */
function parseVerifyOutput(stdout) {
  const summary = stdout.match(/结果：(\d+)\/(\d+) 项通过/)
  const failures = stdout.match(/失败项：(.*)/)
  if (!summary) return null
  return {
    passed: Number(summary[1]),
    total: Number(summary[2]),
    failed: failures ? failures[1].trim() : '',
  }
}

function printResultTable(results) {
  console.log('\n变异验证汇总')
  console.log('| 变异 | 变异落点 | 变异生效 | 真机 | 判定 |')
  console.log('| --- | --- | --- | --- | --- |')
  for (const item of results) {
    const real = item.checks
      ? `${item.checks.passed}/${item.checks.total}`
      : (item.detail ?? '未执行')
    console.log(
      `| ${item.id} | ${item.target} | ${item.fresh ? '是' : '否'} | ${real} | ${item.verdict} |`,
    )
  }
  const brittle = results.filter((item) => item.verdict === 'brittle')
  const broken = results.filter((item) => item.verdict === 'stale' || item.verdict === 'error')
  if (brittle.length > 0) {
    console.log('\n断言被写死了（变异已生效但真机变红），这些期望要改成从清单派生：')
    for (const item of brittle) {
      console.log(`- ${item.id}：${item.checks?.failed || '（脚本未输出失败项）'}`)
    }
  }
  if (broken.length > 0) {
    console.log('\n这些变异的结论不可信（变异没进包或脚本中断）：')
    for (const item of broken) console.log(`- ${item.id}：${item.detail}`)
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.list) {
    for (const mutation of MUTATIONS) console.log(`${mutation.id}：${mutation.title}`)
    return
  }

  const selected = args.only
    ? MUTATIONS.filter((mutation) => args.only.includes(mutation.id))
    : MUTATIONS
  if (selected.length === 0) {
    console.error(`没有命中任何变异：${args.only?.join(', ') ?? ''}`)
    process.exitCode = 2
    return
  }

  if (!existsSync(WXT_BIN)) {
    console.error(`找不到 ${WXT_BIN}，先在项目根跑一次 npm install`)
    process.exitCode = 2
    return
  }

  const browser = await portReachable(args.port)
  if (!browser) {
    console.error(
      `端口 ${args.port} 上没有可用的调试浏览器。先按 verify-extension 的方式启动浏览器再跑本脚本。`,
    )
    process.exitCode = 2
    return
  }
  console.log(`浏览器：${browser}（端口 ${args.port}）`)

  const originalText = readFileSync(MANIFEST_PATH, 'utf8')
  const restore = () => writeFileSync(MANIFEST_PATH, originalText, 'utf8')
  // 中断时也要把清单写回，否则下一次构建就把变异打进了包。
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      restore()
      console.error('\n已中断，清单已还原')
      process.exit(1)
    })
  }

  const results = []
  try {
    for (const [index, mutation] of selected.entries()) {
      const sentinel = sentinelVersion(index + 1)
      const result = {
        id: mutation.id,
        target: mutation.target ?? '-',
        fresh: false,
        checks: null,
        verdict: 'error',
      }
      results.push(result)
      console.log(`\n[${index + 1}/${selected.length}] ${mutation.id}：${mutation.title}`)

      try {
        const registry = JSON.parse(originalText)
        mutation.patch(registry)
        // 哨兵与变异一起写进清单：产物里出现哨兵即证明这一版清单真的被构建进去了。
        const target = registry.find((item) => item.id === result.target)
        if (!target) throw new Error(`变异后找不到目标插件 ${result.target}`)
        target.version = sentinel
        writeFileSync(MANIFEST_PATH, `${JSON.stringify(registry, null, 2)}\n`, 'utf8')

        const build = buildOnce()
        if (!build.ok) {
          result.verdict = 'error'
          result.detail = '构建失败'
          console.error(
            `  构建失败：${(build.stderr || build.stdout).trim().split('\n').slice(-3).join(' ')}`,
          )
          continue
        }

        result.fresh = readFileSync(BUNDLE_PATH, 'utf8').includes(sentinel)
        if (!result.fresh) {
          result.verdict = 'stale'
          result.detail = `产物里找不到哨兵 ${sentinel}（构建没吃到这份清单？）`
          console.error(`  ${result.detail}`)
          continue
        }
        console.log(`  变异已进包（哨兵 ${sentinel}）`)

        const verification = run(
          process.execPath,
          [VERIFY_SCRIPT, '--port', String(args.port)],
          VERIFY_TIMEOUT_MS,
        )
        const checks = parseVerifyOutput(verification.stdout)
        result.checks = checks
        if (!checks) {
          result.verdict = 'error'
          result.detail = '真机脚本没有输出结果行'
          console.error(
            `  ${result.detail}：${(verification.stderr || verification.stdout)
              .trim()
              .split('\n')
              .slice(-3)
              .join(' ')}`,
          )
          continue
        }
        result.verdict = checks.passed === checks.total ? 'ok' : 'brittle'
        console.log(
          `  真机：${checks.passed}/${checks.total}${checks.failed ? `，失败项 ${checks.failed}` : ''}`,
        )
      } catch (error) {
        result.verdict = 'error'
        result.detail = error.message
        console.error(`  出错：${error.message}`)
      } finally {
        restore()
      }
    }
  } finally {
    restore()
    console.log('\n还原清单并重建产物…')
    const build = buildOnce()
    console.log(build.ok ? '产物已回到干净状态' : '还原后的重建失败，请手动跑一次 npm run build')
    if (!build.ok) process.exitCode = 1
  }

  printResultTable(results)
  const allOk = results.every((item) => item.verdict === 'ok')
  console.log(
    `\n结论：${allOk ? '全部变异下断言仍全绿，真机期望确实从清单派生' : '存在未通过项，见上表'}`,
  )
  if (!allOk) process.exitCode = 1
}

await main()
