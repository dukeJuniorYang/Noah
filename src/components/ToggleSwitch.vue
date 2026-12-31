<script lang="ts" setup>
import { useAttrs } from 'vue'

/** 开关：`id` 等属性直接落到内部 checkbox 上，便于真机脚本按 `#id` 定位。 */
defineOptions({ inheritAttrs: false })

defineProps<{ modelValue: boolean }>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const attrs = useAttrs()

function onChange(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).checked)
}
</script>

<template>
  <label class="switch">
    <input
      v-bind="attrs"
      class="switch__input"
      type="checkbox"
      :checked="modelValue"
      @change="onChange"
    />
    <span class="switch__track" aria-hidden="true">
      <span class="switch__knob" />
    </span>
  </label>
</template>

<style scoped>
/* macOS NSSwitch：38×22，轨道圆角 11，滑块 18，内边距 2。 */
.switch {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  height: var(--noah-switch-h);
  cursor: pointer;
}

.switch__input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.switch__track {
  display: block;
  width: var(--noah-switch-w);
  height: var(--noah-switch-h);
  padding: 2px;
  border-radius: var(--noah-radius-pill);
  background: var(--noah-fill);
  transition: background 160ms ease;
}

.switch__knob {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--noah-switch-knob);
  box-shadow:
    0 0 0 0.5px rgba(0, 0, 0, 0.08),
    0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 160ms ease;
}

.switch__input:checked + .switch__track {
  background: var(--noah-switch-on);
}

.switch__input:checked + .switch__track .switch__knob {
  transform: translateX(16px);
}

.switch__input:focus-visible + .switch__track {
  box-shadow: var(--noah-focus-ring);
}

.switch__input:disabled + .switch__track {
  opacity: 0.5;
}
</style>
