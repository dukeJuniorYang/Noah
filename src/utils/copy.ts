/**
 * 界面文案表：优先查浏览器 i18n（`public/_locales/<locale>/messages.json`），
 * 查不到时（单元测试的 fakeBrowser、非扩展上下文、locale 缺词条）回落内置中文，
 * 因此模板、组件与组合式函数都只认 `copy`，无需感知语言。
 *
 * 占位符沿用 `{name}` / `{seconds}` 字面量，由调用方 `replace` 填充，
 * 与 `src/core/greeting.ts` 的模板约定保持一致。
 */

/** messages.json 的词条键：与 `public/_locales/<locale>/messages.json` 一一对应。 */
export const MESSAGE_KEYS = [
  'extName',
  'extDescription',
  'greetingEmpty',
  'greetingWithName',
  'greetingDisabled',
  'popupToggle',
  'popupTheme',
  'themeAuto',
  'themeLight',
  'themeDark',
  'popupMore',
  'statusSaving',
  'statusSaved',
  'statusUndone',
  'statusSaveFailed',
  'statusLoadFailed',
  'actionUndo',
  'optionsTitle',
  'optionsSubtitle',
  'sectionGeneral',
  'sectionGeneralHint',
  'sectionPersonal',
  'sectionPersonalHint',
  'sectionFeedback',
  'sectionFeedbackHint',
  'sectionAbout',
  'sectionAboutHint',
  'optionsToggle',
  'optionsToggleHint',
  'optionsTheme',
  'optionsThemeHint',
  'optionsGreetingToggle',
  'optionsGreetingHint',
  'optionsGreetingName',
  'optionsGreetingNameHint',
  'optionsUndoWindow',
  'optionsUndoWindowHint',
  'optionsSeconds',
  'optionsVersion',
  'optionsPermissions',
  'optionsPermissionsValue',
  'menuToggle',
  'menuOpenOptions',
] as const

export type MessageKey = (typeof MESSAGE_KEYS)[number]

/** 默认语言（`wxt.config.ts` 的 `default_locale` 与之保持一致）。 */
export const DEFAULT_LOCALE = 'zh_CN'

/** 词条缺失时的中文回落，保证任何环境下都不是空串。 */
const FALLBACK: Record<MessageKey, string> = {
  extName: 'Noah',
  extDescription: '基于 WXT 的浏览器扩展',
  greetingEmpty: '你好，欢迎使用 Noah',
  greetingWithName: '你好，{name}',
  greetingDisabled: '问候已关闭',
  popupToggle: '启用 Noah',
  popupTheme: '主题',
  themeAuto: '跟随系统',
  themeLight: '浅色',
  themeDark: '深色',
  popupMore: '更多设置',
  statusSaving: '保存中…',
  statusSaved: '已保存',
  statusUndone: '已撤销',
  statusSaveFailed: '保存失败',
  statusLoadFailed: '读取失败',
  actionUndo: '撤销',
  optionsTitle: 'Noah 设置',
  optionsSubtitle: '所有改动即时保存，{seconds} 秒内可撤销。',
  sectionGeneral: '通用',
  sectionGeneralHint: '控制扩展是否响应界面操作，以及界面配色。',
  sectionPersonal: '个性化',
  sectionPersonalHint: '弹窗顶部问候语的内容与显示。',
  sectionFeedback: '撤销窗口',
  sectionFeedbackHint: '每次改动后保留多久的回滚机会。',
  sectionAbout: '关于',
  sectionAboutHint: '基于 WXT + Vue 3 的浏览器扩展，源码可见专有许可。',
  optionsToggle: '启用 Noah',
  optionsToggleHint: '关闭后界面操作与右键菜单都不再生效',
  optionsTheme: '主题',
  optionsThemeHint: '跟随系统时按操作系统明暗自动切换',
  optionsGreetingToggle: '显示问候',
  optionsGreetingHint: '打开时弹窗顶部显示问候语，关闭后隐藏',
  optionsGreetingName: '称呼',
  optionsGreetingNameHint: '最多 32 个字符，留空回落 Noah',
  optionsUndoWindow: '可撤销时长',
  optionsUndoWindowHint: '改动落库后，界面底部保留撤销入口的时间',
  optionsSeconds: '{seconds} 秒',
  optionsVersion: '版本',
  optionsPermissions: '权限',
  optionsPermissionsValue: 'storage：本地保存设置；contextMenus：右键菜单',
  menuToggle: '启用 Noah',
  menuOpenOptions: '打开设置',
}

/** 浏览器 i18n 的词条读取（插件类型对 `@@ui_locale` 等内建键另有重载，这里统一成单签名）。 */
const getMessage = browser.i18n?.getMessage as ((messageName: string) => string) | undefined

/** 单条词条：走 `browser.i18n.getMessage`，取不到或抛错时用内置中文。 */
export function t(key: MessageKey): string {
  try {
    const message = getMessage?.(key)
    if (message) return message
  } catch {
    // 非扩展上下文（如纯 Node 脚本）直接回落
  }
  return FALLBACK[key]
}

export const copy = {
  appName: t('extName'),
  greeting: {
    empty: t('greetingEmpty'),
    withName: t('greetingWithName'),
    disabled: t('greetingDisabled'),
  },
  popup: {
    toggle: t('popupToggle'),
    theme: t('popupTheme'),
    themeAuto: t('themeAuto'),
    themeLight: t('themeLight'),
    themeDark: t('themeDark'),
    more: t('popupMore'),
    saving: t('statusSaving'),
    saved: t('statusSaved'),
    undo: t('actionUndo'),
    undoDone: t('statusUndone'),
    saveFailed: t('statusSaveFailed'),
    loadFailed: t('statusLoadFailed'),
  },
  options: {
    title: t('optionsTitle'),
    subtitle: t('optionsSubtitle'),
    general: t('sectionGeneral'),
    generalHint: t('sectionGeneralHint'),
    personal: t('sectionPersonal'),
    personalHint: t('sectionPersonalHint'),
    feedback: t('sectionFeedback'),
    feedbackHint: t('sectionFeedbackHint'),
    about: t('sectionAbout'),
    aboutHint: t('sectionAboutHint'),
    toggle: t('optionsToggle'),
    toggleHint: t('optionsToggleHint'),
    theme: t('optionsTheme'),
    themeHint: t('optionsThemeHint'),
    greetingToggle: t('optionsGreetingToggle'),
    greetingHint: t('optionsGreetingHint'),
    greetingName: t('optionsGreetingName'),
    greetingNameHint: t('optionsGreetingNameHint'),
    undoWindow: t('optionsUndoWindow'),
    undoWindowHint: t('optionsUndoWindowHint'),
    seconds: t('optionsSeconds'),
    version: t('optionsVersion'),
    permissions: t('optionsPermissions'),
    permissionsValue: t('optionsPermissionsValue'),
  },
  menu: {
    toggle: t('menuToggle'),
    openOptions: t('menuOpenOptions'),
  },
} as const
