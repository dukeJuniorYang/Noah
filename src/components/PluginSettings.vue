<script lang="ts" setup>
import type { PluginSettingValue, PluginSettingView } from '@/core/plugin-settings'
import type { LocalizedText } from '@/core/plugins'
import { copy } from '@/utils/copy'
import { prefersChinese } from '@/utils/locale'

import SettingRow from './SettingRow.vue'
import ToggleSwitch from './ToggleSwitch.vue'

/**
 * 插件配置母版：所有插件的配置段都走这一份实现。
 *
 * 「风格与功能一致」靠三件事保证：
 * 1. 行结构固定复用 `SettingRow`（13px 正文 / 11px 辅助 / 分隔线），与本扩展设置页同一套；
 * 2. 控件只有四种（`switch` / `select` / `text` / `range`），由清单的 `kind` 决定，
 *    插件无法自带样式或脚本，也就无法把配置页做成另一种样子；
 * 3. 交互语义固定：开关与胶囊即改即存，文本与滑块在 `change`（失焦 / 松手）时提交，
 *    提交只发一条 `plugins/settings/set`，值合法性由 background 判，界面不预判。
 *
 * 只读态不隐藏控件（用户需要看见当前值），而是禁用并给出「启用后可修改」的说明——
 * 未安装与已停用都走这一条路径。
 */
const props = defineProps<{ settings: readonly PluginSettingView[]; locked?: boolean }>()

const emit = defineEmits<{ change: [key: string, value: PluginSettingValue] }>()

function localized(text: LocalizedText): string {
  return prefersChinese() ? text.zh : text.en
}

function isOn(spec: PluginSettingView): boolean {
  return spec.value === true
}

function textOf(spec: PluginSettingView): string {
  return typeof spec.value === 'string' ? spec.value : ''
}

function numberOf(spec: PluginSettingView): number {
  return typeof spec.value === 'number' ? spec.value : 0
}

function submit(key: string, value: PluginSettingValue): void {
  if (props.locked) {
    return
  }

  emit('change', key, value)
}

function onSubmitText(key: string, event: Event): void {
  submit(key, (event.target as HTMLInputElement).value)
}

function onSubmitRange(key: string, event: Event): void {
  submit(key, Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <div class="plugin-settings">
    <p v-if="locked" class="plugin-settings__note" data-setting-locked="1">
      {{ copy.market.detail.settingsLocked }}
    </p>

    <SettingRow
      v-for="spec in settings"
      :key="spec.key"
      :title="localized(spec.title)"
      :hint="spec.hint ? localized(spec.hint) : undefined"
      :data-setting-key="spec.key"
      :data-setting-kind="spec.kind"
    >
      <div class="plugin-settings__control">
        <ToggleSwitch
          v-if="spec.kind === 'switch'"
          :id="`setting-${spec.key}`"
          :model-value="isOn(spec)"
          :disabled="locked"
          @update:model-value="submit(spec.key, $event)"
        />

        <div
          v-else-if="spec.kind === 'select'"
          class="plugin-settings__segments"
          role="radiogroup"
          :data-setting-value="String(spec.value)"
        >
          <button
            v-for="option in spec.options"
            :key="option.value"
            class="plugin-settings__segment"
            :class="{ 'plugin-settings__segment--active': option.value === spec.value }"
            type="button"
            role="radio"
            :data-setting-option="option.value"
            :aria-checked="option.value === spec.value"
            :disabled="locked"
            @click="submit(spec.key, option.value)"
          >
            {{ localized(option.label) }}
          </button>
        </div>

        <input
          v-else-if="spec.kind === 'text'"
          class="plugin-settings__text"
          type="text"
          :value="textOf(spec)"
          :maxlength="spec.maxLength"
          :disabled="locked"
          :data-setting-input="spec.key"
          autocomplete="off"
          @change="onSubmitText(spec.key, $event)"
        />

        <div v-else class="plugin-settings__range">
          <input
            class="plugin-settings__slider"
            type="range"
            :min="spec.min"
            :max="spec.max"
            :step="spec.step"
            :value="numberOf(spec)"
            :disabled="locked"
            :data-setting-input="spec.key"
            @change="onSubmitRange(spec.key, $event)"
          />
          <span class="plugin-settings__range-value" :data-setting-value="String(spec.value)">
            {{ spec.value }}
          </span>
        </div>
      </div>
    </SettingRow>
  </div>
</template>

<style scoped>
.plugin-settings {
  display: block;
}

/* 只读说明：与设置行的 hint 同口径（11px、secondary 色），放在行列表之前。 */
.plugin-settings__note {
  margin: 0 0 var(--noah-space-2);
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
  line-height: 1.4;
}

.plugin-settings__control {
  display: flex;
  align-items: center;
  gap: var(--noah-space-2);
}

/* 胶囊组：与设置页的主题三段同一尺寸（22 高、2px 内边距、4px 圆角）。 */
.plugin-settings__segments {
  display: inline-flex;
  align-items: center;
  height: var(--noah-control-h);
  padding: 2px;
  border-radius: 6px;
  background: var(--noah-fill);
}

.plugin-settings__segment {
  height: 18px;
  padding: 0 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--noah-text);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 120ms ease,
    color 120ms ease;
}

.plugin-settings__segment:hover {
  background: var(--noah-glass-hover);
}

.plugin-settings__segment--active,
.plugin-settings__segment--active:hover {
  background: var(--noah-seg-active-bg);
  /* 玻璃上下文里选中段会变白，文字必须跟着换深色（与 ThemeSegmented 同一份令牌） */
  color: var(--segmented-active-ink, var(--noah-text));
  box-shadow: var(--noah-shadow-control);
}

.plugin-settings__segment:focus-visible {
  box-shadow: var(--noah-focus-ring);
}

.plugin-settings__segment:disabled {
  cursor: default;
  opacity: 0.5;
}

.plugin-settings__text {
  width: 180px;
  height: var(--noah-control-h);
  padding: 0 8px;
  border: 0.5px solid var(--noah-line);
  border-radius: 8px;
  background: var(--noah-fill);
  color: var(--noah-text);
  font: inherit;
  font-size: var(--noah-font-body);
}

.plugin-settings__text:hover {
  background: var(--noah-glass-hover);
}

.plugin-settings__text:focus-visible {
  border-color: var(--noah-accent);
  box-shadow: var(--noah-focus-ring);
}

.plugin-settings__text:disabled {
  opacity: 0.5;
}

.plugin-settings__range {
  display: flex;
  align-items: center;
  gap: var(--noah-space-2);
}

.plugin-settings__slider {
  width: 120px;
  height: var(--noah-control-h);
  accent-color: var(--noah-accent);
  cursor: pointer;
}

.plugin-settings__slider:disabled {
  cursor: default;
  opacity: 0.5;
}

/* 数值跟随滑块，等宽字形避免拖动时宽度抖动。 */
.plugin-settings__range-value {
  min-width: 28px;
  color: var(--noah-text-dim);
  font-size: var(--noah-font-caption);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
