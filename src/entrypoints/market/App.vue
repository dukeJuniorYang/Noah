<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import type { PluginCapability, PluginView } from '@/core/plugins'
import { isUpdateAvailable } from '@/core/plugins'
import type { PluginSettingValue } from '@/core/plugin-settings'
import PluginSettings from '@/components/PluginSettings.vue'
import { usePlugins } from '@/composables/usePlugins'
import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import { copy } from '@/utils/copy'

const { settings, load: loadSettings } = useSettings()

// 市场页不提供设置控件，但整页配色必须跟随用户的主题选择，所以只读一次设置。
useThemeMode(settings)

const {
  visible,
  installedCount,
  updatableCount,
  selected,
  busyId,
  notice,
  tab,
  query,
  installedOnly,
  load,
  open,
  close,
  apply,
  setSetting,
  resetSettings,
  customizedCountOf,
  primaryActionOf,
  canUninstall,
  canUpdate,
  toggleActionOf,
  apiBindingOf,
  summaryOf,
  localizedText,
  capabilityLabel,
  injectState,
  undoPlugin,
  undoUninstall,
  closeUndo,
} = usePlugins()

onMounted(async () => {
  // 从设置页「已安装插件 N 个」进来时带着筛选意图（market.html?installed=1）
  if (window.location.search.includes('installed=1')) {
    installedOnly.value = true
  }

  await Promise.all([loadSettings(), load()])

  // 深链直接打开某个插件详情（market.html?plugin=<id>）：设置页的「插件配置」入口
  // 用它把用户送到具体那一条插件的配置段，而不是让用户自己再找一遍。
  const wanted = new window.URLSearchParams(window.location.search).get('plugin')

  if (wanted) {
    const target = visible.value.find((view) => view.id === wanted)

    if (target) {
      open(target)
    }
  }

  window.addEventListener('keydown', onKeydown)
  // 供真机脚本判断首屏就绪（与 options 页同口径）
  document.documentElement.dataset.noahReady = '1'
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  // 撤销入口的计时器跟着页面走：关掉详情或离开市场都不该留一个指向已消失插件的按钮。
  closeUndo()
})

/** 应用图标：顶栏左侧 20px 品牌标，与 popup 一致直接用打包后的扩展图标。 */
const appIcon = browser.runtime.getURL('/icon-128.png')

/**
 * 市场页展示随包清单派生的插件视图（`plugins/get`），不再写死示例数据。
 * 轮播与快捷入口仍是静态导览，文案取自 copy.market。
 */
type SlideTone = 'is-blue' | 'is-green' | 'is-violet' | 'is-amber' | 'is-ink'

type Slide = { title: string; hint: string; tone: SlideTone; mark: string }

const SLIDE_TONES: SlideTone[] = ['is-blue', 'is-green', 'is-violet', 'is-amber', 'is-ink']
const SLIDE_MARKS = ['R', 'T', 'P', 'G', 'C']
/** 入口卡的图标：参考图三张卡就是彩色图形，数字在这版式里偏素，改用 emoji 承接同等的视觉重量。 */
const SHORTCUT_MARKS = ['🔥', '🎨', '🚀']

const SLIDES: Slide[] = copy.market.slides.map((slide, index) => ({
  title: slide.title,
  hint: slide.hint,
  tone: SLIDE_TONES[index] ?? 'is-blue',
  mark: SLIDE_MARKS[index] ?? 'N',
}))

type MarketTab = 'discover' | 'extensions' | 'themes'

type Section = { id: Exclude<MarketTab, 'discover'>; title: string; cards: PluginView[] }

const TABS: { id: MarketTab; label: string }[] = [
  { id: 'discover', label: copy.market.tabs.discover },
  { id: 'extensions', label: copy.market.tabs.extensions },
  { id: 'themes', label: copy.market.tabs.themes },
]

/** 发现页两组都出，扩展/主题页只出本组；组内保持清单原序。 */
const visibleSections = computed<Section[]>(() => {
  const sections: Section[] = []

  if (tab.value !== 'themes') {
    sections.push({
      id: 'extensions',
      title: copy.market.sectionFeatured,
      cards: visible.value.filter((view) => view.category === 'extension'),
    })
  }

  if (tab.value !== 'extensions') {
    sections.push({
      id: 'themes',
      title: copy.market.sectionThemes,
      cards: visible.value.filter((view) => view.category === 'theme'),
    })
  }

  return sections.filter((section) => section.cards.length > 0)
})

