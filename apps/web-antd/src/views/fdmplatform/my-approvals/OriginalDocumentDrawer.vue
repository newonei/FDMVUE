<script setup lang="ts">
import type { Contract, Directory, DocumentRow } from '#/api/fdmplatform';
import type { DocumentApprovalView } from '#/api/fdmplatform/document-approval';
import type { MyApprovalRow } from '#/api/fdmplatform/my-approvals';

import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { Alert, Button, Spin } from 'ant-design-vue';

import { getContract, getDirectory } from '#/api/fdmplatform';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';

import { errorText } from '../data';
import { resolveDocumentRow } from '../documents/navigation';
import OriginalDocumentPreview from './OriginalDocumentPreview.vue';

const props = defineProps<{ target: MyApprovalRow }>();
const emit = defineEmits<{
  close: [];
  updated: [approval?: DocumentApprovalView];
}>();
const ContractDetail = defineAsyncComponent(() =>
  import('../components/ContractDetail.vue').then((module) => module.default),
);
const RecordDetail = defineAsyncComponent(() =>
  import('../documents/RecordDetail.vue').then((module) => module.default),
);
const FinanceDocument = defineAsyncComponent(() =>
  import('../finance/procurement/components/FinanceDocument.vue').then(
    (module) => module.default,
  ),
);
const PurchaseOrderDetail = defineAsyncComponent(() =>
  import('../purchase/manage/index.vue').then((module) => module.default),
);

const financeType = computed(() => {
  const type = props.target.docType;
  return type === 'PAYMENT' || type === 'REIMBURSEMENT' ? type : undefined;
});
const receipt = computed(() => props.target.docType === 'CUSTOMER_RECEIPT');
const refund = computed(() => props.target.docType === 'CUSTOMER_REFUND');
const invoice = computed(() => props.target.docType === 'SALES_INVOICE');
const recordKind = computed(() => {
  if (receipt.value) return 'receipts';
  if (refund.value) return 'refunds';
  return undefined;
});
const warehouse = computed(() => {
  if (props.target.docType === 'STOCK_IN') return '入库原单';
  if (props.target.docType === 'STOCK_OUT') return '出库原单';
  return undefined;
});
const purchaseRequest = computed(
  () => props.target.docType === 'PURCHASE_REQUEST',
);
const drawerTitle = computed(() => {
  if (purchaseRequest.value) return '采购申请原单';
  if (receipt.value) return '回款原单';
  if (refund.value) return '退款原单';
  if (invoice.value) return '开票原单';
  return warehouse.value ?? '合同订单';
});
const order = computed(() => ({
  contractId: props.target.contractId || 'standalone',
  orderId: props.target.id,
}));

const contract = shallowRef<Contract>();
const directory = shallowRef<Directory>();
const contractRow = shallowRef<DocumentRow>();
const loading = ref(false);
const loadError = ref('');
let sequence = 0;

async function loadContract() {
  const run = ++sequence;
  const { contractId, id } = props.target;
  const kind = recordKind.value;
  const sourceId = kind ? contractId : id;
  loading.value = true;
  loadError.value = '';
  try {
    if (!sourceId) throw new Error('此审批缺少关联合同');
    const value = await getContract(sourceId);
    if (run !== sequence) return;
    if (value.id !== sourceId) throw new Error('来源合同与审批记录不匹配');
    if (kind) contractRow.value = resolveDocumentRow(value, kind, id);
    contract.value = value;
    if (!kind && !directory.value) {
      void getDirectory(0)
        .then((value) => {
          if (run === sequence) directory.value = value;
        })
        .catch(() => {});
    }
  } catch (error) {
    if (run === sequence) loadError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}

function forwardUpdate(approval?: DocumentApprovalView) {
  if (approval?.synchronized) emit('updated', approval);
  else emit('updated');
}

function contractUpdated(value: Contract, approval?: DocumentApprovalView) {
  if (value.id !== props.target.id) return;
  contract.value = value;
  forwardUpdate(approval);
}

watch(
  () => props.target.approvalId,
  () => {
    sequence++;
    contract.value = undefined;
    contractRow.value = undefined;
    loading.value = false;
    loadError.value = '';
    if (recordKind.value || props.target.docType === 'SALES_CONTRACT') {
      void loadContract();
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => sequence++);
</script>

<template>
  <PurchaseOrderDetail
    v-if="target.docType === 'PURCHASE_ORDER'"
    :embedded-order="order"
    @close="emit('close')"
    @updated="forwardUpdate"
  />
  <FinanceDocument
    v-else-if="financeType"
    :record-id="target.id"
    :type="financeType"
    open
    @close="emit('close')"
    @updated="(_, approval) => forwardUpdate(approval)"
  />
  <RecordDetail
    v-else-if="recordKind && contractRow && contract"
    :initial-contract="contract"
    :row="contractRow"
    :kind="recordKind"
    open
    @close="emit('close')"
    @updated="forwardUpdate"
  />
  <ContractDetail
    v-else-if="contract && !recordKind && !loadError"
    :contract="contract"
    :directory="directory"
    :loading="loading"
    :master="[]"
    :pools="[]"
    initial-tab="overview"
    open
    workspace="trade-contracts"
    @close="emit('close')"
    @refresh="loadContract"
    @updated="contractUpdated"
  />
  <FdmResizableDrawer
    v-else
    :title="drawerTitle"
    open
    resize-key="approval-original"
    width="min(820px, 100vw)"
    @close="emit('close')"
  >
    <template #extra>
      <Button @click="emit('close')">返回审批</Button>
    </template>
    <div v-if="loading" role="status"><Spin size="small" /> 正在读取原单</div>
    <OriginalDocumentPreview
      v-else-if="receipt || refund || purchaseRequest || invoice || warehouse"
      :target="target"
      @updated="emit('updated')"
    />
    <Alert
      v-else-if="loadError"
      :description="loadError"
      message="暂时无法打开原单"
      show-icon
      type="warning"
    >
      <template #action>
        <Button size="small" @click="loadContract">重试</Button>
      </template>
    </Alert>
  </FdmResizableDrawer>
</template>
