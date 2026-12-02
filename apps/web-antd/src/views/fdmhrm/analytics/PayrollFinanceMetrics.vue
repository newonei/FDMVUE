<script setup lang="ts">
import type { TeamPeriod, TeamValue } from '#/api/fdmhrm/analytics';
import type {
  FinanceEvidence,
  FinanceKind,
  FinanceReport,
} from '#/api/fdmhrm/pay-finance';
import type { Basis } from '#/api/fdmhrm/pay-variance';

import { computed, reactive, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  FormItem,
  Input,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import {
  enterFinance,
  financeHistory,
  payFinance,
  reviewFinance,
} from '#/api/fdmhrm/pay-finance';

import { money, payItems } from '../attendance/format';
import PayrollVarianceMetrics from './PayrollVarianceMetrics.vue';
const props = defineProps<{
  formal: boolean;
  manage: boolean;
  scope: TeamPeriod;
  summary?: TeamValue;
}>();
const user = useUserStore();
const userId = computed(() =>
  Number(user.userInfo?.id ?? user.userInfo?.userId),
);
const basis = ref<Basis>();
const report = ref<FinanceReport>();
const history = ref<FinanceEvidence[]>([]);
const loading = ref(false);
const loadError = ref('');
const editor = ref(false);
const newForm = () => ({
  kind: 'BUDGET' as FinanceKind,
  amount: undefined as number | undefined,
  expected: undefined as number | undefined,
  date: '',
  ref: '',
  key: Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join(''),
});
const form = reactive(newForm());
const labels = { BUDGET: '核准应发预算', BANK: '银行实付汇总回执' };
const states = { PENDING: '待复核', APPROVED: '已核准', RETURNED: '已退回' };
const deliveries: Record<string, string> = {
  NOT_SENT: '尚无投递记录',
  QUEUED: '等待发送',
  SENDING: '发送中',
  ACCEPTED: '渠道已受理',
  DELIVERED: '已送达',
  VIEWED: '已查阅',
  EXPIRED: '已过期',
  FAILED: '失败',
  REVOKED: '已撤销',
  UNCERTAIN: '待核实',
};
const display = (v?: null | number) =>
  v === null || v === undefined ? '缺少可核对数据' : `${money(v)} 元`;
let generation = 0;
watch(
  () => [props.scope, props.manage, props.formal],
  () => {
    ++generation;
    basis.value = undefined;
    report.value = undefined;
    history.value = [];
    loading.value = false;
    loadError.value = '';
    editor.value = false;
    Object.assign(form, newForm());
  },
  { deep: true },
);
async function run(action?: () => Promise<unknown>) {
  if (!props.formal || loading.value) return;
  const g = ++generation;
  const scope = { ...props.scope };
  loading.value = true;
  loadError.value = '';
  try {
    if (action) await action();
    if (g !== generation) return;
    const [next, entries] = await Promise.all([
      payFinance(scope),
      props.manage ? financeHistory(scope) : Promise.resolve([]),
    ]);
    if (g === generation) {
      report.value = next;
      history.value = entries;
    }
  } catch (error) {
    if (g === generation)
      loadError.value =
        error instanceof Error ? error.message : '读取或核对失败';
  } finally {
    if (g === generation) loading.value = false;
  }
}
function save() {
  if (
    form.amount === null ||
    form.amount === undefined ||
    !Number.isFinite(form.amount) ||
    form.amount < 0 ||
    !Number.isInteger(form.expected) ||
    !form.expected ||
    form.expected < 1 ||
    !form.date ||
    !form.ref.trim()
  ) {
    loadError.value = '请填写金额、对应工资行数、凭据日期和受控档号';
    return;
  }
  const data = {
    ...props.scope,
    kind: form.kind,
    amountCents: Math.round(form.amount * 100),
    expectedRows: form.expected,
    archiveRef: form.ref.trim(),
    evidenceDate: form.date,
    requestKey: form.key,
  };
  const key = form.key;
  void run(async () => {
    await enterFinance(data);
    if (key === form.key) {
      editor.value = false;
      Object.assign(form, newForm());
    }
  });
}
</script>
<template>
  <Card title="薪资与财务对账" :bordered="false">
    <p v-if="summary || !formal" class="my-2">
      {{ scope.period }} 部门分摊的已确认基础试算应发：{{
        summary?.status === 'OK' && summary.value != null
          ? `${Number(summary.value).toLocaleString('zh-CN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} 元`
          : summary?.status === 'SMALL_SAMPLE'
            ? '样本不足'
            : '缺少可核对数据'
      }}。
    </p>
    <Button v-if="formal" :loading="loading" @click="run()">
      查看工资期对账
    </Button>
    <Alert
      v-if="loadError"
      type="error"
      :message="loadError"
      show-icon
      class="mt-2"
    />
    <template v-if="formal && report">
      <p class="mt-3">
        {{ scope.period }} 结算部门已匹配 {{ report.matchedRows }} 行，其中
        {{ report.unchangedReimports }}
        行经整月重导后核对通过。按正式工资行的入账部门归集，读取需要同时具备试算期和入账期所涉部门的工资权限。
      </p>
      <p v-if="report.needsReviewRows || report.unverifiedScopeReceipts">
        当前版本待核 {{ report.needsReviewRows }} 行。原试算部门另有
        {{ report.unverifiedScopeReceipts }}
        笔历史交接缺少入账部门凭据，相关差额待核。
      </p>
      <dl class="grid gap-3 sm:grid-cols-3">
        <div>
          <dt>工资表应发</dt>
          <dd>{{ display(report.formalGross) }}</dd>
        </div>
        <div>
          <dt>工资表实发</dt>
          <dd>{{ display(report.formalNet) }}</dd>
        </div>
        <div>
          <dt>其中单位社保与公积金</dt>
          <dd>{{ display(report.employerCosts) }}</dd>
        </div>
        <div>
          <dt>已确认基础试算应发与当时原表差额</dt>
          <dd>{{ display(report.baseTrialDifference) }}</dd>
        </div>
        <div>
          <dt>核准应发预算</dt>
          <dd>{{ display(report.budget?.amountCents) }}</dd>
        </div>
        <div>
          <dt>工资表应发减预算</dt>
          <dd>{{ display(report.budgetDifference) }}</dd>
        </div>
        <div>
          <dt>银行回执汇总实付</dt>
          <dd>{{ display(report.bank?.amountCents) }}</dd>
        </div>
        <div>
          <dt>工资表实发减回执</dt>
          <dd>{{ display(report.bankDifference) }}</dd>
        </div>
      </dl>
      <p>
        预算列对应
        {{ report.budget?.expectedRows ?? '待登记' }} 行，银行回执对应
        {{ report.bank?.expectedRows ?? '待登记' }}
        行。工资行数与范围核对通过后显示预算差异。银行差异还需核对复核时冻结的工资版本、人员与金额。个人到账以逐笔财务凭证为准。
      </p>
      <p v-if="report.bank && !report.bankBasisMatches">
        银行回执已登记，其工资版本或明细范围待核对。
      </p>
      <p v-if="Object.keys(report.deliveries).length">
        工资条最近投递状态 ·
        <span v-for="(n, s) in report.deliveries" :key="s" class="mr-3">{{ deliveries[s] ?? s }} {{ n }} 行</span>
      </p>
      <Space wrap>
        <Button
          v-if="report.baseTrialDifference != null"
          @click="basis = basis === 'TRIAL' ? undefined : 'TRIAL'"
        >
          核对应发试算差额
</Button><Button
          v-if="report.matchedRows"
          @click="basis = basis === 'FORMAL' ? undefined : 'FORMAL'"
        >
          核对构成部门合计的工资行
        </Button>
      </Space>
      <PayrollVarianceMetrics v-if="basis" :scope="scope" :basis="basis" />
      <details v-if="report.matchedRows">
        <summary>工资项目构成</summary>
        <dl class="grid gap-2 sm:grid-cols-3">
          <div v-for="(label, k) in payItems" :key="k">
            <dt>{{ label }}</dt>
            <dd>{{ display(report.items[k]) }}</dd>
          </div>
        </dl>
      </details>
      <template v-if="manage">
        <Button class="mt-2" :disabled="loading" @click="editor = !editor">
          {{ editor ? '关闭登记' : '登记财务依据' }}
        </Button>
        <div v-if="editor" class="mt-2">
          <Space wrap>
            <FormItem label="财务依据">
              <Select
                v-model:value="form.kind"
                style="width: 160px"
                :options="
                  Object.entries(labels).map(([value, label]) => ({
                    value,
                    label,
                  }))
                "
              />
            </FormItem>
            <FormItem label="金额（元）">
              <InputNumber
                v-model:value="form.amount"
                :precision="2"
                :min="0"
                :max="999999999999.99"
              />
            </FormItem>
            <FormItem label="对应工资行数">
              <InputNumber
                v-model:value="form.expected"
                :precision="0"
                :min="1"
                :max="1000000"
              />
            </FormItem>
            <FormItem label="凭据日期">
              <DatePicker v-model:value="form.date" value-format="YYYY-MM-DD" />
            </FormItem>
            <FormItem label="受控财务档号">
              <Input v-model:value="form.ref" :maxlength="80" />
            </FormItem>
            <Button :loading="loading" @click="save">提交复核</Button>
          </Space>
        </div>
        <p v-if="history.length === 100">显示最近 100 条登记记录。</p>
        <p v-for="item in history" :key="item.id" class="mt-2">
          {{ item.evidenceDate }} · {{ labels[item.kind] }} ·
          {{ display(item.amountCents) }} · {{ item.expectedRows }} 行 ·
          {{ item.archiveRef }} · {{ states[item.status] }}
          <template
            v-if="item.status === 'PENDING' && userId !== item.authorId"
          >
            <Button
              size="small"
              :disabled="loading"
              @click="
                run(() =>
                  reviewFinance({ ...scope, id: item.id, approve: true }),
                )
              "
            >
              原件核对通过
            </Button>
            <Button
              size="small"
              :disabled="loading"
              @click="
                run(() =>
                  reviewFinance({ ...scope, id: item.id, approve: false }),
                )
              "
            >
              退回
            </Button>
          </template>
        </p>
      </template>
    </template>
  </Card>
</template>
