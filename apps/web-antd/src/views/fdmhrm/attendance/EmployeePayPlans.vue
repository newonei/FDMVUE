<script setup lang="ts">
import type { AttendanceRow } from '#/api/fdmhrm/attendance';
import type { BandOption } from '#/api/fdmhrm/post-pay-band';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import {
  employeePayPlans,
  proposeEmployeePayPlan,
  reviewEmployeePayPlan,
} from '#/api/fdmhrm/attendance';
import { bandItems, employeeBandOptions } from '#/api/fdmhrm/post-pay-band';

import { clockText, money, payItems } from './format';
import SecondaryAllowances from './SecondaryAllowances.vue';
const props = defineProps<{
  employeeId: number;
  name: string;
  period: AttendanceRow;
}>();
const emit = defineEmits<{ close: [] }>();
const secondaryOpen = ref(false);
const items = { ...payItems, performanceBase: '绩效基数' };
const kinds: Record<string, string> = {
  HIRE: '入职定薪',
  PROBATION: '转正调薪',
  TRANSFER: '调动定薪',
  SALARY: '在职调薪',
  BENEFIT: '福利及补贴',
  DEDUCTION: '缴费及扣款',
};
const states: Record<string, string> = {
  PENDING: '待另一人复核',
  APPROVED: '已核准',
  REJECTED: '已退回',
};
const columns = [
  { title: '生效日期 / 工资项', key: 'item' },
  { title: '月标准 / 生效月总额（元）', key: 'amount' },
  { title: '提交与审批依据', key: 'proof' },
  { title: '状态 / 复核', key: 'review' },
];
const busy = ref(false);
const editing = ref(false);
const errorMessage = ref('');
const page = ref(1);
const rows = ref<AttendanceRow[]>([]);
const total = ref(0);
const date = ref<string>();
const evidence = ref('');
const first = ref<number>();
const item = ref<string>();
const key = ref('');
const kind = ref<string>();
const monthly = ref<number>();
const checking = ref<AttendanceRow>();
const note = ref('');
const bandError = ref('');
const bandId = ref<number>();
const bandLoading = ref(false);
const options = ref<BandOption[]>([]);
const picked = computed(() => options.value.find((b) => b.id === bandId.value));
let bandTicket = 0;
watch(
  () => [
    editing.value,
    props.period.id,
    props.employeeId,
    date.value,
    item.value,
  ],
  async () => {
    const ticket = ++bandTicket;
    bandId.value = undefined;
    options.value = [];
    bandError.value = '';
    bandLoading.value = false;
    if (!editing.value || !date.value || !item.value || !bandItems[item.value])
      return;
    bandLoading.value = true;
    try {
      const list = await employeeBandOptions(
        props.period.id,
        props.employeeId,
        date.value,
        item.value,
      );
      if (ticket === bandTicket) options.value = list;
    } catch (error) {
      if (ticket === bandTicket)
        bandError.value =
          error instanceof Error ? error.message : '岗位薪档读取失败';
    } finally {
      if (ticket === bandTicket) bandLoading.value = false;
    }
  },
  { flush: 'sync' },
);
const canSave = computed(
  () =>
    item.value &&
    kind.value &&
    date.value &&
    monthly.value !== null &&
    monthly.value !== undefined &&
    (!picked.value ||
      (Math.round(monthly.value * 100) >= picked.value.min_cents &&
        Math.round(monthly.value * 100) <= picked.value.max_cents)) &&
    evidence.value.trim(),
);
async function load() {
  const r = await employeePayPlans(
    props.period.id,
    props.employeeId,
    page.value,
  );
  rows.value = r.list;
  total.value = r.total;
}
async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    await action();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '操作失败，请重试';
  } finally {
    busy.value = false;
  }
}
function newPlan() {
  item.value = undefined;
  kind.value = undefined;
  date.value = undefined;
  monthly.value = undefined;
  first.value = undefined;
  evidence.value = '';
  key.value = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('');
  editing.value = true;
  checking.value = undefined;
}
async function save() {
  if (!canSave.value) return;
  await proposeEmployeePayPlan({
    periodId: props.period.id,
    employeeId: props.employeeId,
    item: item.value,
    changeKind: kind.value,
    effectiveDate: date.value,
    monthlyCents: Math.round(monthly.value! * 100),
    firstMonthTotalCents:
      first.value === null || first.value === undefined
        ? null
        : Math.round(first.value * 100),
    evidence: evidence.value.trim(),
    requestKey: key.value,
    bandId: bandId.value,
  });
  editing.value = false;
  message.success('已提报，待另一位薪酬人员复核');
  page.value = 1;
  await load();
}
async function review(approve: boolean) {
  if (!checking.value || !note.value.trim()) return;
  await reviewEmployeePayPlan(checking.value.id, approve, note.value.trim());
  checking.value = undefined;
  message.success('复核意见已保存');
  await load();
}
function selectReview(row: AttendanceRow) {
  checking.value = row;
  note.value = '';
  editing.value = false;
}
onMounted(() => run(load));
</script>
<template>
  <Modal
    open
    :title="`${name} · 定调薪与福利扣款`"
    width="900px"
    :footer="null"
    @cancel="emit('close')"
  >
    <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon />
    <Space direction="vertical" style="width: 100%">
      <Button @click="secondaryOpen = true">按兼岗核对其他津贴</Button>
      <Button v-if="!editing" @click="newPlan">提报工资项标准</Button>
      <Form v-if="editing" layout="vertical">
        <Space wrap>
          <FormItem label="变更类型" required>
            <Select
              v-model:value="kind"
              style="min-width: 135px"
              :options="
                Object.entries(kinds).map(([value, label]) => ({
                  value,
                  label,
                }))
              "
            />
          </FormItem>
          <FormItem label="原工资表项目" required>
            <Select
              v-model:value="item"
              style="min-width: 155px"
              :options="
                Object.entries(items).map(([value, label]) => ({
                  value,
                  label,
                }))
              "
            />
          </FormItem>
          <FormItem :label="`生效日期（${period.period}）`" required>
            <DatePicker v-model:value="date" value-format="YYYY-MM-DD" />
          </FormItem>
        </Space>
        <Space wrap>
          <FormItem
            v-if="item && date && bandItems[item]"
            label="按实际主岗选择已核准薪档（可选）"
          >
            <Select
              v-model:value="bandId"
              allow-clear
              :loading="bandLoading"
              style="min-width: 240px"
              placeholder="另有批准依据可单独提报"
              not-found-content="当天没有适用的已核准薪档"
              :options="
                options.map((b) => ({
                  value: b.id,
                  label: `${b.label} · ${
                    b.career_grade_code
                      ? `${b.career_grade_label} / ${b.career_grade_code}`
                      : b.grade
                  }（${money(b.min_cents)} 至 ${money(b.max_cents)} 元）`,
                }))
              "
            />
            <Alert v-if="bandError" type="warning" :message="bandError" />
            <div v-if="picked">
              批准文件 {{ picked.approval_ref }} · 岗位说明 #{{
                picked.post_plan_id
              }}<span v-if="picked.career_grade_code">
                · 限定个人职级 {{ picked.career_grade_label }}（{{
                  picked.career_grade_code
                }}）</span><span v-if="picked.coefficient_rule_id">
                · 绩效系数规则 #{{ picked.coefficient_rule_id }}</span>
            </div>
          </FormItem>
          <FormItem label="批准的月标准（元）" required>
            <InputNumber v-model:value="monthly" :precision="2" />
          </FormItem>
          <FormItem label="生效月工资项总额（元）">
            <InputNumber v-model:value="first" :precision="2" />
          </FormItem>
        </Space>
        <p>
          月中入职、异动或非完整任职月，可填写已经核准的当月整项金额。金额符号与原工资项一致。
        </p>
        <FormItem label="审批文件、任职单或约定依据" required>
          <Input v-model:value="evidence" :maxlength="255" />
        </FormItem>
        <Space>
          <Button
            type="primary"
            :loading="busy"
            :disabled="!canSave"
            @click="run(save)"
          >
            提交复核
