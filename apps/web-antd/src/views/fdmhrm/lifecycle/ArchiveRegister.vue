<script setup lang="ts">
import type {
  ArchiveAccess,
  ArchiveField,
  ArchiveGrant,
} from '#/api/fdmhrm/archive-index';
import type { LifecycleEmployee } from '#/api/fdmhrm/lifecycle';

import { computed, reactive, ref } from 'vue';

import { buildUUID } from '@vben/utils';

import { Alert, Button, DatePicker, FormItem, Input } from 'ant-design-vue';

import {
  archiveFields,
  registerArchivedRecord,
} from '#/api/fdmhrm/archive-index';

import EmployeePicker from './EmployeePicker.vue';
const props = defineProps<{ access: ArchiveAccess; grant: ArchiveGrant }>();
const emit = defineEmits<{ cancel: []; saved: [id: number] }>();
const employee = ref<LifecycleEmployee>();
const data = reactive({
  archiveNo: '',
  asOf: '',
  retainUntil: '',
  metadata: {} as Partial<Record<ArchiveField, string>>,
});
const fields = computed(() =>
  props.grant.readFields.filter((f) => f !== 'ARCHIVE_NO' && f !== 'EMPLOYEE'),
);
const busy = ref(false);
const loadError = ref('');
let key = '';
let previous = '';
async function save() {
  if (busy.value) return;
  loadError.value = '';
  if (
    !employee.value ||
    !data.archiveNo.trim() ||
    !data.asOf ||
    !data.retainUntil
  ) {
    loadError.value = '请填写归属日期、员工、受控档号和索引留存期限';
    return;
  }
  const metadata: Partial<Record<ArchiveField, string>> = {};
  for (const f of fields.value) {
    const value = data.metadata[f]?.trim();
    if (value) metadata[f] = value;
  }
  const body = {
    ...props.access,
    employeeId: employee.value.id,
    asOf: data.asOf,
    retainUntil: data.retainUntil,
    archiveNo: data.archiveNo.trim(),
    metadata,
  };
  const serialized = JSON.stringify(body);
  if (serialized !== previous) {
    previous = serialized;
    key = buildUUID();
  }
  busy.value = true;
  try {
    emit('saved', await registerArchivedRecord({ ...body, requestKey: key }));
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '档案登记未成功';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="border p-3">
    <h4>登记现场资料索引</h4>
    <div class="grid gap-x-3 md:grid-cols-2">
      <FormItem label="任职归属日期" required>
        <DatePicker
          v-model:value="data.asOf"
          class="w-full"
          value-format="YYYY-MM-DD"
        />
      </FormItem>
      <FormItem label="归档员工" required>
        <EmployeePicker
          v-if="data.asOf"
          v-model:value="employee"
          :company-id="grant.companyId"
          :dept-id="grant.deptId"
          :as-of="data.asOf"
        /><span v-else>请先选择任职归属日期</span>
      </FormItem>
      <FormItem label="受控档号" required>
        <Input v-model:value="data.archiveNo" :maxlength="80" />
      </FormItem>
      <FormItem label="索引留存截止日" required>
        <DatePicker
          v-model:value="data.retainUntil"
          class="w-full"
          value-format="YYYY-MM-DD"
        />
      </FormItem>
      <FormItem
        v-for="field in fields"
        :key="field"
        :label="archiveFields[field]"
      >
        <DatePicker
          v-if="field === 'ISSUED' || field === 'EXPIRES'"
          v-model:value="data.metadata[field]"
          class="w-full"
          value-format="YYYY-MM-DD"
        /><Input v-else v-model:value="data.metadata[field]" :maxlength="160" />
      </FormItem>
    </div>
    <Alert v-if="loadError" type="error" :message="loadError" /><Button
      type="primary"
      :loading="busy"
      @click="save"
    >
      确认登记索引
</Button><Button :disabled="busy" class="ml-2" @click="emit('cancel')">
      返回目录
    </Button>
  </section>
</template>
