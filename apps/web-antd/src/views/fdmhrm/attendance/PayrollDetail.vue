<script setup lang="ts">
import type {
  PayExplanation,
  PayReviewSubmission,
  PayTrialDetail,
} from '#/api/fdmhrm/attendance';
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { ContributionSource } from '#/api/fdmhrm/pay-contribution';
import type { SecondaryEvidence } from '#/api/fdmhrm/secondary-allowance';
import type { WageTaxEvidence } from '#/api/fdmhrm/wage-tax';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  Divider,
  message,
  Modal,
  Table,
} from 'ant-design-vue';

import {
  confirmPayTrial,
  explainPayTrial,
  hrPayHandoff,
  paySlipStatus,
  payTrialDetail,
  submitPayHandoff,
} from '#/api/fdmhrm/attendance';

import ContributionEvidence from './ContributionEvidence.vue';
import FactoryReconciliation from './FactoryReconciliation.vue';
import { clockText, money, payItems, statusNames } from './format';
import PayrollItemReview from './PayrollItemReview.vue';
import SecondaryAllowanceEvidence from './SecondaryAllowanceEvidence.vue';
import WageTaxPanel from './WageTaxPanel.vue';
import WageTaxSnapshot from './WageTaxSnapshot.vue';
const props = defineProps<{
  directory: HrmDirectory;
  id: number;
  parentIds?: number[];
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const previous = ref<number>();
const taxPanelOpen = ref(false);
const ancestors = computed(() => [...(props.parentIds ?? []), props.id]);
const historical = computed(() => !!props.parentIds?.length);
const handoff = ref<Awaited<ReturnType<typeof hrPayHandoff>>>();
const showFactory = ref(false);
const { hasAccessByCodes } = useAccess();
const permitted = computed(
  () =>
    hasAccessByCodes(['fdmhrm:attendance:payroll']) &&
    hasAccessByCodes(['fdmplatform:payroll:query']),
);
const slip = ref<Awaited<ReturnType<typeof paySlipStatus>>>();
const slipNames: Record<string, string> = {
  PENDING: '尚未投递',
  SENDING: '投递中',
  SENT: '已发送',
  DELIVERED: '已送达',
  SUCCESS: '已送达',
  VIEWED: '已查阅',
  FAILED: '投递失败',
  REVOKED: '已撤销',
  EXPIRED: '已过查看期限',
  UNKNOWN: '待核验',
};
interface Line {
  item: string;
  sourceCents: number;
  trialCents: number;
  differenceCents: number;
  method: string;
}
interface Source {
  secondaryAllowance?: SecondaryEvidence;
  contributions?: ContributionSource[];
  wageTax?: WageTaxEvidence;
  employeePayGrades?: {
    assignment_id: number;
    band_id: number;
    grade_code: string;
    grade_event_id: number;
    grade_label: string;
    item_code: string;
    pay_plan_id: number;
  }[];
  employeePayChecks?: {
    differenceCents?: number;
    expectedCents?: number;
    item: string;
    planId?: number;
    sourceCents: number;
    status: string;
  }[];
  costBasis?: string;
  costByCenter?: {
    code: string;
    deptId: number;
    grossCents: number;
    name: string;
    status: string;
  }[];
  costByDay?: {
    assignmentId: number;
    costCenter?: {
      code: string;
      effectiveDate: string;
      name: string;
      pointKey: string;
      revision: number;
    };
    date: string;
    dayId: number;
    deptId: number;
    grossCents?: number;
    lockVersion: number;
    periodId: number;
    postId: number;
    revision: number;
    units?: number;
  }[];
  rule: string;
  coefficient: number;
  postBandCoefficient?: {
    bandId: number;
    bandName: string;
    coefficientRuleId: number;
    grade: string;
    payPlanId: number;
  };
  result: { grade: string; id: number };
  attendance: {
    dept_id: number;
    overtime_minutes: number;
    payable_overtime?: number;
    period_id: number;
    timeoff_overtime?: number;
    version: number;
  }[];
  costByDepartment: {
    basis: string;
    deptId: number;
    grossCents: number;
    units: number;
  }[];
}
const ai = ref<PayExplanation>();
const busy = ref(false);
const errorMessage = ref('');
const lines = ref<Line[]>([]);
const row = ref<PayTrialDetail>();
const source = ref<Source>();
const contributionBlocked = computed(
  () =>
    source.value?.contributions?.some(
      (f) =>
        f.status === 'RULE_CHANGED' ||
        f.items.some((i) => i.status === 'PLAN_CONFLICT'),
    ) ?? false,
);
const methods: Record<string, string> = {
  WAGE_TAX: '核准工薪扣缴复算',
  SECONDARY_ALLOWANCE: '核准兼岗津贴及其他津贴组成',
  IMPORTED: '原表带入',
  REGIONAL: '地区缴费规则复算',
  EMPLOYEE_PLAN: '个人缴费特批',
  ATTENDANCE: '扣薪时数',
  PERFORMANCE: '绩效系数',
  OVERTIME: '已批加班',
};
const aiStates: Record<string, string> = {
  PENDING: '模型生成中，可稍后刷新',
  MANUAL: '请人工说明差异',
  INVALID: '模型输出未通过校验，转人工复核',
  SUCCEEDED: '差异说明草稿',
};
const aiLabel = computed(() =>
  ai.value ? (aiStates[ai.value.status] ?? ai.value.status) : '',
);
let generation = 0;
async function load() {
  const id = props.id;
  const view = generation;
  const r = await payTrialDetail(id);
  if (view !== generation) return;
  if (r.id !== id)
    throw new Error('返回的试算版本与当前记录不符，请重新打开。');
  const detailLines = JSON.parse(String(r.lines_json));
  const detailSource = JSON.parse(String(r.source_json));
  row.value = r;
  lines.value = detailLines;
  source.value = detailSource;
  if (r.status === 'CONFIRMED') {
    const result = await hrPayHandoff(id);
    if (view !== generation) return;
    handoff.value = result;
  }
  const result = await paySlipStatus(id);
  if (view === generation) slip.value = result;
}
async function run(action: () => Promise<void>) {
  if (busy.value || !permitted.value) return;
  const view = generation;
  busy.value = true;
  errorMessage.value = '';
  try {
    await action();
  } catch (error) {
    if (view === generation)
      errorMessage.value =
        error instanceof Error ? error.message : '读取或保存失败';
  } finally {
    if (view === generation) busy.value = false;
  }
}
watch(
  [() => props.id, permitted],
  () => {
    ++generation;
    row.value = undefined;
    source.value = undefined;
    lines.value = [];
    handoff.value = undefined;
    slip.value = undefined;
    ai.value = undefined;
    previous.value = undefined;
    showFactory.value = false;
    taxPanelOpen.value = false;
    errorMessage.value = '';
    busy.value = false;
    if (permitted.value) void run(load);
  },
  { immediate: true, flush: 'sync' },
);
onScopeDispose(() => {
  ++generation;
});
async function confirm(submission: PayReviewSubmission) {
  const view = generation;
  if (historical.value) return;
  await confirmPayTrial(props.id, submission);
  if (view !== generation) return;
  message.success('复核已登记');
  await load();
  if (view === generation) emit('saved');
}
async function handoffToPayroll() {
  const result = await submitPayHandoff(props.id);
  const view = generation;
  if (view === generation) handoff.value = result;
}
async function explain() {
  const result = await explainPayTrial(props.id);
  const view = generation;
  if (view === generation) ai.value = result;
}
const column = (title: string, key: string) => ({ title, key, dataIndex: key });
const columns = [
  column('工资项', 'item'),
  column('原工资（元）', 'sourceCents'),
  column('试算（元）', 'trialCents'),
  column('差额（元）', 'differenceCents'),
  column('取值依据', 'method'),
];
const costLabels: Record<string, string> = {
  SINGLE_DEPARTMENT: '单一部门归集',
  ASSIGNMENT_DAYS: '主岗有效任职日',
  WORKED_MINUTES: '实际班内出勤分钟',
  SCHEDULED_MINUTES: '排班分钟',
};
const policyStates: Record<string, string> = {
  MATCH: '一致',
  DIFFERENCE: '有差额，待核实',
  NO_POLICY: '缺少有效政策',
  NEEDS_MONTH_TOTAL: '缺少核准的当月总额',
};
const policyColumns = [
  column('原工资项', 'item'),
  column('批准方案', 'planId'),
  column('批准金额（元）', 'expectedCents'),
  column('工资表（元）', 'sourceCents'),
  column('原表减批准额（元）', 'differenceCents'),
  column('逐项核对', 'status'),
];
const costColumns = [
  column('工作日', 'date'),
  column('部门 / 岗位', 'position'),
  column('当日成本中心 / 归属版本', 'center'),
  column('分摊单位', 'units'),
  column('应发成本（元）', 'grossCents'),
  column('任职 / 日记录 / 月快照', 'evidence'),
];
function dept(id: number) {
  return (
    props.directory.departments.find((d) => d.id === id)?.name ?? String(id)
  );
}
</script>
<template>
  <Modal
    open
    :title="historical ? `历史工资试算 #${id}` : '工资试算明细'"
    width="880px"
    :footer="null"
    @cancel="emit('close')"
  >
    <template v-if="row && source">
      <Descriptions size="small" bordered :column="2">
        <DescriptionsItem label="来源工资月 / 入账月">
          {{ row.period }} / {{ row.booking_period }}
</DescriptionsItem><DescriptionsItem label="状态">
          {{ statusNames[String(row.kind)] }} ·
          {{ statusNames[String(row.status)] }}
        </DescriptionsItem>
        <DescriptionsItem label="应发 / 实发（元）">
          {{ money(row.trial_gross_cents) }} /
          {{ money(row.trial_net_cents) }}
</DescriptionsItem><DescriptionsItem label="本次实发差额（元）">
          {{ money(row.delta_cents) }}
        </DescriptionsItem>
        <DescriptionsItem label="绩效">
          {{ source.result.grade }} × {{ source.coefficient }}，结果 #{{
            source.result.id
          }}
