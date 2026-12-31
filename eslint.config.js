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
