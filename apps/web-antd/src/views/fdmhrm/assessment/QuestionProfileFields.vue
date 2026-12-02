<script setup lang="ts">
import type { Question, QuestionProfile } from '#/api/fdmhrm/assessment';

import { computed } from 'vue';

import { FormItem, Input, Select, Space } from 'ant-design-vue';

const props = defineProps<{ pool?: Question[] }>();
const model = defineModel<QuestionProfile>();
const fields = [
  { key: 'grade', label: '职级', max: 80 },
  { key: 'skill', label: '技能', max: 100 },
  { key: 'language', label: '题目语言', max: 35 },
] as const;
const difficultyNames = {
  BASIC: '基础',
  INTERMEDIATE: '进阶',
  ADVANCED: '高级',
};
const difficulties = computed(() =>
  Object.entries(difficultyNames)
    .filter(
      ([key]) =>
        !props.pool || props.pool.some((q) => q.profile?.difficulty === key),
    )
    .map(([value, label]) => ({ value, label })),
);
function options(key: 'grade' | 'language' | 'skill') {
  const values = new Set(
    props.pool?.map((q) => q.profile?.[key]).filter((v): v is string => !!v),
  );
  return [...values].toSorted().map((value) => ({ value, label: value }));
}
function update(key: keyof QuestionProfile, value: unknown) {
  const changed = {
    ...model.value,
    [key]: typeof value === 'string' && value ? value : undefined,
  };
  model.value = Object.values(changed).some(Boolean) ? changed : undefined;
}
</script>
<template>
  <Space wrap>
    <FormItem v-for="field in fields" :key="field.key" :label="field.label">
      <Select
        v-if="pool"
        :value="model?.[field.key]"
        :options="options(field.key)"
        allow-clear
        show-search
        style="width: 135px"
        @update:value="(v) => update(field.key, v)"
      />
      <Input
        v-else
        :value="model?.[field.key]"
        :maxlength="field.max"
        :placeholder="field.key === 'language' ? '如 zh-CN、en' : undefined"
        style="width: 135px"
        @update:value="(v) => update(field.key, v)"
      />
    </FormItem>
    <FormItem label="难度">
      <Select
        :value="model?.difficulty"
        :options="difficulties"
        allow-clear
        style="width: 100px"
        @update:value="(v) => update('difficulty', v)"
      />
    </FormItem>
  </Space>
</template>
