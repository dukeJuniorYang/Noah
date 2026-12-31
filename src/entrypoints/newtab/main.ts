import { createApp } from 'vue'

import '@/assets/tokens.css'
import '@/assets/macdock.css'

import { mountPluginTheme } from '@/runtime/plugin-theme'

import App from './App.vue'

// 新标签页入口只做挂载：书签读取、搜索筛选与时钟刷新都在 App.vue 与其组合式函数里完成。
mountPluginTheme()
createApp(App).mount('#app')
