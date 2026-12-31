import { createApp } from 'vue'

import '@/assets/tokens.css'
import '@/assets/macdock.css'

import { mountPluginTheme } from '@/runtime/plugin-theme'

import App from './App.vue'

// options 入口只做挂载；设置读写与撤销状态机在 composables/useSettings.ts。
mountPluginTheme()
createApp(App).mount('#app')
