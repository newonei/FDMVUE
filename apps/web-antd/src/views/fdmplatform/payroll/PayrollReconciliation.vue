<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import type {
  PayrollReconciliationBatch,
  PayrollReconciliationQuery,
  PayrollReconciliationRow,
  PayrollReconciliationSummary,
  PayrollSourceMatchCounts,
  PayrollSourceMatchStatus,
} from '#/api/fdmplatform/payroll';

import { computed, ref, watch } from 'vue';

import { Button, Modal, Table } from 'ant-design-vue';

import { getPayrollReconciliationRows } from '#/api/fdmplatform/payroll';

import { errorText } from '../data';
import {
  currency,
  dateTime,
  deductionFields,
  fields,
  monthLabel,
  payrollPayerLabel,
} from './model';
import PayrollReportTable from './PayrollReportTable.vue';

const props = defineProps<{
  error: string;
  initialStatus?: PayrollSourceMatchStatus;
  loading: boolean;
  payerOptions: string[];
  summary?: PayrollReconciliationSummary;
}>();
const emit = defineEmits<{ retry: [] }>();
const payingCompany = defineModel<null | string>('payingCompany', {
  required: true,
});
const scope = ref('all');
const sourceStatus = ref<'' | PayrollSourceMatchStatus>(
  props.initialStatus ?? '',
);
const page = ref(1);
const pageSize = 20;
const rows = ref<Awaited<ReturnType<typeof getPayrollReconciliationRows>>>();
const rowsError = ref('');
const rowsLoading = ref(false);
const rowsRetry = ref(0);
const selectedRow = ref<PayrollReconciliationRow>();
const details = ref<HTMLElement>();
const historicalSource = computed(() => selectedRow.value?.historicalSource);
const sourceStatusOptions = [
  { count: 'matched', label: '原表金额相符', short: '相符', value: 'MATCHED' },
  {
    count: 'mismatch',
    label: '原表仍有差额',
    short: '仍有差额',
    value: 'MISMATCH',
  },
  {
    count: 'insufficient',
    label: '原表依据不足',
    short: '依据不足',
    value: 'INSUFFICIENT',
  },
] as const satisfies ReadonlyArray<{
  count: keyof PayrollSourceMatchCounts;
  label: string;
  short: string;
  value: PayrollSourceMatchStatus;
}>;
const sourceStatusByValue = new Map(
  sourceStatusOptions.map((entry) => [entry.value, entry]),
);
const activeSourceStatus = computed(() =>
  sourceStatus.value ? sourceStatusByValue.get(sourceStatus.value) : undefined,
);
const hasHistoricalCostBasis = computed(
  () =>
    historicalSource.value?.grossColumn === '公司成本' &&
    historicalSource.value.netColumn === '个人实收',
);
const historicalAmounts = computed(() => {
  const row = selectedRow.value;
  if (!row || typeof row.historicalDifference !== 'number') return undefined;
  const { employerFund, employerSocial } = row;
  return {
    difference: row.historicalDifference,
    fund: employerFund ?? 0,
    hasBlank:
      typeof employerSocial !== 'number' || typeof employerFund !== 'number',
    personalNet: row.net + row.historicalDifference,
    social: employerSocial ?? 0,
  };
});