</DescriptionsItem><DescriptionsItem label="规则">{{ source.rule }}</DescriptionsItem>
        <DescriptionsItem
          v-if="source.postBandCoefficient"
          label="岗位绩效系数依据"
        >
          {{ source.postBandCoefficient.bandName }} ·
          {{ source.postBandCoefficient.grade }}，薪档 #{{
            source.postBandCoefficient.bandId
          }}，个人定薪 #{{ source.postBandCoefficient.payPlanId }}，系数规则 #{{
            source.postBandCoefficient.coefficientRuleId
          }}
        </DescriptionsItem>
        <DescriptionsItem label="工资来源">
          {{ row.payroll_row_id }} · v{{
            row.payroll_version
          }}
</DescriptionsItem><DescriptionsItem label="考勤来源">
          <div v-for="a in source.attendance" :key="a.period_id">
            {{ dept(a.dept_id) }} · #{{ a.period_id }} v{{ a.version }}
            <span
              v-if="
                a.payable_overtime !== null && a.payable_overtime !== undefined
              "
            >
              · 已批加班 {{ a.overtime_minutes }} 分钟，其中换休
              {{ a.timeoff_overtime }}，可核薪 {{ a.payable_overtime }}</span>
          </div>
        </DescriptionsItem>
        <DescriptionsItem label="原工资条投递">
          {{ slip ? (slipNames[slip.status] ?? slip.status) : '读取中'
          }}<span v-if="slip?.sent_at"> · {{ clockText(slip.sent_at) }}</span>
        </DescriptionsItem>
        <DescriptionsItem label="应发成本分摊">
          <span v-if="source.costBasis">{{
            costLabels[source.costBasis]
          }}</span>
          <div v-for="c in source.costByDepartment" :key="c.deptId">
            {{ dept(c.deptId) }} · {{ money(c.grossCents) }} 元
          </div>
        </DescriptionsItem>
      </Descriptions>
      <div v-if="source.costByCenter?.length">
        <Divider>本笔成本中心归集</Divider>
        <p
          v-for="c in source.costByCenter"
          :key="JSON.stringify([c.deptId, c.status, c.code])"
        >
          {{ dept(c.deptId) }} ·
          {{
            c.status === 'ASSIGNED'
              ? `${c.code} · ${c.name}`
              : c.status === 'NEEDS_BASIS'
                ? '待明确分摊依据'
                : '待归属'
          }}
          · {{ money(c.grossCents) }} 元
        </p>
      </div>
      <Divider>本版试算与原工资表</Divider>
      <Table
        size="small"
        row-key="item"
        :columns="columns"
        :data-source="lines"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'item'">
            {{ payItems[record.item] }}
