import { localizedText, type PluginLocale } from './plugin-abilities'
import type { PluginTone, PluginView, WidgetKind } from './plugins'

/**
 * 插件小组件（M5-7）：把「已启用的 widget 能力」翻译成新标签页能直接渲染的条目。
 *
 * 与主题、命令、注入三类能力同一个写法——能力判断全在 core 的纯函数里，页面只负责渲染：
 * - 只有 `state === 'enabled'` 的插件贡献小组件（未安装 / 已停用都不出现）；
 * - 顺序沿用清单顺序（`views` 本身就是清单顺序），同一插件内按 capability 声明顺序；
 * - 标题取能力自带的双语 `title`，不拿插件名冒充——一个插件可以声明多个小组件。
 *
 * `kind` 决定小组件画什么：`focus` 只读镜像宿主专注剩余，`note` 读宿主便签存储
 * （M7-4 起只剩这两种——`clock` 因无任何插件声明而收敛，见 `WIDGET_KINDS`）。
 * 插件不执行代码，所以「小组件内容」只能由宿主按 `kind` 决定，清单只能选种类与标题。
 */

export interface PluginWidgetEntry {
  /** 渲染 key，同时用作 `data-plugin-widget` 的值：`<插件 id>:<种类>`。 */
  readonly key: string
  readonly pluginId: string
  readonly pluginName: string
  readonly kind: WidgetKind
  /** 能力标题的当前语言文本（清单里的 `capabilities[].title`）。 */
  readonly title: string
  readonly tone: PluginTone
  readonly mark: string
}

export function resolvePluginWidgets(
  views: readonly PluginView[],
  locale: PluginLocale,
): PluginWidgetEntry[] {
  const entries: PluginWidgetEntry[] = []

  for (const view of views) {
    if (view.state !== 'enabled') {
      continue
    }

    for (const capability of view.capabilities) {
      if (capability.kind !== 'widget') {
        continue
      }

      entries.push({
        key: `${view.id}:${capability.widget}`,
        pluginId: view.id,
        pluginName: view.name,
        kind: capability.widget,
        title: localizedText(capability.title, locale),
        tone: view.tone,
        mark: view.mark,
      })
    }
  }

  return entries
}

/** note 小组件要显示的两个事实：条数 + 最新一条（存储里按时间正序追加）。 */
export interface NoteWidgetFacts {
  readonly count: number
  readonly latest: string | null
}

export function noteWidgetFacts(notes: readonly { readonly text: string }[]): NoteWidgetFacts {
  if (notes.length === 0) {
    return { count: 0, latest: null }
  }

  return { count: notes.length, latest: notes[notes.length - 1]?.text ?? null }
}
