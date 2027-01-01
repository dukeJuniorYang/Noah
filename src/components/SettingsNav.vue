<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue'

import SettingsIconChip from './SettingsIconChip.vue'
import {
  flattenSettingsNav,
  isSameTarget,
  nextTargetOf,
  settingsNavBadgeOf,
  settingsSectionTone,
  targetOfEntry,
  type SettingsNavBadge,
  type SettingsNavEntry,
  type SettingsNavGroup,
  type SettingsNavTarget,
} from '@/core/settings-nav'
import { copy } from '@/utils/copy'

/**
 * 设置中心左栏：搜索 + 分组导航。
 *
 * 交互语义（`docs/ui-spec.md` §options 一节）：
 * - 选中项由父级持有，这里只发 `select`，不自己存状态——右面板与 `location.hash` 必须同源；
 * - 搜索只过滤、不改选中：当前项被过滤掉时父级负责回落，避免「边打字边跳页」；
 * - 上下键在**可见项**之间循环，且焦点跟着选中走，键盘用户不必再按 Tab 找回来。
 */
const props = defineProps<{
  readonly groups: readonly SettingsNavGroup[]
  readonly current: SettingsNavTarget | null
  readonly query: string
}>()

const emit = defineEmits<{
  (event: 'select', target: SettingsNavTarget): void
  (event: 'update:query', value: string): void
}>()

const list = ref<HTMLElement | null>(null)

const entries = computed<SettingsNavEntry[]>(() => flattenSettingsNav(props.groups))

const EMPTY_TITLE = computed(() => (props.query.trim().length > 0 ? copy.options.navEmpty : ''))

/**
 * 插件项右侧那枚小字（M6-1）：优先级由 `settingsNavBadgeOf` 定，组件只负责选词。
 *
 * 「可更新 / 待授权 / 已停用 / 已自定义 N」四种共用同一个位置——左栏是导航而不是状态面板，
 * 一个插件一行只回答一个「现在最该知道的事」。
 */
function badgeOf(entry: SettingsNavEntry): SettingsNavBadge | null {
  return settingsNavBadgeOf(entry)
}

function badgeTextOf(entry: SettingsNavEntry): string {
  const badge = badgeOf(entry)

  if (!badge) {
    return ''
  }

  switch (badge.kind) {
    case 'update':
      return copy.market.badgeUpdate
    case 'pending':
      return copy.market.detail.injectPending
    case 'disabled':
      return copy.market.badgeDisabled
    default:
      return copy.options.navCustomized.replace('{count}', String(badge.count))
  }
}

function isCurrent(entry: SettingsNavEntry): boolean {
  return props.current !== null && isSameTarget(targetOfEntry(entry), props.current)
}

async function focusCurrent(): Promise<void> {
  await nextTick()
  list.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}

function move(delta: number): void {
  const target = nextTargetOf(entries.value, props.current, delta)

  if (!target) {
    return
  }

  emit('select', target)
  void focusCurrent()
}

function onListKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)

    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)

    return
  }

  if (event.key === 'Home') {
    event.preventDefault()
    const target = nextTargetOf(entries.value, null, 1)

    if (target) {
      emit('select', target)
      void focusCurrent()
    }
  }
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('update:query', '')

    return
  }

  // 搜索框里按 ↓ 直接进列表：手不离键盘就能从「找」切到「选」。
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  }
}
</script>

