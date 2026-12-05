<script setup lang="ts">
import type {
  ApprovalReminderPreview,
  ApprovalReminderResult,
  ApprovalReminderSource,
} from '#/api/fdmdingtalk/approval-reminders';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import { Alert, Button, Modal, Spin, Tag } from 'ant-design-vue';

import {
  previewApprovalReminder,
  sendApprovalReminder,
} from '#/api/fdmdingtalk/approval-reminders';
import { formatApprovalTime } from '#/utils/approval-time';

const props = withDefaults(
  defineProps<{
    approvalId: number | string;
    buttonType?: 'default' | 'link';
    source: ApprovalReminderSource;
  }>(),
  { buttonType: 'link' },
);

const open = ref(false);
const loading = ref(false);
const sending = ref(false);
const preview = ref<ApprovalReminderPreview>();
const result = ref<ApprovalReminderResult>();
const error = ref('');
const retrying = ref(false);
const cooldownUntil = ref<number>();
const nextAllowedAt = computed(() =>
  formatApprovalTime(
    result.value?.nextAllowedAt ?? preview.value?.nextAllowedAt,
  ),
);
let generation = 0;
let requestId: string | undefined;
let cooldownTimer: ReturnType<typeof setTimeout> | undefined;

function setCooldown(until?: number) {
  clearTimeout(cooldownTimer);
  cooldownUntil.value = until && until > Date.now() ? until : undefined;
  if (cooldownUntil.value) {
    cooldownTimer = setTimeout(() => {
      cooldownUntil.value = undefined;
    }, cooldownUntil.value - Date.now());
  }
}

function businessError(error: unknown) {
  const failure = error as {
    code?: number;
    data?: { code?: number; msg?: string };
    msg?: string;
    response?: { data?: { code?: number; msg?: string } };
  };
  const data = failure?.response?.data ?? failure?.data ?? failure;
  return typeof data?.code === 'number'
    ? data.msg || '操作失败，请刷新后重试'
    : '';
}

function close() {
  ++generation;
  open.value = false;
  loading.value = false;
  sending.value = false;
  preview.value = undefined;
  result.value = undefined;
  error.value = '';
  retrying.value = false;
  requestId = undefined;
}

watch(
  () => [props.source, props.approvalId],
  () => {
    close();
    setCooldown();
  },
);
onBeforeUnmount(() => {
  ++generation;
  clearTimeout(cooldownTimer);
});

async function loadPreview() {
  const current = ++generation;
  loading.value = true;
  preview.value = undefined;
  try {
    const data = await previewApprovalReminder({
      id: String(props.approvalId),
      source: props.source,
    });
    if (current === generation) {
      preview.value = data;
      setCooldown(data.canSend ? undefined : data.nextAllowedAt);
    }
  } catch (failure) {
    if (current === generation) {
      error.value = businessError(failure) || '无法读取当前待办，请刷新后重试';
    }
  } finally {
    if (current === generation) loading.value = false;
  }
}

function refresh() {
  error.value = '';
  return loadPreview();
}

function show() {
  open.value = true;
  void refresh();
}

async function send() {
  if (!preview.value?.canSend || loading.value || sending.value || result.value) return;
  const current = generation;
  sending.value = true;
  error.value = '';
  requestId ??= globalThis.crypto?.randomUUID?.() ?? buildUUID();
  try {
    const data = await sendApprovalReminder({
      id: String(props.approvalId),
      requestId,
      revision: preview.value.revision,
      source: props.source,
    });
    if (current === generation) {
      result.value = data;
      if (data.status === 'SENT') setCooldown(data.nextAllowedAt);
    }
  } catch (failure) {
    if (current !== generation) return;
    const explanation = businessError(failure);
    if (explanation) {
      sending.value = false;
      retrying.value = false;
      requestId = undefined;
      error.value = explanation;
      await loadPreview();
    } else {
      retrying.value = true;
      error.value = '发送结果暂未返回。确认重试会沿用本次请求。';
    }
  } finally {
    if (current === generation) sending.value = false;
  }
}

const resultMessage = computed(() => {
  const response = result.value;
  switch (response?.status) {
    case 'SENT': {
      return `已向 ${response.sentCount} 人提交钉钉应用内 DING`;
    }
    case 'PARTIAL': {
      return `已向 ${response.sentCount} 人提交，部分人员发送失败`;
    }
    case 'FAILED': {
      return '钉钉 DING 发送失败';
    }
    case 'UNKNOWN': {
      return '钉钉发送结果暂未确认';
    }
    default: {
      return '';
    }
  }
});
</script>

<template>
  <Button
    size="small"
    :type="buttonType"
    :title="
      cooldownUntil
        ? `下次可催办 ${formatApprovalTime(cooldownUntil)}`
        : undefined
    "
    @click.stop="show"
  >
    {{ cooldownUntil ? '已催办' : '催办' }}
  </Button>
  <Modal
    v-if="open"
    :open="open"
    :closable="!sending"
    :keyboard="!sending"
    :mask-closable="false"
    title="钉钉 DING 催办"
    :width="460"
    @cancel="close"
  >
    <div class="flex flex-col gap-3" aria-live="polite">
      <Alert v-if="error" :message="error" show-icon type="warning" />
      <Spin v-if="loading" tip="正在查询当前待办…" class="py-5" />
      <template v-if="result">
        <Alert
          :message="resultMessage"
          show-icon
          :type="result.status === 'SENT' ? 'success' : 'warning'"
        />
        <ul v-if="result.failed.length" class="m-0 list-disc pl-5">
          <li v-for="(person, index) in result.failed" :key="index">
            {{ person.name }} · {{ person.reason }}
          </li>
        </ul>
      </template>
      <template v-else-if="preview">
        <Alert
          v-if="preview.reason"
          :message="preview.reason"
          show-icon
          :type="preview.canSend ? 'info' : 'warning'"
        />
        <div v-if="preview.recipients.length">
          <p class="mb-2">当前待办人员</p>
          <ul class="m-0 list-none p-0">
            <li
              v-for="(person, index) in preview.recipients"
              :key="index"
              class="flex flex-wrap items-center gap-2 py-1"
            >
              <span>{{ person.name }}</span>
              <Tag v-if="!person.available" color="orange">
                {{ person.reason || '暂不可发送' }}
              </Tag>
            </li>
          </ul>
        </div>
      </template>
      <p v-if="nextAllowedAt" class="mb-0 text-muted-foreground">
        下次可催办时间 {{ nextAllowedAt }}（北京时间）
      </p>
    </div>
    <template #footer>
      <Button :disabled="sending" @click="close">
        {{ result ? '关闭' : '取消' }}
      </Button>
      <Button v-if="!preview && !loading" @click="refresh">刷新</Button>
      <Button
        v-if="preview?.canSend && !result"
        :loading="sending"
        type="primary"
        @click="send"
      >
        {{ retrying ? '确认重试' : '确认发送' }}
      </Button>
    </template>
  </Modal>
</template>
