<script setup lang="ts">
import type { Contract } from '#/api/fdmplatform';
import type {
  ApprovalCustomization,
  DocumentApprovalPreview,
} from '#/api/fdmplatform/document-approval';

import { ref, watch } from 'vue';

import { Alert, Modal } from 'ant-design-vue';

import { previewContractDocumentApproval } from '#/api/fdmplatform/document-approval';

import { errorText } from '../data';
import DocumentApprovalCustomizationControl from './DocumentApprovalCustomizationControl.vue';

const props = defineProps<{ busy?: boolean; contract: Contract }>();
const emit = defineEmits<{
  cancel: [];
  confirm: [customization?: ApprovalCustomization];
}>();
const customization = ref<ApprovalCustomization>();
const preview = ref<DocumentApprovalPreview | null>();
const previewError = ref('');
const approvalOpen = ref(false);
function requestPreview() {
  return previewContractDocumentApproval(props.contract.id, {
    action: 'CONFIRM_CONTRACT',
    expectedVersion: props.contract.version,
    payload: {},
  });
}
watch(
  () => props.contract,
  async (contract, _, onCleanup) => {
    let ready = true;
    onCleanup(() => (ready = false));
    try {
      const result = await requestPreview();
      if (!ready) return;
      if (result || contract.approvalCustomization?.additionalNodes.length) {
        preview.value = result ?? null;
      } else {
        emit('confirm');
      }
    } catch (error) {
      if (ready) previewError.value = errorText(error);
    }
  },
  { immediate: true },
);
function openPreview() {
  return preview.value === undefined
    ? requestPreview()
    : Promise.resolve(preview.value);
}
</script>

<template>
  <Modal
    :open="preview !== undefined || !!previewError"
    title="确认合同生效"
    :ok-text="preview ? '提交合同审批' : '确认生效'"
    :z-index="2000"
    :confirm-loading="busy"
    :closable="!busy && !approvalOpen"
    :keyboard="!busy && !approvalOpen"
    :mask-closable="false"
    @cancel="!busy && !approvalOpen && emit('cancel')"
    @ok="!busy && !approvalOpen && emit('confirm', customization)"
  >
    <Alert
      v-if="previewError"
      :message="previewError"
      type="warning"
      show-icon
      class="activation-preview-error"
    />
    <DocumentApprovalCustomizationControl
      v-model="customization"
      :disabled="busy"
      :existing="contract.approvalCustomization"
      :preview="openPreview"
      @visibility-change="approvalOpen = $event"
    />
  </Modal>
</template>

<style scoped>
.activation-preview-error {
  margin-bottom: 12px;
}
</style>