<template>
  <div class="settings-nav">
    <label class="settings-nav__search">
      <svg class="settings-nav__search-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.4" />
        <path d="m10.3 10.3 3 3" />
      </svg>
      <input
        class="settings-nav__search-input"
        type="search"
        :value="query"
        :placeholder="copy.options.navSearch"
        autocomplete="off"
        data-nav-search="1"
        @input="emit('update:query', ($event.target as HTMLInputElement).value)"
        @keydown="onSearchKeydown"
      />
    </label>

    <div ref="list" class="settings-nav__list" role="tablist" @keydown="onListKeydown">
      <div v-for="group in groups" :key="group.id" class="settings-nav__group">
        <p class="settings-nav__group-label" :data-nav-group="group.id">
          {{ group.id === 'project' ? copy.options.navProject : copy.options.navPlugins }}
        </p>

        <button
          v-for="entry in group.entries"
          :key="entry.id"
          class="settings-nav__item"
          :class="{ 'settings-nav__item--active': isCurrent(entry) }"
          type="button"
          role="tab"
          :aria-selected="isCurrent(entry)"
          :data-nav-id="entry.id"
          :data-nav-kind="entry.kind"
          @click="emit('select', targetOfEntry(entry))"
        >
          <SettingsIconChip
            v-if="entry.kind === 'plugin'"
            :tone="entry.tone"
            :label="entry.mark"
            size="md"
          />
          <SettingsIconChip v-else :tone="settingsSectionTone(entry.section)" size="md">
            <svg v-if="entry.section === 'general'" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M9 2.6v4.9" />
              <path d="M13.5 4.9a5.5 5.5 0 1 1-9 0" />
            </svg>
            <svg v-else-if="entry.section === 'personal'" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 4.4h12v7.8H8.6L5.4 15v-2.8H3Z" />
            </svg>
            <svg v-else-if="entry.section === 'undo'" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 5.6V9l2.4 1.6" />
            </svg>
            <svg v-else viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 8.2v4" />
              <circle cx="9" cy="5.9" r="0.6" />
            </svg>
          </SettingsIconChip>

          <span class="settings-nav__label">{{ entry.title }}</span>

          <span
            v-if="badgeOf(entry)"
            class="settings-nav__badge"
            :class="`settings-nav__badge--${badgeOf(entry)?.kind}`"
            :data-nav-badge="badgeOf(entry)?.kind"
            :data-nav-customized="
              badgeOf(entry)?.kind === 'customized' ? badgeOf(entry)?.count : undefined
            "
          >
            {{ badgeTextOf(entry) }}
          </span>
        </button>
      </div>

      <p v-if="entries.length === 0 && EMPTY_TITLE" class="settings-nav__empty" data-nav-empty="1">
        {{ EMPTY_TITLE }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.settings-nav {
  display: flex;
  flex-direction: column;
  gap: var(--noah-space-3);
  min-height: 0;
}

/* 搜索框：胶囊底 + 内嵌放大镜，与市场页的搜索同尺寸口径。 */
.settings-nav__search {
  position: relative;
  display: flex;
  align-items: center;
}

.settings-nav__search-icon {
  position: absolute;
  left: 9px;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--md-ink-muted);
  stroke-width: 1.5;
  stroke-linecap: round;
  pointer-events: none;
}

.settings-nav__search-input {
  width: 100%;
  height: 28px;
  padding: 0 10px 0 28px;
  border: 0.5px solid var(--md-line);
  border-radius: 8px;
  background: var(--md-fill-thin-bottom);
  color: var(--md-ink);
  font: inherit;
  font-size: var(--noah-font-body);
  -webkit-backdrop-filter: blur(12px) saturate(160%);
  backdrop-filter: blur(12px) saturate(160%);
}

.settings-nav__search-input::placeholder {
  color: var(--md-ink-muted);
}

.settings-nav__search-input:focus-visible {
  border-color: var(--noah-accent);
  box-shadow: var(--noah-focus-ring);
}

.settings-nav__search-input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.settings-nav__list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding: 2px;
}

.settings-nav__group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 分组标签：11px 灰色小字，与右面板的分组标签同字号，两栏读起来是一份文档。 */
.settings-nav__group-label {
  margin: 0 0 4px;
  padding: 0 8px;
  color: var(--md-ink-muted);
  font-size: var(--noah-font-caption);
  letter-spacing: 0.02em;
}

/* 导航项：未选中透明，选中为白玻璃胶囊（截图里选中项的浅底圆角）。 */
.settings-nav__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 34px;
  padding: 3px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--md-ink);
  font: inherit;
  font-size: var(--noah-font-body);
  text-align: left;
  cursor: pointer;
  transition: background 140ms var(--md-ease);
}

.settings-nav__item:hover {
  background: var(--md-hover);
}

.settings-nav__item--active,
.settings-nav__item--active:hover {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0.2));
  box-shadow: var(--md-inner-light);
}

:root[data-theme='light'] .settings-nav__item--active,
:root[data-theme='light'] .settings-nav__item--active:hover {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.72));
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme='dark']) .settings-nav__item--active,
  :root:not([data-theme='dark']) .settings-nav__item--active:hover {
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.72));
  }
}

.settings-nav__label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 状态小字：11px 次级色，只在插件项出现，长度不够时整体省略而不是折断。
   M6-1 起同一个位置轮流显示「可更新 / 待授权 / 已停用 / 已自定义 N」，靠修饰类区分语义色。 */
.settings-nav__badge {
  flex: 0 0 auto;
  color: var(--md-ink-muted);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.settings-nav__badge--update {
  color: var(--noah-accent);
}

/* 待授权沿用市场详情同一个琥珀色（深底亮橙 / 浅底深琥珀），不引入第四种视觉。 */
.settings-nav__badge--pending {
  color: #ffc178;
}

:root[data-theme='light'] .settings-nav__badge--pending {
  color: #a35b06;
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme='dark']) .settings-nav__badge--pending {
    color: #a35b06;
  }
}

.settings-nav__badge--disabled {
  color: var(--md-ink-muted);
  opacity: 0.8;
}

.settings-nav__item--active .settings-nav__badge {
  color: var(--md-ink-dim);
}

.settings-nav__item--active .settings-nav__badge--update {
  color: var(--noah-accent);
}

.settings-nav__item--active .settings-nav__badge--pending {
  color: #ffc178;
}

.settings-nav__empty {
  margin: 0;
  padding: 10px 8px;
  color: var(--md-ink-muted);
  font-size: var(--noah-font-caption);
}
</style>
