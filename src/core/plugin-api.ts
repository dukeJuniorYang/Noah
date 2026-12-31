import {
  type CommandAction,
  type HostServiceId,
  type PluginApiKind,
  type PluginView,
} from './plugins'
import { buildPluginCommands, localizedText, type PluginLocale } from './plugin-abilities'

/**
 * 插件间 API 的**解析层**：把 `provides` / `consumes` 声明解析成运行期可执行的东西。
 *
 * 设计前提（别绕过去）：插件不执行代码，所以「调用别人的 API」不是函数调用，而是
 * **宿主替消费方执行提供方声明的端点**——`command` 触发宿主动作，`service` 执行宿主服务。
 * 这里只做纯函数解析，绝不碰 I/O。
 */

export interface PluginApiResolution {
  readonly api: string
  readonly providerId: string
  readonly kind: PluginApiKind
  /** 仅 `command` 有值。 */
  readonly action: CommandAction | null
  /** 仅 `service` 有值。 */
  readonly service: HostServiceId | null
  /** 消费方在 `consumes` 里预先声明的入参；没声明就是 `null`。 */
  readonly input: string | null
  readonly title: string
}

export interface PluginApiUnresolved {
  readonly api: string
  readonly reason: 'missing-provider' | 'provider-disabled'
}

export interface PluginApiBinding {
  readonly consumerId: string
  readonly resolved: readonly PluginApiResolution[]
  readonly unresolved: readonly PluginApiUnresolved[]
}

/** 提供方 id → 端点表；只收 provides 非空的插件。 */
function indexProviders(views: readonly PluginView[]): Map<string, PluginView> {
  const providers = new Map<string, PluginView>()

  for (const view of views) {
    for (const endpoint of view.provides) {
      providers.set(endpoint.api, view)
    }
  }

  return providers
}

/**
 * 解析全部 `consumes`。
 *
 * 未解析分两种且在界面上要区别对待：提供方根本不在注册表里是**打包事故**（构建期就该拦住），
 * 提供方在但被停用是**正常状态**（用户停的，消费方那一段先不出现即可）。
 */
export function resolvePluginApis(
  views: readonly PluginView[],
  locale: PluginLocale,
): PluginApiBinding[] {
  const providers = indexProviders(views)
  const bindings: PluginApiBinding[] = []

  for (const view of views) {
    if (view.consumes.length === 0) {
      continue
    }

    const resolved: PluginApiResolution[] = []
    const unresolved: PluginApiUnresolved[] = []

    for (const reference of view.consumes) {
      const provider = providers.get(reference.api)

      if (!provider) {
        unresolved.push({ api: reference.api, reason: 'missing-provider' })
        continue
      }

      if (provider.state !== 'enabled') {
        unresolved.push({ api: reference.api, reason: 'provider-disabled' })
        continue
      }

      const endpoint = provider.provides.find((item) => item.api === reference.api)

      if (!endpoint) {
        unresolved.push({ api: reference.api, reason: 'missing-provider' })
        continue
      }

      resolved.push({
        api: reference.api,
        providerId: provider.id,
        kind: endpoint.kind,
        action: endpoint.kind === 'command' ? endpoint.action : null,
        service: endpoint.kind === 'service' ? endpoint.service : null,
        input: reference.input ?? null,
        title: localizedText(endpoint.title, locale),
      })
    }

    // 消费方自己停着也记账：界面据此说「链条已就绪，启用后可用」，但不会真的出菜单项。
    bindings.push({ consumerId: view.id, resolved, unresolved })
  }

  return bindings
}

export interface PluginApiMenuChild {
  readonly menuId: string
  readonly api: string
  readonly providerId: string
  readonly kind: PluginApiKind
  readonly action: CommandAction | null
  readonly service: HostServiceId | null
  readonly input: string | null
  readonly title: string
}

export interface PluginApiCommandChain {
  readonly menuId: string
  readonly pluginId: string
  readonly action: CommandAction
  readonly title: string
  readonly children: readonly PluginApiMenuChild[]
}

