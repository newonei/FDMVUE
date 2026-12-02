<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  RetentionPilotDashboard,
  RetentionTrial,
} from '#/api/fdmhrm/retention-pilot';

import { onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  FormItem,
  Input,
  InputNumber,
  Space,
} from 'ant-design-vue';

import {
  evaluateRetentionPilot,
  getRetentionPilots,
  startRetentionPilot,
} from '#/api/fdmhrm/retention-pilot';
const props = defineProps<{ manage: boolean; scope: TeamPeriod }>();
const panel = ref<RetentionPilotDashboard>();
const threshold = ref<number>();
const approval = ref('');
const evaluatingAt = ref<number>();
const appliedThreshold = ref<number>();
const busy = ref(false);
const loadError = ref('');
let version = 0;
const states = {
  OPEN: '观察中',
  OBSERVED: '已封存实测结果',
  SUPPRESSED: '样本未达披露门槛',
  UNVERIFIABLE: '截止时缺少可核验来源',
};
const org = () => ({
  companyId: props.scope.companyId,
  deptId: props.scope.deptId,
});
const show = (value: null | number | undefined, unit: string) =>
  value === null || value === undefined ? '资料不足' : String(value) + unit;
function clear() {
  version++;
  busy.value = false;
  panel.value = undefined;
  threshold.value = undefined;
  appliedThreshold.value = undefined;
  approval.value = '';
  evaluatingAt.value = undefined;
  loadError.value = '';
}
watch(() => [props.scope.companyId, props.scope.deptId, props.manage], clear, {
  flush: 'sync',
});
onBeforeUnmount(clear);
async function run(action?: () => Promise<unknown>) {
  if (busy.value) return;
  const chosen = threshold.value;
  const scope = org();
  const seq = ++version;
  busy.value = true;
  loadError.value = '';
  try {
    if (action) await action();
    if (seq !== version) return;
    const data = await getRetentionPilots({
      ...scope,
      threshold: chosen ?? undefined,
    });
    if (seq === version) {
      panel.value = data;
      appliedThreshold.value = chosen;
      approval.value = '';
    }
  } catch (error) {
    if (seq === version)
      loadError.value =
        error instanceof Error ? error.message : '组织试点读取或登记失败';
  } finally {
    if (seq === version) busy.value = false;
  }
}
function start() {
  if (
    !props.manage ||
    !panel.value ||
    threshold.value === null ||
    threshold.value === undefined ||
    !approval.value.trim()
  ) {
    loadError.value = '请填写企业已确认的部门预警阈值和试点依据档号';
    return;
  }
  const data = {
    ...org(),
    threshold: threshold.value,
    approvalRef: approval.value.trim(),
    snapshotDate: panel.value.today,
  };
  void run(() => startRetentionPilot(data));
}
function evaluate(t: RetentionTrial) {
  const params = { ...org(), id: t.id };
  void run(() => evaluateRetentionPilot(params));
}
</script>
<template>
  <Card title="部门留任 · 90 天前瞻试点" :bordered="false">
    <p>
      按上海日期封存今天已登记的部门主岗群体，从明天起观察 90
      天。每月可登记一次。
    </p>
    <Space wrap>
      <FormItem label="部门主动离职率预警阈值（%）">
        <InputNumber
          v-model:value="threshold"
          :min="0.01"
          :max="99.99"
          :precision="2"
          :disabled="busy"
        />
      </FormItem>
      <Button :loading="busy" @click="run()">查询部门试点</Button>
    </Space>
    <Alert v-if="loadError" :message="loadError" type="error" show-icon />
    <template v-if="panel">
      <p v-if="!panel.trials.length">该部门尚未登记月度起点。</p>
      <template
        v-if="
          manage &&
          !panel.trials.some((t) => t.month === panel?.today.slice(0, 7))
        "
      >
        <FormItem label="本次组织试点批准依据档号">
          <Input
            v-model:value="approval"
            :maxlength="80"
            :disabled="busy"
            placeholder="填写企业已核准的试点依据"
          />
        </FormItem>
        <Button :loading="busy" @click="start">封存本月起点</Button>
      </template>
      <p v-if="panel.trials.length">
        最近 24 次登记。历史 4 个训练窗口、3
        个验证窗口都满足条件，且近期趋势在留出期的平均绝对误差小于历史基线时，才封存部门估计值。其他情形可登记观察。
      </p>
      <div v-for="t in panel.trials" :key="t.id" class="my-3">
        <strong>{{ t.snapshotDate }} 起点 · {{ t.groupSize }} 人</strong>
        <p>
          {{ t.startsOn }} 至 {{ t.endsOn }} · 阈值 {{ t.threshold }}% ·
          {{ states[t.status] }}
        </p>
        <p>
          起点趋势估计
          {{
            t.forecast == null ? '仅登记观察' : show(t.forecast, '%')
          }}，期满实测 {{ show(t.actual, '%') }}。
        </p>
        <Button
          size="small"
          @click="evaluatingAt = evaluatingAt === t.id ? undefined : t.id"
        >
          起点依据
        </Button>
        <Button
          v-if="manage && t.status === 'OPEN' && panel.today > t.endsOn"
          size="small"
          :loading="busy"
          @click="evaluate(t)"
        >
          核验到期结果
        </Button>
        <div v-if="evaluatingAt === t.id" class="mt-2">
          <p>
            历史训练合格 {{ t.trainWindows }}/4，验证可比较
            {{ t.validationWindows }}/3。训练基线
            {{ show(t.baseline, '%') }}，基线与近期趋势历史误差分别为
            {{ show(t.baselineMae, ' 个百分点') }}、{{
              show(t.trendMae, ' 个百分点')
            }}。
          </p>
          <p>
            起点前一个月的已锁考勤覆盖
            {{ show(t.facts.attendanceCoverage, '%') }}，覆盖人员人均核准加班
            {{ show(t.facts.overtimeHours, ' 小时') }}，请假分钟占计划分钟
            {{ show(t.facts.leaveShare, '%') }}。
          </p>
          <p>
            该月已封卷的部门匿名调研中，交接协作正向占比
            {{ show(t.facts.handoverPositive, '%') }}，成长机会正向占比
            {{
              show(t.facts.growthPositive, '%')
            }}。这些资料供改善排班与带教时核对。当前统计估计只使用既往组织主动离职率。
          </p>
        </div>
      </div>
      <div v-if="panel.score">
        <h4>阈值 {{ appliedThreshold }}% 的前瞻验证</h4>
        <p>
          同部门、同方法已登记 {{ panel.score.issued }} 期，已到期
          {{ panel.score.matured }} 期。按起点顺序排除
          {{ panel.score.overlapping }} 个重叠窗口，另有
          {{ panel.score.unevaluable }} 个窗口缺少可比较结果。
        </p>
        <p v-if="panel.score.evaluated >= 3">
          {{ panel.score.evaluated }} 个有效窗口中，实测达到阈值
          {{ panel.score.actualHigh }} 期、低于阈值
          {{ panel.score.actualLow }} 期。 召回率
          {{ show(panel.score.recall, '%') }}，误报率
          {{ show(panel.score.falsePositiveRate, '%') }}； 平均估计减实测
          {{
            show(panel.score.calibrationBias, ' 个百分点')
          }}，趋势与基线的平均绝对误差分别为
          {{ show(panel.score.modelMae, ' 个百分点') }}、{{
            show(panel.score.baselineMae, ' 个百分点')
          }}。
        </p>
        <p v-else>
          目前 {{ panel.score.evaluated }} 个有效窗口，至少需要 3
          个独立窗口才能比较误差。
        </p>
      </div>
    </template>
  </Card>
</template>
