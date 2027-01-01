import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'

// WXT 生成的自动导入全局（browser / defineBackground / ref / computed 等）。
// 由 `wxt prepare` 产出，未 prepare 时该文件不存在，lint 会直接报错——所以门禁前必须先 prepare。
import autoImports from './.wxt/eslint-auto-imports.mjs'

export default tseslint.config(
  {
    ignores: ['node_modules/**', '.output/**', '.wxt/**', 'dist/**', 'coverage/**'],
  },
  autoImports,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
  },
  {
    // .vue 的 <script setup lang="ts">：解析交给 typescript-eslint，并补宿主全局。
    // 只取 flat/essential，模板排版归 Prettier，避免两套风格规则互相打架。
    files: ['**/*.vue'],
    languageOptions: {
      globals: {
        document: 'readonly',
        window: 'readonly',
        chrome: 'readonly',
        console: 'readonly',
        Event: 'readonly',
        MouseEvent: 'readonly',
        KeyboardEvent: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLElement: 'readonly',
      },
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    // Node 侧脚本（验证 / 开发装载 / 商店截图）：不在扩展运行时里，只认 Node 与浏览器提供的全局。
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        WebSocket: 'readonly',
        AbortSignal: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // 分层边界：core 是纯函数层，不得依赖宿主（wxt / browser / vue）与适配层。
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['wxt', 'wxt/*', 'vue', 'vue/*', '**/runtime/*', '**/entrypoints/*'],
              message: 'core 层不得依赖宿主、框架或适配层，保持纯函数可在 Node 下单测',
            },
          ],
        },
      ],
    },
  },
)
