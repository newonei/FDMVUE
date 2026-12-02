<script setup lang="ts">
import type { AssignmentField } from '#/api/fdmhrm/assignment-forms';

import { DatePicker, Input, Select } from 'ant-design-vue';
const props = defineProps<{
  disabled?: boolean;
  fields: AssignmentField[];
  values: Record<string, string>;
}>();
const emit = defineEmits<{ 'update:values': [Record<string, string>] }>();
function change(code: string, value: unknown) {
  emit('update:values', { ...props.values, [code]: String(value ?? '') });
}
</script>
<template>
  <div class="grid gap-2">
    <label v-for="f in fields" :key="f.code">{{ f.label }}{{ f.required ? '（必填）' : '' }}
      <Select
        v-if="f.kind === 'CHOICE' || f.kind === 'YES_NO'"
        allow-clear
        class="w-full"
        :disabled="disabled"
        :value="values[f.code] || undefined"
        :options="
          f.kind === 'CHOICE'
            ? f.choices.map((v) => ({ label: v, value: v }))
            : [
                { label: '是', value: 'YES' },
                { label: '否', value: 'NO' },
              ]
        "
        @update:value="change(f.code, $event)"
      />
      <DatePicker
        v-else-if="f.kind === 'DATE'"
        class="w-full"
        value-format="YYYY-MM-DD"
        :disabled="disabled"
        :value="values[f.code] || undefined"
        @update:value="change(f.code, $event)"
      />
      <Input
        v-else
        :maxlength="240"
        :disabled="disabled"
        :value="values[f.code]"
        :placeholder="f.kind === 'NUMBER' ? '数字，最多四位小数' : undefined"
        @update:value="change(f.code, $event)"
      />
    </label>
  </div>
</template>