const baseBatchColumns = [
  { key: 'month', label: '工资月份' },
  { key: 'version', label: '版本' },
  { key: 'source', label: '导入批次来源' },
  { key: 'importedAt', label: '导入时间' },
  { format: 'number', key: 'rowCount', label: '有效记录' },
  { format: 'number', key: 'mismatchCount', label: '现行规则差异' },
  { key: 'difference', label: '有符号差额合计' },
  { format: 'currency', key: 'absoluteDifference', label: '绝对差额合计' },
] as const;
const baseRowColumns: TableColumnsType<PayrollReconciliationRow> = [
  {
    customRender: ({ record }) => monthLabel(record.month),
    key: 'month',
    title: '工资月份',
    width: 110,
  },
  { dataIndex: 'name', key: 'name', title: '姓名', width: 95 },
  {
    customRender: ({ record }) =>
      [record.region, record.company, record.department]
        .filter(Boolean)
        .join(' / ') || '—',
    key: 'organization',
    title: '归属组织',
  },
  {
    customRender: ({ record }) => payrollPayerLabel(record.payingCompany),
    key: 'payingCompany',
    title: '实际发薪公司',
    width: 140,
  },
  {
    align: 'right',
    customRender: ({ record }) => currency(record.calculatedNet),
    key: 'calculatedNet',
    title: '按现行规则反算实发',
    width: 155,
  },
  {
    align: 'right',
    customRender: ({ record }) => currency(record.net),
    key: 'net',
    title: '导入实发',
    width: 120,
  },
  { align: 'right', key: 'difference', title: '现行差额', width: 115 },
];
const batchColumns = computed(() =>
  props.summary?.sourceMatchCounts
    ? [...baseBatchColumns, { key: 'sourceStatus', label: '原表核对结果' }]
    : baseBatchColumns,
);
const rowColumns = computed<TableColumnsType<PayrollReconciliationRow>>(() => [
  ...baseRowColumns,
  ...(props.summary?.sourceMatchCounts
    ? [{ key: 'sourceStatus', title: '原表核对结果', width: 145 }]
    : []),
  { key: 'action', title: '操作', width: 92 },
]);
const deductionLabels = new Map<string, string>(fields);

function batchKey({ month, version }: PayrollReconciliationBatch) {
  return `${month}/${version}`;
}

function signedAmount(value: number) {
  return value > 0 ? `+${currency(value)}` : currency(value);
}

function originalAmount(value: null | number | undefined) {
  return typeof value === 'number' ? currency(value) : '—';
}

const batchRows = computed(() =>
  (props.summary?.batches ?? []).map((batch) => {
    const counts = batch.sourceMatchCounts;
    return {
      absoluteDifference: batch.absoluteDifference,
      difference: signedAmount(batch.difference),
      importedAt: dateTime(batch.importedAt ?? undefined),
      key: batchKey(batch),
      mismatchCount: batch.mismatchCount,
      month: monthLabel(batch.month),
      rowCount: batch.rowCount,
      source: batch.source || '—',
      sourceStatus: counts
        ? sourceStatusOptions
            .map(({ count, short }) => `${short} ${counts[count]}`)
            .join(' · ')
        : '—',
      version: batch.version,
    };
  }),
);
const currentBatch = computed(() =>
  props.summary?.batches.find((batch) => batchKey(batch) === scope.value),
);
const expectedRows = computed(() => {
  const status = activeSourceStatus.value;
  if (status) {
    let counts = props.summary?.sourceMatchCounts;
    if (scope.value === 'unlinked')
      counts = props.summary?.unlinkedSourceMatchCounts;
    else if (currentBatch.value) counts = currentBatch.value.sourceMatchCounts;
    return counts?.[status.count] ?? 0;
  }
  if (scope.value === 'unlinked')
    return props.summary?.unlinkedMismatchRows ?? 0;
  return currentBatch.value?.mismatchCount ?? props.summary?.mismatchRows ?? 0;
});
const totalRows = computed(() => rows.value?.total ?? expectedRows.value);
const pageCount = computed(() =>
  Math.max(1, Math.ceil(totalRows.value / pageSize)),
);
const rowQuery = computed<PayrollReconciliationQuery | undefined>(() => {
  if (!props.summary || props.loading || props.error) return undefined;
  const pagination = {
    page: page.value,
    pageSize,
    payingCompany: payingCompany.value ?? undefined,
    sourceMatchStatus: props.summary.sourceMatchCounts
      ? sourceStatus.value || undefined
      : undefined,
  };
  if (currentBatch.value) {
    return {
      ...pagination,
      month: currentBatch.value.month,
      version: currentBatch.value.version,
    };
  }
  return scope.value === 'unlinked'
    ? { ...pagination, scope: 'unlinked' }
    : pagination;
});

