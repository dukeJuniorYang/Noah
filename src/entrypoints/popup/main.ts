import { createApp } from 'vue'

import '@/assets/tokens.css'
import '@/assets/macdock.css'

import { mountPluginTheme } from '@/runtime/plugin-theme'

import App from './App.vue'

// popup 入口只做挂载；界面状态与消息往返在 App.vue 与 composables，业务判断仍在 src/core。
mountPluginTheme()
createApp(App).mount('#app')
