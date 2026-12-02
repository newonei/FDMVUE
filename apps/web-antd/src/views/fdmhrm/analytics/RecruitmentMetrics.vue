<script setup lang="ts">
import type { TeamPeriod, TeamValue } from '#/api/fdmhrm/analytics';
import type {
  RecruitingReport,
  RecruitingStage,
} from '#/api/fdmhrm/recruitment-metrics';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button, Card } from 'ant-design-vue';

import { getRecruitmentMetrics } from '#/api/fdmhrm/recruitment-metrics';

import RecruitmentInterviewMetrics from './RecruitmentInterviewMetrics.vue';
const props = defineProps<{ scope: TeamPeriod }>();
const { hasAccessByCodes } = useAccess();
const canViewInterviews = computed(() =>
  hasAccessByCodes(['fdmhrm:recruitment:query']),
);
const loadError = ref('');
const loading = ref(false);
const report = ref<RecruitingReport>();
const stages: { key: RecruitingStage; name: string }[] = [
  { key: 'invited', name: '邀约' },
  { key: 'confirmed', name: '确认' },
  { key: 'attended', name: '到面' },
  { key: 'issued', name: '发出 Offer' },
  { key: 'accepted', name: '接受 Offer' },
  { key: 'arrived', name: '实际报到' },
];
let version = 0;
function display(v: TeamValue, suffix: string) {
  if (v.status === 'SMALL_SAMPLE') return '样本不足';
  if (v.status !== 'OK' || v.value === null || v.value === undefined)
    return '资料不足';
  return v.value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + suffix;
}
function reset() {
  version++;
  report.value = undefined;
  loading.value = false;
  loadError.value = '';
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function query() {
  reset();
  const token = version;
  loading.value = true;
  try {
    const result = await getRecruitmentMetrics({ ...props.scope });
    if (token === version) report.value = result;
  } catch (error) {
    if (token === version)
      loadError.value =
        error instanceof Error ? error.message : '招聘指标读取失败';
  } finally {
    if (token === version) loading.value = false;
  }
}
</script>
<template>
  <Card :bordered="false" class="mb-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="m-0 font-semibold">招聘漏斗与到岗周期</h3>
      <Button :loading="loading" @click="query">查看招聘指标</Button>
    </div>
    <Alert v-if="loadError" type="error" :message="loadError" show-icon />
    <template v-if="report">
      <dl class="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <dt>已确认邀约到场率</dt>
          <dd class="m-0 text-xl font-semibold">
            {{ display(report.attendanceRate, '%') }}
          </dd>
          <dd class="m-0">
            统计当月结束的有效确认场次，登记到场的场次占分母的比例。剔除改期原场及登记到场结果前已撤销的场次。仍待补结果时显示资料不足。
          </dd>
        </div>
        <div>
          <dt>招聘周期中位数</dt>
          <dd class="m-0 text-xl font-semibold">
            {{ display(report.cycleDays, ' 天') }}
          </dd>
          <dd class="m-0">
            按实际报到月份归集，逐份报到记录计算职位首次公开至报到生效日的自然日差。缺少开放日期或顺序异常时显示资料不足。
          </dd>
        </div>
      </dl>
      <h4>渠道累计转化率 · {{ report.period }}</h4>
      <p>
        以该月每个渠道新增的应聘记录为分母，统计截至当月末到达各阶段的比例。同人应聘不同岗位分别计入，多轮面试和多个
        Offer
        版本在同一应聘内去重。渠道按候选档案现登记来源归类，跨归属或未识别来源并入“其他或未分类”。
      </p>
      <div v-if="report.channels.length" class="overflow-auto">
        <table class="w-full text-left">
          <thead>
            <tr>
              <th>渠道</th>
              <th v-for="stage in stages" :key="stage.key">{{ stage.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ch in report.channels" :key="ch.label">
              <th>{{ ch.label }}</th>
              <td v-for="stage in stages" :key="stage.key">
                {{ display(ch.rates[stage.key], '%') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>
        {{
          report.channelStatus === 'SMALL_SAMPLE'
            ? '渠道样本不足'
            : '缺少可统计的应聘记录或主岗资料'
        }}
      </p>
      <p class="mb-0 mt-2 text-sm">
        部门与渠道样本均须达到10人，各阶段及其可反推的差额至少5人。统计只展示汇总。
      </p>
    </template>
    <RecruitmentInterviewMetrics v-if="canViewInterviews" :scope="scope" />
  </Card>
</template>
