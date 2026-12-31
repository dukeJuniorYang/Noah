import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: ['node_modules/**', '.output/**', '.wxt/**', 'dist/**', 'coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
  },
  {
    // Node 侧验证脚本：不在扩展运行时里，只认 Node 与浏览器提供的全局。
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        WebSocket: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // 分层边界：core 是纯函数层，不得依赖宿主（wxt / browser）与适配层。
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['wxt', 'wxt/*', '**/runtime/*', '**/entrypoints/*'],
              message: 'core 层不得依赖宿主或适配层，保持纯函数可在 Node 下单测',
            },
          ],
        },
      ],
    },
  },
)
