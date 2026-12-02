<script setup lang="ts">
import type {
  ContactChannel,
  ContactFile,
  FollowUp,
} from '#/api/fdmhrm/recruitment-follow-up';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Divider,
  FormItem,
  Input,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  appendFollowUp,
  contactChannels,
  readFollowUps,
  setContactWindow,
} from '#/api/fdmhrm/recruitment-follow-up';

const props = defineProps<{ candidateId: number; manage: boolean }>();
const pageSize = 10;
const page = ref(1);
const record = ref<ContactFile>();
const available = ref('');
const occurred = ref('');
const channel = ref<ContactChannel>();
const outcome = ref('');
const busy = ref(false);
const loading = ref(false);
const errorMessage = ref('');
const requestKey = ref('');
const historyOpen = ref(false);
const options = Object.entries(contactChannels).map(([value, label]) => ({
  value,
  label,
}));
let sequence = 0;
let writeSequence = 0;
let draftConsent = '';
const validEntry = computed(() => {
  const at = Date.parse(`${occurred.value}+08:00`);
  return (
    !!record.value &&
    !!channel.value &&
    !!outcome.value.trim() &&
    Number.isFinite(at) &&
    at <= Date.now() &&
    occurred.value.slice(0, 10) >= record.value.fromDate
  );
});
function clearEntry() {
  occurred.value = '';
  channel.value = undefined;
  outcome.value = '';
  requestKey.value = buildUUID();
}
function actor(entry: FollowUp) {
  return entry.actorName
    ? `${entry.actorName} (#${entry.actorId})`
    : `账号 #${entry.actorId}`;
}
function time(value: string) {
  return value.replace('T', ' ').replace(/\.0+$/, '');
}
async function load(next = 1) {
  const ticket = ++sequence;
  loading.value = true;
  record.value = undefined;
  errorMessage.value = '';
  try {
    const result = await readFollowUps(props.candidateId, next, pageSize);
    if (ticket !== sequence) return;
    if (draftConsent !== result.consentKey) clearEntry();
    draftConsent = result.consentKey;
    record.value = result;
    available.value = result.availableWindow;
    page.value = next;
  } catch (error) {
    if (ticket === sequence) {
      available.value = '';
      errorMessage.value =
        error instanceof Error ? error.message : '跟进记录读取失败';
    }
  } finally {
    if (ticket === sequence) loading.value = false;
  }
}
watch(
  () => [props.candidateId, props.manage],
  () => {
    ++writeSequence;
    busy.value = false;
    draftConsent = '';
    historyOpen.value = false;
    clearEntry();
    void load();
  },
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  ++sequence;
  ++writeSequence;
});

async function save(entry: boolean) {
  const current = record.value;
  if (!props.manage || busy.value || !current || (entry && !validEntry.value))
    return;
  const ticket = sequence;
  const writeTicket = ++writeSequence;
  const windowDraft = available.value;
  busy.value = true;
  errorMessage.value = '';
  try {
    if (entry) {
      await appendFollowUp(props.candidateId, {
        consentKey: current.consentKey,
        requestKey: requestKey.value,
        occurredAt:
          occurred.value.length === 16
            ? `${occurred.value}:00`
            : occurred.value,
        channel: channel.value!,
        outcome: outcome.value.trim(),
      });
      if (ticket !== sequence) return;
      clearEntry();
    } else {
      await setContactWindow(
        props.candidateId,
        current.consentKey,
        current.windowRevision,
        available.value.trim(),
      );
      if (ticket !== sequence) return;
    }
    await load(entry ? 1 : page.value);
  } catch (error) {
    if (ticket !== sequence) return;
    const reason = error instanceof Error ? error.message : '保存失败，请重试';
    await load(page.value);
    if (record.value?.consentKey === current.consentKey) {
      if (!entry && current.windowRevision === record.value.windowRevision)
        available.value = windowDraft;
      errorMessage.value = reason;
    }
  } finally {
    if (writeTicket === writeSequence) busy.value = false;
  }
}
</script>

<template>
  <Divider orientation="left">联系时段与沟通历史</Divider>
  <Alert v-if="errorMessage" :message="errorMessage" type="error" show-icon />
  <p v-if="loading">正在读取本轮授权内的跟进记录…</p>
  <Button v-if="!record && !loading" @click="load(1)">重新读取跟进记录</Button>
  <template v-if="record">
    <FormItem v-if="manage" label="候选人方便联系的时段（选填）">
      <Input
        v-model:value="available"
        :disabled="busy"
        :maxlength="240"
        placeholder="例如：北京时间工作日 18:00 后"
      />
      <Button
        size="small"
        :disabled="busy || available.trim() === record.availableWindow"
        @click="save(false)"
      >
        保存联系时段
      </Button>
    </FormItem>
    <p v-else>候选人方便联系的时段：{{ record.availableWindow || '未登记' }}</p>
    <p v-if="record.latest">
      最近一次实际沟通：{{ time(record.latest.occurredAt) }}（北京时间），{{
        contactChannels[record.latest.channel]
      }}， {{ actor(record.latest) }}。{{ record.latest.outcome }}
    </p>
    <p v-else>本轮储备授权内尚无实际沟通记录。</p>
    <Button
      v-if="record.total"
      size="small"
      @click="historyOpen = !historyOpen"
    >
      {{ historyOpen ? '收起' : '查看' }}逐次沟通（{{ record.total }} 条）
    </Button>
    <div v-if="record.total && historyOpen">
      <ol>
        <li v-for="row in record.items" :key="row.id" class="my-2">
          {{ time(row.occurredAt) }}（北京时间） ·
          {{ contactChannels[row.channel] }} · {{ actor(row) }}
          <p>{{ row.outcome }}</p>
          <small>登记于 {{ time(row.recordedAt) }}</small>
        </li>
      </ol>
      <Space v-if="record.total > pageSize">
        <Button
          size="small"
          :disabled="page <= 1 || busy"
          @click="load(page - 1)"
        >
          上一页
        </Button>
        <span>第 {{ page }} 页</span>
        <Button
          size="small"
          :disabled="page * pageSize >= record.total || busy"
          @click="load(page + 1)"
        >
          下一页
        </Button>
      </Space>
    </div>
    <template v-if="manage">
      <p class="my-2">
        可补登 {{ record.fromDate }} 起已发生的沟通，时间按北京时间填写。
      </p>
      <FormItem label="实际沟通时间（北京时间）">
        <Input
          v-model:value="occurred"
          type="datetime-local"
          :min="`${record.fromDate}T00:00`"
          :disabled="busy"
        />
      </FormItem>
      <FormItem label="沟通渠道">
        <Select
          v-model:value="channel"
          :options="options"
          :disabled="busy"
          placeholder="选择本次实际渠道"
        />
      </FormItem>
      <FormItem label="本次沟通结果">
        <Textarea v-model:value="outcome" :maxlength="500" :disabled="busy" />
      </FormItem>
      <Button
        :disabled="!validEntry || busy"
        :loading="busy"
        @click="save(true)"
      >
        追加本次沟通
      </Button>
    </template>
  </template>
</template>
