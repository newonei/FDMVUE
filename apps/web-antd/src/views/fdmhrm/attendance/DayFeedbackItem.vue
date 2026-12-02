<script setup lang="ts">
import type { DayFeedback, DayReply } from '#/api/fdmhrm/attendance-feedback';

import { ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { attendanceFeedbackReplies } from '#/api/fdmhrm/attendance-feedback';
const props = defineProps<{ feedback: DayFeedback; periodId?: number }>();
const names: Record<string, string> = {
  ACKNOWLEDGE: '已签认',
  DISPUTE: '考勤异议',
  CLOCK_CORRECTION: '申请补卡',
  RECORDED: '已记录',
  PENDING: '待办理',
  ANSWERED: '已答复',
  APPROVED: '已批准',
  DECLINED: '已退回',
  WITHDRAWN: '已撤回',
};
const busy = ref(false);
const errorMessage = ref('');
const replies = ref<DayReply[]>();
let sequence = 0;
watch(
  () => [props.feedback.id, props.feedback.answeredAt],
  () => {
    sequence++;
    replies.value = undefined;
    busy.value = false;
    errorMessage.value = '';
  },
);
async function history() {
  const ticket = ++sequence;
  errorMessage.value = '';
  busy.value = true;
  try {
    const data = await attendanceFeedbackReplies(
      props.feedback.id,
      props.periodId,
    );
    if (ticket === sequence) replies.value = data;
  } catch (error) {
    if (ticket === sequence)
      errorMessage.value =
        error instanceof Error ? error.message : '答复历史加载失败';
  } finally {
    if (ticket === sequence) busy.value = false;
  }
}
</script>
<template>
  <div class="space-y-1">
    <strong>{{ feedback.basis.workDate }} · {{ names[feedback.category] }} ·
      {{ names[feedback.status] }}</strong>
    <p v-if="periodId">
      {{ feedback.employeeName }} · {{ feedback.basis.department }} /
      {{ feedback.basis.post }}
    </p>
    <p>
      员工核对日版 {{ feedback.basis.revision }} · 当前日版
      {{ feedback.currentRevision
      }}<span v-if="feedback.dayRetired"> · 此日记录已移除</span>
    </p>
    <p>
      当时排班 {{ feedback.basis.scheduledMinutes }} 分钟，实勤
      {{ feedback.basis.workedMinutes }} 分钟，排班未覆盖
      {{ feedback.basis.missingMinutes }} 分钟。
    </p>
    <details v-if="feedback.current">
      <summary>核对原日版与当前日版</summary>
      <div
        v-for="entry in [
          { name: '员工提交时', data: feedback.basis },
          { name: '当前记录', data: feedback.current },
        ]"
        :key="entry.name"
        class="mt-2"
      >
        <b>{{ entry.name }} ·
          {{ entry.data.periodStatus === 'LOCKED' ? '已锁月' : '开放账期' }} ·
          锁月版本 {{ entry.data.lockVersion }}</b>
        <p>
          班次 {{ entry.data.shiftStart ?? '未登记' }} 至
          {{ entry.data.shiftEnd ?? '未登记' }}
        </p>
        <p v-if="entry.data.breakStart || entry.data.breakEnd">
          休息 {{ entry.data.breakStart }} 至 {{ entry.data.breakEnd }}
        </p>
        <p>
          打卡 {{ entry.data.clockIn ?? '未登记' }} 至
          {{ entry.data.clockOut ?? '未登记' }}
        </p>
        <p>
          计划 {{ entry.data.scheduledMinutes }}、实勤
          {{ entry.data.workedMinutes }}、请假
          {{ entry.data.leaveMinutes }}、加班
          {{ entry.data.overtimeMinutes }}、排班未覆盖
          {{ entry.data.missingMinutes }} 分钟
        </p>
      </div>
    </details>
    <p v-if="feedback.note" class="whitespace-pre-wrap break-words">
      员工说明&emsp;{{ feedback.note }}
    </p>
    <p v-if="feedback.requestId">
      补卡申请 #{{ feedback.requestId }} ·
      {{ names[feedback.requestStatus ?? ''] ?? '状态待核' }}
    </p>
    <p v-if="feedback.answer" class="whitespace-pre-wrap break-words">
      日版 {{ feedback.answeredDayRevision }} 经办答复&emsp;{{
        feedback.answer
      }}
    </p>
    <Button
      v-if="feedback.answeredAt && !replies"
      type="link"
      :loading="busy"
      @click="history"
    >
      查看历次答复
    </Button>
    <ul v-if="replies">
      <li v-for="r in replies" :key="r.revision">
        {{ r.answeredAt }} · 日版 {{ r.revision }} · {{ r.answer }}
      </li>
    </ul>
    <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
  </div>
</template>
