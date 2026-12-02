<script setup lang="ts">
import type { LifecycleEmployee } from '#/api/fdmhrm/lifecycle';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Select } from 'ant-design-vue';

import { getLifecycleEmployees } from '#/api/fdmhrm/lifecycle';

const props = defineProps<{
  asOf?: string;
  companyId?: number;
  deptId?: number;
  value?: LifecycleEmployee;
}>();
const emit = defineEmits<{
  'update:value': [person: LifecycleEmployee | undefined];
}>();
const rows = ref<LifecycleEmployee[]>([]);
const loading = ref(false);
const failed = ref(false);
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function clear() {
  ++version;
  clearTimeout(timer);
  rows.value = [];
  failed.value = false;
  loading.value = false;
}
watch(
  () => [props.asOf, props.companyId, props.deptId],
  () => {
    clear();
    emit('update:value', undefined);
  },
);
onBeforeUnmount(clear);
function search(keyword = '') {
  const token = ++version;
  clearTimeout(timer);
  loading.value = true;
  failed.value = false;
  timer = setTimeout(
    async () => {
      try {
        const result = await getLifecycleEmployees({
          keyword: keyword.trim(),
          asOf: props.asOf,
          companyId: props.companyId,
          deptId: props.deptId,
        });
        if (token === version) rows.value = result;
      } catch {
        if (token === version) {
          failed.value = true;
          rows.value = [];
        }
      } finally {
        if (token === version) loading.value = false;
      }
    },
    keyword ? 200 : 0,
  );
}
</script>
<template>
  <Select
    :value="value?.id"
    show-search
    allow-clear
    :filter-option="false"
    :loading="loading"
    :options="
      (value && !rows.some((r) => r.id === value?.id)
        ? [value, ...rows]
        : rows
      ).map((r) => ({ value: r.id, label: `${r.name} · ${r.employeeNo}` }))
    "
    placeholder="按姓名或工号搜索"
    @search="search"
    @dropdown-visible-change="(open: boolean) => open && search()"
    @change="
      (id) =>
        emit(
          'update:value',
          rows.find((r) => r.id === id),
        )
    "
  />
  <p v-if="failed" role="alert">员工查询失败，请重新搜索。</p>
</template>
