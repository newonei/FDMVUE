<script setup lang="ts">
import type { EmployeeDirectory } from './employment';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Input,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import { extractRoster, getRosterExports } from '#/api/fdmhrm/roster';

import { departmentOptions } from './employment';
const props = defineProps<{
  asOf: string;
  companyId?: number;
  deptId?: number;
  directory: EmployeeDirectory;
  postId?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const company = ref(props.companyId);
const department = ref(props.deptId);
const post = ref(props.postId);
const day = ref(props.asOf);
const departments = computed(() =>
  departmentOptions(props.directory, company.value),
);
const busy = ref(false);
const errorMessage = ref('');
const historyError = ref(false);
const notice = ref('');
const purpose = ref('');
const after = ref<null | number>(0);
const entries = ref<Awaited<ReturnType<typeof getRosterExports>>>([]);
const names = { label: 'name', value: 'id' };
let version = 0;
async function history() {
  const seq = ++version;
  entries.value = [];
  historyError.value = false;
  if (!company.value || !department.value) return;
  try {
    const next = await getRosterExports(company.value, department.value);
    if (seq === version) entries.value = next;
  } catch {
    if (seq === version) historyError.value = true;
  }
}
watch(company, () => {
  department.value = undefined;
});
watch([company, department], history, { immediate: true });
watch([company, department, post, day, purpose], () => {
  after.value = 0;
  notice.value = '';
  errorMessage.value = '';
});
async function download() {
  if (
    !company.value ||
    !department.value ||
    !day.value ||
    purpose.value.trim().length < 2 ||
    after.value === null ||
    busy.value
  )
    return;
  busy.value = true;
  errorMessage.value = '';
  try {
    const file = await import('xlsx');
    const result = await extractRoster({
      companyId: company.value,
      deptId: department.value,
      postId: post.value,
      asOf: day.value,
      purpose: purpose.value.trim(),
      afterId: after.value,
    });
    if (result.rows.length > 0) {
      const book = file.utils.book_new();
      const sheet = file.utils.aoa_to_sheet([
        [
          '工号',
          '姓名',
          '公司',
          '部门',
          '岗位',
          '主兼岗',
          '生效日期',
          '结束日期',
        ],
        ...result.rows.map((r) => [
          r.employeeNo,
          r.name,
          r.company,
          r.department,
          r.post,
          r.kind === 'PRIMARY' ? '主岗' : '兼岗',
          r.startDate,
          r.endDate ?? '',
        ]),
      ]);
      file.utils.book_append_sheet(book, sheet, '岗位任职');
      file.writeFile(book, `岗位任职-${day.value}-记录${result.auditId}.xlsx`);
    }
    after.value = result.nextAfterId;
    notice.value =
      result.rows.length > 0
        ? `导出记录 #${result.auditId}，共 ${result.rows.length} 段任职。${after.value === null ? '本范围已导完。' : '可继续导出下一批。'}`
        : '所选日期和范围没有在岗任职。';
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '导出失败，可重试当前批次';
  } finally {
    busy.value = false;
    await history();
  }
}
</script>
<template>
  <Drawer
    open
    title="导出岗位任职名册"
    width="min(780px, 100vw)"
    :closable="!busy"
    :keyboard="!busy"
    :mask-closable="!busy"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-4">
      <Space wrap>
        <Select
          v-model:value="company"
          class="w-40"
          :options="directory.companies"
          :field-names="names"
          placeholder="公司"
          :disabled="busy"
        />
        <Select
          v-model:value="department"
          class="w-40"
          :options="departments"
          :field-names="names"
          placeholder="部门"
          :disabled="busy || !company"
        />
        <Select
          v-model:value="post"
          class="w-40"
          allow-clear
          :options="directory.posts"
          :field-names="names"
          placeholder="全部岗位"
          :disabled="busy"
        />
        <DatePicker
          v-model:value="day"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
          :disabled="busy"
        />
      </Space>
      <label>导出用途<Input
          v-model:value="purpose"
          :disabled="busy"
          :maxlength="160"
          placeholder="例如核对该部门月末在岗名单"
      /></label>
      <p>
        每行记录一段在岗任职，主岗、兼岗分列标记。每份文件最多 1,000
        行，按当前记录分批导出。
      </p>
      <div>
        <Button
          type="primary"
          :loading="busy"
          :disabled="
            !company ||
            !department ||
            !day ||
            purpose.trim().length < 2 ||
            after === null
          "
          @click="download"
        >
          {{ after ? '导出下一批' : '导出任职名册' }}
        </Button>
      </div>
      <Alert v-if="notice" type="info" :message="notice" /><Alert
        v-if="errorMessage"
        type="error"
        :message="errorMessage"
      />
      <template v-if="company && department">
        <h3>本部门导出记录</h3>
        <Alert
          v-if="historyError"
          type="warning"
          message="导出记录暂时无法读取"
        />
        <Table
          v-else
          row-key="id"
          size="small"
          :data-source="entries"
          :pagination="{ pageSize: 5 }"
          :columns="[
            { title: '记录', dataIndex: 'id' },
            { title: '导出日期', dataIndex: 'createdAt' },
            { title: '任职日期', dataIndex: 'asOf' },
            { title: '经办账号', dataIndex: 'actorId' },
            { title: '用途', dataIndex: 'purpose' },
            { title: '行数', dataIndex: 'rowCount' },
          ]"
        />
      </template>
    </div>
  </Drawer>
</template>
