import {
  errorResponse,
  okResponse,
  type RequestMessage,
  type ResponseMessage,
} from '@/core/protocol'
import { buildPluginApiCommandChains, planApiCall } from '@/core/plugin-api'
import { applySettingsPatch } from '@/core/settings'
import { currentPluginLocale } from '@/utils/locale'
import { installContextMenus, registerContextMenuHandlers } from '@/runtime/context-menu'
import { onRequest } from '@/runtime/messaging'
import { createNoteRepository, normalizeNotes } from '@/runtime/note-storage'
import { runHostService } from '@/runtime/plugin-host-services'
import { syncPluginInjections } from '@/runtime/plugin-inject'
import { createPluginRepository, pluginItem } from '@/runtime/plugin-storage'
import { createSettingsRepository, migrateLegacySettings, settingsItem } from '@/runtime/storage'
import { clampIdleMinutes, GUARD_PLUGIN_ID, guardSettingsOf } from '@/core/tab-guard'
import { digestTabs, guardTabById, runTabGuard } from '@/runtime/tab-guard'

/**
 * 构建目标指纹（N-15）：WXT 在构建期注入 `import.meta.env.BROWSER` / `MANIFEST_VERSION`，
 * 运行时打出来才能在控制台直接分辨「当前跑的是 chrome-mv3 还是 firefox-mv2」。
 */
const BUILD_TARGET = {
  browser: import.meta.env.BROWSER,
  manifestVersion: Number(import.meta.env.MANIFEST_VERSION),
} as const

