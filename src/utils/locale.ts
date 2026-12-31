import type { PluginLocale } from '@/core/plugin-abilities'

/**
 * 界面语言判断：只区分「中文 / 非中文」。
 *
 * 插件清单的双语字段只有 `zh` 与 `en` 两套（`docs/plugin-system.md` §3），
 * 所以这里不做 locale 子标签匹配，也不需要 `_locales` 那套键值。
 */
export function prefersChinese(): boolean {
  try {
    const language = browser.i18n.getUILanguage?.() ?? navigator.language ?? ''

    return !language.toLowerCase().startsWith('en')
  } catch {
    // 非扩展上下文（单测 / 纯 Node）按默认语言处理
    return true
  }
}

export function currentPluginLocale(): PluginLocale {
  return prefersChinese() ? 'zh' : 'en'
}
