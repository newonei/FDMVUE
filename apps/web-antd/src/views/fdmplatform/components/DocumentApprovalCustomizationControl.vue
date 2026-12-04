<script setup lang="ts">
import type {
  ApprovalCustomization,
  DocumentApprovalPreview,
} from '#/api/fdmplatform/document-approval';

import { computed, onBeforeUnmount, ref } from 'vue';

import { useUserStore } from '@vben/stores';

import { Button, Space } from 'ant-design-vue';
import { getActivePinia } from 'pinia';

import { errorText } from '../data';
import DocumentApprovalEditor from './DocumentApprovalEditor.vue';

const props = defineProps<{
  disabled?: boolean;
  existing?: ApprovalCustomization;
  modelValue?: ApprovalCustomization;
  preview: () => Promise<DocumentApprovalPreview | null> | undefined;
}>();
const emit = defineEmits<{
  'update:modelValue': [value: ApprovalCustomization | undefined];
  visibilityChange: [open: boolean];
}>();

const pinia = getActivePinia();
const user = pinia ? useUserStore(pinia) : undefined;
const initiatorId = computed(
  () => Number(user?.userInfo?.id ?? user?.userInfo?.userId) || undefined,
);
const customization = computed(() => props.modelValue ?? props.existing);
const open = ref(false);
const loading = ref(false);
const previewResult = ref<DocumentApprovalPreview | null>();
const previewError = ref('');
let sequence = 0;
onBeforeUnmount(() => sequence++);

async function edit() {
  if (props.disabled || open.value) return;
  const request = props.preview();
  if (!request) return;
  const current = ++sequence;
  open.value = true;
  loading.value = true;
  previewResult.value = undefined;
  previewError.value = '';
  emit('visibilityChange', true);
  try {
    const result = await request;
    if (current === sequence) previewResult.value = result ?? null;
  } catch (error) {
    if (current === sequence) previewError.value = errorText(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}
function close() {
  sequence++;
  open.value = false;
  emit('visibilityChange', false);
}
function save(value: ApprovalCustomization | undefined) {
  emit('update:modelValue', value);
  close();
}
</script>

<template>
  <Space wrap>
    <Button :disabled="disabled" @click="edit">编辑审批流程</Button>
    <span v-if="customization?.additionalNodes.length" class="approval-count">
      本单新增 {{ customization.additionalNodes.length }} 个节点
    </span>
  </Space>
  <DocumentApprovalEditor
    v-if="open"
    :open="open"
    :customization="customization"
    :initiator-id="previewResult?.initiatorId ?? initiatorId"
    :loading="loading"
    :preview="previewResult"
    :preview-error="previewError"
    @close="close"
    @save="save"
  />
</template>

<style scoped>
.approval-count {
  color: hsl(var(--muted-foreground));
}
</style>
