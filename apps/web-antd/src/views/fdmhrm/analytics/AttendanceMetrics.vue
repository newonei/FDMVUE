<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  AttendanceMeasure,
  AttendanceReport,
} from '#/api/fdmhrm/attendance-metrics';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Card, Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { getAttendanceMetrics } from '#/api/fdmhrm/attendance-metrics';
const props = defineProps<{ scope: TeamPeriod }>();
const router = useRouter();
const canOpen = computed(() => router?.hasRoute?.('FdmHrmAttendance'));
const busy = ref(false);
const loadError = ref('');
const period = ref('');
const report = ref<AttendanceReport>();
let version = 0;
function reset() {
  version++;
  report.value = undefined;
  loadError.value = '';
  busy.value = false;
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  () => {
    reset();
    period.value = props.scope.period;
  },
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(reset);
async function query(m: string) {
  reset();
  period.value = m;
  const v = version;
  busy.value = true;
  try {
    const result = await getAttendanceMetrics({ ...props.scope, period: m });
    if (v === version) report.value = result;
  } catch (error) {
    if (v === version)
      loadError.value =
        error instanceof Error ? error.message : '考勤负荷读取失败';
  } finally {
    if (v === version) busy.value = false;
  }
}
const states: Record<string, string> = {
  OPEN: '开放，等待锁月',
  REOPENED: '已重开，等待重新锁月',
  LOCKED: '已锁月',
  NOT_CREATED: '尚未建账',
};
const reasons: Record<string, string> = {
  NOT_CONFIGURED: '未配置排班上限标准',
  POLICY_INACTIVE: '未启用政策或没有可用台账',
  NO_SOURCE: '未知 · 没有可核对的分母或来源',
  INCOMPLETE_SCHEDULE: '未知 · 排班覆盖或日结资料不足',
  LOCK_MISMATCH: '未知 · 锁月版本与日记录不一致',
  SCOPE_INCOMPLETE: '未知 · 部分账户的流水超出授权范围',
};
const days = [
  ['scheduleCoverage', '排班覆盖率', '%'],
  ['plannedDays', '计划需到岗人日', ' 人日'],
  ['missingClock', '缺卡人日', ' 人日'],
  ['exceptionRate', '计划出勤异常率', '%'],
  ['unresolved', '待核对日结', ' 人日'],
  ['dailyReady', '日结可锁比例', '%'],
  ['approvedOvertimeHours', '已核准加班', ' 小时'],
  ['overScheduled', '超排', ' 人日'],
] as const;
const timeoff = [
  ['timeOffEarn', '本月净获调休'],
  ['timeOffUse', '本月净用调休'],
  ['timeOffAdjustment', '本月期初与调整净额'],
  ['timeOffBalance', '期末主岗人员已登记余额'],
] as const;
function show(v: AttendanceMeasure | undefined, unit: string) {
  if (!v || v.value === null || v.value === undefined || v.status !== 'OK')
    return reasons[v?.status || 'NO_SOURCE'] || '未知';
  return (
    Number(v.value).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) +
    unit +
    (v.denominator === null || v.denominator === undefined
      ? ''
      : '（' + v.numerator + ' / ' + v.denominator + '）')
  );
}
</script>
<template>
  <Card class="mb-3" :bordered="false">
    <h3>考勤与负荷明细</h3>
    <Space wrap>
      <Button :loading="busy" @click="query(scope.period)">查看所选月份</Button><Button @click="query(dayjs().format('YYYY-MM'))">查看本月进度</Button><Button
        v-if="canOpen"
        @click="router.push({ name: 'FdmHrmAttendance' })"
      >
        进入考勤核对
      </Button>
    </Space>
    <Alert v-if="loadError" type="error" :message="loadError" /><template
      v-if="report"
    >
      <h4 class="mt-3">
        {{ period }} · {{ states[report.lockStatus] || '月锁状态未知'
        }}<span v-if="report.lockVersion">
          · 最近锁月 v{{ report.lockVersion }}</span>
      </h4>
      <p v-if="report.lockTime">最近锁月时间 {{ report.lockTime }}</p>
      <p>
        统计工作日截至
        {{
          report.through
        }}，使用本次查询时已登记的修订。未结束的跨夜班和未来班次留待班后统计。
      </p>
      <dl class="grid gap-3 md:grid-cols-3">
        <div v-for="[key, label, unit] in days" :key="key">
          <dt>{{ label }}</dt>
          <dd class="m-0">{{ show(report.metrics[key], unit) }}</dd>
        </div>
      </dl>
      <p>
        异常率分母为已结束、排班工时大于已核准假时的计划人日；分子为扣除班内实到与核准假后仍有缺口的人日，包含已处置缺勤或豁免。其中无成对打卡的计为缺卡，已处置和待核对分开。日结可锁比例为已就绪日记录除以已结束日记录，含休息日。锁月只认当前版本，重开月使用最新日记录。
      </p>
      <p>
        超排需要企业批准的排班上限口径，现有团队加班提醒规则仅用于复核加班负荷。
      </p>
      <template v-if="report.metrics.timeOffBalance">
        <h4>调休台账</h4>
        <dl class="grid gap-3 md:grid-cols-2">
          <div v-for="[key, label] in timeoff" :key="key">
            <dt>{{ label }}</dt>
            <dd class="m-0">{{ show(report.metrics[key], ' 小时') }}</dd>
          </div>
        </dl>
        <p>
          本月流量按流水生效日期和发生部门归属，冲销计入净额。余额按截止日的主岗成员汇总历次已登记流水；任一账户缺少来源或已有不可见部门的流水时，整项显示未知。
        </p>
      </template>
    </template>
  </Card>
</template>
