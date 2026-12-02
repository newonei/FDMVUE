<script setup lang="ts">
import type {
  DeliveryChannel,
  DeliveryEntry,
  DeliveryOutcome,
  DeliveryView,
  Notice,
} from '#/api/fdmhrm/recruitment-intake';

import { onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import { getDelivery, logDelivery } from '#/api/fdmhrm/recruitment-intake';

import InterviewActualTimes from './InterviewActualTimes.vue';
import InviteSnapshot from './InviteSnapshot.vue';
const props = defineProps<{ id: number; manage: boolean }>();
const emit = defineEmits<{ close: [] }>();
const zones = [
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];
const channels = {
  PHONE: '电话',
  EMAIL: '邮件',
  PLATFORM: '招聘平台',
  IN_PERSON: '当面',
};
const outcomes = {
  PLANNED: '待人工提醒',
  DELIVERED: '已交付',
  FAILED: '未送达',
};
const notices = { REMINDER: '面试提醒', INVITATION: '面试邀约' };
function opts(value: Record<string, string>) {
  return Object.entries(value).map(([value, label]) => ({ value, label }));
}
const busy = ref(false);
const channel = ref<DeliveryChannel>('PHONE');
const data = ref<DeliveryView>();
const errorMessage = ref('');
const notice = ref<Notice>('REMINDER');
const outcome = ref<DeliveryOutcome>('PLANNED');
const plan = ref<number>();
const proof = ref('');
const when = ref('');
const zone = ref('Asia/Shanghai');
let anchor = '';
let key = '';
let seq = 0;
async function load() {
  const t = ++seq;
  data.value = undefined;
  errorMessage.value = '';
  try {
    const r = await getDelivery(props.id, zone.value);
    if (t === seq) data.value = r;
  } catch (error) {
    if (t === seq)
      errorMessage.value = error instanceof Error ? error.message : '读取失败';
  }
}
watch(() => [props.id, zone.value], load, { immediate: true });
onBeforeUnmount(() => {
  seq++;
});
function receipt(r: DeliveryEntry) {
  plan.value = r.id;
  notice.value = r.noticeType;
  channel.value = r.channel;
  outcome.value = 'DELIVERED';
  when.value = '';
  proof.value = '';
}
async function save() {
  if (!props.manage || busy.value || !when.value || !proof.value.trim()) return;
  const payload = {
    notice: notice.value,
    channel: channel.value,
    outcome: outcome.value,
    zone: zone.value,
    recordedFor: when.value,
    evidenceRef: proof.value.trim(),
    planId: plan.value,
  };
  const sign = JSON.stringify(payload);
  if (sign !== anchor) {
    anchor = sign;
    key = buildUUID();
  }
  busy.value = true;
  errorMessage.value = '';
  try {
    await logDelivery(props.id, { ...payload, requestKey: key });
    plan.value = undefined;
    proof.value = '';
    when.value = '';
    await load();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '交付登记失败';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer open :width="570" title="面试时区与人工交付" @close="emit('close')">
    <InviteSnapshot :interview-id="id" />
    <InterviewActualTimes :interview-id="id" :manage="manage" />
    <FormItem label="候选人时区">
      <Select
        v-model:value="zone"
        :options="zones.map((value) => ({ value, label: value }))"
      />
    </FormItem>
    <Alert
      v-if="errorMessage"
      type="warning"
      :message="errorMessage"
      show-icon
    />
    <template v-if="data">
      <p>
        第 #{{ id }} 场 · {{ data.zone }} 当地时间 {{ data.localStart }} 至
        {{ data.localEnd }}
      </p>
      <h4>提醒与交付记录</h4>
      <p v-if="!data.entries.length">尚无人工登记。</p>
      <ol>
        <li v-for="r in data.entries" :key="r.id">
          {{ notices[r.noticeType] }} · {{ channels[r.channel] }} ·
          {{ outcomes[r.outcome] }}{{ r.resolved ? '（已有结果）' : '' }}
          <p>
            北京时间 {{ r.recordedFor }} · 沟通时区 {{ r.scheduleZone }} · 凭据
            {{ r.evidenceRef }} · 经办 #{{ r.actorId }}
          </p>
          <Button
            v-if="manage && r.outcome === 'PLANNED' && !r.resolved"
            size="small"
            @click="receipt(r)"
          >
            登记该计划结果
          </Button>
        </li>
      </ol>
      <template v-if="manage">
        <h4>{{ plan ? `办理提醒计划 #${plan}` : '新增人工登记' }}</h4>
        <FormItem label="事项">
          <Select
            v-model:value="notice"
            :disabled="!!plan"
            :options="opts(notices)"
          />
        </FormItem>
        <FormItem label="渠道">
          <Select
            v-model:value="channel"
            :disabled="!!plan"
            :options="opts(channels)"
          />
        </FormItem>
        <FormItem label="记录结果">
          <Select
            v-model:value="outcome"
            :options="
              opts(outcomes).filter((o) => !plan || o.value !== 'PLANNED')
            "
          />
        </FormItem>
        <FormItem label="计划或实际时间（北京时间）">
          <Input v-model:value="when" type="datetime-local" />
        </FormItem>
        <FormItem label="受控凭据编号">
          <Input v-model:value="proof" :maxlength="80" />
        </FormItem>
        <Space>
          <Button
            type="primary"
            :loading="busy"
            :disabled="!when || !proof.trim()"
            @click="save"
          >
            保存人工记录
</Button><Button v-if="plan" @click="plan = undefined"> 退出计划办理 </Button>
        </Space>
      </template>
    </template>
  </Drawer>
</template>
