<script lang="ts" setup>
import type {
  SkillDepartment,
  SkillVisibilityScope,
} from '#/api/fdmskill/community';

import { Button, FormItem, Select } from 'ant-design-vue';

import { visibilityLabels } from './model';

defineProps<{
  department?: SkillDepartment;
  disabled: boolean;
  error: string;
  loading: boolean;
}>();
const emit = defineEmits<{ retry: [] }>();
const scope = defineModel<SkillVisibilityScope>({ required: true });
const scopes = (['PRIVATE', 'DEPARTMENTS'] as const).map((value) => ({
  label: visibilityLabels[value],
  value,
}));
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
  <FormItem v-if="scope === 'DEPARTMENTS'" label="所属部门">
    <div v-if="loading" role="status">正在读取所属部门…</div>
    <div v-else-if="error" role="alert" class="text-sm text-red-600">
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
    <template v-else-if="department">
      <div class="font-medium">{{ department.name }}</div>
      <div class="mt-1 text-xs text-gray-500">
        发布后，仅本部门成员可查看和下载。
      </div>
    </template>
    <div v-else class="text-sm text-gray-500">
      当前账号没有可用的所属部门，可以选择「仅自己」。
    </div>
  </FormItem>
</template>
