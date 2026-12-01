<script setup lang="ts">
import type { EchartsUIType, ECOption } from '@vben/plugins/echarts';

import type {
  DashboardTrendMetric,
  EmployeeIncomeComposition,
} from './dashboard-model';

import { computed, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';
import { usePreferences } from '@vben/preferences';

import { currency, employeeGrossLabel, employeeIncomeGroups } from './model';

interface Metrics {
  averageNet: null | number;
  cashGross: null | number;
  employerFund: null | number;
  employerSocial: null | number;
  net: null | number;
  people: null | number;
}

interface TrendPoint extends Metrics {
  composition: EmployeeIncomeComposition;
  endMonth?: string;
  expectedMonths?: number;
  key: string;
  label: string;
  previous?: Metrics & {
    composition: EmployeeIncomeComposition;
    endMonth?: string;
    label?: string;
    startMonth?: string;
  };
  recordedMonths?: number;
  startMonth?: string;
}

const props = defineProps<{
  grain: 'month' | 'quarter' | 'year';
  points: readonly TrendPoint[];
}>();
const emit = defineEmits<{ selectPeriod: [key: string] }>();

const chart = ref<EchartsUIType>();
const { getChartInstance, renderEcharts } = useEcharts(chart);
const { isDark } = usePreferences();
const metricFields = {
  amount: ['cashGross', 'net'],
  averageNet: ['averageNet'],
  composition: [],
  employer: ['employerSocial', 'employerFund'],
  people: ['people'],
} as const satisfies Record<DashboardTrendMetric, readonly (keyof Metrics)[]>;
const metric = defineModel<DashboardTrendMetric>('metric', {
  default: 'amount',
});
const showPrevious = ref(false);
const isComposition = computed(() => metric.value === 'composition');

const peopleLabel = computed(() =>
  props.grain === 'month' ? '核算人数' : '核算人月',
);
const metricOptions = computed(
  () =>
    [
      { key: 'amount', label: '员工工资' },
      { key: 'composition', label: '工资构成' },
      { key: 'employer', label: '单位缴费' },
      { key: 'people', label: peopleLabel.value },
      { key: 'averageNet', label: '人均月实发工资' },
    ] as const,
);
const fields = computed(() => metricFields[metric.value]);
const fieldLabels = computed<Record<keyof Metrics, string>>(() => ({
  averageNet: '人均月实发工资',
  cashGross: employeeGrossLabel,
  employerFund: '单位公积金',
  employerSocial: '单位社保',
  net: '员工实发工资',
  people: peopleLabel.value,
}));
const hasPrevious = computed(() =>
  props.points.some(({ previous }) => {
    if (!previous) return false;
    return isComposition.value
      ? previous.composition.total !== null
      : fields.value.some((field) => typeof previous[field] === 'number');
  }),
);
const compare = computed(() => hasPrevious.value && showPrevious.value);
const visibleComposition = computed(() =>
  employeeIncomeGroups.filter(({ key }) =>
    props.points.some(
      ({ composition }) => (composition.amounts[key] ?? 0) !== 0,
    ),
  ),
);
const compositionHasRecords = computed(() =>
  props.points.some(({ composition }) => composition.total !== null),
);

function hasEqualWages(points: readonly (Metrics | undefined)[]) {
  const recorded = points.filter(
    (point) =>
      typeof point?.cashGross === 'number' || typeof point?.net === 'number',
  );
  return (
    recorded.length > 0 &&
    recorded.every((point) => point?.cashGross === point?.net)
  );
}

const equalWages = computed(
  () => metric.value === 'amount' && hasEqualWages(props.points),
);
const equalPreviousWages = computed(
  () =>
    metric.value === 'amount' &&
    hasEqualWages(props.points.map((point) => point.previous)),
);
const numberFormat = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
});
const axisScale = computed(() => {
  if (metric.value === 'people') {
    return { divisor: 1, unit: props.grain === 'month' ? '人' : '人月' };
  }
  let useTenThousands = false;
  if (isComposition.value) {
    useTenThousands = props.points.some(({ composition }) => {
      let positive = 0;
      let negative = 0;
      for (const { key } of visibleComposition.value) {
        const value = composition.amounts[key] ?? 0;
        positive += Math.max(0, value);
        negative -= Math.min(0, value);
      }
      return Math.max(positive, negative) >= 1_000_000;
    });
  } else if (metric.value === 'amount' || metric.value === 'employer') {
    useTenThousands = props.points.some((point) =>
      fields.value.some((key) => {
        const current = Math.abs(point[key] ?? 0);
        const previous = compare.value
          ? Math.abs(point.previous?.[key] ?? 0)
          : 0;
        return current >= 1_000_000 || previous >= 1_000_000;
      }),
    );
  }
  return useTenThousands
    ? { divisor: 1_000_000, unit: '万元' }
    : { divisor: 100, unit: '元' };
});