export default defineBackground(() => {
  const settings = createSettingsRepository()
  const plugins = createPluginRepository()
  const notes = createNoteRepository()

  console.info(
    `[Noah] build target browser=${BUILD_TARGET.browser} manifest=v${BUILD_TARGET.manifestVersion}`,
  )

  // 启动顺序：先把旧键迁到 `local:noahSettings`，再按真实设置与插件安装态建右键菜单，
  // 最后按安装态 + 已授 origin 重建注入注册（MV2 上这一步直接返回 supported=false）。
  void (async () => {
    const migrated = await migrateLegacySettings()

    if (migrated === 'migrated') {
      console.info('[Noah] 设置已从 noah:settings 迁移到 local:noahSettings')
    }

    await installContextMenus(settings, plugins)
    await syncPluginInjections(await plugins.list())
    await syncTabGuard()
  })()

  /**
   * 标签守护的接线（M7-7）：插件启用且「阻止自动丢弃」开着时，给存量标签补上守护。
   *
   * 与上一代最大的不同是**没有任何周期任务**：不注册闹钟、不需要 `alarms` 权限，
   * 唤醒只由真实事件触发（启动、插件状态变化、新标签出现）。这也是这一版把
   * `alarms` / `notifications` 两格权限整格摘掉的原因——没有消费方就不该声明。
   */
  async function syncTabGuard(): Promise<void> {
    const views = await plugins.list()
    const guard = views.find((item) => item.id === GUARD_PLUGIN_ID)

    if (guard?.state !== 'enabled') {
      return
    }

    const guardView = guardSettingsOf(guard.settings)

    if (guardView.protect) {
      await runTabGuard(guardView)
    }
  }

  /**
   * 新标签的守护：`onCreated` 拿到 id 就补一次，`onUpdated` 只在 `url` 变化时补——
   * 后者覆盖「新开页面先 about:blank 再导航」与「同标签换站点」两种情况，
   * 其余 `onUpdated`（标题、favicon、状态）没必要重复设。
   */
  browser.tabs.onCreated.addListener((tab) => {
    void guardTabById(tab.id)
  })

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (typeof changeInfo.url === 'string') {
      void guardTabById(tabId)
    }
  })

  // 浏览器启动与扩展装/更时重算一次：插件的启用态可能在别的 profile 里已经变了。
  browser.runtime.onStartup?.addListener(() => {
    void syncTabGuard()
  })
  browser.runtime.onInstalled?.addListener(() => {
    void syncTabGuard()
  })

  registerContextMenuHandlers(settings, plugins)

  // 任何来源（popup / options / 右键菜单）写了设置，都同步菜单勾选态。
  settingsItem.watch(() => {
    void installContextMenus(settings, plugins)
  })

  // 插件装 / 启 / 停 / 卸（市场页或右键菜单触发）后，插件命令项跟着出现或消失，
  // 注入注册也跟着重建——停用即注销是「停用等于能力撤销」在注入侧的表现。
  pluginItem.watch(() => {
    void installContextMenus(settings, plugins)
    void plugins.list().then((views) => syncPluginInjections(views))
    // 启用 / 停用 / 卸载同步决定守护在不在——停用后不该再往标签上写 autoDiscardable。
    void syncTabGuard()
  })

  // 授权 / 撤销发生在市场页的手势里，但注册表在 background：监听权限变化后重建，
  // 这样「点了允许」与「去浏览器设置里收回」两个方向都能立即生效。
  browser.permissions.onAdded.addListener(() => {
    void plugins.list().then((views) => syncPluginInjections(views))
  })
  browser.permissions.onRemoved.addListener(() => {
    void plugins.list().then((views) => syncPluginInjections(views))
  })

  onRequest(async (message: RequestMessage): Promise<ResponseMessage> => {
    switch (message.type) {
      case 'ping':
        return okResponse({ pong: Date.now() })

      case 'settings/get':
        return okResponse(await settings.read())

      case 'settings/patch': {
        const current = await settings.read()

        return okResponse(await settings.write(applySettingsPatch(current, message.patch)))
      }

      case 'plugins/get':
        return okResponse({ plugins: await plugins.list() })

      case 'plugins/action': {
        const result = await plugins.apply(message.id, message.action)

        if (!result) {
          return errorResponse('bad_request', `未知插件：${message.id}`)
        }

        return okResponse({ plugin: result.view, applied: result.applied })
      }

      // 插件配置写入：值的合规性由 core 判定，仓储只把「不合规」翻成 bad_request。
      // 界面拿到的是「写完之后」的完整视图，不用再发一次 plugins/get。
      case 'plugins/settings/set': {
        const result = await plugins.setSetting(message.id, message.key, message.value)

        if (!result) {
          return errorResponse(
            'bad_request',
            `${message.id} 未声明配置项 ${message.key}，或值不符合该项的类型与范围`,
          )
        }

        return okResponse({ plugin: result.view, applied: result.applied })
      }

      // 插件配置恢复默认：整段清掉、值回到清单声明的 default，语义等同「用户从没改过」。
      // `applied=false` 表示本来就没有自定义值，界面据此不必提示「已恢复」。
      case 'plugins/settings/reset': {
        const result = await plugins.resetSettings(message.id)

        if (!result) {
          return errorResponse('bad_request', `未找到插件 ${message.id}`)
        }

        return okResponse({ plugin: result.view, applied: result.applied })
      }

      // 撤销卸载（M7-3）：只有「5 秒内、且就是刚卸掉的那一个」能还回来，
      // 记录与配置一起还；超时 / id 不匹配 / 已经装回来一律 bad_request。
      case 'plugins/undo': {
        const restored = await plugins.restore(message.id)

        if (!restored) {
          return errorResponse(
            'bad_request',
            `${message.id} 已超出撤销窗口，或不等同于刚卸载的那一个`,
          )
        }

        return okResponse({ plugin: restored.view, applied: restored.applied })
      }

      // 便签管理面（M7-2）：列表给设置中心，删除 / 清空都回带被删的那几条，
      // 页面据此做 5 秒撤销（撤销走 notes/restore 并回，位置按原始写入时间恢复）。
      case 'notes/list':
        return okResponse({ notes: await notes.list() })

      case 'notes/remove': {
        const result = await notes.remove(message.id)

        if (!result.removed) {
          return errorResponse('bad_request', `没有这条便签：${message.id}`)
        }

        return okResponse({ removed: result.removed, count: result.count })
      }

      case 'notes/clear':
        return okResponse(await notes.clear())

      case 'notes/restore':
        return okResponse(await notes.restore(normalizeNotes(message.records)))

      // 标签守护（M7-7）：`tabs/guard` 只回盘点数（打开设置页看一眼，不动浏览器状态），
      // `tabs/protect` 才真的把所有普通标签设成「不被自动丢弃」。阈值缺省时读 tab-suspender
      // 自己的 `idle-minutes`，有值时只用于这一次（真机钉时间，不写回配置）。
      case 'tabs/guard':
      case 'tabs/protect': {
        const views = await plugins.list()
        const guardView = views.find((item) => item.id === GUARD_PLUGIN_ID)
        const settings = guardSettingsOf(guardView?.settings)
        const idleMinutes = message.idleMinutes ?? clampIdleMinutes(settings.idleMinutes)
        const merged = { ...settings, idleMinutes }

        if (message.type === 'tabs/guard') {
          const digest = await digestTabs(merged)

          return okResponse({ ...digest, idleMinutes })
        }

        return okResponse(await runTabGuard(merged))
      }

      // 已启用插件当前应出现在右键菜单里的命令项：菜单本身不可枚举，这里给出宿主侧的
      // 权威清单，既是给未来界面用的只读接口，也让真机断言能验证「停用即消失」。
      case 'plugins/commands':
        return okResponse({
          commands: buildPluginApiCommandChains(await plugins.list(), currentPluginLocale()),
        })

      // 插件间 API 的服务端点：准入判定全在 `planApiCall`（纯函数），这里只把结果翻成
      // 协议错误码并执行服务。入参不来自请求——它只能来自消费方清单里声明的 `input`。
      case 'plugins/api': {
        const views = await plugins.list()
        const plan = planApiCall(views, message.consumerId, message.api)

        if (!plan.ok) {
          switch (plan.reason) {
            case 'consumer-disabled':
              return errorResponse('forbidden', `调用方 ${message.consumerId} 当前停用`)
            case 'not-consumed':
              return errorResponse('forbidden', `${message.consumerId} 未声明调用 ${message.api}`)
            case 'not-service':
              return errorResponse('forbidden', `${message.api} 不是服务端点，请走 plugins/action`)
            case 'missing-setting':
              // 清单校验已经拦过一次；能走到这里说明运行时清单与存储不同源，必须报错而不是发半截文案。
              return errorResponse(
                'bad_request',
                `${message.consumerId} 对 ${message.api} 的入参模板引用了未声明的配置项`,
              )
            case 'provider-disabled':
              return errorResponse('provider_disabled', `${message.api} 的提供方当前停用`)
            default:
              return errorResponse('bad_request', `无法解析 ${message.consumerId} → ${message.api}`)
          }
        }

        const result = await runHostService(plan.service, {
          settings: await settings.read(),
          views,
          input: plan.input,
          source: plan.providerId,
          notes,
        })

        if (!result.ok) {
          return errorResponse(
            'bad_request',
            result.error === 'input-required'
              ? `${message.api} 需要消费方在清单里声明 input`
              : `${message.api} 的服务未内置`,
          )
        }

        return okResponse({ providerId: plan.providerId, value: result.value })
      }

      default:
        return errorResponse('bad_request', '未处理的消息类型')
    }
  })

  console.log('[Noah] background ready', browser.runtime.id)
})