watch(
  () => props.summary,
  (summary) => {
    if (!summary) return;
    if (!summary.sourceMatchCounts) sourceStatus.value = '';
    if (scope.value === 'unlinked' && !summary.unlinkedRows) {
      scope.value = 'all';
    } else if (
      scope.value !== 'all' &&
      scope.value !== 'unlinked' &&
      !currentBatch.value
    ) {
      const month = scope.value.split('/')[0];
      const replacement = summary.batches.find(
        (batch) => batch.month === month,
      );
      scope.value = replacement ? batchKey(replacement) : 'all';
    }
    page.value = 1;
  },
  { immediate: true },
);
watch([scope, sourceStatus, payingCompany], () => {
  page.value = 1;
});
watch(
  [rowQuery, rowsRetry],
  async ([params], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    rows.value = undefined;
    selectedRow.value = undefined;
    rowsError.value = '';
    rowsLoading.value = Boolean(params);
    if (!params) return;
    try {
      const result = await getPayrollReconciliationRows(params);
      if (!current) return;
      const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
      if (params.page > lastPage) {
        page.value = lastPage;
        return;
      }
      rows.value = result;
    } catch (error) {
      if (current) rowsError.value = errorText(error);
    } finally {
      if (current) rowsLoading.value = false;
    }
  },
  { immediate: true },
);

function selectBatch(key: string) {
  scope.value = key;
  page.value = 1;
  details.value?.focus({ preventScroll: true });
  details.value?.scrollIntoView({ block: 'start' });
}

function filterAllBySourceStatus(status: PayrollSourceMatchStatus) {
  sourceStatus.value = status;
  selectBatch('all');
}

function sourceStatusLabel(status?: PayrollSourceMatchStatus) {
  return status ? (sourceStatusByValue.get(status)?.label ?? '—') : '—';
}

function openCalculation(id: string) {
  selectedRow.value = rows.value?.items.find((row) => row.id === id);
}
</script>

