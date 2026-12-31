import { hostServiceSpec, settingsSnapshot, themeSnapshot } from '@/core/plugin-host-services'
import type { HostServiceId, PluginView } from '@/core/plugins'
import type { Settings } from '@/core/settings'
import type { NoteRepository } from './note-storage'

/**
 * 宿主服务的执行层：把纯投影（core）与真实 I/O（设置快照、插件视图、便签存储）拼起来。
 *
 * 之所以拆两层，是因为副作用只在这里、可以被 fakeBrowser 覆盖测试；投影在 core 里纯函数化，
 * 两侧口径必然一致（尤其 `theme.read` 直接复用主题合并逻辑，不另写一套）。
 */

export type HostServiceFailure = 'input-required' | 'unsupported'

export type HostServiceResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: HostServiceFailure }

export interface HostServiceContext {
  readonly settings: Settings
  readonly views: readonly PluginView[]
  /** 消费方在 `consumes` 里声明的入参；无参服务忽略它。 */
  readonly input: string | null
  /** 调用来源（提供方 id）：写便签时记进 `source`，便于日后在界面上标出处。 */
  readonly source: string
  readonly notes: NoteRepository
}

export async function runHostService(
  service: HostServiceId,
  context: HostServiceContext,
): Promise<HostServiceResult> {
  switch (service) {
    case 'settings.read':
      return { ok: true, value: settingsSnapshot(context.settings) }

    case 'theme.read':
      return { ok: true, value: themeSnapshot(context.views) }

    case 'notes.append': {
      // 规格说它要入参：没有就明确拒绝，别替调用方编一段文案写进去
      const text = hostServiceSpec(service).needsInput ? (context.input?.trim() ?? '') : ''

      if (text.length === 0) {
        return { ok: false, error: 'input-required' }
      }

      return { ok: true, value: await context.notes.append(text, context.source) }
    }

    default:
      // 白名单是封闭的；类型收窄到这里说明常量表与 switch 脱节
      return { ok: false, error: 'unsupported' }
  }
}