const series = computed(() => {
  const palette = isDark.value
    ? { first: '#a5b4fc', second: '#2dd4bf' }
    : { first: '#4f46e5', second: '#087f8c' };

  return [false, ...(compare.value ? [true] : [])].flatMap((previous) => {
    const equal = previous ? equalPreviousWages.value : equalWages.value;
    return fields.value.map((field, index) => {
      const first = fields.value.length > 1 && index === 0;
      const overlay = equal && !first;
      const baseWidth = previous ? 1.5 : 2.5;
      const emphasis = equal && first ? 1 : 0;
      let lineType: 'dashed' | 'dotted' | 'solid' = 'solid';
      if (previous || overlay)
        lineType = previous && overlay ? 'dotted' : 'dashed';
      return {
        color: first ? palette.first : palette.second,
        field,
        hollow: previous || overlay,
        lineType,
        name: `${previous ? '上年同期' : ''}${fieldLabels.value[field]}`,
        previous,
        width: overlay ? 1.5 : baseWidth + emphasis,
        z: (previous ? 2 : 4) + index,
      } as const;
    });
  });
});

const currentCompositionSeries = computed<ECOption['series']>(() => {
  const divisor = axisScale.value.divisor;
  if (visibleComposition.value.length === 0) {
    return [
      {
        data: props.points.map(({ composition }) =>
          composition.total === null ? null : composition.total / divisor,
        ),
        name: '工资项目合计',
        type: 'bar',
      },
    ];
  }
  return visibleComposition.value.map(({ key, color, title }) => ({
    barMaxWidth: 36,
    data: props.points.map(({ composition }) => {
      const value = composition.amounts[key];
      return value === null ? null : value / divisor;
    }),
    itemStyle: { color },
    name: title,
    stack: 'employee-income',
    stackStrategy: 'samesign',
    type: 'bar',
  }));
});

function tooltipValue(value: null | number | undefined) {
  if (typeof value !== 'number') return '—';
  return metric.value === 'people'
    ? `${numberFormat.format(value)} ${axisScale.value.unit}`
    : currency(value);
}

function compositionTooltip(point: TrendPoint) {
  const table = document.createElement('table');
  table.className = 'payroll-composition-tip';
  const columns = ['工资项目', '本期'];
  if (compare.value) columns.push('上年同期');
  table
    .createTHead()
    .insertRow()
    .append(
      ...columns.map((name) => {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = name;
        return cell;
      }),
    );

  const body = table.createTBody();
  const previous = point.previous?.composition;
  function addRow(
    name: string,
    current: null | number,
    reference?: null | number,
    color?: string,
  ) {
    const row = body.insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    if (color) {
      const dot = document.createElement('i');
      dot.style.backgroundColor = color;
      label.append(dot);
    }
    label.append(name);
    row.append(label);
    row.insertCell().textContent = tooltipValue(current);
    if (compare.value) row.insertCell().textContent = tooltipValue(reference);
  }

  for (const group of employeeIncomeGroups) {
    const reference = previous?.amounts[group.key];
    if (
      visibleComposition.value.includes(group) ||
      (compare.value && (reference ?? 0) !== 0)
    ) {
      addRow(
        group.title,
        point.composition.amounts[group.key],
        reference,
        group.color,
      );
    }
  }
  addRow('工资项目合计', point.composition.total, previous?.total);
  addRow(employeeGrossLabel, point.cashGross, point.previous?.cashGross);
  addRow(
    '应发与项目合计差额',
    point.composition.difference,
    previous?.difference,
  );
  return table;
}