<template>
  <div class="reconciliation">
    <section class="reconciliation-panel">
      <header class="section-heading">
        <div>
          <h2>工资核对</h2>
          <p>按实际发薪公司、工资月份和导入版本核对有效工资记录。</p>
        </div>
        <div class="reconciliation-filters">
          <label class="scope-filter">
            <span>实际发薪公司</span>
            <select v-model="payingCompany" class="reconciliation-payer-filter">
              <option :value="null">全部发薪公司</option>
              <option v-for="payer in payerOptions" :key="payer" :value="payer">
                {{ payrollPayerLabel(payer) }}
              </option>
            </select>
          </label>
          <Button :loading="loading" @click="emit('retry')">刷新</Button>
        </div>
      </header>

      <p v-if="loading" class="state" role="status">正在读取月度导入批次…</p>
      <div v-else-if="error" class="state" role="alert">
        <p>{{ error }}</p>
        <Button size="small" @click="emit('retry')">重试</Button>
      </div>
      <template v-else-if="summary">
        <dl class="summary-grid">
          <div>
            <dt>月度导入批次</dt>
            <dd>{{ summary.batches.length.toLocaleString('zh-CN') }}</dd>
          </div>
          <div>
            <dt>有效工资记录</dt>
            <dd>{{ summary.totalRows.toLocaleString('zh-CN') }}</dd>
          </div>
          <div :class="{ 'mismatch-total': summary.mismatchRows > 0 }">
            <dt>现行规则差异</dt>
            <dd>{{ summary.mismatchRows.toLocaleString('zh-CN') }}</dd>
          </div>
          <div>
            <dt>未关联批次的历史记录</dt>
            <dd>{{ summary.unlinkedRows.toLocaleString('zh-CN') }}</dd>
          </div>
        </dl>
        <p class="reconciliation-note">
          差额为按现行规则反算实发减去导入实发。绝对差额超过
          {{ currency(summary.tolerance) }} 的记录列为现行规则差异。
        </p>
        <section v-if="summary.sourceMatchCounts" class="source-status-summary">
          <h3>原表金额核对</h3>
          <p>
            仅对超过现行容差的记录按留存原表口径与导入实发的比对结果分类。来源口径未知或两项单位缴费都缺失时，列为依据不足。
          </p>
          <div class="source-status-buttons">
            <button
              v-for="option in sourceStatusOptions"
              :key="option.value"
              :data-source-status="option.value"
              :data-has-records="summary.sourceMatchCounts[option.count] > 0"
              :aria-pressed="scope === 'all' && sourceStatus === option.value"
              type="button"
              @click="filterAllBySourceStatus(option.value)"
            >
              <span>{{ option.label }}</span>
              <strong>{{
                summary.sourceMatchCounts[option.count].toLocaleString('zh-CN')
              }}</strong>
            </button>
          </div>
        </section>
      </template>
    </section>

    <template v-if="summary && !loading && !error">
      <section class="reconciliation-panel">
        <header class="section-heading">
          <div>
            <h3>月度导入批次</h3>
            <p>批次按工资月份和当前有效版本统计，差额合计取超过容差的记录。</p>
          </div>
        </header>
        <PayrollReportTable
          :columns="batchColumns"
          :rows="batchRows"
          action="查看此批次"
          empty="暂无可关联的月度导入批次。"
          @select="selectBatch"
        />
      </section>

      <section ref="details" class="reconciliation-panel" tabindex="-1">
        <header class="section-heading">
          <div>
            <h3>差异明细</h3>
            <p>{{ totalRows.toLocaleString('zh-CN') }} 条现行规则差异</p>
          </div>
          <div class="reconciliation-filters">
            <label class="scope-filter">
              <span>核对范围</span>
              <select v-model="scope" class="batch-scope-filter">
                <option value="all">全部有效记录</option>
                <option v-if="summary.unlinkedRows" value="unlinked">
                  未关联批次的历史记录（{{ summary.unlinkedMismatchRows }}
                  条差异）
                </option>
                <option
                  v-for="batch in summary.batches"
                  :key="batchKey(batch)"
                  :value="batchKey(batch)"
                >
                  {{ monthLabel(batch.month) }} · 版本 {{ batch.version }} ·
                  {{ batch.mismatchCount }} 条差异
                </option>
              </select>
            </label>
            <label v-if="summary.sourceMatchCounts" class="scope-filter">
              <span>原表核对结果</span>
              <select v-model="sourceStatus" class="source-status-filter">
                <option value="">全部结果</option>
                <option
                  v-for="option in sourceStatusOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
            </label>
          </div>
        </header>
        <template v-if="currentBatch && currentBatch.mismatchCount">
          <h4 class="batch-amounts-heading">本批全部现行规则差异的金额合计</h4>
          <dl class="batch-amounts">
            <div>
              <dt>导入应发合计</dt>
              <dd>{{ currency(currentBatch.gross) }}</dd>
            </div>
            <div>
              <dt>扣减合计</dt>
              <dd>{{ currency(currentBatch.deductionTotal) }}</dd>
            </div>
            <div>
              <dt>按现行规则反算实发</dt>
              <dd>{{ currency(currentBatch.calculatedNet) }}</dd>
            </div>
            <div>
              <dt>导入实发</dt>
              <dd>{{ currency(currentBatch.net) }}</dd>
            </div>
          </dl>
        </template>
        <p v-if="rowsLoading" class="state" role="status">正在读取差异明细…</p>
        <div v-else-if="rowsError" class="state" role="alert">
          <p>{{ rowsError }}</p>
          <Button size="small" @click="rowsRetry++">重试</Button>
        </div>
        <Table
          v-else-if="rows?.items.length"
          :columns="rowColumns"
          :data-source="rows.items"
          :pagination="false"
          :scroll="{ x: summary.sourceMatchCounts ? 1060 : 900 }"
          row-key="id"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <strong v-if="column.key === 'difference'" class="difference">
              {{ signedAmount(record.difference) }}
            </strong>
            <span
              v-else-if="column.key === 'sourceStatus'"
              class="source-status-cell"
            >
              <span
                class="source-status-badge"
                :data-source-status="record.sourceMatchStatus"
              >
                {{ sourceStatusLabel(record.sourceMatchStatus) }}
              </span>
              <small
                v-if="
                  record.sourceMatchStatus === 'MISMATCH' &&
                  typeof record.historicalDifference === 'number'
                "
              >
                {{ signedAmount(record.historicalDifference) }}
              </small>
            </span>
            <Button
              v-else-if="column.key === 'action'"
              size="small"
              type="link"
              @click="openCalculation(record.id)"
            >
              查看计算
            </Button>
          </template>
        </Table>
        <p v-else class="state">
          {{
            activeSourceStatus
              ? `当前范围内没有「${activeSourceStatus.label}」的记录。`
              : '当前范围内没有超过容差的现行规则差异。'
          }}
        </p>
        <nav v-if="pageCount > 1" class="pagination" aria-label="差异明细分页">
          <Button
            size="small"
            :disabled="page === 1 || rowsLoading"
            @click="page--"
          >
            上一页
          </Button>
          <span>第 {{ page }} / {{ pageCount }} 页</span>
          <Button
            size="small"
            :disabled="page >= pageCount || rowsLoading"
            @click="page++"
          >
            下一页
          </Button>
        </nav>
      </section>
    </template>

    <Modal
      :open="Boolean(selectedRow)"
      :footer="null"
      title="工资差额计算"
      width="min(720px, 94vw)"
      @cancel="selectedRow = undefined"
    >
      <template v-if="selectedRow">
        <p class="record-heading">
          <strong>{{ selectedRow.name }}</strong>
          <span>{{ monthLabel(selectedRow.month) }}</span>
          <span>实际发薪公司
            {{ payrollPayerLabel(selectedRow.payingCompany) }}</span>
          <template v-if="selectedRow.version > 0">
            <span>版本 {{ selectedRow.version }}</span>
          </template>
        </p>
        <section>
          <h3 class="unit-title">现行五项扣减核对</h3>
          <p class="reconciliation-note">
            从导入应发合计扣减下列五项。未记录显示「—」，参与现行反算时按零计算。已记录的扣减保留正负号。
          </p>
          <dl class="calculation">
            <div class="calculation-total">
              <dt>导入应发合计</dt>
              <dd>{{ currency(selectedRow.gross) }}</dd>
            </div>
            <div v-for="key in deductionFields" :key="key">
              <dt>减 {{ deductionLabels.get(key) }}</dt>
              <dd>{{ originalAmount(selectedRow[key]) }}</dd>
            </div>
            <div class="calculation-total">
              <dt>用于反算的扣减合计</dt>
              <dd>{{ currency(selectedRow.deductionTotal) }}</dd>
            </div>
          </dl>
          <div class="formula-result">
            <p>按现行规则反算实发 − 导入实发 = 差额</p>
            <div>
              {{ currency(selectedRow.calculatedNet) }} −
              {{ currency(selectedRow.net) }} =
              <strong class="difference">
                {{ signedAmount(selectedRow.difference) }}
              </strong>
            </div>
          </div>
        </section>

        <section
          v-if="historicalSource || selectedRow.sourceMatchStatus"
          class="historical-source"
        >
          <header class="source-detail-heading">
            <h3 class="unit-title">原始工资表对照</h3>
            <span
              v-if="selectedRow.sourceMatchStatus"
              class="source-status-badge"
              :data-source-status="selectedRow.sourceMatchStatus"
            >
              {{ sourceStatusLabel(selectedRow.sourceMatchStatus) }}
            </span>
          </header>
          <dl v-if="historicalSource" class="calculation source-metadata">
            <div>
              <dt>原表文件</dt>
              <dd>{{ historicalSource.workbook }}</dd>
            </div>
            <div>
              <dt>工作表</dt>
              <dd>{{ historicalSource.sheet }}</dd>
            </div>
            <div>
              <dt>原表行号</dt>
              <dd>
                {{ historicalSource.rows.join('、') }}
                <template v-if="historicalSource.rows.length > 1">
                  （由这些行合并）
                </template>
              </dd>
            </div>
            <div>
              <dt>导入应发列</dt>
              <dd>{{ historicalSource.grossColumn }}</dd>
            </div>
            <div>
              <dt>导入实发列</dt>
              <dd>{{ historicalSource.netColumn }}</dd>
            </div>
          </dl>
          <template v-if="hasHistoricalCostBasis">
            <dl class="calculation historical-amounts">
              <div>
                <dt>原表公司成本</dt>
                <dd>{{ currency(selectedRow.gross) }}</dd>
              </div>
              <div>
                <dt>单位社保</dt>
                <dd>{{ originalAmount(selectedRow.employerSocial) }}</dd>
              </div>
              <div>
                <dt>单位公积金</dt>
                <dd>{{ originalAmount(selectedRow.employerFund) }}</dd>
              </div>
            </dl>
            <div
              v-if="historicalAmounts"
              class="formula-result historical-formula"
            >
              <p>
                原表公司成本 − 单位社保 − 单位公积金 = 按原表口径计算的个人实收
              </p>
              <div>
                {{ currency(selectedRow.gross) }} −
                {{ currency(historicalAmounts.social) }} −
                {{ currency(historicalAmounts.fund) }} =
                <strong>{{ currency(historicalAmounts.personalNet) }}</strong>
              </div>
              <p v-if="historicalAmounts.hasBlank">
                未记录的单位缴费项在此算式按零计算。
              </p>
              <div class="historical-compare-status">
                <span>导入实发 {{ currency(selectedRow.net) }}</span>
                <strong
                  v-if="selectedRow.sourceMatchStatus === 'MATCHED'"
                  class="amount-matches"
                >
                  与导入实发数值相符
                </strong>
                <strong v-else class="difference">
                  与导入实发相差
                  {{ signedAmount(historicalAmounts.difference) }}
                </strong>
              </div>
            </div>
            <p
              v-else-if="selectedRow.sourceMatchStatus === 'INSUFFICIENT'"
              class="reconciliation-note"
            >
              两项单位缴费均未记录，暂无法按原表口径计算个人实收。
            </p>
          </template>
          <p
            v-else-if="selectedRow.sourceMatchStatus === 'INSUFFICIENT'"
            class="reconciliation-note"
          >
            当前记录缺少可用于金额比对的原表口径。
          </p>
        </section>
        <section v-if="!hasHistoricalCostBasis">
          <h3 class="unit-title">单位缴费记录</h3>
          <dl class="calculation">
            <div>
              <dt>单位社保</dt>
              <dd>{{ originalAmount(selectedRow.employerSocial) }}</dd>
            </div>
            <div>
              <dt>单位公积金</dt>
              <dd>{{ originalAmount(selectedRow.employerFund) }}</dd>
            </div>
          </dl>
        </section>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.reconciliation {
  --reconciliation-panel: hsl(var(--card));
  --reconciliation-line: hsl(var(--border));
  --reconciliation-muted: hsl(var(--muted-foreground));
  --reconciliation-tint: hsl(var(--secondary));
  --accent-text: hsl(var(--primary));
  --line: var(--reconciliation-line);
  --muted: var(--reconciliation-muted);
  --subtle: var(--reconciliation-tint);

  display: grid;
  gap: 16px;
  color: hsl(var(--foreground));
}

