import { isRecord } from './guards'

/**
 * 设置模型：纯数据 + 纯函数，不依赖宿主。
 *
 * 所有外部输入（storage 读回、消息 patch）都经 `normalizeSettings` /
 * `applySettingsPatch` 收敛，入口层不做二次判断。
 */

export type ThemeMode = 'auto' | 'light' | 'dark'

export const THEME_MODES: readonly ThemeMode[] = ['auto', 'light', 'dark']

/** 名称上限，超出即视为非法输入，回落默认值。 */
export const GREETING_NAME_MAX_LENGTH = 32

export interface Settings {
  readonly enabled: boolean
  readonly theme: ThemeMode
  readonly greetingName: string
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  theme: 'auto',
  greetingName: 'Noah',
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && THEME_MODES.some((mode) => mode === value)
}

/** 名称归一：去首尾空白，空串或超长视为非法，返回 null 交由调用方回落。 */
export function normalizeGreetingName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()

  if (trimmed.length === 0 || trimmed.length > GREETING_NAME_MAX_LENGTH) {
    return null
  }

  return trimmed
}

/** 任意输入 → 合法设置；非法字段逐项回落默认值，不抛错。 */
export function normalizeSettings(raw: unknown): Settings {
  const source = isRecord(raw) ? raw : {}

  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_SETTINGS.enabled,
    theme: isThemeMode(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    greetingName: normalizeGreetingName(source.greetingName) ?? DEFAULT_SETTINGS.greetingName,
  }
}

/** 把外部 patch 叠到当前设置上，再整体归一；非法字段保持当前值。 */
export function applySettingsPatch(current: Settings, patch: unknown): Settings {
  if (!isRecord(patch)) {
    return current
  }

  return normalizeSettings({ ...current, ...patch })
}
