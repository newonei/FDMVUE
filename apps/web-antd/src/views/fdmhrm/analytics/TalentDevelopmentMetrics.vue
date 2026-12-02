<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  DevelopmentAction,
  DevelopmentReport,
} from '#/api/fdmhrm/TalentDevelopmentMetrics';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Card } from 'ant-design-vue';

import { followTeamAction } from '#/api/fdmhrm/analytics';
import {
  getDevelopmentAction,
  getDevelopmentMetrics,
} from '#/api/fdmhrm/TalentDevelopmentMetrics';
const props = defineProps<{ scope: TeamPeriod }>();
const report = ref<DevelopmentReport>();
const selected = ref<DevelopmentAction & { action: string }>();
const busy = ref(false);
const saving = ref(false);
const error = ref('');
const result = ref('');
const nextDate = ref('');
const close = ref(false);
const definitions = [
  { key: 'readyNow', title: '继任 · 可立即接任' },
  { key: 'readyLater', title: '继任 · 培养后可接任' },
  { key: 'developing', title: '继任 · 培养中' },
  { key: 'classCompleted', title: '学习班结业率' },
  { key: 'skillMet', title: '技能证据达标率' },
] as const;
let version = 0;
function reset() {
  version++;
  report.value = undefined;
  selected.value = undefined;
  busy.value = false;
  saving.value = false;
  error.value = '';
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  reset,
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function load() {
  reset();
  const n = version;
  busy.value = true;
  try {
    const row = await getDevelopmentMetrics({ ...props.scope });
    if (n === version) report.value = row;
  } catch {
    if (n === version)
      error.value = '暂未能读取人才储备指标，请核对当前范围后重试。';
  } finally {
    if (n === version) busy.value = false;
  }
}
async function select(id: number) {
  const n = ++version;
  busy.value = true;
  error.value = '';
  selected.value = undefined;
  try {
    const row = await getDevelopmentAction({ ...props.scope }, id);
    if (n === version) {
      selected.value = row;
      result.value = '';
      nextDate.value = row.nextDate;
      close.value = false;
    }
  } catch {
    if (n === version) error.value = '该行动已关闭或超出当前授权。';
  } finally {
    if (n === version) busy.value = false;
  }
}
async function follow() {
  const item = selected.value;
  if (
    !item ||
    saving.value ||
    !result.value.trim() ||
    (!close.value && !nextDate.value)
  )
    return;
  const n = version;
  saving.value = true;
  error.value = '';
  try {
    await followTeamAction({
      id: item.id,
      revision: item.revision,
      result: result.value.trim(),
      close: close.value,
      nextDate: close.value ? undefined : nextDate.value,
    });
    if (n === version) await load();
  } catch {
    if (n === version) error.value = '跟进未保存。请刷新行动并核对最新版本。';
  } finally {
    if (n === version) saving.value = false;
  }
}
</script>
<template>
  <Card title="人才储备与发展" class="mb-3">
    <Button :loading="busy" :disabled="saving" @click="load">
      查看人才储备指标
    </Button>
    <Alert v-if="error" type="warning" :message="error" class="my-2" />
    <template v-if="report">
      <p class="my-2">
        {{ report.period }} · 统计至
        {{ report.through }}，限本部门当日期末有效主岗。
      </p>
      <table class="mb-3">
        <thead>
          <tr>
            <th scope="col">指标</th>
            <th scope="col">占比</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="item in definitions" :key="item.key">
            <tr v-if="report.metrics[item.key]">
              <th scope="row">{{ item.title }}</th>
              <td>
                {{
                  report.metrics[item.key]?.status === 'OK'
                    ? `${report.metrics[item.key]?.percent}%`
                    : report.metrics[item.key]?.status === 'NO_SOURCE'
                      ? '未知（无有效分母）'
                      : '样本不足'
                }}
              </td>
            </tr>
          </template>
        </tbody>
      </table>
      <p v-if="report.metrics.readyNow">
        继任以本期独立校准的提名为准。同一人涉及多个目标岗位时按最高准备度归入一档。
      </p>
      <p v-if="report.metrics.classCompleted">
        学习班按本月已过测验截止日的有效报名计，签到且通过结业评定计为完成。
      </p>
      <p v-if="report.metrics.skillMet">
        技能按员工与能力标准计，本月最后一次有本人实践提交、独立复评且可归因于单项标准的结论决定是否达标。多标准整计划复评保留在成长计划中。
      </p>
      <p>
        各指标只展示符合匿名条件的占比。准备度任一档样本过小时，三档同时隐藏。
      </p>
      <section v-if="report.openActions.length" class="mt-3">
        <h4>本期目前待跟进的发展行动</h4>
        <Button
          v-for="a in report.openActions"
          :key="a.id"
          type="link"
          :disabled="busy || saving"
          @click="select(a.id)"
        >
          行动 #{{ a.id }} · {{ a.nextDate }}
        </Button>
        <div v-if="selected" class="mt-2">
          <strong>行动 #{{ selected.id }}</strong>
          <p>{{ selected.action }}</p>
          <label>复访结果 <textarea v-model="result" maxlength="500"></textarea>
          </label>
          <label><input type="checkbox" v-model="close" /> 本次结案</label>
          <label v-if="!close">下次复访 <input type="date" v-model="nextDate" /></label>
          <Button
            :loading="saving"
            :disabled="!result.trim() || (!close && !nextDate)"
            @click="follow"
          >
            保存跟进
          </Button>
        </div>
      </section>
    </template>
  </Card>
</template>
