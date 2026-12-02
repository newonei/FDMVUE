<script setup lang="ts">
import type {
  PayrollCoverage,
  ReviewState,
} from '#/api/fdmhrm/payroll-period-coverage';

import { onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Pagination,
  Space,
  Spin,
  Table,
  Tag,
} from 'ant-design-vue';

import { getPayrollCoverage } from '#/api/fdmhrm/payroll-period-coverage';

const props = defineProps<{
  companyId: number;
  deptId: number;
  month: string;
  scopeLabel: string;
  selectedPeriodId?: number;
}>();
const emit = defineEmits<{
  close: [];
  snapshot: [employeeNo: string];
  trial: [id: number];
  'update:month': [month: string];
}>();
const busy = ref(false);
const errorMessage = ref('');
const page = ref(1);
const result = ref<PayrollCoverage>();
const stateLabels: Record<ReviewState, string> = {
  NO_TRIAL: '缺试算',
  PENDING_REVIEW: '待复核',
  SOURCE_CHANGED: '来源有变',
  UNVERIFIED: '待核实凭据',
  REVIEWED: '已逐项复核',
};
const periodLabels = {
  MISSING: '尚未建月',
  OPEN: '考勤未锁定',
  LOCKED: '考勤已锁定',
};
const sourceLabels = {
  ONE: '唯一匹配',
  NONE: '未匹配',
  AMBIGUOUS: '多行待辨认',
  UNKNOWN: '待核实',
};
const reasonLabels: Record<string, string> = {
  NO_PRIMARY_ASSIGNMENT: '补核本月主岗任职',
  UNBOUND_ACCOUNT: '核对工号与账号绑定',
  NO_PAYROLL_MATCH: '核对原工资表的月份与工号',
  AMBIGUOUS_PAYROLL: '核实重复的原工资行',
  PAYROLL_IDENTITY_UNKNOWN: '核实工资行与员工的对应关系',
  ATTENDANCE_NOT_LOCKED: '核对排班并锁定该员工考勤',
  NO_TRIAL: '在员工月度快照中办理试算',
  DRAFT_AWAITING_REVIEW: '由另一位经办人复核',
  ACTIVE_ADJUSTMENT: '核对当前追补单',
  MISSING_REVIEWER_PROOF: '补核双人签署凭据',
  MISSING_FROZEN_SOURCE: '原试算缺少可核实的来源快照',
  ASSIGNMENTS_CHANGED: '试算后任职已变更',
  ATTENDANCE_VERSION_CHANGED: '锁月版本已变更',
  PAYROLL_ROW_CHANGED: '原工资行已变更',
  PAYROLL_VERSION_CHANGED: '原工资版本已变更，请核对是否影响本人工资',
  DUPLICATE_ACTIVE_TRIAL: '存在多份待核试算',
  INVALID_CASE_POINTER: '核对当前试算与结算单的关联',
  MISSING_ITEM_REVIEW: '核实历史整单确认的逐项依据',
  REVIEW_RECORDED: '可打开试算查看签署记录',
  INVALID_ITEM_REVIEW: '签署人与逐项回执不一致，请复核原始凭据',
  OVERLAPPING_ASSIGNMENTS: '本月主岗任职日期重叠，请核实任职生效日',
};
const modes = {
  ITEMIZED: '逐项签署',
  SINGLE_REASON: '单项差异共用整单依据',
  NO_DIFFERENCES: '已签认各项无差异',
  LEGACY: '历史整单确认',
};
const columns = [
  { key: 'employee', title: '员工 / 工号' },
  { key: 'post', title: '本月主岗' },
  { key: 'source', title: '核对资料' },
  { key: 'state', title: '复核状态' },
  { key: 'reason', title: '依据与待办' },
  { key: 'action', title: '试算' },
];
let version = 0;
async function load() {
  const seq = ++version;
  result.value = undefined;
  errorMessage.value = '';
  busy.value = false;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(props.month)) return;
  busy.value = true;
  try {
    const data = await getPayrollCoverage(
      props.companyId,
      props.deptId,
      props.month,
      page.value,
    );
    if (seq !== version) return;
    const lastPage = Math.max(1, Math.ceil(data.rows.total / 20));
    if (page.value > lastPage) {
      changePage(lastPage);
      return;
    }
    result.value = data;
  } catch (error) {
    if (seq === version)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '无法读取本期对账资料，请重试。';
  } finally {
    if (seq === version) busy.value = false;
  }
}
function changePage(value: number) {
  page.value = value;
  void load();
}
watch(
  () => [props.companyId, props.deptId, props.month],
  () => changePage(1),
  { immediate: true, flush: 'sync' },
);
onScopeDispose(() => {
  ++version;
});
</script>
<template>
  <Drawer open title="按月逐人对账" :width="960" @close="emit('close')">
    <Space direction="vertical" class="coverage">
      <Space wrap>
        <strong>{{ scopeLabel }}</strong>
        <DatePicker
          picker="month"
          value-format="YYYY-MM"
          aria-label="核薪月份"
          placeholder="选择核薪月份"
          :value="month || undefined"
          @update:value="(v) => emit('update:month', String(v || ''))"
        />
        <Button :disabled="!month" @click="load">刷新对账</Button>
      </Space>
      <Alert
        v-if="errorMessage"
        type="error"
        show-icon
        :message="errorMessage"
      />
      <p v-else-if="!month">选择月份，可在建立考勤月之前核对部门主岗名册。</p>
      <Spin v-if="busy" />
      <template v-if="result">
        <p>
          {{ result.month }} · {{ periodLabels[result.periodStatus] }} ·
          部门名册 {{ result.rosterTotal }} 人
        </p>
        <Space v-if="result.rosterTotal" wrap>
          <Tag v-for="(label, state) in stateLabels" :key="state">
            {{ label }} {{ result.counts[state] }}
          </Tag>
          <Tag v-if="result.restrictedCount">
            跨部门受限 {{ result.restrictedCount }}
          </Tag>
        </Space>
        <Alert
          v-if="!result.rosterTotal"
          show-icon
          type="info"
          message="本月没有可核对的主岗任职或锁月快照。请先核对员工名册、主岗和生效日。"
        />
        <p>
          名册包含本部门当月有主岗任职或有效锁月快照的员工，按人去重。原工资表中未绑定身份的工资行，还需由薪酬经办在原表核验。
        </p>
        <Table
          v-if="result.rows.total"
          size="small"
          row-key="employeeId"
          :pagination="false"
          :data-source="result.rows.list"
          :columns="columns"
          :scroll="{ x: 780 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'employee'">
              {{ record.name }} · {{ record.employeeNo }}
            </template>
            <template v-else-if="column.key === 'post'">
              {{ record.postNames.join('、') || '主岗待核实' }}
            </template>
            <template v-else-if="column.key === 'source'">
              {{ record.identity === 'LINKED' ? '账号已绑定' : '账号未绑定' }} ·
              {{ record.lockedAttendance ? '主岗考勤已锁齐' : '主岗考勤待核' }}
              · 工资行{{
                sourceLabels[record.payrollMatch as keyof typeof sourceLabels]
              }}
            </template>
            <template v-else-if="column.key === 'state'">
              {{ stateLabels[record.state as ReviewState] }}
              <div v-if="record.reviewMode">
                {{ modes[record.reviewMode as keyof typeof modes] }}
              </div>
            </template>
            <template v-else-if="column.key === 'reason'">
              <div v-for="reason in record.reasons" :key="reason">
                {{ reasonLabels[reason] ?? '请核对本行原始凭据' }}
              </div>
            </template>
            <Button
              v-else-if="column.key === 'action' && record.trialId"
              type="link"
              @click="emit('trial', record.trialId)"
            >
              打开试算
            </Button>
            <Button
              v-else-if="
                column.key === 'action' &&
                record.state === 'NO_TRIAL' &&
                record.lockedAttendance &&
                result.periodStatus === 'LOCKED' &&
                result.periodId === selectedPeriodId &&
                record.employeeNo
              "
              type="link"
              @click="emit('snapshot', record.employeeNo)"
            >
              查看员工月度快照
            </Button>
          </template>
        </Table>
        <Pagination
          v-if="result.rows.total > 20"
          :current="page"
          :total="result.rows.total"
          :page-size="20"
          :show-size-changer="false"
          @change="changePage"
        />
      </template>
    </Space>
  </Drawer>
</template>
<style scoped>
.coverage {
  width: 100%;
}

.coverage p {
  margin: 0;
}
</style>
