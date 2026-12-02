<script setup lang="ts">
import type {
  EmploymentContract,
  LifecycleEmployee,
} from '#/api/fdmhrm/lifecycle';

import { reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Form,
  FormItem,
  Input,
  Modal,
  Spin,
  Table,
} from 'ant-design-vue';

import {
  getEmployeeContracts,
  registerEmployeeContract,
} from '#/api/fdmhrm/lifecycle';

import ArchiveIndexDrawer from './ArchiveIndexDrawer.vue';
import EmployeePicker from './EmployeePicker.vue';
import ExpiryRegister from './ExpiryRegister.vue';

const props = defineProps<{ canManage: boolean }>();
const employee = ref<LifecycleEmployee>();
const rows = ref<EmploymentContract[]>([]);
const loading = ref(false);
const loadError = ref('');
const open = ref(false);
const archiveOpen = ref(false);
const saving = ref(false);
const formError = ref('');
const blank = () => ({
  contractNo: '',
  type: '',
  startDate: '',
  endDate: '',
  reference: '',
});
const form = reactive(blank());
let version = 0;
const refreshKey = ref(0);
async function load() {
  const token = ++version;
  rows.value = [];
  loadError.value = '';
  if (!employee.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const result = await getEmployeeContracts(employee.value.id);
    if (token === version) rows.value = result;
  } catch (error) {
    if (token === version)
      loadError.value =
        error instanceof Error ? error.message : '合同目录读取失败。';
  } finally {
    if (token === version) loading.value = false;
  }
}
watch(
  () => employee.value?.id,
  () => {
    open.value = false;
    void load();
  },
);
function start() {
  Object.assign(form, blank());
  formError.value = '';
  open.value = true;
}
async function save() {
  if (!props.canManage || !employee.value || saving.value) return;
  if (!form.contractNo.trim() || !form.type.trim() || !form.startDate) {
    formError.value = '请填写合同编号、类型和开始日期。';
    return;
  }
  if (form.endDate && form.endDate < form.startDate) {
    formError.value = '结束日期不能早于开始日期。';
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    await registerEmployeeContract({
      employeeId: employee.value.id,
      contractNo: form.contractNo.trim(),
      type: form.type.trim(),
      startDate: form.startDate,
      endDate: form.endDate || undefined,
      reference: form.reference.trim() || undefined,
    });
    open.value = false;
    refreshKey.value++;
    await load();
  } catch (error) {
    formError.value =
      error instanceof Error ? error.message : '合同登记未成功。';
  } finally {
    saving.value = false;
  }
}
const columns = [
  { title: '合同编号', dataIndex: 'contractNo' },
  { title: '类型', dataIndex: 'type' },
  { title: '开始日期', dataIndex: 'startDate' },
  { title: '结束日期', key: 'end' },
  { title: '档案引用', dataIndex: 'reference' },
];
</script>
<template>
  <Button class="mb-3" @click="archiveOpen = true">受控电子档案</Button>
  <ArchiveIndexDrawer
    v-if="archiveOpen"
    :can-manage="canManage"
    @close="archiveOpen = false"
  />
  <ExpiryRegister
    :can-manage="canManage"
    :refresh-key="refreshKey"
    @changed="load"
  />
  <div class="mb-4 flex flex-wrap items-end gap-3">
    <label class="grid w-64 gap-1">员工档案<EmployeePicker v-model:value="employee" /></label>
    <Button v-if="canManage && employee" type="primary" @click="start">
      登记合同
    </Button>
  </div>
  <Empty v-if="!employee" description="选择员工后查看合同" />
  <Spin v-else-if="loading" />
  <Alert v-else-if="loadError" :message="loadError" type="error" show-icon>
    <template #action>
      <Button size="small" @click="load">重试</Button>
    </template>
  </Alert>
  <Table
    v-else
    row-key="id"
    :data-source="rows"
    :columns="columns"
    :pagination="false"
    :scroll="{ x: 640 }"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'end'">
        {{ record.endDate || '无固定截止日' }}
      </template>
    </template>
  </Table>
  <Modal
    v-if="open"
    open
    title="登记劳动合同"
    ok-text="登记"
    :confirm-loading="saving"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving"
    :cancel-button-props="{ disabled: saving }"
    @ok="save"
    @cancel="open = false"
  >
    <p>{{ employee?.name }} · {{ employee?.employeeNo }}</p>
    <Form layout="vertical" :disabled="saving">
      <FormItem label="合同编号" required>
        <Input v-model:value="form.contractNo" :maxlength="80" />
      </FormItem>
      <FormItem label="合同类型" required>
        <Input v-model:value="form.type" :maxlength="64" />
      </FormItem>
      <div class="grid grid-cols-2 gap-x-3">
        <FormItem label="开始日期" required>
          <DatePicker
            v-model:value="form.startDate"
            class="w-full"
            value-format="YYYY-MM-DD"
          />
</FormItem><FormItem label="结束日期">
          <DatePicker
            v-model:value="form.endDate"
            class="w-full"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
      </div>
      <FormItem label="档案引用">
        <Input
          v-model:value="form.reference"
          placeholder="内部档案编号或凭据引用"
          :maxlength="160"
        />
      </FormItem>
      <Alert v-if="formError" type="warning" :message="formError" show-icon />
    </Form>
  </Modal>
</template>
