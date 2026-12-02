<script setup lang="ts">
import type {
  DayFeedback,
  FeedbackAction,
  OwnAttendanceDay,
} from '#/api/fdmhrm/attendance-feedback';

import { onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Empty,
  Modal,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  ownAttendanceDays,
  ownAttendanceFeedback,
  submitDayFeedback,
} from '#/api/fdmhrm/attendance-feedback';

import DayFeedbackItem from '../attendance/DayFeedbackItem.vue';
const loadError = ref('');
const history = ref<DayFeedback[]>([]);
const loading = ref(false);
const month = ref(dayjs().format('YYYY-MM'));
const rows = ref<OwnAttendanceDay[]>([]);
const view = ref('anomalies');
const action = ref<FeedbackAction>('ACKNOWLEDGE');
const actionError = ref('');
const key = ref('');
const note = ref('');
const saving = ref(false);
const selected = ref<OwnAttendanceDay>();
const actions = [
  { value: 'ACKNOWLEDGE', label: '签认所见记录' },
  { value: 'DISPUTE', label: '提出考勤异议' },
  { value: 'CLOCK_CORRECTION', label: '申请补卡' },
];
const options = [
  { value: 'anomalies', label: '异常日' },
  { value: 'all', label: '全部排班与日结' },
  { value: 'history', label: '我的核对记录' },
];
const disposition: Record<string, string> = {
  PENDING: '待核',
  ABSENT: '已核缺勤',
  EXCUSED: '已核豁免',
};
let epoch = 0;
async function load() {
  const n = ++epoch;
  selected.value = undefined;
  rows.value = [];
  history.value = [];
  loadError.value = '';
  if (!month.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    if (view.value === 'history') {
      const had = await ownAttendanceFeedback(month.value);
      if (n === epoch) history.value = had;
    } else {
      const list = await ownAttendanceDays(
        month.value,
        view.value === 'anomalies',
      );
      if (n === epoch) rows.value = list;
    }
  } catch (error) {
    if (n === epoch)
      loadError.value =
        error instanceof Error ? error.message : '日考勤读取失败';
  } finally {
    if (n === epoch) loading.value = false;
  }
}
watch([month, view], load, { immediate: true });
onBeforeUnmount(() => {
  epoch++;
});
function start(day: OwnAttendanceDay) {
  selected.value = day;
  action.value = 'ACKNOWLEDGE';
  note.value = '';
  actionError.value = '';
  key.value =
    globalThis.crypto?.randomUUID?.() ??
    `day-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
async function submit() {
  const d = selected.value;
  if (
    !d ||
    saving.value ||
    (action.value !== 'ACKNOWLEDGE' && !note.value.trim())
  )
    return;
  saving.value = true;
  actionError.value = '';
  try {
    await submitDayFeedback(d, action.value, note.value.trim(), key.value);
    selected.value = undefined;
    view.value = 'history';
  } catch (error) {
    actionError.value =
      error instanceof Error ? error.message : '提交失败，请核对最新版本';
  } finally {
    saving.value = false;
  }
}
const interval = (a?: string, b?: string) =>
  a || b ? `${a ?? '缺少起点'} 至 ${b ?? '缺少终点'}` : '未登记';
</script>
<template>
  <Space wrap class="mb-3">
    <label>考勤月份 <input v-model="month" type="month" /></label>
    <Select
      v-model:value="view"
      :options="options"
      style="min-width: 150px"
      aria-label="查看考勤范围"
    />
    <Button :loading="loading" @click="load">刷新</Button>
  </Space>
  <Alert v-if="loadError" type="error" :message="loadError" show-icon />
  <Empty
    v-else-if="!loading && !rows.length && !history.length"
    description="所选月份没有对应记录"
  />
  <ul class="grid gap-3 md:grid-cols-2">
    <li v-for="d in rows" :key="d.id" class="rounded border p-3">
      <strong>{{ d.workDate }} · {{ d.post ?? '岗位待核' }} ·
        {{ d.periodStatus === 'LOCKED' ? '已锁月' : '开放账期' }}</strong>
      <p>
        {{ d.company }} / {{ d.department }} · 日版 {{ d.revision }} · 锁月版本
        {{ d.lockVersion }}
      </p>
      <p>班次 {{ interval(d.shiftStart, d.shiftEnd) }}</p>
      <p v-if="d.breakStart || d.breakEnd">
        休息 {{ interval(d.breakStart, d.breakEnd) }}
      </p>
      <p>打卡 {{ interval(d.clockIn, d.clockOut) }}</p>
      <p>
        计划 {{ d.scheduledMinutes }} 分钟，实勤
        {{ d.workedMinutes }} 分钟，请假 {{ d.leaveMinutes }} 分钟，加班
        {{ d.overtimeMinutes }} 分钟。
      </p>
      <p v-if="d.missingMinutes">
        排班未覆盖 {{ d.missingMinutes }} 分钟 ·
        {{ disposition[d.disposition] ?? d.disposition }}
      </p>
      <Button @click="start(d)">核对本日</Button>
    </li>
    <li v-for="f in history" :key="`f-${f.id}`" class="rounded border p-3">
      <DayFeedbackItem :feedback="f" />
    </li>
  </ul>
  <Modal
    :open="!!selected"
    title="核对本人日考勤"
    ok-text="提交核对"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: action !== 'ACKNOWLEDGE' && !note.trim() }"
    @cancel="selected = undefined"
    @ok="submit"
  >
    <p v-if="selected">
      {{ selected.workDate }} · 日版 {{ selected.revision }} · 实勤
      {{ selected.workedMinutes }} 分钟
    </p>
    <Select
      v-model:value="action"
      aria-label="核对操作"
      :options="actions"
      style="width: 100%"
    />
    <p v-if="action === 'CLOCK_CORRECTION'" class="my-2">
      提交后可在「我的申请」查看原补卡审批；审批通过后由考勤经办人核销。
    </p>
    <label for="attendance-feedback-note">核对说明{{ action === 'ACKNOWLEDGE' ? '（选填）' : '' }}</label>
    <Textarea
      id="attendance-feedback-note"
      v-model:value="note"
      :rows="3"
      :maxlength="600"
    />
    <Alert v-if="actionError" type="error" :message="actionError" show-icon />
  </Modal>
</template>