const hasResults = computed(() => visible.value.length > 0)

/** 「只看已安装」但在没有安装记录时空态换一句更贴切的说明。 */
const emptyText = computed(() =>
  installedOnly.value && installedCount.value === 0
    ? copy.market.installedEmpty
    : copy.market.empty,
)

const activeSlide = ref(0)
const track = ref<HTMLElement | null>(null)

/** 单步位移 = 一张卡片宽 + 轨道间距，箭头与圆点共用，避免两处各写一份间距常量。 */
function stepWidth(): number {
  const el = track.value
  const first = el?.firstElementChild
  if (!el || !(first instanceof HTMLElement)) return 0
  return first.offsetWidth + 16
}

function goToSlide(index: number): void {
  const el = track.value
  if (!el) return
  const total = SLIDES.length
  const next = ((index % total) + total) % total
  activeSlide.value = next
  el.scrollTo({ left: next * stepWidth(), behavior: 'smooth' })
}

/** 手动拖动或滚轮横滚时同步圆点，避免指示器与画面脱节。 */
function syncSlide(): void {
  const el = track.value
  const width = stepWidth()
  if (!el || width === 0) return
  const index = Math.round(el.scrollLeft / width)
  activeSlide.value = Math.min(SLIDES.length - 1, Math.max(0, index))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && selected.value) {
    close()
  }
}

function userLabel(count: number): string {
  return copy.market.users.replace('{count}', count.toLocaleString())
}

function toggleInstalledOnly(): void {
  installedOnly.value = !installedOnly.value
}

/** 卡片的角标：只有装过才有；可更新优先，停用态与启用态区分颜色而不是换形状。 */
function badgeText(view: PluginView): string {
  if (isUpdateAvailable(view)) {
    return copy.market.badgeUpdate
  }

  return view.state === 'enabled' ? copy.market.badgeInstalled : copy.market.badgeDisabled
}

/** 详情里的「已装 vX → vY」提示，只在确有更新时出现。 */
function installedVersionOf(view: PluginView): string {
  return copy.market.detail.installedVersion.replace('{version}', view.installedVersion ?? '')
}

function capabilityTitle(capability: PluginCapability): string {
  // command / widget 带清单里的双语标题；theme 与 inject 的细节对用户没意义，只留能力行本身
  return capability.kind === 'command' || capability.kind === 'widget'
    ? localizedText(capability.title)
    : ''
}

function permissionLabel(permission: string): string {
  return permission.startsWith('host:') ? copy.market.permissionHostAll : permission
}

function versionOf(view: PluginView): string {
  return `v${view.version}`
}

/** 配置段只有在插件启用时才可写：未安装与已停用一律只读（值仍可见）。 */
function settingsEditable(view: PluginView): boolean {
  return view.state === 'enabled'
}

function changeSetting(key: string, value: PluginSettingValue): void {
  const view = selected.value

  if (!view || !settingsEditable(view) || busyId.value !== null) {
    return
  }

  void setSetting(view, key, value)
}

/**
 * 配置段的状态归因：三种状态各给一句话，用户一眼知道「为什么灰」。
 * 未安装与已停用都不可写，但原因不同——停用是「配置还在，启用就回来」。
 */
function settingsStateOf(view: PluginView): string {
  if (view.state === 'enabled') {
    return copy.market.detail.settingsStateEnabled
  }

  return view.state === 'disabled'
    ? copy.market.detail.settingsStateDisabled
    : copy.market.detail.settingsStateAvailable
}

function resetPluginSettings(): void {
  const view = selected.value

  if (!view || !settingsEditable(view) || busyId.value !== null) {
    return
  }

  void resetSettings(view)
}

/** 关闭详情时顺手收掉撤销入口：按钮指向的那一条已经不在面板里，留着只会误导。 */
function closeDetail(): void {
  closeUndo()
  close()
}

/** 撤销提示的文案：模板与设置中心同一条（`{name}` 展开），入口只在窗口内出现。 */
const undoText = computed(() =>
  undoPlugin.value ? copy.market.uninstallUndo.replace('{name}', undoPlugin.value.name) : '',
)
</script>

