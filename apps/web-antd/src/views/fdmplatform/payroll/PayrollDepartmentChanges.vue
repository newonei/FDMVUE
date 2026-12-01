<script setup lang="ts">
import type { DashboardGrain, DashboardRange } from './dashboard-model';
import type { DepartmentChangePeriod } from './department-change-model';

import type {
  PayrollDepartmentMonth,
  PayrollMonthlyAnalytics,
} from '#/api/fdmplatform/payroll';

import { computed, nextTick, ref, watch } from 'vue';

import { getPayrollMonthlyAnalytics } from '#/api/fdmplatform/payroll';

import { errorText } from '../data';
import {
  departmentChanges,
  departmentComparison,
  departmentIncomeChanges,
} from './department-change-model';
import { currency, monthLabel } from './model';
import PayrollReportTable from './PayrollReportTable.vue';

const props = defineProps<{
  employeeKey?: string;
  grain: DashboardGrain;
  importedMonths: readonly string[];
  payingCompany?: string;
  period?: DepartmentChangePeriod;
  rows: readonly PayrollDepartmentMonth[];
}>();

const comparison = computed(
  () =>
    props.period &&
    departmentComparison(props.period, props.grain, props.importedMonths),
);
const rows = computed(() =>
  comparison.value ? departmentChanges(props.rows, comparison.value) : [],
);
const sort = ref<'absolute' | 'decrease' | 'increase'>('absolute');
const selectedKey = ref('');
const chosen = computed(() =>
  rows.value.find(({ key }) => key === selectedKey.value),
);
const detail = ref<HTMLElement>();
const previousLabel = computed(
  () => ({ month: '上月', quarter: '上季度', year: '上年' })[props.grain],
);

function rangeLabel({ startMonth, endMonth }: DashboardRange) {
  return startMonth === endMonth
    ? monthLabel(startMonth)
    : `${monthLabel(startMonth)}至${monthLabel(endMonth)}`;
}

const counts = computed(() => {
  const comparable = rows.value.filter(({ wagesDelta }) => wagesDelta !== null);
  const net = comparable.reduce(
    (sum, { wagesDelta }) => sum + (wagesDelta ?? 0),
    0,
  );
  return {
    falling: comparable.filter(({ wagesDelta }) => (wagesDelta ?? 0) < 0)
      .length,
    net: comparable.length > 0 ? net : null,
    rising: comparable.filter(({ wagesDelta }) => (wagesDelta ?? 0) > 0).length,
  };
});

const countFormatter = new Intl.NumberFormat('zh-CN', {
  signDisplay: 'exceptZero',
});