</Button><Button @click="editing = false">收起</Button>
        </Space>
      </Form>
      <Table
        :data-source="rows"
        :columns="columns"
        row-key="id"
        :pagination="false"
        size="small"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'item'">
            {{ clockText(record.effective_date, true) }} ·
            {{ items[record.item_code as keyof typeof items] }}<br />{{
              kinds[record.change_kind]
            }}
            · 任职 #{{ record.assignment_id }} / 岗位 #{{ record.post_id }}
          </template>
          <template v-else-if="column.key === 'amount'">
            {{ money(record.monthly_cents) }} /
            {{ money(record.first_month_total_cents) }}
          </template>
          <template v-else-if="column.key === 'proof'">
            {{ record.evidence }}<br /><span v-if="record.band_id">薪档 {{ record.band_label }}（{{ record.band_code }}） ·
              {{ record.band_grade
              }}<span v-if="record.career_grade_event_id">
                · 定薪时个人职级 {{ record.career_grade_label }}（{{
                  record.career_grade_code
                }}），异动 #{{ record.career_grade_event_id }}</span>，{{ money(record.band_min_cents) }} 至
              {{ money(record.band_max_cents) }} 元，依据
              {{ record.band_approval_ref }}<br /></span>{{ record.review_note ?? '' }}
          </template>
          <template v-else>
            {{ states[record.status] }} · #{{ record.id }}
            <Button
              v-if="record.status === 'PENDING'"
              type="link"
              @click="selectReview(record as AttendanceRow)"
            >
              复核
            </Button>
          </template>
        </template>
      </Table>
      <Pagination
        v-model:current="page"
        :total="total"
        :page-size="10"
        :show-size-changer="false"
        @change="run(load)"
      />
      <Form v-if="checking" layout="vertical">
        <FormItem :label="`复核 #${checking.id} 的依据`" required>
          <Input v-model:value="note" :maxlength="255" />
</FormItem><Space>
          <Button
            type="primary"
            :loading="busy"
            :disabled="!note.trim()"
            @click="run(() => review(true))"
          >
            核准
</Button><Button
            :loading="busy"
            :disabled="!note.trim()"
            @click="run(() => review(false))"
          >
            退回
          </Button>
        </Space>
      </Form>
    </Space>
  </Modal>
  <SecondaryAllowances
    v-if="secondaryOpen"
    :key="`${period.id}-${employeeId}`"
    :period-id="period.id"
    :employee-id="employeeId"
    :month="String(period.period)"
    :name="name"
    @close="secondaryOpen = false"
  />
</template>
