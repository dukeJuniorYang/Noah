import { defineConfig } from 'wxt'

export default defineConfig({
  // Vue 只服务界面层（entrypoints），core 仍是纯函数，不引框架。
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    name: 'Noah',
    description: '基于 WXT 的浏览器扩展项目',
    // storage: 设置持久化（src/runtime/storage.ts）必需；新增权限须在 PR 说明用途。
    permissions: ['storage'],
  },
})