function tooltipFor(point: TrendPoint) {
  const content = document.createElement('div');
  content.className = 'payroll-trend-tip';
  const title = document.createElement('strong');
  title.textContent = point.label;
  content.append(title);

  if (
    isComposition.value &&
    props.grain !== 'month' &&
    point.startMonth &&
    point.endMonth
  ) {
    const period = document.createElement('small');
    period.textContent = `统计月份 ${point.startMonth} 至 ${point.endMonth}`;
    content.append(period);
  }

  if (
    point.recordedMonths !== undefined &&
    point.expectedMonths !== undefined
  ) {
    const coverage = document.createElement('small');
    coverage.textContent = `有记录 ${point.recordedMonths} / ${point.expectedMonths} 个月`;
    content.append(coverage);
  }

  if (isComposition.value) {
    content.classList.add('payroll-trend-composition');
    content.append(compositionTooltip(point));
  } else {
    const items = document.createElement('dl');
    for (const { color, field, lineType, name, previous } of series.value) {
      const row = document.createElement('div');
      const label = document.createElement('dt');
      const dot = document.createElement('i');
      dot.style.borderColor = color;
      dot.style.borderTopStyle = lineType;
      label.append(dot, name);
      const amount = document.createElement('dd');
      amount.textContent = tooltipValue(
        previous ? point.previous?.[field] : point[field],
      );
      row.append(label, amount);
      items.append(row);
    }
    content.append(items);
  }

  if (compare.value && point.previous?.label) {
    const priorPeriod = document.createElement('small');
    priorPeriod.textContent = `上年同期 ${point.previous.label}`;
    if (
      isComposition.value &&
      props.grain !== 'month' &&
      point.previous.startMonth &&
      point.previous.endMonth
    ) {
      priorPeriod.textContent += `（${point.previous.startMonth} 至 ${point.previous.endMonth}）`;
    }
    content.append(priorPeriod);
  }
  return content;
}

const needsZoom = computed(() => props.points.length > 18);
const option = computed<ECOption>(() => ({
  animation: false,
  color: isComposition.value
    ? employeeIncomeGroups.map(({ color }) => color)
    : series.value.map(({ color }) => color),
  dataZoom: needsZoom.value
    ? [{ bottom: 4, height: 18, type: 'slider', xAxisIndex: 0 }]
    : [],
  grid: {
    bottom: needsZoom.value ? 57 : 31,
    left: 55,
    right: 18,
    top: 56,
  },
  legend: {
    itemHeight: 9,
    itemWidth: 20,
    left: 0,
    right: 0,
    selectedMode: false,
    show: !isComposition.value || visibleComposition.value.length > 0,
    top: 4,
    type: 'scroll',
  },
  series: isComposition.value
    ? currentCompositionSeries.value
    : series.value.map(
        ({ color, field, hollow, lineType, name, previous, width, z }) => ({
          connectNulls: false,
          data: props.points.map((point) => {
            const raw = previous ? point.previous?.[field] : point[field];
            return typeof raw === 'number'
              ? raw / axisScale.value.divisor
              : null;
          }),
          itemStyle: { color },
          lineStyle: { type: lineType, width },
          name,
          symbol: hollow ? 'emptyCircle' : 'circle',
          symbolSize: props.points.length > 24 ? 4 : 6,
          type: 'line',
          z,
        }),
      ),
  tooltip: {
    axisPointer: { type: isComposition.value ? 'shadow' : 'line' },
    confine: true,
    formatter: (params) => {
      const first = Array.isArray(params) ? params[0] : params;
      const point = first && props.points[first.dataIndex];
      return point ? tooltipFor(point) : '';
    },
    renderMode: 'html',
    trigger: 'axis',
  },
  xAxis: {
    axisLine: { onZero: true },
    axisLabel: { hideOverlap: true },
    axisTick: { show: false },
    data: props.points.map(({ label }) => label),
    type: 'category',
  },
  yAxis: {
    axisLabel: { formatter: (value: number) => numberFormat.format(value) },
    minInterval: metric.value === 'people' ? 1 : undefined,
    name: axisScale.value.unit,
    splitLine: {
      lineStyle: { color: 'rgba(124, 139, 161, .22)', type: 'dashed' },
    },
    type: 'value',
  },
}));

function selectFromChart(event: MouseEvent) {
  const instance = getChartInstance();
  if (!instance) return;
  const { left, top } = instance.getDom().getBoundingClientRect();
  const x = event.clientX - left;
  if (!instance.containPixel({ gridIndex: 0 }, [x, event.clientY - top]))
    return;
  const index = instance.convertFromPixel({ xAxisIndex: 0 }, x);
  const point = props.points[index];
  if (point) emit('selectPeriod', point.key);
}

let renderedTimeline = '';

function render(next: ECOption) {
  const timeline = props.points.map(({ key }) => key).join('|');
  const previous = getChartInstance()?.getOption() as
    | undefined
    | {
        dataZoom?: Array<{ end?: number; start?: number }>;
      };
  const slider = previous?.dataZoom?.[0];
  let chartOptions = next;
  if (timeline === renderedTimeline && slider && Array.isArray(next.dataZoom)) {
    chartOptions = {
      ...next,
      dataZoom: next.dataZoom.map((zoom) => ({
        ...zoom,
        end: slider.end,
        start: slider.start,
      })),
    };
  }
  renderedTimeline = timeline;
  void renderEcharts(chartOptions);
}

