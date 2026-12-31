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

/** 撤销窗口时长（秒）：改动后多少秒内可一键回滚。 */
export const UNDO_SECONDS = [3, 5, 10] as const

export type UndoSeconds = (typeof UNDO_SECONDS)[number]

export const SETTINGS_KEYS = [
  'enabled',
  'theme',
  'greetingEnabled',
  'greetingName',
  'undoSeconds',
] as const

export interface Settings {
  readonly enabled: boolean
  readonly theme: ThemeMode
  readonly greetingEnabled: boolean
  readonly greetingName: string
  readonly undoSeconds: UndoSeconds
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  theme: 'auto',
  greetingEnabled: true,
  greetingName: 'Noah',
  undoSeconds: 5,
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && THEME_MODES.some((mode) => mode === value)
}

export function isUndoSeconds(value: unknown): value is UndoSeconds {
  return typeof value === 'number' && UNDO_SECONDS.some((seconds) => seconds === value)
}

export function isSettingsKey(value: string): value is keyof Settings {
  return SETTINGS_KEYS.some((key) => key === value)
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
    greetingEnabled:
      typeof source.greetingEnabled === 'boolean'
        ? source.greetingEnabled
        : DEFAULT_SETTINGS.greetingEnabled,
    greetingName: normalizeGreetingName(source.greetingName) ?? DEFAULT_SETTINGS.greetingName,
    undoSeconds: isUndoSeconds(source.undoSeconds)
      ? source.undoSeconds
      : DEFAULT_SETTINGS.undoSeconds,
  }
}

/** 把外部 patch 叠到当前设置上，再整体归一；非法字段保持当前值。 */
export function applySettingsPatch(current: Settings, patch: unknown): Settings {
  if (!isRecord(patch)) {
    return current
  }

  return normalizeSettings({ ...current, ...patch })
}

/**
 * 由「改前的设置」与「本次 patch」生成反向 patch，供撤销使用。
 *
 * 只覆盖 patch 里出现且是合法设置键的字段；未知键忽略（applySettingsPatch 本身也会忽略）。
 * 纯函数，撤销状态机因此可以在 Node 下单测。
 */
export function buildUndoPatch(previous: Settings, patch: unknown): Record<string, unknown> {
  if (!isRecord(patch)) {
    return {}
  }

  const undo: Record<string, unknown> = {}

  for (const key of Object.keys(patch)) {
    if (isSettingsKey(key)) {
      undo[key] = previous[key]
    }
  }

  return undo
}

/** 是否与默认值完全一致（用于判断存储是否还停在初始状态）。 */
export function isDefaultSettings(settings: Settings): boolean {
  return SETTINGS_KEYS.every((key) => settings[key] === DEFAULT_SETTINGS[key])
}