.reconciliation-panel {
  min-width: 0;
  overflow: hidden;
  background: var(--reconciliation-panel);
  border: 1px solid var(--reconciliation-line);
  border-radius: 12px;
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
}

.section-heading h2,
.section-heading h3,
.unit-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.section-heading h2 {
  font-size: 18px;
}

.section-heading p,
.state,
.reconciliation-note {
  color: hsl(var(--muted-foreground));
}

.section-heading p {
  margin: 4px 0 0;
  font-size: 13px;
}

.summary-grid,
.batch-amounts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  padding: 0;
  margin: 0 20px 12px;
}

.summary-grid > div,
.batch-amounts > div {
  padding: 10px 12px;
  background: var(--reconciliation-tint);
  border-radius: 8px;
}

.batch-amounts-heading {
  margin: 0 20px 8px;
  font-size: 13px;
  font-weight: 650;
}

.summary-grid dt,
.batch-amounts dt {
  color: var(--reconciliation-muted);
}

.summary-grid dd,
.batch-amounts dd {
  margin: 4px 0 0;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.summary-grid dd {
  font-size: 20px;
  font-weight: 700;
}

.batch-amounts dd {
  font-weight: 650;
}

.source-status-summary {
  padding: 14px 20px 16px;
  border-top: 1px solid var(--reconciliation-line);
}

.source-status-summary h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.source-status-summary p {
  margin: 4px 0 12px;
  font-size: 12px;
  color: var(--reconciliation-muted);
}

.source-status-buttons {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.source-status-buttons button {
  display: grid;
  gap: 3px;
  justify-items: start;
  min-width: 0;
  padding: 8px 10px;
  font-size: 12px;
  color: hsl(var(--foreground));
  text-align: left;
  background: var(--reconciliation-panel);
  border: 1px solid var(--reconciliation-line);
  border-radius: 7px;
}

.source-status-buttons button:hover,
.source-status-buttons button[aria-pressed='true'] {
  background: var(--reconciliation-tint);
  border-color: var(--accent-text);
}

.source-status-buttons strong {
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}

.source-status-buttons
  [data-source-status='MISMATCH'][data-has-records='true']
  strong {
  color: hsl(var(--destructive));
}

.mismatch-total dd,
.difference {
  color: hsl(var(--destructive));
}

.reconciliation-panel .reconciliation-note {
  padding: 0 20px 16px;
  margin: 0;
}

.reconciliation-note {
  margin: 8px 0 12px;
  font-size: 13px;
}

.state {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: center;
  min-height: 64px;
  padding: 14px 20px;
  margin: 0;
}

.reconciliation-filters,
.scope-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
  font-size: 13px;
  color: var(--reconciliation-muted);
}

.scope-filter select {
  min-width: 0;
  max-width: 100%;
  min-height: 34px;
  padding: 5px 8px;
  color: hsl(var(--foreground));
  background: var(--reconciliation-panel);
  border: 1px solid var(--reconciliation-line);
  border-radius: 6px;
}

.source-status-cell {
  display: inline-flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-start;
}

.source-status-badge {
  display: inline-flex;
  padding: 2px 7px;
  font-size: 12px;
  font-weight: 650;
  color: hsl(var(--foreground));
  background: hsl(var(--secondary));
  border-radius: 5px;
}

.source-status-badge[data-source-status='MATCHED'] {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
}

.source-status-badge[data-source-status='MISMATCH'] {
  color: hsl(var(--destructive));
  background: hsl(var(--destructive) / 10%);
}

.source-status-badge[data-source-status='INSUFFICIENT'] {
  background: hsl(var(--warning) / 16%);
}

.pagination,
.record-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
}

