<script setup lang="ts">
import type {
  TransferHistory,
  TransferImpact,
  TransferRevision,
} from '#/api/fdmhrm/transfer-correction';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';
import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  FormItem,
  Input,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  applyTransferDate,
  getTransferHistory,
  previewTransferDate,
  proposeTransferDate,
  reviewTransferDate,
  withdrawTransferDate,
} from '#/api/fdmhrm/transfer-correction';
const props = defineProps<{ caseId: number }>();
const emit = defineEmits<{ applied: [] }>();
const user = useUserStore();
const { hasAccessByCodes } = useAccess();
const read = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:query']));
const manage = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:manage']));
const attendance = computed(() =>
  hasAccessByCodes(['fdmhrm:attendance:manage']),
);
const payroll = computed(
  () =>
    hasAccessByCodes(['fdmhrm:attendance:payroll']) &&
    hasAccessByCodes(['fdmplatform:payroll:query']),
);
const actor = computed(() =>
  Number(user.userInfo?.id ?? user.userInfo?.userId),
);
const day = ref('');
const history = ref<TransferHistory>();
const impact = ref<TransferImpact>();
const note = ref('');
const reason = ref('');
const source = ref('');
const pending = computed(() =>
  history.value?.records.find((r) => r.status === 'PENDING'),
);
const labels = {
  PENDING: '待复核及应用',
  APPLIED: '已应用',
  REJECTED: '已退回',
  WITHDRAWN: '已撤回',
};
const busy = ref(false);
const loadError = ref('');
let requestKey = '';
let version = 0;
function reset() {
  ++version;
  busy.value = false;
  history.value = undefined;
  impact.value = undefined;
  loadError.value = '';
  day.value = '';
  source.value = '';
  reason.value = '';
  note.value = '';
  requestKey = '';
}
watch([() => props.caseId, read, manage, attendance, payroll, actor], reset, {
  flush: 'sync',
});
watch(
  [day, source, reason],
  () => {
    impact.value = undefined;
    requestKey = '';
  },
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function work(action: (current: () => boolean) => Promise<void>) {
  if (!read.value || busy.value) return;
  const serial = ++version;
  const current = () => serial === version;
  busy.value = true;
  loadError.value = '';
  try {
    await action(current);
  } catch (error) {
    if (current())
      loadError.value =
        error instanceof Error ? error.message : '更正办理失败，请刷新核对。';
  } finally {
    if (current()) busy.value = false;
  }
}
async function load() {
  await work(async (current) => {
    const data = await getTransferHistory(props.caseId);
    if (current()) history.value = data;
  });
}
async function preview() {
  if (
    !manage.value ||
    !day.value ||
    !source.value.trim() ||
    !reason.value.trim() ||
    pending.value
  )
    return;
  const target = day.value;
  await work(async (current) => {
    const data = await previewTransferDate(props.caseId, target);
    if (current() && day.value === target && data.newDate === target) {
      impact.value = data;
      requestKey =
        globalThis.crypto?.randomUUID?.() ??
        `transfer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  });
}
async function write(operation: () => Promise<unknown>, applied = false) {
  await work(async (current) => {
    await operation();
    if (!current()) return;
    const refreshed = await getTransferHistory(props.caseId);
    if (!current()) return;
    history.value = refreshed;
    note.value = '';
    impact.value = undefined;
    day.value = '';
    reason.value = '';
    source.value = '';
    requestKey = '';
    if (applied) emit('applied');
  });
}
function propose() {
  if (!manage.value || pending.value || !impact.value || !requestKey) return;
  const data = {
    caseId: props.caseId,
    newDate: day.value,
    sourceRef: source.value.trim(),
    reason: reason.value.trim(),
    impactHash: impact.value.impactHash,
    requestKey,
  };
  void write(() => proposeTransferDate(data));
}
function canReview(r: TransferRevision, domain: 'ATTENDANCE' | 'PAYROLL') {
  if (!actor.value || actor.value === r.authorId) return false;
  return domain === 'ATTENDANCE'
    ? attendance.value &&
        !r.attendanceReviewer &&
        r.payrollReviewer !== actor.value
    : payroll.value &&
        !r.payrollReviewer &&
        r.attendanceReviewer !== actor.value;
}
function review(domain: 'ATTENDANCE' | 'PAYROLL', approve: boolean) {
  const r = pending.value;
  if (!r || !note.value.trim() || !canReview(r, domain)) return;
  const data = {
    caseId: props.caseId,
    id: r.id,
    domain,
    approve,
    note: note.value.trim(),
  };
  void write(() => reviewTransferDate(data));
}
function close(apply: boolean) {
  const r = pending.value;
  if (
    !manage.value ||
    !r ||
    !note.value.trim() ||
    (apply && (!r.attendanceReviewer || !r.payrollReviewer))
  )
    return;
  const data = { caseId: props.caseId, id: r.id, note: note.value.trim() };
  void write(
    () => (apply ? applyTransferDate(data) : withdrawTransferDate(data)),
    apply,
  );
}
function counts(i: TransferImpact) {
  return `考勤日记录 ${i.attendanceDays} 条，锁月快照 ${
    i.lockedSnapshots
  } 条，已确认工资试算 ${i.confirmedTrials} 条`;
}
</script>
<template>
  <section v-if="read" class="my-4">
    <Button :loading="busy" @click="load">查看调岗日期与更正记录</Button>
    <Alert
      v-if="loadError"
      :message="loadError"
      type="error"
      class="my-2"
      show-icon
    />
    <template v-if="history">
      <p class="my-2">当前核定的调岗生效日 {{ history.currentDate }}</p>
      <template v-if="manage && !pending">
        <Space wrap>
          <FormItem label="更正后的生效日">
            <Input v-model:value="day" type="date" :disabled="busy" />
          </FormItem>
          <FormItem label="批准依据档号">
            <Input v-model:value="source" :maxlength="128" :disabled="busy" />
          </FormItem>
          <FormItem label="更正原因">
            <Input v-model:value="reason" :maxlength="400" :disabled="busy" />
          </FormItem>
          <Button
            :disabled="!day || !source.trim() || !reason.trim() || busy"
            @click="preview"
          >
            预览受影响账期
          </Button>
        </Space>
        <div v-if="impact" class="mb-3">
          <p>
            {{ impact.oldDate }} 调整至 {{ impact.newDate }}，影响
            {{ impact.fromDate }} 至 {{ impact.toDate }}。涉及月份
            {{ impact.months.join('、') }}。
          </p>
          <p>
            {{
              counts(impact)
            }}。已锁账的原始版本保留，差额由经办人按原账期复核流程办理。
          </p>
          <Button :disabled="busy" @click="propose">提交日期更正申请</Button>
        </div>
      </template>
      <div v-for="r in history.records" :key="r.id" class="mb-3 border-t pt-2">
        <strong>#{{ r.id }} · {{ labels[r.status] }} · {{ r.oldDate }} →
          {{ r.newDate }}</strong>
        <p>
          依据 {{ r.sourceRef }} · {{ r.reason }}。影响
          {{ r.impact.fromDate }} 至 {{ r.impact.toDate }}，{{
            counts(r.impact)
          }}。
        </p>
        <p>
          考勤复核 {{ r.attendanceNote || '待核' }} · 薪酬复核
          {{ r.payrollNote || '待核'
          }}<span v-if="r.closeNote"> · 结论 {{ r.closeNote }}</span>
        </p>
      </div>
      <div
        v-if="
          pending &&
          (manage ||
            canReview(pending, 'ATTENDANCE') ||
            canReview(pending, 'PAYROLL'))
        "
      >
        <FormItem label="办理意见">
          <Textarea v-model:value="note" :disabled="busy" :maxlength="400" />
        </FormItem>
        <Space wrap>
          <template v-if="canReview(pending, 'ATTENDANCE')">
            <Button
              :disabled="busy || !note.trim()"
              @click="review('ATTENDANCE', true)"
            >
              考勤核验通过
            </Button>
            <Button
              :disabled="busy || !note.trim()"
              @click="review('ATTENDANCE', false)"
            >
              考勤退回
            </Button>
          </template>
          <template v-if="canReview(pending, 'PAYROLL')">
            <Button
              :disabled="busy || !note.trim()"
              @click="review('PAYROLL', true)"
            >
              薪酬核验通过
            </Button>
            <Button
              :disabled="busy || !note.trim()"
              @click="review('PAYROLL', false)"
            >
              薪酬退回
            </Button>
          </template>
          <Button
            v-if="
              manage && pending.attendanceReviewer && pending.payrollReviewer
            "
            type="primary"
            :disabled="busy || !note.trim()"
            @click="close(true)"
          >
            应用已复核的日期
          </Button>
          <Button
            v-if="manage"
            :disabled="busy || !note.trim()"
            @click="close(false)"
          >
            撤回本次更正
          </Button>
        </Space>
      </div>
    </template>
  </section>
</template>
