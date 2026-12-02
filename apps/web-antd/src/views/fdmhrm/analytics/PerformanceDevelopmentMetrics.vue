<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  DevelopmentMeasure,
  PerformanceDevelopmentReport,
  PerformancePeriodType,
} from '#/api/fdmhrm/performance-development';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button, Card, Select, Space } from 'ant-design-vue';

import {
  getPerformanceDevelopment,
  performancePeriods,
} from '#/api/fdmhrm/performance-development';
const props = defineProps<{ scope: TeamPeriod }>();
const { hasAccessByCodes } = useAccess();
const allowed = computed(
  () =>
    hasAccessByCodes(['fdmhrm:analytics:query']) &&
    hasAccessByCodes(['fdmperformance:dashboard:query']) &&
    (hasAccessByCodes(['fdmperformance:assessment:query']) ||
      hasAccessByCodes(['fdmperformance:hr'])),
);
const growth = computed(() => hasAccessByCodes(['fdmhrm:growth:query']));
const options = computed(() => performancePeriods(props.scope.period));
const type = ref<PerformancePeriodType>('MONTH');
const periods = computed(() =>
  options.value.map((p) => ({
    value: p.periodType,
    label: `${p.label} · ${p.periodKey}`,
  })),
);
const busy = ref(false);
const loadError = ref('');
const report = ref<PerformanceDevelopmentReport>();
let version = 0;
function reset() {
  ++version;
  report.value = undefined;
  loadError.value = '';
  busy.value = false;
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.period,
    type.value,
    allowed.value,
    growth.value,
  ],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function query() {
  reset();
  const choice = options.value.find((p) => p.periodType === type.value);
  if (!choice || !allowed.value) return;
  busy.value = true;
  const request = version;
  try {
    const next = await getPerformanceDevelopment({
      companyId: props.scope.companyId,
      deptId: props.scope.deptId,
      periodType: choice.periodType,
      periodKey: choice.periodKey,
    });
    if (request === version) report.value = next;
  } catch (error) {
    if (request === version)
      loadError.value =
        error instanceof Error ? error.message : '绩效与发展指标读取失败';
  } finally {
    if (request === version) busy.value = false;
  }
}
const reasons: Record<string, string> = {
  NO_SOURCE: '未知 · 缺少可核验分母',
  SMALL_SAMPLE: '样本不足，已隐藏数量和比例',
  UNVERIFIED: '待核 · 来源记录或签署证据不一致',
  NO_PERMISSION: '当前无人才发展查询权限',
};
function value(metric: DevelopmentMeasure) {
  if (
    metric.status === 'OK' &&
    metric.percent !== null &&
    metric.percent !== undefined &&
    metric.numerator !== null &&
    metric.numerator !== undefined &&
    metric.denominator !== null &&
    metric.denominator !== undefined
  )
    return `${metric.percent}%（${metric.numerator} / ${metric.denominator}）`;
  return reasons[metric.status] || '未知';
}
const measures = [
  {
    key: 'completion',
    label: '考核完成率',
    basis: '已完成实例 / 已发起且未撤销的实例',
  },
  {
    key: 'reviews',
    label: '专项复盘完成率',
    basis: '员工已签认完成的复盘 / 仍有效的 C、C+ 专项复盘',
  },
  {
    key: 'conversion',
    label: '改进记录转发展计划率',
    basis:
      '已在该部门建成至少一份关联计划的确认记录 / 有改进内容的员工签认复盘；每份复盘只计一次',
  },
  {
    key: 'practice',
    label: '实操复评通过率',
    basis:
      '签署通过次数 / 已提交且由他人签署的复评次数；退回后重新提交和复评另计',
  },
] as const;
const gradeOrder = ['A+', 'A', 'B', 'C+', 'C'];
</script>
<template>
  <Card v-if="allowed" class="mb-3" :bordered="false">
    <h3>绩效与发展</h3>
    <Space wrap>
      <Select
        v-model:value="type"
        aria-label="考核周期"
        :options="periods"
        style="min-width: 225px"
      />
      <Button :loading="busy" @click="query">查看考核周期</Button>
    </Space>
    <Alert v-if="loadError" class="mt-2" type="error" :message="loadError" />
    <template v-if="report">
      <h4 class="mt-3">考核周期 {{ report.periodKey }}</h4>
      <p>
        按实例的周期和发起时冻结的期末主岗统计。缺少快照或主岗归属有冲突的历史记录无法归入部门。后续签认、计划及实践复评随办理进度更新。
      </p>
      <dl class="grid gap-4 md:grid-cols-2">
        <template v-for="m in measures" :key="m.key">
          <div
            v-if="(m.key !== 'conversion' && m.key !== 'practice') || growth"
          >
            <dt>{{ m.label }}</dt>
            <dd class="m-0">{{ value(report[m.key]) }}</dd>
            <small>{{ m.basis }}</small>
          </div>
        </template>
      </dl>
      <p v-if="!growth">查看改进转计划与实操复评指标需要人才发展查询权限。</p>
      <h4>本人已确认的等级分布</h4>
      <p v-if="report.grades.status === 'OK'">
        共 {{ report.grades.total }} 条已完成评分、已发布且本人已确认的结果
      </p>
      <dl v-if="report.grades.status === 'OK'" class="flex flex-wrap gap-4">
        <div v-for="grade in gradeOrder" :key="grade">
          <dt>{{ grade }}</dt>
          <dd class="m-0">{{ report.grades.counts[grade] }} 条</dd>
        </div>
      </dl>
      <p v-else>{{ reasons[report.grades.status] || '未知' }}</p>
    </template>
  </Card>
</template>