/** 子菜单 id：`noah:plugin:<消费者>:api:<api 名>`，与插件自身的 `<pluginMenuId>` 前缀不冲突。 */
export function pluginApiMenuId(consumerMenuId: string, api: string): string {
  return `${consumerMenuId}:api:${api}`
}

export interface PluginApiMenuTarget {
  readonly consumerId: string
  readonly providerId: string
  readonly api: string
  readonly kind: PluginApiKind
  readonly action: CommandAction | null
  readonly service: HostServiceId | null
  readonly input: string | null
}

/** 点击一个子菜单项 → 该执行谁的端点（`command` 走动作，`service` 走宿主服务）。 */
export function resolvePluginApiMenuTarget(
  menuId: string,
  chains: readonly PluginApiCommandChain[],
): PluginApiMenuTarget | null {
  for (const chain of chains) {
    for (const child of chain.children) {
      if (child.menuId === menuId) {
        return {
          consumerId: chain.pluginId,
          providerId: child.providerId,
          api: child.api,
          kind: child.kind,
          action: child.action,
          service: child.service,
          input: child.input,
        }
      }
    }
  }

  return null
}

/**
 * 只给**已启用**且声明了 command 能力的插件建顶层菜单项；子项来自其 `consumes` 中
 * 已解析成功（提供方 enabled）的部分。没有任何子项时照旧是一个可点的单项。
 */
export function buildPluginApiCommandChains(
  views: readonly PluginView[],
  locale: PluginLocale,
): PluginApiCommandChain[] {
  const bindings = new Map(
    resolvePluginApis(views, locale).map((binding) => [binding.consumerId, binding]),
  )

  return buildPluginCommands(views, locale).map((command) => {
    const binding = bindings.get(command.pluginId)

    return {
      menuId: command.menuId,
      pluginId: command.pluginId,
      action: command.action,
      title: command.title,
      children:
        binding?.resolved.map((item) => ({
          menuId: pluginApiMenuId(command.menuId, item.api),
          api: item.api,
          providerId: item.providerId,
          kind: item.kind,
          action: item.action,
          service: item.service,
          input: item.input,
          title: item.title,
        })) ?? [],
    }
  })
}

/**
 * 消费方能不能调某个 API——协议入口的准入判定（纯函数，方便单测与 runtime 复用）。
 *
 * 五种拒绝各有含义，别合并：消费方没装/停用、没声明这条引用、提供方不存在、
 * 提供方停用、端点不是 `service`（想拿返回值却给了动作）。
 */
export type ApiCallRejection =
  | 'unknown-consumer'
  | 'consumer-disabled'
  | 'not-consumed'
  | 'unknown-provider'
  | 'provider-disabled'
  | 'not-service'

export type ApiCallPlan =
  | {
      readonly ok: true
      readonly consumerId: string
      readonly providerId: string
      readonly api: string
      readonly service: HostServiceId
      readonly input: string | null
    }
  | { readonly ok: false; readonly reason: ApiCallRejection }

export function planApiCall(
  views: readonly PluginView[],
  consumerId: string,
  api: string,
): ApiCallPlan {
  const consumer = views.find((view) => view.id === consumerId)

  // 未安装（`available`）与「装了但停用」必须分开：前者是调用方搞错了 id，
  // 后者是调用方自己的选择，回 `forbidden` 才有意义。
  if (!consumer || consumer.state === 'available') {
    return { ok: false, reason: 'unknown-consumer' }
  }

  if (consumer.state !== 'enabled') {
    return { ok: false, reason: 'consumer-disabled' }
  }

  const reference = consumer.consumes.find((item) => item.api === api)

  if (!reference) {
    return { ok: false, reason: 'not-consumed' }
  }

  const provider = views.find((view) => view.provides.some((item) => item.api === api))

  if (!provider) {
    return { ok: false, reason: 'unknown-provider' }
  }

  if (provider.state !== 'enabled') {
    return { ok: false, reason: 'provider-disabled' }
  }

  const endpoint = provider.provides.find((item) => item.api === api)

  if (!endpoint || endpoint.kind !== 'service') {
    return { ok: false, reason: 'not-service' }
  }

  return {
    ok: true,
    consumerId,
    providerId: provider.id,
    api,
    service: endpoint.service,
    input: reference.input ?? null,
  }
}