.pagination {
  justify-content: flex-end;
  padding: 12px 20px;
  color: var(--reconciliation-muted);
}

.record-heading {
  margin: 0;
}

.calculation {
  display: grid;
  margin: 0;
}

.calculation > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: baseline;
  padding: 6px 10px;
  border-bottom: 1px solid hsl(var(--border));
}

.calculation dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.calculation-total {
  font-weight: 650;
  background: hsl(var(--secondary));
}

.formula-result {
  padding: 10px;
  margin-top: 10px;
  font-variant-numeric: tabular-nums;
  background: hsl(var(--secondary));
  border-radius: 6px;
}

.formula-result p {
  margin: 0;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.historical-source {
  padding-top: 4px;
  margin-top: 16px;
  border-top: 1px solid hsl(var(--border));
}

.source-detail-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
  margin: 9px 0 6px;
}

.source-detail-heading .unit-title {
  margin: 0;
}

.source-metadata > div {
  grid-template-columns: minmax(88px, 1fr) minmax(0, 3fr);
}

.source-metadata dd {
  overflow-wrap: anywhere;
}

.historical-amounts {
  margin-top: 10px;
}

.historical-compare-status {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  justify-content: space-between;
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid hsl(var(--border));
}

.amount-matches {
  color: hsl(var(--foreground));
}

.unit-title {
  margin: 14px 0 6px;
  font-size: 14px;
}

@media (max-width: 720px) {
  .summary-grid,
  .batch-amounts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
