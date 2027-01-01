import { defineConfig } from 'wxt'

export default defineConfig({
  // 源码统一收在 src/：entrypoints 与 components/composables/utils 同级，
  // 自动导入目录也在 src 下（官方约定 components/composables/hooks/utils 免 import）。
  srcDir: 'src',
  // Vue 只服务界面层（entrypoints），core 仍是纯函数，不引框架。
  modules: ['@wxt-dev/module-vue'],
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
    // tabs: 插件休眠行为（src/runtime/tab-suspender.ts）需要 lastAccessed 才能判断闲置时长——
    //   Chromium 只在授了 tabs 权限时才填这个字段，否则 idle-minutes 只是装饰（M7-5）。
    //   用途仅限「读 lastAccessed 与 url 以挡特权页 + discard 后台标签」，不读历史、不读域名清单。
    // alarms: 自动休眠的周期扫描（M7-6）——只有 tab-suspender 启用时注册一个 5 分钟的闹钟，
    //   停用即 clear；没有它，休眠只能靠用户点「立即休眠」。
    // notifications: 清单里的「休眠时提醒」开关（M7-6）——真的睡下标签之后发一条通知；
    //   开关默认关闭，关着时一次都不会发。
    // 新增权限须在 PR 说明用途。
    permissions: [
      'storage',
      'contextMenus',
      'bookmarks',
      'tabs',
      'alarms',
      'notifications',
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
            gecko: { id: 'noah@futbyte.dev', strict_min_version: '115.0' },
          },
        }
      : {}),
  }),
})
