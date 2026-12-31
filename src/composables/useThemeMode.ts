import { watchEffect, type Ref } from 'vue'

import type { Settings } from '@/core/settings'

/**
 * 主题落地：把 `theme` 写到 `<html data-theme>`。
 *
 * `auto` 时删掉该属性，交给 CSS 的 `prefers-color-scheme` 分支，
 * 因此明暗两套令牌只需在 `tokens.css` 里各写一次。
 */
export function useThemeMode(settings: Ref<Settings>): void {
  watchEffect(() => {
    const root = document.documentElement
    const theme = settings.value.theme

    if (theme === 'auto') {
      delete root.dataset.theme

      return
    }

    root.dataset.theme = theme
  })
}
