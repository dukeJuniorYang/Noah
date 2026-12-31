import { defineConfig } from 'vitest/config'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

export default defineConfig({
  // 官方推荐的 Vitest 接法：用 `@webext-core/fake-browser` 内存实现 browser、
  // 套用 wxt.config.ts 的 vite 配置与插件、启用自动导入、配置 `@/` 别名与 import.meta.env.*。
  plugins: [WxtVitest()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
