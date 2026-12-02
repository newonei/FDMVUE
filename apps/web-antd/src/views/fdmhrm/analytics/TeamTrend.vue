<script setup lang="ts">
import type { EchartsUIType } from '@vben/plugins/echarts';

import type { TeamMetric, TeamReport } from '#/api/fdmhrm/analytics';

import { nextTick, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';
const props = defineProps<{ metric: TeamMetric; report: TeamReport }>();
const chart = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chart);
async function render() {
  await nextTick();
  void renderEcharts({
    tooltip: { trigger: 'axis' },
    grid: { top: 28, left: 75, right: 26, bottom: 36 },
    xAxis: { type: 'category', data: props.report.months.map((m) => m.period) },
    yAxis: { type: 'value', name: props.metric.unit },
    series: [
      {
        name: props.metric.label,
        type: 'line',
        showSymbol: true,
        symbolSize: 7,
        connectNulls: false,
        data: props.report.months.map(
          (m) => m.values[props.metric.key]?.value ?? null,
        ),
        itemStyle: { color: '#167d83' },
      },
    ],
  });
}
watch(
  () => [props.metric, props.report],
  () => void render(),
);
onMounted(() => void render());
</script>
<template><EchartsUI ref="chart" height="245px" /></template>
