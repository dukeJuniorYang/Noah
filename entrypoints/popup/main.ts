import { buildGreeting } from '../../src/core/greeting'
import { THEME_MODES, type Settings, type ThemeMode } from '../../src/core/settings'
import { request } from '../../src/runtime/messaging'

const greetingEl = document.querySelector<HTMLParagraphElement>('#greeting')
const enabledEl = document.querySelector<HTMLInputElement>('#enabled')
const themeEl = document.querySelector<HTMLSelectElement>('#theme')
const statusEl = document.querySelector<HTMLParagraphElement>('#status')

function setStatus(text: string): void {
  if (statusEl) {
    statusEl.textContent = text
  }
}

function renderThemeOptions(): void {
  if (!themeEl) {
    return
  }

  const options = THEME_MODES.map((mode) => {
    const option = document.createElement('option')

    option.value = mode
    option.textContent = mode

    return option
  })

  themeEl.replaceChildren(...options)
}

function render(settings: Settings): void {
  if (greetingEl) {
    greetingEl.textContent = buildGreeting(settings.greetingName)
  }

  if (enabledEl) {
    enabledEl.checked = settings.enabled
  }

  if (themeEl) {
    themeEl.value = settings.theme
  }
}

async function patchSettings(patch: Record<string, unknown>): Promise<void> {
  const response = await request<Settings>({ type: 'settings/patch', patch })

  if (response.ok) {
    render(response.data)
    setStatus('已保存')

    return
  }

  setStatus(`保存失败：${response.message}`)
}

async function bootstrap(): Promise<void> {
  renderThemeOptions()

  const response = await request<Settings>({ type: 'settings/get' })

  if (response.ok) {
    render(response.data)

    return
  }

  setStatus(`读取失败：${response.message}`)
}

if (enabledEl) {
  enabledEl.addEventListener('change', () => {
    void patchSettings({ enabled: enabledEl.checked })
  })
}

if (themeEl) {
  themeEl.addEventListener('change', () => {
    void patchSettings({ theme: themeEl.value as ThemeMode })
  })
}

void bootstrap()
