<script setup lang="ts">
import type { InterviewTimeView } from '#/api/fdmhrm/interview-actual-times';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import { Alert, Button, FormItem, Input, Space } from 'ant-design-vue';

import {
  getInterviewTimes,
  saveInterviewTimes,
} from '#/api/fdmhrm/interview-actual-times';

const props = defineProps<{ interviewId: number; manage: boolean }>();
const expanded = ref(false);
const data = ref<InterviewTimeView>();
const errorMessage = ref('');
const saving = ref(false);
const loading = ref(false);
const arrival = ref('');
const start = ref('');
const end = ref('');
const proof = ref('');
const reason = ref('');
let anchor = '';
let key = '';
let sequence = 0;
const latest = computed(() => data.value?.versions[0]);
function clear() {
  data.value = undefined;
  arrival.value = '';
  start.value = '';
  end.value = '';
  proof.value = '';
  reason.value = '';
  anchor = '';
  key = '';
  errorMessage.value = '';
  saving.value = false;
  loading.value = false;
}
function readable(value?: null | string) {
  return value ? value.replace('T', ' ') : '未登记';
}
function inputTime(value?: null | string) {
  return value?.replace(' ', 'T') ?? '';
}
async function load() {
  const seq = ++sequence;
  clear();
  if (!expanded.value) return;
  loading.value = true;
  try {
    const result = await getInterviewTimes(props.interviewId);
    if (seq !== sequence) return;
    data.value = result;
    const current = result.versions[0];
    arrival.value = inputTime(current?.checkedInAt);
    start.value = inputTime(current?.startedAt);
    end.value = inputTime(current?.endedAt);
    proof.value = current?.evidenceRef ?? '';
  } catch (error) {
    if (seq === sequence)
      errorMessage.value =
        error instanceof Error ? error.message : '读取现场时间失败';
  } finally {
    if (seq === sequence) loading.value = false;
  }
}
watch(() => [props.interviewId, props.manage, expanded.value], load, {
  flush: 'sync',
});
onBeforeUnmount(() => {
  sequence++;
});
function timestamp(value: string) {
  return Date.parse(`${value}+08:00`);
}
const invalid = computed(() => {
  const a = arrival.value;
  const s = start.value;
  const e = end.value;
  if (!latest.value && !a) return '首次登记请填写实际签到时间';
  if (
    [a, s, e]
      .filter(Boolean)
      .some((v) => !Number.isFinite(timestamp(v)) || timestamp(v) > Date.now())
  )
    return '请填写已经发生的北京时间';
  if (s && (!a || timestamp(s) < timestamp(a)))
    return '实际开始需要签到时间且不能早于签到';
  if (e && (!s || timestamp(e) <= timestamp(s)))
    return '实际结束须晚于实际开始';
  const prior = latest.value;
  if (prior) {
    const clocksChanged = [
      [prior.checkedInAt, a],
      [prior.startedAt, s],
      [prior.endedAt, e],
    ].some(
      ([before, after]) =>
        before && (!after || timestamp(inputTime(before)) !== timestamp(after)),
    );
    const proofChanged =
      prior.evidenceRef && prior.evidenceRef !== proof.value.trim();
    if ((clocksChanged || proofChanged) && !reason.value.trim())
      return '更正或撤回已登记的时间、凭据时请填写说明';
  }
  return '';
});
async function save() {
  if (!data.value?.canEdit || invalid.value || saving.value) return;
  const seq = sequence;
  const body = {
    expectedVersion: latest.value?.version ?? 0,
    checkedInAt: arrival.value || null,
    startedAt: start.value || null,
    endedAt: end.value || null,
    evidenceRef: proof.value.trim(),
    reason: reason.value.trim(),
  };
  const sign = JSON.stringify([props.interviewId, body]);
  if (sign !== anchor) {
    anchor = sign;
    key = buildUUID();
  }
  saving.value = true;
  errorMessage.value = '';
  try {
    await saveInterviewTimes(props.interviewId, { ...body, requestKey: key });
    if (seq === sequence) await load();
  } catch (error) {
    if (seq === sequence)
      errorMessage.value =
        error instanceof Error ? error.message : '现场时间保存失败';
  } finally {
    if (seq === sequence) saving.value = false;
  }
}
</script>
<template>
  <section class="mb-4">
    <Button @click="expanded = !expanded">
      {{ expanded ? '收起现场时间' : '查看签到与实际面试时间' }}
    </Button>
    <template v-if="expanded">
      <p class="mt-2">
        以下均为北京时间。可以先登记签到，再补齐开始和结束时间。
      </p>
      <Button size="small" :loading="loading" :disabled="saving" @click="load">
        重新读取现场记录
      </Button>
      <Alert
        v-if="errorMessage"
        type="warning"
        :message="errorMessage"
        show-icon
      />
      <template v-if="data">
        <p v-if="!latest" class="mt-2">尚无现场时间记录。</p>
        <ol v-else class="my-3">
          <li v-for="r in data.versions" :key="r.version">
            <strong>第 {{ r.version }} 版{{
                r.version === latest.version ? '（当前）' : ''
              }}</strong>
            <p>
              签到 {{ readable(r.checkedInAt) }} · 开始
              {{ readable(r.startedAt) }} · 结束 {{ readable(r.endedAt) }}
            </p>
            <p>
              登记于 {{ readable(r.recordedAt) }} · 经办 #{{ r.actorId
              }}<span v-if="r.evidenceRef"> · 凭据 {{ r.evidenceRef }}</span><span v-if="r.reason"> · {{ r.reason }}</span>
            </p>
          </li>
        </ol>
        <p v-if="!data.canEdit">仅已到场、面试通过或未通过的场次可办理。</p>
        <template v-else>
          <FormItem label="实际签到">
            <Input v-model:value="arrival" type="datetime-local" step="1" />
          </FormItem>
          <FormItem label="实际开始">
            <Input v-model:value="start" type="datetime-local" step="1" />
          </FormItem>
          <FormItem label="实际结束">
            <Input v-model:value="end" type="datetime-local" step="1" />
          </FormItem>
          <FormItem label="凭据参考（选填）">
            <Input v-model:value="proof" :maxlength="80" />
          </FormItem>
          <FormItem label="备注或更正说明">
            <Input v-model:value="reason" :maxlength="500" />
          </FormItem>
          <Space>
            <Button
              type="primary"
              :disabled="!!invalid || saving"
              :loading="saving"
              @click="save"
            >
              {{ latest ? '保存更正或补录' : '登记现场时间' }}
</Button><span v-if="invalid">{{ invalid }}</span>
          </Space>
        </template>
      </template>
    </template>
  </section>
</template>
