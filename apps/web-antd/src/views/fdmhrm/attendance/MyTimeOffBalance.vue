<script setup lang="ts">
import type { AttendanceRow, BalanceLedger } from '#/api/fdmhrm/attendance';

import { onMounted, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Pagination,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import { adjustTimeOff, getTimeOffLedger } from '#/api/fdmhrm/attendance';

import { clockText } from './format';
import TimeOffQuotaDetail from './TimeOffQuotaDetail.vue';
const props = defineProps<{ employeeId?: number; periodId?: number }>();
const busy = ref(false);
const data = ref<BalanceLedger>();
const edit = ref(false);
const errorMessage = ref('');
const page = ref(1);
const labels: Record<string, string> = {
  QUOTA_RESTORE: '额度冲正恢复',
  QUOTA_EXPIRE: '额度到期',
  QUOTA_CAP: '年度结转上限扣减',
  OPENING: '核准期初',
  ADJUSTMENT: '人工调整',
  EARN: '加班换休',
  USE: '已批调休核销',
  REVERSE_EARN: '冲回折算',
  REVERSE_USE: '退回核销',
};
const columns = [
  ['生效日', 'effective_day'],
  ['类型', 'kind'],
  ['变动分钟', 'amount'],
  ['来源依据', 'evidence'],
].map(([title, key]) => ({ title, key, dataIndex: key }));
const form = reactive({
  kind: 'OPENING',
  minutes: undefined as number | undefined,
  effectiveDay: '',
  evidence: '',
  key: '',
});
let generation = 0;
async function load() {
  const g = ++generation;
  try {
    const r = await getTimeOffLedger(
      page.value,
      props.periodId,
      props.employeeId,
    );
    if (g === generation) {
      data.value = r;
      errorMessage.value = '';
    }
  } catch (error) {
    if (g === generation) {
      data.value = undefined;
      errorMessage.value =
        error instanceof Error ? error.message : '读取余额失败';
    }
  }
}
onMounted(load);
watch(page, load);
watch(
  () => [props.periodId, props.employeeId],
  () => {
    data.value = undefined;
    edit.value = false;
    errorMessage.value = '';
    if (page.value === 1) void load();
    else page.value = 1;
  },
);
function start() {
  form.key = crypto.randomUUID
    ? crypto.randomUUID()
    : [...crypto.getRandomValues(new Uint32Array(4))]
        .map((x) => x.toString(16))
        .join('');
  form.evidence = '';
  form.minutes = undefined;
  edit.value = true;
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  try {
    await adjustTimeOff({
      periodId: props.periodId,
      employeeId: props.employeeId,
      kind: form.kind,
      effectiveDay: form.effectiveDay,
      minutes: form.minutes,
      evidence: form.evidence,
      requestKey: form.key,
    });
    message.success('余额流水已登记');
    edit.value = false;
    await load();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存失败';
  } finally {
    busy.value = false;
  }
}
function display(r: AttendanceRow, k: string) {
  if (k === 'effective_day') return clockText(r[k], true);
  if (k === 'kind') return labels[String(r[k])] ?? r[k];
  return r[k];
}
</script>
<template>
  <section>
    <Space wrap>
      <strong>调休余额</strong><Button size="small" @click="load">刷新</Button><Button v-if="periodId" size="small" @click="start">
        登记期初或调整
      </Button>
    </Space>
    <Alert
      v-if="errorMessage"
      type="error"
      :message="errorMessage"
      show-icon
    /><template v-if="data">
      <div v-for="c in data.balances" :key="c.company_id">
        {{ c.company_name || `#${c.company_id}` }} ·
        {{ c.balance_minutes }} 分钟
        <TimeOffQuotaDetail
          :company-id="c.company_id"
          :employee-id="employeeId"
          :period-id="periodId"
          @changed="load"
        />
      </div>
      <p v-if="!data.balances.length && data.entries.total">
        当前授权可查看以下部门流水。
      </p>
      <Empty
        v-if="!data.entries.total && !data.balances.length"
        description="暂无调休流水"
      />
      <template v-if="data.entries.total">
        <Table
          :columns="columns"
          :data-source="data.entries.list"
          row-key="id"
          size="small"
          :pagination="false"
        >
          <template #bodyCell="{ column, record }">
            {{ display(record as AttendanceRow, String(column.key)) }}
          </template>
        </Table>
        <Pagination
          v-model:current="page"
          :total="data.entries.total"
          :page-size="20"
          :show-size-changer="false"
        />
      </template>
    </template>
    <Form v-if="edit" layout="vertical" style="margin-top: 16px">
      <Space wrap>
        <FormItem label="变动类型">
          <Select
            v-model:value="form.kind"
            :options="[
              { label: '核准期初', value: 'OPENING' },
              { label: '人工调整', value: 'ADJUSTMENT' },
            ]"
            style="width: 140px"
          />
        </FormItem>
        <FormItem label="生效日">
          <Input v-model:value="form.effectiveDay" type="date" />
</FormItem><FormItem label="变动分钟（负值为扣减）">
          <InputNumber v-model:value="form.minutes" :precision="0" />
        </FormItem>
      </Space>
      <FormItem label="核准依据及凭证">
        <Input v-model:value="form.evidence" :maxlength="160" />
</FormItem><Space>
        <Button type="primary" :loading="busy" @click="save">确认登记</Button><Button @click="edit = false">取消</Button>
      </Space>
    </Form>
  </section>
</template>