onMounted(() => render(option.value));
watch(option, render);
</script>

<template>
  <div class="trend-chart">
    <div class="trend-actions">
      <label v-if="hasPrevious" class="trend-comparison">
        <input v-model="showPrevious" type="checkbox" />
        上年同期
      </label>
      <div class="trend-metrics" role="group" aria-label="趋势指标">
        <button
          v-for="item in metricOptions"
          :key="item.key"
          type="button"
          :aria-pressed="metric === item.key"
          @click="metric = item.key"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
    <p v-if="equalWages" class="trend-equal-note">
      当前有记录的各期，员工应发工资与员工实发工资金额相同，曲线重合。
    </p>
    <p
      v-if="
        isComposition &&
        compositionHasRecords &&
        visibleComposition.length === 0
      "
      class="trend-equal-note"
    >
      所选区间的工资项目均为零，可点击期间查看应发及项目合计。
    </p>
    <EchartsUI
      ref="chart"
      :aria-label="
        isComposition
          ? '按期间展示工资项目，负值在零轴下方'
          : '按时间展示已记录的薪酬数据，图表下方提供分期明细'
      "
      height="clamp(290px, 48cqi, 365px)"
      role="img"
      @click="selectFromChart"
    />
    <p class="trend-caption">
      点击图中期间查看明细 · 缺少工资记录的期间保留空档
      {{ isComposition && compare ? ' · 同期金额显示在期间提示中' : '' }}
    </p>
  </div>
</template>

<style scoped>
.trend-chart {
  min-width: 0;
  container: payroll-trend / inline-size;
}

.trend-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
  align-items: center;
  justify-content: flex-end;
  margin-bottom: 10px;
}

.trend-comparison {
  display: inline-flex;
  flex: none;
  gap: 7px;
  align-items: center;
  font-size: 13px;
  color: hsl(var(--muted-foreground));
  cursor: pointer;
}

.trend-comparison input {
  accent-color: hsl(var(--primary));
}

.trend-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  padding: 3px;
  background: hsl(var(--muted));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.trend-metrics button {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 13px;
  color: hsl(var(--muted-foreground));
  overflow-wrap: anywhere;
  cursor: pointer;
  border-radius: 5px;
}

.trend-metrics button[aria-pressed='true'] {
  font-weight: 650;
  color: hsl(var(--foreground));
  background: hsl(var(--card));
  box-shadow: 0 1px 2px rgb(15 23 42 / 12%);
}

.trend-metrics button:focus-visible {
  outline: 2px solid hsl(var(--ring));
  outline-offset: 1px;
}

.trend-caption,
.trend-equal-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.trend-equal-note {
  margin: 0 0 8px;
}

:global(.payroll-trend-tip) {
  max-width: min(350px, calc(100cqi - 24px));
  font-variant-numeric: tabular-nums;
}

:global(.payroll-trend-tip small) {
  display: block;
  margin-top: 3px;
  opacity: 0.78;
}

:global(.payroll-trend-tip dl) {
  display: grid;
  gap: 5px;
  margin: 8px 0 0;
}

:global(.payroll-trend-tip dl > div) {
  display: flex;
  gap: 16px;
  justify-content: space-between;
}

:global(.payroll-trend-tip dt) {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: normal;
}

:global(.payroll-trend-tip dt i) {
  flex: none;
  width: 13px;
  border-top: 2px solid;
}

:global(.payroll-trend-tip dd) {
  margin: 0;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
  white-space: normal;
}

:global(.payroll-trend-composition) {
  max-width: min(470px, calc(100cqi - 24px));
}

:global(.payroll-composition-tip) {
  width: 100%;
  margin-top: 6px;
  font-size: clamp(11px, 3.6cqi, 13px);
  table-layout: fixed;
  border-spacing: 0;
}

:global(.payroll-composition-tip :is(th, td)) {
  padding: 3px 0 3px 8px;
  text-align: right;
  overflow-wrap: anywhere;
  white-space: normal;
}

:global(.payroll-composition-tip th:first-child) {
  padding-inline-start: 0;
  font-weight: 500;
  text-align: left;
  white-space: normal;
}

:global(.payroll-composition-tip tr i) {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-inline-end: 5px;
  border-radius: 2px;
}

@container payroll-trend (max-width: 540px) {
  .trend-actions {
    justify-content: flex-start;
  }

  .trend-metrics {
    width: 100%;
  }

  .trend-metrics button {
    flex: 1 1 auto;
    padding-inline: 8px;
  }
}
</style>
