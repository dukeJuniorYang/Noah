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
.switch {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  cursor: pointer;
}

.switch__input {
  position: absolute;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.switch__track {
  display: block;
  width: 44px;
  height: 26px;
  padding: 3px;
  border: 1px solid var(--noah-line);
  border-radius: var(--noah-radius-pill);
  background: var(--noah-surface-hover);
  transition:
    background 120ms ease,
    border-color 120ms ease;
}

.switch__knob {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--noah-text-dim);
  transition:
    transform 120ms ease,
    background 120ms ease;
}

.switch__input:checked + .switch__track {
  border-color: transparent;
  background: var(--noah-accent);
}

.switch__input:checked + .switch__track .switch__knob {
  transform: translateX(18px);
  background: #ffffff;
}

.switch__input:focus-visible + .switch__track {
  outline: 2px solid var(--noah-accent-strong);
  outline-offset: 2px;
}
</style>