</template><template v-else-if="column.key === 'method'">
            {{ methods[record.method] }}
</template><template v-else>
            {{ money(record[String(column.key)]) }}
          </template>
        </template>
      </Table>
      <WageTaxSnapshot :evidence="source.wageTax" />
      <Button
        v-if="
          permitted &&
          !historical &&
          row.company_id &&
          row.dept_id &&
          row.status !== 'SUPERSEDED'
        "
        @click="taxPanelOpen = true"
      >
        登记与复核工薪个税
      </Button>
      <WageTaxPanel
        v-if="permitted && taxPanelOpen && row.company_id && row.dept_id"
        :trial-id="row.id"
        :company-id="row.company_id"
        :dept-id="row.dept_id"
        :scope-label="`${
          directory.companies.find((c) => c.id === row?.company_id)?.name ??
          `公司 #${row.company_id}`
        } · ${
          directory.departments.find((d) => d.id === row?.dept_id)?.name ??
          `部门 #${row.dept_id}`
        }`"
        @close="taxPanelOpen = false"
      />
      <ContributionEvidence :sources="source.contributions" />
      <SecondaryAllowanceEvidence :evidence="source.secondaryAllowance" />
      <details v-if="source.employeePayGrades?.length">
        <summary>定薪时的个人职级</summary>
        <p v-for="g in source.employeePayGrades" :key="g.pay_plan_id">
          {{ payItems[g.item_code] || g.item_code }} · {{ g.grade_label }}（{{
            g.grade_code
          }}） · 任职 #{{ g.assignment_id }} · 职级办理 #{{
            g.grade_event_id
          }}
          · 薪档 #{{ g.band_id }} · 定薪 #{{ g.pay_plan_id }}
        </p>
      </details>
      <template v-if="source.employeePayChecks?.length">
        <Divider>定调薪与福利扣款核对</Divider>
        <Table
          row-key="item"
          size="small"
          :columns="policyColumns"
          :pagination="{ pageSize: 7, showSizeChanger: false }"
          :data-source="source.employeePayChecks"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'item'">
              {{ payItems[record.item] ?? '绩效基数' }}
            </template>
            <template v-else-if="column.key === 'status'">
              {{ policyStates[record.status] }}
            </template>
            <template v-else-if="column.key === 'planId'">
              {{ record.planId ? `#${record.planId}` : '—' }}
            </template>
            <template v-else>{{ money(record[String(column.key)]) }}</template>
          </template>
        </Table>
      </template>
      <template v-if="source.costByDay?.length">
        <Divider>按日成本来源</Divider>
        <Table
          :data-source="source.costByDay"
          :columns="costColumns"
          row-key="date"
          :pagination="{ pageSize: 10, showSizeChanger: false }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'position'">
              {{ dept(record.deptId) }} /
              {{
                directory.posts.find((p) => p.id === record.postId)?.name ??
                `#${record.postId}`
              }}
            </template>
            <template v-else-if="column.key === 'grossCents'">
              {{ money(record.grossCents) }}
            </template>
            <template v-else-if="column.key === 'center'">
              <template v-if="record.costCenter">
                {{ record.costCenter.code }} · {{ record.costCenter.name
                }}<br />{{ record.costCenter.effectiveDate }} ·
                {{ record.costCenter.pointKey }} v{{
                  record.costCenter.revision
                }}
              </template>
              <template v-else>
                {{ 'costByCenter' in source ? '待归属' : '历史未冻结' }}
              </template>
            </template>
            <template v-else-if="column.key === 'evidence'">
              任职 #{{ record.assignmentId }} · 日 #{{ record.dayId }} v{{
                record.revision
              }}
              · 月 #{{ record.periodId }} v{{ record.lockVersion }}
            </template>
            <template v-else>
              {{ record[String(column.key)] }}
            </template>
          </template>
        </Table>
      </template>
      <template v-if="row.status === 'CONFIRMED' && handoff">
        <Divider>薪酬管理版本交接</Divider>
        <p v-if="handoff.id">
          交接 #{{ handoff.id }} · {{ handoff.booking_period }} ·
          {{
            handoff.applied_version
              ? `已入账 v${handoff.applied_version}`
              : '待另一位授权人员在薪酬管理导入时核对'
          }}
        </p>
        <Button
          v-else-if="!historical"
          :loading="busy"
          @click="run(handoffToPayroll)"
        >
          提交至薪酬管理
        </Button>
      </template>
      <Divider /><Button
        v-if="!historical"
        :loading="busy"
        @click="run(explain)"
      >
        {{ ai?.status === 'PENDING' ? '刷新模型草稿' : '生成 AI 差异说明' }}
      </Button>
      <div v-if="ai">
        <strong>{{ aiLabel }}</strong>
        <p>
          证据对应
          {{
            lines
              .filter((l) => l.method !== 'IMPORTED')
              .map((l, i) => `P${i + 1} ${payItems[l.item]}`)
              .join('、')
          }}
        </p>
        <p v-for="(line, i) in [...ai.observations, ...ai.actions]" :key="i">
          {{ line }}
        </p>
      </div>
      <template
        v-if="
          !historical && hasAccessByCodes(['fdmgongchang:work-record:query'])
        "
      >
        <Divider /><Button @click="showFactory = !showFactory">
          {{ showFactory ? '收起工厂对账' : '核对工厂计件来源' }}
