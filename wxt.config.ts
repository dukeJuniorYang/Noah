import { defineConfig } from 'wxt'

export default defineConfig({
  // 源码统一收在 src/：entrypoints 与 components/composables/utils 同级，
  // 自动导入目录也在 src 下（官方约定 components/composables/hooks/utils 免 import）。
  srcDir: 'src',
  // Vue 只服务界面层（entrypoints），core 仍是纯函数，不引框架。
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    // 名称与描述取自 public/_locales/<locale>/messages.json（键 extName/extDescription），
    // 浏览器按界面语言解析 __MSG_*__，与 src/utils/copy.ts 走同一份词条表。
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    // 默认语言固定简体中文：未提供对应 locale 时回落到它。
    default_locale: 'zh_CN',
    // storage: 设置持久化（src/runtime/storage.ts）必需；
    // contextMenus: action/page 右键菜单（src/runtime/context-menu.ts）必需。
    // 新增权限须在 PR 说明用途。
    permissions: ['storage', 'contextMenus'],
  },
})