function signedMoney(value: null | number) {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${currency(value)}`;
}

const rankingColumns = computed(
  () =>
    [
      { key: 'label', label: '部门' },
      { key: 'detail', label: '区域 / 归属公司' },
      { key: 'current', label: '本期员工应发', format: 'currency' },
      {
        key: 'previous',
        label: `${previousLabel.value}员工应发`,
        format: 'currency',
      },
      { key: 'change', label: '应发增减' },
      { key: 'rate', label: '应发变化率', format: 'percent' },
      { key: 'netChange', label: '实发增减' },
      {
        key: 'peopleChange',
        label: props.grain === 'month' ? '核算人数增减' : '核算人月增减',
      },
      { key: 'averageChange', label: '人均月应发增减' },
      { key: 'coverage', label: '记录状态' },
    ] as const,
);

const rankedRows = computed(() => {
  const rankAmount = (value: number) => {
    if (sort.value === 'absolute') return Math.abs(value);
    return sort.value === 'increase' ? value : -value;
  };
  return rows.value.toSorted((left, right) => {
    const leftRank =
      left.wagesDelta === null ? -Infinity : rankAmount(left.wagesDelta);
    const rightRank =
      right.wagesDelta === null ? -Infinity : rankAmount(right.wagesDelta);
    return (
      rightRank - leftRank || left.label.localeCompare(right.label, 'zh-CN')
    );
  });
});
const ranking = computed(() =>
  rankedRows.value.map((row) => ({
    averageChange: signedMoney(row.averageDelta),
    change: signedMoney(row.wagesDelta),
    coverage: row.coverage,
    current: row.currentWages,
    detail: row.detail,
    key: row.key,
    label: row.label,
    netChange: signedMoney(row.netDelta),
    peopleChange:
      row.peopleDelta === null ? '—' : countFormatter.format(row.peopleDelta),
    previous: row.previousWages,
    rate: row.rate,
  })),
);

const preview = computed(() => rankedRows.value.slice(0, 6));
const barScale = computed(() => {
  let max = 1;
  for (const { wagesDelta } of rows.value) {
    max = Math.max(max, Math.abs(wagesDelta ?? 0));
  }
  return max;
});

function barStyle(delta: number) {
  const width = (Math.abs(delta) / barScale.value) * 50;
  return {
    '--change-offset': `${delta < 0 ? 50 - width : 50}%`,
    '--change-width': `${width}%`,
  };
}

const itemRows = ref<PayrollMonthlyAnalytics[]>([]);
const itemError = ref('');
const itemLoading = ref(false);
const retry = ref(0);
const incomeColumns = computed(
  () =>
    [
      { key: 'label', label: '工资项目' },
      { key: 'current', label: '本期', format: 'currency' },
      { key: 'previous', label: previousLabel.value, format: 'currency' },
      { key: 'change', label: '增减' },
    ] as const,
);
const incomeRows = computed(() =>
  comparison.value && itemRows.value.length > 0
    ? departmentIncomeChanges(itemRows.value, comparison.value).map(
        ({ current, delta, key, label, previous }) => ({
          change: signedMoney(delta),
          current,
          key,
          label,
          previous,
        }),
      )
    : [],
);

watch(
  [
    chosen,
    comparison,
    () => props.employeeKey,
    () => props.payingCompany,
    retry,
  ],
  async ([group, window, employeeKey, payingCompany], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    itemRows.value = [];
    itemError.value = '';
    itemLoading.value = false;
    if (!group || !window) return;
    const periods = [...window.previous.recorded, ...window.current.recorded];
    if (periods.length === 0) return;
    itemLoading.value = true;
    try {
      const result = await getPayrollMonthlyAnalytics({
        ...group.organization,
        employeeKey,
        payingCompany,
        endMonth: periods.at(-1),
        startMonth: periods[0],
      });
      if (current) itemRows.value = result;
    } catch (error) {
      if (current) itemError.value = errorText(error);
    } finally {
      if (current) itemLoading.value = false;
    }
  },
);

async function openIncome(key: string) {
  selectedKey.value = key;
  await nextTick();
  detail.value?.focus({ preventScroll: true });
  detail.value?.scrollIntoView({ block: 'nearest' });
}
</script>

<template>
  <section
    v-if="comparison && period"
    class="department-changes"
    aria-label="部门工资变动"
  >
    <div class="change-header">
      <div>
        <h2>部门工资变动</h2>
        <p>
          本期 {{ period.label }}（{{ rangeLabel(comparison.current) }}） ·
          对比{{ previousLabel }}（{{ rangeLabel(comparison.previous) }}）
        </p>
        <p>
          本期有记录 {{ comparison.current.recorded.length }}/{{
            comparison.expectedMonths
          }}
          月 · {{ previousLabel }}有记录
          {{ comparison.previous.recorded.length }}/{{
            comparison.expectedMonths
          }}
          月
        </p>
      </div>
      <label class="change-sort">
        <span>排序</span>
        <select v-model="sort" :disabled="!comparison.comparable">
          <option value="absolute">应发变动金额大小</option>
          <option value="increase">应发增加最多</option>
          <option value="decrease">应发减少最多</option>
        </select>
      </label>
    </div>

    <dl v-if="comparison.comparable && rows.length" class="change-metrics">
      <div>
        <dt>员工应发合计变动</dt>
        <dd>{{ signedMoney(counts.net) }}</dd>
      </div>
      <div>
        <dt>应发增加部门</dt>
        <dd>{{ counts.rising }} 个</dd>
      </div>
      <div>
        <dt>应发减少部门</dt>
        <dd>{{ counts.falling }} 个</dd>
      </div>
    </dl>
    <p v-if="!comparison.comparable" class="coverage-note" role="status">
      两期可比月份的工资记录不足，变动列显示「—」。
    </p>
    <p v-else-if="rows.length" class="coverage-note">
      员工应发扣除单位社保和公积金。两期覆盖一致时，部门只在一期有工资记录的差额按另一期间为零计算。
    </p>

    <ul
      v-if="comparison.comparable && preview.length"
      class="change-bars"
      aria-label="部门应发变动排名"
    >
      <li v-for="row in preview" :key="row.key">
        <button
          type="button"
          class="change-bar-row"
          :aria-label="`查看${row.detail}的${row.label}薪酬构成，员工应发变动${signedMoney(row.wagesDelta)}`"
          :aria-pressed="selectedKey === row.key"
          @click="openIncome(row.key)"
        >
          <span class="change-bar-organization">
            <strong>{{ row.label }}</strong>
            <small>{{ row.detail }}</small>
          </span>
          <span class="change-bar-track" aria-hidden="true">
            <span
              :class="{ decrease: (row.wagesDelta ?? 0) < 0 }"
              :style="barStyle(row.wagesDelta ?? 0)"
            ></span>
          </span>
          <span class="change-bar-amount">{{
            signedMoney(row.wagesDelta)
          }}</span>
        </button>
      </li>
    </ul>

    <details
      v-if="rows.length"
      class="change-full"
      :open="!comparison.comparable"
    >
      <summary>查看全部 {{ rows.length }} 个部门</summary>
      <PayrollReportTable
        :columns="rankingColumns"
        :rows="ranking"
        action="查看变动构成"
        empty="这两个期间在当前筛选范围内暂无部门工资记录。"
        @select="openIncome"
      />
    </details>
    <p v-else class="coverage-note">
      这两个期间在当前筛选范围内暂无部门工资记录。
    </p>

    <section v-if="chosen" ref="detail" class="change-income" tabindex="-1">
      <div class="change-header">
        <div>
          <h3>{{ chosen.label }} · 薪酬构成变动</h3>
          <p>{{ chosen.detail }}</p>
        </div>
        <button type="button" class="change-link" @click="selectedKey = ''">
          收起构成
        </button>
      </div>
      <template
        v-if="chosen.peopleEffect !== null && chosen.rateEffect !== null"
      >
        <dl class="change-metrics" aria-label="员工应发变动因素">
          <div>
            <dt>{{ grain === 'month' ? '人数变动影响' : '人月变动影响' }}</dt>
            <dd>{{ signedMoney(chosen.peopleEffect) }}</dd>
          </div>
          <div>
            <dt>人均应发变动影响</dt>
            <dd>{{ signedMoney(chosen.rateEffect) }}</dd>
          </div>
        </dl>
        <p class="coverage-note">
          {{ grain === 'month' ? '人数' : '人月' }}影响按{{
            previousLabel
          }}人均月应发估算，两个影响金额合计等于该部门的员工应发增减。
        </p>
      </template>
      <p v-if="itemLoading" class="coverage-note" role="status">
        正在汇总部门薪酬构成…
      </p>
      <p v-else-if="itemError" class="coverage-note" role="alert">
        {{ itemError }}
        <button type="button" class="change-link" @click="retry++">
          重新加载
        </button>
      </p>
      <PayrollReportTable
        v-else
        :columns="incomeColumns"
        :rows="incomeRows"
        empty="所选部门在这两个期间暂无薪酬构成记录。"
      />
    </section>
  </section>
</template>

<style scoped>
.department-changes {
  min-width: 0;
  padding: 16px 20px;
  container: payroll-departments / inline-size;
  background: var(--board-panel, hsl(var(--card)));
  border: 1px solid var(--board-line, hsl(var(--border)));
  border-radius: 12px;
}

.change-header {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  align-items: flex-start;
  justify-content: space-between;
}

.change-header h2,
.change-header h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.change-header p,
.coverage-note {
  margin: 5px 0 0;
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.coverage-note {
  margin-block: 12px;
}

.change-sort {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.change-sort select {
  min-width: 0;
  min-height: 32px;
  padding-inline: 8px;
  color: var(--board-ink, hsl(var(--foreground)));
  background: var(--board-panel, hsl(var(--card)));
  border: 1px solid var(--board-line, hsl(var(--border)));
  border-radius: 6px;
}

.change-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 8px;
  margin: 14px 0 0;
}

.change-metrics > div {
  padding: 10px 12px;
  color: var(--board-ink, hsl(var(--foreground)));
  background: var(--board-tint, hsl(var(--muted)));
  border-radius: 6px;
}

.change-metrics dt {
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.change-metrics dd {
  margin: 3px 0 0;
  font-size: 17px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.change-bars {
  display: grid;
  gap: 2px;
  padding: 0;
  margin: 8px 0;
  list-style: none;
}

.change-bar-row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(140px, 2fr) 120px;
  gap: 4px 12px;
  align-items: center;
  width: 100%;
  padding: 8px;
  text-align: left;
  border-radius: 6px;
}

.change-bar-row:hover,
.change-bar-row[aria-pressed='true'] {
  background: var(--board-tint, hsl(var(--muted)));
}

.change-bar-organization {
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
}

.change-bar-organization strong {
  font-size: 13px;
  font-weight: 650;
}

.change-bar-organization small {
  font-size: 11px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.change-bar-track {
  position: relative;
  height: 9px;
  background: var(--board-tint, hsl(var(--muted)));
  border-radius: 3px;
}

.change-bar-track::after {
  position: absolute;
  inset-block: -3px;
  inset-inline-start: 50%;
  width: 1px;
  content: '';
  background: var(--board-muted, hsl(var(--muted-foreground)));
}

.change-bar-track span {
  position: absolute;
  inset-block: 0;
  inset-inline-start: var(--change-offset);
  width: var(--change-width);
  background: #238a79;
  border-radius: inherit;
}

.change-bar-track .decrease {
  background: #be6355;
}

.change-bar-amount {
  font-size: 13px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.change-full summary {
  padding-block: 8px;
  font-size: 13px;
  color: var(--board-accent, hsl(var(--primary)));
  cursor: pointer;
}

.change-income {
  padding-top: 16px;
  margin-top: 16px;
  scroll-margin-top: 12px;
  border-top: 1px solid var(--board-line, hsl(var(--border)));
}

.change-income :deep(.report-table) {
  margin-top: 10px;
}

.change-link {
  font-size: 13px;
  color: var(--board-accent, hsl(var(--primary)));
}

.department-changes :is(button, select, summary):focus-visible {
  outline: 2px solid var(--board-accent, hsl(var(--ring)));
  outline-offset: 2px;
}

@container payroll-departments (max-width: 460px) {
  .change-bar-row {
    grid-template-columns: minmax(0, 1fr) max-content;
  }

  .change-bar-track {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>
