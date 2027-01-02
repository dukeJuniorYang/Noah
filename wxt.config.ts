import { defineConfig } from 'wxt'

export default defineConfig({
  // 源码统一收在 src/：entrypoints 与 components/composables/utils 同级，
  // 自动导入目录也在 src 下（官方约定 components/composables/hooks/utils 免 import）。
  srcDir: 'src',
  // Vue 只服务界面层（entrypoints），core 仍是纯函数，不引框架。
  modules: ['@wxt-dev/module-vue'],
  // sources zip 只给 AMO 复核「能重建出包」用：商店截图是提审材料、不参与构建，
  // 8 张 @2x PNG 让 sources zip 从约 0.7 MB 涨到 6.1 MB（M8-5 引入），这里排除掉。
  zip: {
    excludeSources: ['docs/store/screenshots'],
  },
  // manifest 按目标浏览器分化（N-15）：chrome 出 MV3，firefox 出 MV2 并补固定 gecko id。
  // 没有固定 id 时 Firefox 临时加载每次给新 UUID，storage.local 跟着丢，无法做双目标回归。
  manifest: ({ browser }) => ({
    // 名称与描述取自 public/_locales/<locale>/messages.json（键 extName/extDescription），
    // 浏览器按界面语言解析 __MSG_*__，与 src/utils/copy.ts 走同一份词条表。
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    // 默认语言固定简体中文：未提供对应 locale 时回落到它。
    default_locale: 'zh_CN',
    // storage: 设置持久化（src/runtime/storage.ts）必需；
    // contextMenus: action/page 右键菜单（src/runtime/context-menu.ts）必需；
    // bookmarks: 新标签页 Dock 读取书签树（src/runtime/bookmarks.ts）必需，只读不写；
    // scripting: 插件注入能力（src/runtime/plugin-inject.ts）必需，**只在 MV3 目标声明**——
    //   Firefox 目标是 MV2，没有 scripting API，注入能力在那边保持挂起（见 docs §8.2）。
    // tabs: 标签守护（src/runtime/tab-guard.ts）要三样都靠它——lastAccessed 判断闲置时长、
    //   url 挡特权页、autoDiscardable 读写「允许不允许浏览器自动丢弃这一格」。
    //   Chromium 只在授了 tabs 权限时才填这些字段，否则既判不了闲置、也守不住标签（M7-7）。
    //   用途仅限这三项，不读历史、不做域名清单、不注入页面。
    // alarms / notifications: M7-6 曾经为「周期休眠 + 休眠提醒」声明过，M7-7 取消休眠后
    //   已无任何消费方，两格一并摘掉——没有消费方的权限不该留在 manifest 里。
    // 新增权限须在 PR 说明用途。
    permissions: [
      'storage',
      'contextMenus',
      'bookmarks',
      'tabs',
      ...(browser === 'firefox' ? [] : ['scripting']),
    ],
    // 注入的 host 授权一律走 optional：启用注入型插件时由用户手势授权，
    // 未授权则能力挂起并在详情页标「待授权」，任何阶段都不声明必授的 host_permissions。
    ...(browser === 'firefox' ? {} : { optional_host_permissions: ['<all_urls>'] }),
    // 新标签页入口（src/entrypoints/newtab/，产物 newtab.html）接管浏览器默认新标签页。
    // 只想按 URL 打开、不接管默认新标签页时，删掉这一段即可。
    chrome_url_overrides: {
      newtab: 'newtab.html',
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'noah@futbyte.dev',
              strict_min_version: '115.0',
              // AMO 自 2025-11-03 起要求**新提交**必须声明数据收集范围（Firefox 140 起读取该键），
              // 缺这项会被提交端点挡下。Noah 自身不发任何网络请求、不采集也不外传数据，
              // 故声明 required: ['none']——与 docs/store/privacy.md 的口径逐条一致。
              // 注意：Firefox < 140 只是忽略这个键，不影响安装与运行。
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {}),
  }),
})
