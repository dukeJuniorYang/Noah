import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { copy, DEFAULT_LOCALE, MESSAGE_KEYS, t } from '@/utils/copy'

const ROOT = process.cwd()

type Messages = Record<string, { message?: string }>

function readMessages(locale: string): Messages {
  const file = resolve(ROOT, 'public', '_locales', locale, 'messages.json')

  return JSON.parse(readFileSync(file, 'utf8')) as Messages
}

function messageOf(table: Messages, key: string): string {
  return table[key]?.message ?? ''
}

const zhCN = readMessages('zh_CN')
const en = readMessages('en')

/** 把嵌套的 `copy` 摊平成叶子文本数组。 */
function leavesOf(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (!node || typeof node !== 'object') return []

  return Object.values(node as Record<string, unknown>).flatMap((value) => leavesOf(value))
}

function placeholdersOf(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1] ?? '')
    .filter((name) => name.length > 0)
    .sort()
}

describe('i18n 词条表', () => {
  it('两套 locale 的 key 集合与 MESSAGE_KEYS 完全一致', () => {
    const expected = [...MESSAGE_KEYS].sort()

    expect(Object.keys(zhCN).sort()).toEqual(expected)
    expect(Object.keys(en).sort()).toEqual(expected)
  })

  it('每条词条都非空，且中英占位符一致', () => {
    for (const key of MESSAGE_KEYS) {
      const zhMessage = messageOf(zhCN, key)
      const enMessage = messageOf(en, key)

      expect(zhMessage, `zh_CN.${key}`).not.toBe('')
      expect(enMessage, `en.${key}`).not.toBe('')
      expect(placeholdersOf(zhMessage), `zh_CN.${key} 占位符`).toEqual(placeholdersOf(enMessage))
    }
  })

  it('除品牌名外都给出不同译文', () => {
    const untranslated = MESSAGE_KEYS.filter(
      (key) => key !== 'extName' && messageOf(zhCN, key) === messageOf(en, key),
    )

    expect(untranslated).toEqual([])
  })

  it('copy 的叶子都是非空文案，占位符只允许 name/seconds/count/version/settings/customized/limit', () => {
    const leaves = leavesOf(copy)
    const zhMessages = new Set(
      Object.values(zhCN)
        .map((entry) => entry.message)
        .filter((message): message is string => typeof message === 'string'),
    )

    // extDescription 只给 manifest 用，其余词条都应在 copy 里出现
    expect(leaves.length).toBeGreaterThan(MESSAGE_KEYS.length - 3)
    for (const leaf of leaves) {
      expect(leaf.length).toBeGreaterThan(0)
      expect(zhMessages.has(leaf), `未在 zh_CN 词条表找到：${leaf}`).toBe(true)
      for (const placeholder of placeholdersOf(leaf)) {
        expect([
          'name',
          'seconds',
          'count',
          'version',
          'settings',
          'customized',
          'limit',
          // 标签守护的盘点句（M7-7）：三个数字分别来自 tabs/guard 的结果，宿主侧展开。
          'total',
          'idle',
          'minutes',
          // 按窗口分组那一行（M7-8 / #87）：`index` 是展示位次，不是 windowId。
          'index',
        ]).toContain(placeholder)
      }
    }
  })
})

describe('copy 回落与 manifest 接线', () => {
  it('取不到词条时每个 key 都回落到中文词条表', () => {
    // fakeBrowser 的 i18n 不读真实词条表，显式清空后正是真实环境里「词条缺失」的分支
    const spy = vi.spyOn(browser.i18n, 'getMessage').mockReturnValue('')

    for (const key of MESSAGE_KEYS) {
      expect(t(key), key).toBe(messageOf(zhCN, key))
    }

    spy.mockRestore()
  })

  it('manifest 名称与描述走 __MSG_*，默认语言与 DEFAULT_LOCALE 一致', () => {
    const config = readFileSync(resolve(ROOT, 'wxt.config.ts'), 'utf8')

    expect(config).toContain("name: '__MSG_extName__'")
    expect(config).toContain("description: '__MSG_extDescription__'")
    expect(config).toContain(`default_locale: '${DEFAULT_LOCALE}'`)
  })
})
