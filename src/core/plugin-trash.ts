import type { PluginSettingValue } from './plugin-settings'
import type { PluginRecord } from './plugins'

/**
 * 卸载撤销（M7-3）：卸载是**唯一不可逆**的插件动作（装 / 启 / 停都能再来一次），
 * 误点一次就同时丢掉配置和安装时间。这一层把「刚卸掉的那一份」暂存 5 秒，
 * 期间可以原样还回去。
 *
 * 设计上只留**一格**（最后一次卸载），理由与 `UndoBar` 一致：撤销是「手滑兜底」，
 * 不是回收站。两件事必须一起还，否则「记录回来了、配置丢了」比不撤销更难解释：
 *
 * - `PluginRecord`：版本、启用态、安装时间——还回去以后左栏项的位置与徽章自动复原；
 * - `settings`：该插件那一段配置值——卸载时被 `clearPluginSettings` 清掉，这里留一份副本。
 *
 * 过期判定放在纯函数里（`isTrashRestorable`），**不做后台定时器**：MV3 的 service worker
 * 随时会被回收，靠 `setTimeout` 清一格内存状态既不可靠也没必要——读取时按 `expiresAt`
 * 判一次就够，过期的那一份在下一次插件动作或下一次卸载时被覆盖。
 */

export const PLUGIN_TRASH_STORAGE_KEY = 'local:noahPluginsTrash'

/** 撤销窗口：与设置页 `UndoBar` 的默认 5 秒同口径（用户不必记两个数字）。 */
export const PLUGIN_TRASH_UNDO_MS = 5_000

export interface PluginTrashEntry {
  readonly pluginId: string
  readonly record: PluginRecord
  readonly settings: Readonly<Record<string, PluginSettingValue>>
  /** 卸载时间；`expiresAt = removedAt + PLUGIN_TRASH_UNDO_MS`。 */
  readonly removedAt: number
}

export interface PluginTrashState {
  readonly schemaVersion: 1
  readonly entry: PluginTrashEntry | null
}

export const EMPTY_PLUGIN_TRASH: PluginTrashState = { schemaVersion: 1, entry: null }

/** 存储里那一坨可能是旧版本 / 手改过的，读出来先过滤，别让脏数据带崩卸载流程。 */
export function normalizePluginTrash(raw: unknown): PluginTrashState {
  if (typeof raw !== 'object' || raw === null) {
    return EMPTY_PLUGIN_TRASH
  }

  const entry = (raw as { entry?: unknown }).entry

  if (typeof entry !== 'object' || entry === null) {
    return EMPTY_PLUGIN_TRASH
  }

  const candidate = entry as Partial<PluginTrashEntry>
  const record = candidate.record

  if (
    typeof candidate.pluginId !== 'string' ||
    typeof candidate.removedAt !== 'number' ||
    typeof record !== 'object' ||
    record === null ||
    typeof record.version !== 'string' ||
    typeof record.enabled !== 'boolean' ||
    typeof record.installedAt !== 'number'
  ) {
    return EMPTY_PLUGIN_TRASH
  }

  return {
    schemaVersion: 1,
    entry: {
      pluginId: candidate.pluginId,
      record: { version: record.version, enabled: record.enabled, installedAt: record.installedAt },
      settings:
        typeof candidate.settings === 'object' && candidate.settings !== null
          ? (candidate.settings as Record<string, PluginSettingValue>)
          : {},
      removedAt: candidate.removedAt,
    },
  }
}

/** 还来得及撤销吗：只看时间窗，且必须就是这台机器上刚卸掉的那一个插件。 */
export function isTrashRestorable(state: PluginTrashState, pluginId: string, now: number): boolean {
  const entry = state.entry

  if (!entry || entry.pluginId !== pluginId) {
    return false
  }

  return now - entry.removedAt <= PLUGIN_TRASH_UNDO_MS
}

/** 写一格新的撤销记录（新的卸载直接覆盖旧的：只留最后一次）。 */
export function writePluginTrash(entry: PluginTrashEntry): PluginTrashState {
  return { schemaVersion: 1, entry }
}