</Button><FactoryReconciliation v-if="showFactory" :id="id" />
      </template>
      <Divider />
      <PayrollItemReview
        :trial="row"
        :busy="
          busy ||
          contributionBlocked ||
          (!!source?.wageTax && source.wageTax.status !== 'VERIFIED') ||
          ['PLAN_CONFLICT', 'ASSIGNMENT_CHANGED'].includes(
            source?.secondaryAllowance?.status ?? '',
          )
        "
        :history="historical"
        @confirm="(submission) => run(() => confirm(submission))"
        @reload="run(load)"
      />
      <Button
        v-if="row.prior_trial_id && !ancestors.includes(row.prior_trial_id)"
        :disabled="busy"
        @click="previous = row.prior_trial_id"
      >
        查看上一笔已确认试算 #{{ row.prior_trial_id }}
      </Button>
</template><Alert
      v-if="errorMessage"
      type="error"
      :message="errorMessage"
      show-icon
    /><Button
      v-if="errorMessage && permitted"
      :disabled="busy"
      @click="run(load)"
    >
      重读本版试算
    </Button>
  </Modal>
  <PayrollDetail
    v-if="previous && permitted"
    :id="previous"
    :directory="directory"
    :parent-ids="ancestors"
    @close="previous = undefined"
  />
</template>