<template>
  <div class="market">
    <!-- MacDock 壁纸：整页铺一张山湖底片，界面元素是浮在上面的玻璃 -->
    <div class="md-wall" aria-hidden="true">
      <span class="md-wall__sky" />
      <span class="md-wall__glow" />
      <span class="md-wall__peaks md-wall__peaks--far" />
      <span class="md-wall__peaks md-wall__peaks--near" />
      <span class="md-wall__reflection" />
      <span class="md-wall__lake" />
      <span class="md-wall__grain" />
    </div>
    <header class="market__topbar">
      <div class="market__brand">
        <img class="market__brand-icon" :src="appIcon" alt="" width="24" height="24" />
        <span class="market__brand-name">{{ copy.market.name }}</span>
      </div>

      <nav class="market__tabs">
        <button
          v-for="item in TABS"
          :key="item.id"
          class="market__tab"
          :class="{ 'market__tab--active': item.id === tab }"
          type="button"
          :aria-current="item.id === tab ? 'page' : undefined"
          @click="tab = item.id"
        >
          {{ item.label }}
        </button>
      </nav>

      <label class="market__search">
        <svg class="market__search-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.4" />
          <path
            d="m10.5 10.5 3.4 3.4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </svg>
        <input
          v-model="query"
          class="market__search-input"
          type="search"
          :placeholder="copy.market.searchPlaceholder"
          :aria-label="copy.market.searchPlaceholder"
        />
      </label>

      <button
        class="market__filter-installed"
        :class="{ 'market__filter-installed--on': installedOnly }"
        type="button"
        :aria-pressed="installedOnly"
        @click="toggleInstalledOnly"
      >
        {{ copy.market.filterInstalled }}
        <span v-if="installedCount > 0" class="market__filter-count">{{ installedCount }}</span>
        <span
          v-if="updatableCount > 0"
          class="market__filter-count market__filter-count--update"
          data-updatable-count
        >
          ↑{{ updatableCount }}
        </span>
      </button>

      <span class="market__avatar" aria-hidden="true">N</span>
      <button class="market__more" type="button" :title="copy.market.name">⋯</button>
    </header>

    <main class="market__body">
      <section class="market__hero">
        <button
          class="market__arrow market__arrow--prev"
          type="button"
          @click="goToSlide(activeSlide - 1)"
        >
          ‹
        </button>

        <div ref="track" class="market__track" @scroll.passive="syncSlide">
          <article v-for="slide in SLIDES" :key="slide.title" class="hero-card" :class="slide.tone">
            <span class="hero-card__mark" aria-hidden="true">{{ slide.mark }}</span>
            <h2 class="hero-card__title">{{ slide.title }}</h2>
            <p class="hero-card__hint">{{ slide.hint }}</p>
            <span class="hero-card__cta">{{ copy.market.heroCta }}</span>
          </article>
        </div>

        <button
          class="market__arrow market__arrow--next"
          type="button"
          @click="goToSlide(activeSlide + 1)"
        >
          ›
        </button>

        <div class="market__dots">
          <button
            v-for="(slide, index) in SLIDES"
            :key="`dot-${slide.title}`"
            class="market__dot"
            :class="{ 'market__dot--active': index === activeSlide }"
            type="button"
            @click="goToSlide(index)"
          />
        </div>
      </section>

      <section class="market__shortcuts">
        <article v-for="(item, index) in copy.market.shortcuts" :key="item.title" class="shortcut">
          <span class="shortcut__icon" :class="`is-${index}`" aria-hidden="true">
            {{ SHORTCUT_MARKS[index] ?? '•' }}
          </span>
          <div class="shortcut__text">
            <h3 class="shortcut__title">{{ item.title }}</h3>
            <p class="shortcut__hint">{{ item.hint }}</p>
          </div>
        </article>
      </section>

      <p v-if="notice" class="market__notice">{{ notice }}</p>

      <section
        v-for="section in visibleSections"
        :key="section.title"
        class="market__section"
        :data-section="section.id"
      >
        <header class="market__section-head">
          <h2 class="market__section-title">{{ section.title }}</h2>
          <span class="market__section-more" aria-hidden="true">›</span>
        </header>

        <div class="market__grid">
          <article
            v-for="item in section.cards"
            :key="item.id"
            class="ext-card ext-card--interactive"
            :data-plugin="item.id"
            :data-state="item.state"
            role="button"
            tabindex="0"
            @click="open(item)"
            @keydown.enter.prevent="open(item)"
            @keydown.space.prevent="open(item)"
          >
            <div class="ext-card__cover" :class="item.tone">
              <span class="ext-card__mark" aria-hidden="true">{{ item.mark }}</span>
            </div>
            <div class="ext-card__meta">
              <h3 class="ext-card__name">{{ item.name }}</h3>
              <p class="ext-card__sub">{{ item.author }} · {{ userLabel(item.users) }}</p>
            </div>
            <span
              v-if="item.state !== 'available'"
              class="market__badge"
              :class="{
                'market__badge--off': item.state === 'disabled' && !canUpdate(item),
                'market__badge--update': canUpdate(item),
              }"
              :data-update="canUpdate(item) ? '1' : undefined"
            >
              {{ badgeText(item) }}
            </span>
          </article>
        </div>
      </section>

      <p v-if="!hasResults" class="market__empty">{{ emptyText }}</p>
    </main>

    <!-- 详情抽屉：同页覆盖层，不新开页面；点遮罩或按 Esc 关闭 -->
    <div
      v-if="selected"
      class="market__detail"
      role="dialog"
      aria-modal="true"
      :aria-label="selected.name"
    >
      <div class="market__detail-scrim" @click="closeDetail" />

      <article class="market__detail-panel" :data-plugin-id="selected.id">
        <header class="market__detail-head">
          <div class="ext-card__cover market__detail-cover" :class="selected.tone">
            <span class="ext-card__mark market__detail-mark" aria-hidden="true">
              {{ selected.mark }}
            </span>
          </div>
          <div class="market__detail-title">
            <h2 class="market__detail-name">{{ selected.name }}</h2>
            <p class="market__detail-sub">
              {{ selected.author }} · {{ userLabel(selected.users) }}
            </p>
            <p v-if="selected.state !== 'available'" class="market__detail-state">
              {{ badgeText(selected) }}
            </p>
            <p v-if="canUpdate(selected)" class="market__detail-installed" data-installed-version>
              {{ versionOf(selected) }} · {{ installedVersionOf(selected) }}
            </p>
          </div>
          <button class="market__detail-close" type="button" @click="closeDetail">✕</button>
        </header>

        <p class="market__detail-summary">{{ summaryOf(selected) }}</p>

        <dl class="market__detail-facts">
          <div class="market__detail-fact">
            <dt>{{ copy.market.detail.version }}</dt>
            <dd>{{ versionOf(selected) }}</dd>
          </div>
          <div class="market__detail-fact">
            <dt>{{ copy.market.detail.author }}</dt>
            <dd>{{ selected.author }}</dd>
          </div>
        </dl>

        <section class="market__detail-block">
          <h3 class="market__detail-block-title">{{ copy.market.detail.capabilities }}</h3>
          <ul class="market__detail-capabilities">
            <li
              v-for="capability in selected.capabilities"
              :key="capability.kind"
              class="market__detail-capability"
              :data-kind="capability.kind"
              :data-inject-state="capability.kind === 'inject' ? injectState(selected) : undefined"
            >
              <span class="market__detail-capability-name">
                {{ capabilityLabel(capability.kind) }}
              </span>
              <span
                v-if="capability.kind === 'inject' && injectState(selected) !== 'none'"
                class="market__detail-capability-state"
                :data-inject-flag="injectState(selected)"
              >
                {{
                  injectState(selected) === 'ready'
                    ? copy.market.detail.injectReady
                    : injectState(selected) === 'pending'
                      ? copy.market.detail.injectPending
                      : copy.market.detail.injectUnsupported
                }}
              </span>
              <span v-else-if="capabilityTitle(capability)" class="market__detail-capability-meta">
                {{ capabilityTitle(capability) }}
              </span>
            </li>
          </ul>
        </section>

        <section v-if="selected.permissions.length > 0" class="market__detail-block">
          <h3 class="market__detail-block-title">{{ copy.market.detail.permissions }}</h3>
          <ul class="market__detail-permissions">
            <li
              v-for="permission in selected.permissions"
              :key="permission"
              class="market__detail-permission"
            >
              {{ permissionLabel(permission) }}
            </li>
          </ul>
        </section>

        <section v-if="selected.provides.length > 0" class="market__detail-block">
          <h3 class="market__detail-block-title">{{ copy.market.detail.provides }}</h3>
          <ul class="market__detail-apis">
            <li
              v-for="endpoint in selected.provides"
              :key="endpoint.api"
              class="market__detail-api"
              data-api-role="provide"
              :data-api-kind="endpoint.kind"
            >
              <span class="market__detail-api-name">
                {{ endpoint.api }}
                <em v-if="endpoint.kind === 'service'" class="market__detail-api-kind">
                  {{ copy.market.detail.serviceTag }}
                </em>
              </span>
              <span class="market__detail-api-meta">{{ localizedText(endpoint.title) }}</span>
            </li>
          </ul>
        </section>

        <section v-if="selected.consumes.length > 0" class="market__detail-block">
          <h3 class="market__detail-block-title">{{ copy.market.detail.consumes }}</h3>
          <ul class="market__detail-apis">
            <li
              v-for="item in apiBindingOf(selected).resolved"
              :key="item.api"
              class="market__detail-api"
              data-api-role="consume"
              :data-api-kind="item.kind"
            >
              <span class="market__detail-api-name">{{ item.api }}</span>
              <span class="market__detail-api-meta">{{ item.title }}</span>
            </li>
            <li
              v-for="item in apiBindingOf(selected).unresolved"
              :key="`${item.api}-${item.reason}`"
              class="market__detail-api market__detail-api--pending"
              :data-api-reason="item.reason"
              data-api-role="consume"
            >
              <span class="market__detail-api-name">{{ item.api }}</span>
              <span class="market__detail-api-meta">{{ copy.market.badgeDisabled }}</span>
            </li>
          </ul>
        </section>

        <section v-if="selected.settings.length > 0" class="market__detail-block">
          <div class="market__detail-block-head">
            <h3 class="market__detail-block-title">{{ copy.market.detail.settings }}</h3>
            <span
              class="market__detail-setting-state"
              :data-setting-state="selected.state"
              :data-setting-customized="customizedCountOf(selected)"
            >
              {{ settingsStateOf(selected) }}
            </span>
            <span
              v-if="customizedCountOf(selected) > 0"
              class="market__detail-setting-count"
              data-setting-customized-count
            >
              {{
                copy.market.detail.settingsCustomized.replace(
                  '{count}',
                  String(customizedCountOf(selected)),
                )
              }}
            </span>
          </div>
          <PluginSettings
            :settings="selected.settings"
            :locked="!settingsEditable(selected)"
            @change="changeSetting"
          />
          <button
            v-if="settingsEditable(selected) && customizedCountOf(selected) > 0"
            class="market__detail-setting-reset"
            type="button"
            data-setting-reset="1"
            @click="resetPluginSettings"
          >
            {{ copy.market.detail.settingsReset }}
          </button>
        </section>

        <footer class="market__detail-actions">
          <!-- 卸载撤销（M7-3 / M7-6）：与设置中心共用同一后台时间窗，5 秒后入口自己消失 -->
          <p v-if="undoPlugin" class="market__detail-undo" data-market-undo="1">
            <span class="market__detail-undo-text" data-market-undo-text>{{ undoText }}</span>
            <button
              class="market__detail-undo-action"
              type="button"
              data-market-undo-action="1"
              @click="undoUninstall"
            >
              {{ copy.popup.undo }}
            </button>
          </p>
          <button
            class="market__detail-action"
            type="button"
            :disabled="busyId !== null"
            :data-action="primaryActionOf(selected).action"
            @click="apply(selected, primaryActionOf(selected).action)"
          >
            {{ primaryActionOf(selected).label }}
          </button>
          <button
            v-if="canUpdate(selected)"
            class="market__detail-action market__detail-action--ghost"
            type="button"
            :disabled="busyId !== null"
            :data-action="toggleActionOf(selected).action"
            @click="apply(selected, toggleActionOf(selected).action)"
          >
            {{ toggleActionOf(selected).label }}
          </button>
          <button
            v-if="canUninstall(selected)"
            class="market__detail-action market__detail-action--ghost"
            type="button"
            :disabled="busyId !== null"
            data-action="uninstall"
            @click="apply(selected, 'uninstall')"
          >
            {{ copy.market.actions.uninstall }}
          </button>
        </footer>
      </article>
    </div>
  </div>
</template>
