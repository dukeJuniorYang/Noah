/**
 * 界面文案集中表。
 *
 * 说明：当前阶段先集中成常量，避免文案散落在模板里；N-13 接 `browser.i18n` 时，
 * 这里整体替换成 `t(key)` 查表即可，模板与组件不动。
 */
export const copy = {
  appName: 'Noah',
  greeting: {
    empty: '你好，欢迎使用 Noah',
    withName: '你好，{name}',
    disabled: '问候已关闭',
  },
  popup: {
    toggle: '启用 Noah',
    theme: '主题',
    themeAuto: '跟随系统',
    themeLight: '浅色',
    themeDark: '深色',
    more: '更多设置',
    saving: '保存中…',
    saved: '已保存',
    undo: '撤销',
    undoDone: '已撤销',
    saveFailed: '保存失败',
    loadFailed: '读取失败',
  },
  options: {
    title: 'Noah 设置',
    subtitle: '所有改动即时保存，{seconds} 秒内可撤销。',
    general: '通用',
    generalHint: '控制扩展是否响应界面操作，以及界面配色。',
    personal: '个性化',
    personalHint: '弹窗顶部问候语的内容与显示。',
    feedback: '撤销窗口',
    feedbackHint: '每次改动后保留多久的回滚机会。',
    about: '关于',
    aboutHint: '基于 WXT + Vue 3 的浏览器扩展，源码可见专有许可。',
    toggle: '启用 Noah',
    toggleHint: '关闭后界面操作与右键菜单都不再生效',
    theme: '主题',
    themeHint: '跟随系统时按操作系统明暗自动切换',
    greetingToggle: '显示问候',
    greetingHint: '关闭后弹窗顶部不显示问候语',
    greetingName: '称呼',
    greetingNameHint: '最多 32 个字符，留空回落 Noah',
    undoWindow: '可撤销时长',
    undoWindowHint: '改动落库后，界面底部保留撤销入口的时间',
    seconds: '{seconds} 秒',
    version: '版本',
    permissions: '权限',
    permissionsValue: 'storage：本地保存设置；contextMenus：右键菜单',
  },
} as const
