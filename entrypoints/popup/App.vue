<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { buildGreeting } from '../../src/core/greeting'
import { THEME_MODES, type Settings, type ThemeMode } from '../../src/core/settings'
import { request } from '../../src/runtime/messaging'

const themeModes = THEME_MODES

const greeting = ref('')
const enabled = ref(true)
const theme = ref<ThemeMode>('auto')
const status = ref('')

function render(settings: Settings): void {
  greeting.value = buildGreeting(settings.greetingName)
  enabled.value = settings.enabled
  theme.value = settings.theme
}

async function patchSettings(patch: Record<string, unknown>): Promise<void> {
  const response = await request<Settings>({ type: 'settings/patch', patch })

  if (response.ok) {
    render(response.data)
    status.value = '已保存'

    return
  }

  status.value = `保存失败：${response.message}`
}

function onToggleEnabled(event: Event): void {
  const target = event.target as HTMLInputElement

  void patchSettings({ enabled: target.checked })
}

function onChangeTheme(event: Event): void {
  const target = event.target as HTMLSelectElement

  void patchSettings({ theme: target.value as ThemeMode })
}

onMounted(async () => {
  const response = await request<Settings>({ type: 'settings/get' })

  if (response.ok) {
    render(response.data)

    return
  }

  status.value = `读取失败：${response.message}`
})
</script>

<template>
  <main class="popup">
    <h1 class="popup__title">Noah</h1>
    <p id="greeting" class="popup__text">{{ greeting }}</p>
    <label class="popup__row">
      <input id="enabled" type="checkbox" :checked="enabled" @change="onToggleEnabled" />
      <span>启用扩展</span>
    </label>
    <label class="popup__row">
      <span>主题</span>
      <select id="theme" :value="theme" @change="onChangeTheme">
        <option v-for="mode in themeModes" :key="mode" :value="mode">{{ mode }}</option>
      </select>
    </label>
    <p id="status" class="popup__status">{{ status }}</p>
  </main>
</template>
