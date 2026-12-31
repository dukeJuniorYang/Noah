import { createApp } from 'vue'

import '@/assets/tokens.css'
import '@/assets/macdock.css'

import App from './App.vue'

// 市场页入口只做挂载：页面只读设置（用于跟随主题），不写设置，橱窗数据全部是本地静态内容。
createApp(App).mount('#app')
