<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useSettings } from '@/composables/useSettings'
import { useThemeMode } from '@/composables/useThemeMode'
import { copy } from '@/utils/copy'

const { settings, load } = useSettings()

// 市场页不提供设置控件，但整页配色必须跟随用户的主题选择，所以只读一次设置。
useThemeMode(settings)

onMounted(async () => {
  await load()
  // 供真机脚本判断首屏就绪（与 options 页同口径）
  document.documentElement.dataset.noahReady = '1'
})

/** 应用图标：顶栏左侧 20px 品牌标，与 popup 一致直接用打包后的扩展图标。 */
const appIcon = browser.runtime.getURL('/icon-128.png')

/**
 * 市场页是静态橱窗：轮播与卡片都用本地示例数据，不发起任何网络请求。
 * 文案一律取自 copy.market（随 locale 变化）；名称、作者、配色属于数据本身，留在本文件。
 */
type SlideTone = 'is-blue' | 'is-green' | 'is-violet' | 'is-amber' | 'is-ink'

type Slide = { title: string; hint: string; tone: SlideTone; mark: string }

type Card = {
  name: string
  author: string
  users: number
  tone: SlideTone
  mark: string
}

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

const FEATURED: Card[] = [
  { name: 'Reader Pro', author: 'Noah Labs', users: 128000, tone: 'is-blue', mark: 'R' },
  { name: 'Tab Tidy', author: 'Noah Labs', users: 64200, tone: 'is-green', mark: 'T' },
  { name: 'Palette', author: 'Noah Labs', users: 41800, tone: 'is-violet', mark: 'P' },
  { name: 'Focus Guard', author: 'Noah Labs', users: 23600, tone: 'is-amber', mark: 'G' },
]

const THEMES: Card[] = [
  { name: 'Aqua', author: 'Noah Labs', users: 31200, tone: 'is-green', mark: 'A' },
  { name: 'Graphite', author: 'Noah Labs', users: 27400, tone: 'is-ink', mark: 'G' },
  { name: 'Sunset', author: 'Noah Labs', users: 19800, tone: 'is-amber', mark: 'S' },
  { name: 'Lavender', author: 'Noah Labs', users: 16500, tone: 'is-violet', mark: 'L' },
]

type MarketTab = 'discover' | 'extensions' | 'themes'

type Section = { id: Exclude<MarketTab, 'discover'>; title: string; cards: Card[] }

const TABS: { id: MarketTab; label: string }[] = [
  { id: 'discover', label: copy.market.tabs.discover },
  { id: 'extensions', label: copy.market.tabs.extensions },
  { id: 'themes', label: copy.market.tabs.themes },
]

const SECTIONS: Section[] = [
  { id: 'extensions', title: copy.market.sectionFeatured, cards: FEATURED },
  { id: 'themes', title: copy.market.sectionThemes, cards: THEMES },
]

const activeTab = ref<MarketTab>('discover')
const query = ref('')

/** 导航切分组 + 搜索按名称/作者过滤；叠加后为空则交给模板显示空态。 */
const visibleSections = computed<Section[]>(() => {
  const needle = query.value.trim().toLowerCase()

  return SECTIONS.filter(
    (section) => activeTab.value === 'discover' || section.id === activeTab.value,
  )
    .map((section) => ({
      ...section,
      cards: needle
        ? section.cards.filter(
            (card) =>
              card.name.toLowerCase().includes(needle) ||
              card.author.toLowerCase().includes(needle),
          )
        : section.cards,
    }))
    .filter((section) => section.cards.length > 0)
})

const hasResults = computed(() => visibleSections.value.length > 0)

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

function userLabel(count: number): string {
  return copy.market.users.replace('{count}', count.toLocaleString())
}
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
          v-for="tab in TABS"
          :key="tab.id"
          class="market__tab"
          :class="{ 'market__tab--active': tab.id === activeTab }"
          type="button"
          :aria-current="tab.id === activeTab ? 'page' : undefined"
          @click="activeTab = tab.id"
        >
          {{ tab.label }}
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
          <article v-for="item in section.cards" :key="item.name" class="ext-card">
            <div class="ext-card__cover" :class="item.tone">
              <span class="ext-card__mark" aria-hidden="true">{{ item.mark }}</span>
            </div>
            <div class="ext-card__meta">
              <h3 class="ext-card__name">{{ item.name }}</h3>
              <p class="ext-card__sub">{{ item.author }} · {{ userLabel(item.users) }}</p>
            </div>
          </article>
        </div>
      </section>

      <p v-if="!hasResults" class="market__empty">{{ copy.market.empty }}</p>
    </main>
  </div>
</template>
