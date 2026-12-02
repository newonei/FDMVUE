<script lang="ts" setup>
import type {
  SkillDepartment,
  SkillVisibilityScope,
} from '#/api/fdmskill/community';

import { computed } from 'vue';

import { Button, FormItem, Select } from 'ant-design-vue';

import { MAX_SKILL_DEPARTMENTS, visibilityLabels } from './model';

const props = defineProps<{
  departments: SkillDepartment[];
  disabled: boolean;
  error: string;
  loading: boolean;
}>();
const emit = defineEmits<{ retry: [] }>();
const scope = defineModel<SkillVisibilityScope>({ required: true });
const departmentIds = defineModel<string[]>('departmentIds', {
  required: true,
});
const scopes = (['PRIVATE', 'DEPARTMENTS'] as const).map((value) => ({
  label: visibilityLabels[value],
  value,
}));
const departmentOptions = computed(() => {
  const names = new Map(props.departments.map(({ id, name }) => [id, name]));
  const selected = new Set(departmentIds.value);
  const limitReached = selected.size >= MAX_SKILL_DEPARTMENTS;
  const options = props.departments.map(({ id, name, parentId }) => {
    const parentName = parentId && names.get(parentId);
    return {
      disabled: limitReached && !selected.has(id),
      label: parentName ? `${parentName} / ${name}` : name,
      value: id,
    };
  });
  for (const id of selected) {
    if (!names.has(id)) {
      options.push({
        disabled: false,
        label: `部门 ${id}（不可用）`,
        value: id,
      });
    }
  }
  return options;
});
</script>

<template>
  <FormItem label="可见范围" required>
    <Select
      v-model:value="scope"
      :options="scopes"
      :disabled="disabled"
      aria-label="可见范围"
    />
  </FormItem>
  <FormItem v-if="scope === 'DEPARTMENTS'" label="可见部门" required>
    <Select
      v-model:value="departmentIds"
      :options="departmentOptions"
      :disabled="disabled || loading || Boolean(error)"
      :loading="loading"
      allow-clear
      max-tag-count="responsive"
      mode="multiple"
      not-found-content="暂无可选部门"
      option-filter-prop="label"
      placeholder="搜索并选择可见部门"
      show-search
      aria-label="可见部门"
    />
    <div v-if="error" role="alert" class="mt-1 text-sm text-red-600">
      {{ error }}
      <Button
        type="link"
        size="small"
        :disabled="disabled"
        @click="emit('retry')"
      >
        重试
      </Button>
    </div>
    <div v-else class="mt-1 text-xs text-gray-500">
      发布后，所选部门的成员可以查看和下载。子部门需单独选择。
    </div>
  </FormItem>
</template>
