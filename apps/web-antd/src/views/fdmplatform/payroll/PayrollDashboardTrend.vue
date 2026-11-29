<script setup lang="ts">
import type { EchartsUIType, ECOption } from '@vben/plugins/echarts';

import { computed, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';
import { usePreferences } from '@vben/preferences';

import { currency } from './model';

interface Metrics {
  averageNet: null | number;
  gross: null | number;
  net: null | number;
  people: null | number;
}

interface TrendPoint extends Metrics {
  expectedMonths?: number;
  key: string;
  label: string;
  previous?: Metrics & { label?: string };
  recordedMonths?: number;
}

const props = defineProps<{
  grain: 'month' | 'quarter' | 'year';
  points: readonly TrendPoint[];
}>();
const emit = defineEmits<{ selectPeriod: [key: string] }>();

const chart = ref<EchartsUIType>();
const { getChartInstance, renderEcharts } = useEcharts(chart);
const { isDark } = usePreferences();
const metric = ref<'amount' | 'averageNet' | 'people'>('amount');
const showPrevious = ref(false);

const peopleLabel = computed(() =>
  props.grain === 'month' ? '核算人数' : '核算人月',
);
const metricOptions = computed(
  () =>
    [
      { key: 'amount', label: '应发与实发' },
      { key: 'people', label: peopleLabel.value },
      { key: 'averageNet', label: '人均月实发' },
    ] as const,
);
const fields = computed<Array<keyof Metrics>>(() =>
  metric.value === 'amount' ? ['gross', 'net'] : [metric.value],
);
const fieldLabels = computed<Record<keyof Metrics, string>>(() => ({
  averageNet: '人均月实发',
  gross: '应发',
  net: '实发',
  people: peopleLabel.value,
}));
const hasPrevious = computed(() =>
  props.points.some(({ previous }) =>
    fields.value.some((field) => typeof previous?.[field] === 'number'),
  ),
);
const compare = computed(() => hasPrevious.value && showPrevious.value);
const numberFormat = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
});
const axisScale = computed(() => {
  if (metric.value === 'people') {
    return { divisor: 1, unit: props.grain === 'month' ? '人' : '人月' };
  }
  const useTenThousands =
    metric.value === 'amount' &&
    props.points.some((point) =>
      fields.value.some((key) => {
        const current = Math.abs(point[key] ?? 0);
        const previous = compare.value
          ? Math.abs(point.previous?.[key] ?? 0)
          : 0;
        return current >= 1_000_000 || previous >= 1_000_000;
      }),
    );
  return useTenThousands
    ? { divisor: 1_000_000, unit: '万元' }
    : { divisor: 100, unit: '元' };
});

const series = computed(() => {
  const palette = isDark.value
    ? { gross: '#a5b4fc', net: '#2dd4bf' }
    : { gross: '#4f46e5', net: '#087f8c' };

  return [false, ...(compare.value ? [true] : [])].flatMap((previous) =>
    fields.value.map((field) => {
      const color = field === 'gross' ? palette.gross : palette.net;
      return {
        color,
        field,
        name: `${previous ? '上年同期' : ''}${fieldLabels.value[field]}`,
        previous,
      };
    }),
  );
});

function tooltipValue(value: null | number | undefined) {
  if (typeof value !== 'number') return '—';
  return metric.value === 'people'
    ? `${numberFormat.format(value)} ${axisScale.value.unit}`
    : currency(value);
}

function tooltipFor(point: TrendPoint) {
  const content = document.createElement('div');
  content.className = 'payroll-trend-tip';
  const title = document.createElement('strong');
  title.textContent = point.label;
  content.append(title);

  if (
    point.recordedMonths !== undefined &&
    point.expectedMonths !== undefined
  ) {
    const coverage = document.createElement('small');
    coverage.textContent = `有记录 ${point.recordedMonths} / ${point.expectedMonths} 个月`;
    content.append(coverage);
  }

  const items = document.createElement('dl');
  for (const { color, field, name, previous } of series.value) {
    const row = document.createElement('div');
    const label = document.createElement('dt');
    const dot = document.createElement('i');
    dot.style.borderColor = color;
    if (previous) dot.style.borderStyle = 'dashed';
    label.append(dot, name);
    const amount = document.createElement('dd');
    amount.textContent = tooltipValue(
      previous ? point.previous?.[field] : point[field],
    );
    row.append(label, amount);
    items.append(row);
  }
  content.append(items);

  if (compare.value && point.previous?.label) {
    const priorPeriod = document.createElement('small');
    priorPeriod.textContent = `上年同期 ${point.previous.label}`;
    content.append(priorPeriod);
  }
  return content;
}

const needsZoom = computed(() => props.points.length > 18);
const option = computed<ECOption>(() => ({
  animation: false,
  color: series.value.map(({ color }) => color),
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
    left: 48,
    selectedMode: false,
    top: 4,
    type: 'scroll',
  },
  series: series.value.map(({ color, field, name, previous }) => ({
    connectNulls: false,
    data: props.points.map((point) => {
      const raw = previous ? point.previous?.[field] : point[field];
      return typeof raw === 'number' ? raw / axisScale.value.divisor : null;
    }),
    itemStyle: { color },
    lineStyle: {
      type: previous ? 'dashed' : 'solid',
      width: previous ? 1.5 : 2.5,
    },
    name,
    symbol: previous ? 'emptyCircle' : 'circle',
    symbolSize: props.points.length > 24 ? 4 : 6,
    type: 'line',
  })),
  tooltip: {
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

onMounted(() => void renderEcharts(option.value));
watch(option, (next) => void renderEcharts(next));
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
    <EchartsUI
      ref="chart"
      aria-label="按时间展示已记录的薪酬数据，图表下方提供分期明细"
      height="clamp(290px, 35vw, 365px)"
      role="img"
      @click="selectFromChart"
    />
    <p class="trend-caption">
      点击图中期间查看明细 · 缺少工资记录的期间保留空档
    </p>
  </div>
</template>

<style scoped>
.trend-chart {
  min-width: 0;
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
  white-space: nowrap;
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

.trend-caption {
  margin: 8px 0 0;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

:global(.payroll-trend-tip) {
  min-width: 140px;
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
}

:global(.payroll-trend-tip dt i) {
  width: 13px;
  border-top: 2px solid;
}

:global(.payroll-trend-tip dd) {
  margin: 0;
  font-weight: 600;
}

@media (max-width: 640px) {
  .trend-actions {
    justify-content: flex-start;
  }
}
</style>
