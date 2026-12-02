<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { ExternalQueueRow } from '#/api/fdmhrm/lifecycle-external';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Pagination,
  Select,
} from 'ant-design-vue';

import {
  externalKinds,
  externalStates,
  getExternalPending,
} from '#/api/fdmhrm/lifecycle-external';

import { departmentOptions } from '../employee/employment';
import { caseTypes } from './labels';
const props = defineProps<{ directory?: HrmDirectory }>();
const emit = defineEmits<{ close: []; select: [caseId: number] }>();
const busy = ref(false);
const company = ref<number>();
const dept = ref<number>();
const loadError = ref('');
const page = ref(1);
const rows = ref<ExternalQueueRow[]>([]);
const total = ref(0);
const depts = computed(() => departmentOptions(props.directory, company.value));
let version = 0;
async function load(p = 1) {
  const v = ++version;
  page.value = p;
  busy.value = true;
  rows.value = [];
  total.value = 0;
  loadError.value = '';
  try {
    const a = await getExternalPending({
      companyId: company.value,
      deptId: dept.value,
      pageNo: p,
      pageSize: 20,
    });
    if (v === version) {
      rows.value = a.list;
      total.value = a.total;
    }
  } catch (error) {
    if (v === version)
      loadError.value =
        error instanceof Error ? error.message : '外部执行待办读取失败';
  } finally {
    if (v === version) busy.value = false;
  }
}
function org(r: ExternalQueueRow) {
  const companyName =
    props.directory?.companies.find((item) => item.id === r.companyId)?.name ||
    `#${r.companyId}`;
  const departmentName =
    props.directory?.departments.find((item) => item.id === r.deptId)?.name ||
    `#${r.deptId}`;
  return `${companyName} / ${departmentName}`;
}
onMounted(() => load());
onBeforeUnmount(() => {
  version++;
});
</script>
<template>
  <Drawer
    open
    title="外部执行待对账"
    width="min(800px, 100vw)"
    @close="emit('close')"
  >
    <div class="grid gap-x-3 md:grid-cols-2">
      <FormItem label="办理公司">
        <Select
          v-model:value="company"
          allow-clear
          :options="directory?.companies"
          :field-names="{ value: 'id', label: 'name' }"
          @change="
            dept = undefined;
            load();
          "
        />
</FormItem><FormItem label="办理部门">
        <Select
          v-model:value="dept"
          allow-clear
          :options="depts"
          :field-names="{ value: 'id', label: 'name' }"
          @change="load()"
        />
      </FormItem>
    </div>
    <Button :loading="busy" @click="load()">刷新待办</Button><Alert v-if="loadError" :message="loadError" type="error" />
    <p v-if="!busy && !rows.length && !loadError" class="mt-3">
      当前范围内没有待对账的外部执行事项
    </p>
    <div v-for="r in rows" :key="r.id" class="my-3 border-b py-2">
      <strong>{{ caseTypes[r.type] }} #{{ r.caseId }} · {{ r.taskTitle }} ·
        {{ externalStates[r.status] }}</strong>
      <p>
        {{ org(r) }} · 截止 {{ r.dueDate }} · {{ externalKinds[r.kind] }} /
        {{ r.systemCode }} · 第 {{ r.attempt }} 次
      </p>
      <p>期望操作 {{ r.expectedOp }}</p>
      <Button size="small" @click="emit('select', r.caseId)">查看办理单</Button>
    </div>
    <Pagination
      v-if="total > 20"
      :current="page"
      :page-size="20"
      :total="total"
      :show-size-changer="false"
      @change="load"
    />
  </Drawer>
</template>
