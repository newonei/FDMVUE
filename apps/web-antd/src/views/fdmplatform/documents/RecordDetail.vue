<script setup lang="ts">
import type { LineColumn } from '../components/line-table-model';
import type { DocumentKind } from './model';
import type {
  RelatedCreation,
  RelatedDocumentSource,
} from './related-creation';

import type {
  AttachmentView,
  BusinessRecord,
  Contract,
  Directory,
  DocumentRow,
} from '#/api/fdmplatform';
import type { MigrationInfo } from '#/api/fdmplatform/business-documents';
import type { ContractFileListing } from '#/api/fdmplatform/contract-files';
import type {
  DocumentApprovalTarget,
  DocumentApprovalView,
} from '#/api/fdmplatform/document-approval';
import type { CreatedProcurementOrders } from '#/api/fdmplatform/procurement';

import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  provide,
  ref,
  watch,
} from 'vue';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  message,
  Space,
  Spin,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getAttachments, getContract, getDirectory } from '#/api/fdmplatform';
import { getContractFiles } from '#/api/fdmplatform/contract-files';
import { createdOrdersText } from '#/api/fdmplatform/procurement';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';
import AiCheckPanel from '#/views/fdmaicheck/components/AiCheckPanel.vue';

import AttachmentPanel from '../components/AttachmentPanel.vue';
import ContractFilesPanel from '../components/ContractFilesPanel.vue';
import DocumentApprovalPanel from '../components/DocumentApprovalPanel.vue';
import LineTable from '../components/LineTable.vue';
import {
  errorText,
  invoiceStatusLabel,
  label,
  money,
  receiptStatusLabel,
  rows,
} from '../data';
import { formatTemporalField } from '../date-display';
import { personLabel } from '../directory';
import { contractLabel, documentLabel } from '../document-label';
import { receiptFxDisplay } from '../finance/exchange-rates/model';
import DocumentPrintButton from '../printing/DocumentPrintButton.vue';
import ProcurementStatusBadge from '../purchase/components/ProcurementStatusBadge.vue';
import {
  isHistoricalRequest,
  requestApprovalLabel,
  requestCanExecute,
  requestHistoricalLabel,
  requestInApproval,
} from '../purchase/request-approval';
import {
  hasTransferableRequestItems,
  transferStatusLabel,
} from '../purchase/request-transfer';
import { salesChannelOf } from '../sales-channel';
import { contractRecordAiCheckTypes } from './ai-check-types';
import { documentAttachmentTarget } from './attachment-target';
import DocumentAction from './DocumentAction.vue';
import { migrationCell } from './migration-display';
import MigrationSource from './MigrationSource.vue';
import {
  actionTitle,
  allocationKind,
  canCancelReceipt,
  currentDocument,
  documentActionUnavailableReason,
  documentDefinitions,
  invoiceBuyerText,
  invoiceIssuer,
  pendingRequestItems,
} from './model';
import {
  contractTarget,
  entityTarget,
  lineTarget,
  relatedDocumentLinks,
} from './navigation';
import ReceiptSections from './ReceiptSections.vue';
import ReceiptSummary from './ReceiptSummary.vue';
import { relatedCreations } from './related-creation';
import RelatedLink from './RelatedLink.vue';

import '../purchase/components/procurement.css';

const props = defineProps<{
  embedded?: boolean;
  initialContract?: Contract;
  kind: DocumentKind;
  open: boolean;
  readOnly?: boolean;
  row?: DocumentRow;
}>();
const emit = defineEmits<{
  close: [];
  navigate: [kind: DocumentKind];
  updated: [approval?: DocumentApprovalView];
}>();
/** 采购单执行抽屉（采购订单页同一个组件），异步加载避免与采购订单页循环引用 */
const PurchaseOrderExecution = defineAsyncComponent(
  () => import('../purchase/manage/index.vue'),
);
/** 采购申请「转成采购单 / 转成供应商报价」（金智同款）：复用采购工作台的开单、录报价表单 */
const PurchaseOrderEditor = defineAsyncComponent(
  () => import('../purchase/manage/components/PurchaseOrderEditor.vue'),
);
const RequestQuoteDialog = defineAsyncComponent(
  () => import('../purchase/tasks/RequestQuoteDialog.vue'),
);
const contract = ref<Contract>();
const record = ref<BusinessRecord>();
const migration = computed(
  () => record.value?.migration as MigrationInfo | undefined,
);
const loading = ref(false);
const pageError = ref('');
const directory = ref<Directory>();
provide('fdmPlatformDirectory', directory);
const attachments = ref<AttachmentView>();
const attachmentError = ref('');
const filesOpen = ref(false);
const allContractFiles = ref(false);
const contractFiles = ref<ContractFileListing>();
const contractFilesLoading = ref(false);
const attachmentTarget = computed(() =>
  record.value
    ? documentAttachmentTarget(props.kind, record.value.id)
    : undefined,
);
const actionOpen = ref(false);
const attachmentBusy = ref(false);
const convertTo = ref<'order' | 'quote'>();
const convertedOrder = ref<{ contractId: string; orderId: string }>();
const childOpen = computed(
  () =>
    actionOpen.value ||
    attachmentBusy.value ||
    !!convertTo.value ||
    !!convertedOrder.value,
);
/** 采购申请转单需要合同已经生效。 */
const canConvert = computed(
  () =>
    props.kind === 'requests' &&
    !!record.value &&
    requestCanExecute(record.value) &&
    !!contract.value &&
    ['CONFIRMED', 'EXECUTING'].includes(contract.value.status),
);
const canConvertOrder = computed(
  () =>
    canConvert.value &&
    !!contract.value &&
    !!record.value &&
    hasTransferableRequestItems(contract.value, record.value),
);
function converted(
  value: CreatedProcurementOrders,
  mode?: 'draft' | 'submitted',
) {
  convertTo.value = undefined;
  message.success(
    mode === 'draft'
      ? `${createdOrdersText(value, '已生成采购草稿')}，可继续完善下单资料`
      : createdOrdersText(value, '已转成采购单'),
  );
  emit('updated');
  convertedOrder.value = {
    contractId: value.contractId,
    orderId: value.orderId,
  };
  void load(true);
}
function closeConvertedOrder() {
  convertedOrder.value = undefined;
  emit('updated');
  void load();
}
function quoted() {
  convertTo.value = undefined;
  message.success('供应商报价已登记');
  emit('updated');
  void load();
}
const selectedAction = ref<string>();
const selectedKind = ref<DocumentKind>(props.kind);
const relatedSource = ref<RelatedDocumentSource>();
let sequence = 0;
/**
 * 新系统采购单统一弹出采购订单执行抽屉（金智式：哪里打开都是同一个采购单详情）；
 * 金智迁入的历史采购单仍按原单据显示。
 */
const purchaseOrder = computed(() => {
  const row = props.row;
  if (props.kind !== 'orders' || !row) return undefined;
  const native = (row as { nativeStandalone?: boolean }).nativeStandalone;
  if (row.standaloneId && native !== true) return undefined;
  return {
    contractId: row.standaloneId ? '' : String(row.contractId ?? ''),
    orderId: String(row.standaloneId ?? row.id),
  };
});
const config = computed(() => documentDefinitions[props.kind]);
const aiCheckType = computed(() => contractRecordAiCheckTypes[props.kind]);
/** 回款记录用金智式抬头 + 分组字段，其它单据沿用通用字段表 */
const receipt = computed(() => props.kind === 'receipts');
const printTarget = computed(() => {
  if (!record.value || !contract.value) return undefined;
  const id = record.value.id;
  const contractId = contract.value.id;
  if (props.kind === 'orders')
    return { type: 'PURCHASE_ORDER', id, contractId } as const;
  if (receipt.value)
    return { type: 'CUSTOMER_RECEIPT', id, contractId } as const;
  return undefined;
});
const refund = computed(() => props.kind === 'refunds');
const request = computed(() => props.kind === 'requests');
const invoice = computed(() => props.kind === 'invoices');
const invoiceApproval = computed(() =>
  invoice.value
    ? (record.value?.approval as
        | undefined
        | { instanceKey?: string; remark?: string })
    : undefined,
);
const approvalRemark = computed(() => {
  if (!invoice.value && !receipt.value && !refund.value && !request.value)
    return undefined;
  const remark = invoice.value
    ? invoiceApproval.value?.remark
    : record.value?.approvalRemark;
  return typeof remark === 'string' ? remark : undefined;
});
const historicalRequest = computed(
  () => request.value && record.value && isHistoricalRequest(record.value),
);
const approvalTarget = computed(() => {
  if (!contract.value || !record.value) return undefined;
  const {
    id,
    approvalInstanceKey,
    approvalApplicantUserId,
    approvalRemark,
    refundApproval,
  } = record.value;
  const context = { id, contractId: contract.value.id };
  if (receipt.value)
    return { ...context, docType: 'CUSTOMER_RECEIPT' as const };
  if (refund.value && refundApproval)
    return { ...context, docType: 'CUSTOMER_REFUND' as const };
  if (invoiceApproval.value?.instanceKey)
    return { ...context, docType: 'SALES_INVOICE' as const };
  if (
    request.value &&
    (requestInApproval(record.value) ||
      approvalInstanceKey ||
      approvalApplicantUserId ||
      approvalRemark)
  )
    return { ...context, docType: 'PURCHASE_REQUEST' as const };
  return undefined;
});
const procurement = computed(() =>
  [
    'arrivals',
    'orders',
    'plans',
    'production',
    'purchaseReturns',
    'quotes',
    'requests',
    'tasks',
  ].includes(props.kind),
);
const title = computed(() =>
  documentLabel(
    record.value,
    props.kind === 'requests'
      ? contractLabel(contract.value, config.value.title)
      : config.value.title,
    contract.value?.code,
  ),
);
const company = computed(
  () =>
    directory.value?.companies.find(
      (item) => item.companyId === contract.value?.companyId,
    )?.companyName ??
    contract.value?.companyName ??
    '',
);
const drawerTitle = computed(() =>
  title.value === config.value.title
    ? config.value.title
    : `${config.value.title} · ${title.value}`,
);
const actions = computed(() =>
  config.value.actions
    .filter(
      (action) =>
        !props.readOnly && contract.value?.allowedActions.includes(action),
    )
    .filter((action) => {
      if (props.kind === 'receipts' && record.value?.status === 'CANCELLED')
        return false;
      if (action === 'CANCEL_RECEIPT')
        return (
          !!record.value &&
          canCancelReceipt(record.value, contract.value?.allowedActions ?? [])
        );
      if (action === 'WITHDRAW_REQUEST_APPROVAL')
        return record.value?.canWithdrawApproval === true;
      if (action === 'RESUBMIT_REQUEST_APPROVAL')
        return (
          !historicalRequest.value && record.value?.canResubmitApproval === true
        );
      if (action === 'CANCEL_REQUEST' && record.value)
        return !historicalRequest.value && !requestInApproval(record.value);
      if (action === 'ASSIGN_FULFILLMENT')
        return (
          !!contract.value &&
          !!record.value &&
          pendingRequestItems(contract.value, record.value).length > 0
        );
      if (action === 'CONFIRM_RECEIPT')
        return record.value?.status === 'PENDING';
      if (action === 'VOID_INVOICE') return record.value?.status === 'VALID';
      if (
        ['WITHDRAW_INVOICE_APPROVAL', 'WITHDRAW_REFUND_APPROVAL'].includes(
          action,
        )
      )
        return record.value?.canWithdrawApproval === true;
      if (action === 'REFRESH_RECEIPT_FX' && refund.value)
        return record.value?.status === 'CONFIRMED';
      if (action === 'SUPPLEMENT_INVOICE')
        return (
          record.value?.status === 'VALID' &&
          (!record.value.invoiceNumber || !record.value.evidenceRef)
        );
      if (action === 'SUBMIT_PLAN')
        return [
          'DRAFT',
          'PARTIALLY_APPROVED',
          'REJECTED',
          'RETURNED',
          'SUBMITTED',
        ].includes(String(record.value?.status));
      if (action === 'UNBIND_ALLOCATION')
        return !record.value?.originalAllocationId;
      if (action === 'REVERSE_COST')
        return (
          !record.value?.originalCostId &&
          !contract.value?.finance?.costs?.some(
            (cost) => cost.originalCostId === record.value?.id,
          )
        );
      return true;
    }),
);
const extraFields = [
  'currency|币种',
  'unit|单位',
  'requiredDate|需求日期',
  'taxIncluded|含税',
  'packagingIncluded|含包装',
  'freightIncluded|含运费',
  'minQuantity|最低数量',
  'maxQuantity|最高数量',
  'confirmed|已核实',
  'remark|说明',
  'reason|原因',
  'rationale|推荐理由',
  'risks|风险',
  'sharedConditions|共同约束',
  'evidenceRef|历史凭证',
  'accountRef|收款账户',
  'exchangeRateToCny|人民币参考汇率',
  'contractRateToCny|合同币种参考汇率',
  'contractAmount|计入合同金额',
  'exchangeRateDate|实际汇率日期',
  'exchangeRateSource|汇率来源',
  'exchangeRateFallback|汇率日期匹配',
  'exchangeRateFetchedAt|汇率抓取时间',
  'occurredAt|登记时间',
  'createdAt|创建时间',
];
/** 内销开票记录按金智补充的字段；外贸发票没有这些值，不显示空行 */
const invoiceFields = ['taxRate|税率', 'remark|备注', 'actorId|经手人'];
const OPTIONAL_KEYS = new Set([
  'buyerInfo',
  'content',
  'invoiceNumber',
  'issuerName',
  'remark',
  'taxAmount',
  'taxIncluded',
  'taxRate',
  'ticketKind',
]);
const CONTRACT_FX = new Set(['contractAmount', 'contractRateToCny']);
const domesticContract = computed(
  () => salesChannelOf(contract.value?.businessType) === 'DOMESTIC',
);
const fields = computed(() =>
  [
    ...new Map(
      [
        ...config.value.fields,
        ...(props.kind === 'invoices' ? invoiceFields : []),
        ...extraFields,
      ].map((pair) => {
        const [key, name] = pair.split('|');
        return [key!, { key: key!, title: name! }] as const;
      }),
    ).values(),
  ].filter((item) => {
    if (item.key === 'issuerName')
      return invoiceIssuer(record.value ?? {}) !== undefined;
    if (item.key === 'buyerInfo')
      return invoiceBuyerText(record.value ?? {}) !== undefined;
    // 合同币种折算只有跨币种回款才有，同币种回款不显示空行
    if (
      CONTRACT_FX.has(item.key) ||
      (props.kind === 'invoices' && OPTIONAL_KEYS.has(item.key))
    )
      return (
        record.value?.[item.key] !== undefined &&
        record.value?.[item.key] !== null
      );
    // 内销回款都是人民币，不显示汇率字段
    return (
      !(item.key.startsWith('exchangeRate') && domesticContract.value) &&
      (record.value?.[item.key] !== undefined ||
        (item.key.startsWith('exchangeRate') &&
          ['receipts', 'refunds'].includes(props.kind)))
    );
  }),
);
/** 后端 Instant 字段是 ISO 时间戳，按本机时区显示到秒 */
function timeText(text: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)
    ? dayjs(text).format('YYYY-MM-DD HH:mm:ss')
    : text;
}
function display(key: string) {
  if (request.value && record.value && key === 'status')
    return (
      requestHistoricalLabel(record.value.historicalApproval) ??
      requestApprovalLabel(record.value.status, record.value.approvalStage) ??
      label(record.value.status)
    );
  if (key === 'transferStatus')
    return transferStatusLabel(record.value?.transferStatus);
  if (key === 'allocationType') return allocationKind(record.value!);
  const value = record.value?.[key];
  if ((receipt.value || refund.value) && key === 'status')
    return receiptStatusLabel(value, record.value?.approvalStage);
  if (invoice.value && key === 'status') return invoiceStatusLabel(value);
  const formatted =
    migrationCell(record.value ?? {}, key) ??
    receiptFxDisplay(record.value ?? {}, key) ??
    formatTemporalField(key, value);
  if (formatted !== undefined && formatted !== null) return timeText(formatted);
  if (props.kind === 'invoices' && key === 'taxRate') return `${value}%`;
  if (props.kind === 'invoices' && key === 'taxIncluded')
    return value ? '含税' : '不含税';
  if (props.kind === 'invoices' && key === 'issuerName')
    return invoiceIssuer(record.value ?? {}) ?? '';
  if (props.kind === 'invoices' && key === 'buyerInfo')
    return invoiceBuyerText(record.value ?? {}) ?? '';
  if (key === 'contractAmount' && value !== null && value !== undefined)
    return money(value, contract.value?.currency);
  if (
    /UserId$/i.test(key) ||
    ['actorId', 'cancelledBy', 'confirmedBy', 'createdBy'].includes(key)
  )
    return personLabel(directory.value, value);
  if (Array.isArray(value))
    return value.map((entry) => label(entry)).join('；');
  if (key === 'amount' && record.value?.currency && value !== undefined)
    return money(value, String(record.value.currency));
  return timeText(label(value));
}
const lines = computed(() =>
  rows(record.value?.items ?? record.value?.lines).map((line) => ({
    ...line,
    productName: contract.value?.items.find(
      (item) => item.id === line.contractItemId,
    )?.skuName,
    shape:
      (line.specificationSnapshot as undefined | { shape?: string })?.shape ??
      contract.value?.items.find((item) => item.id === line.contractItemId)
        ?.shape ??
      '未维护',
    suggestedSupplier:
      (
        line.specificationSnapshot as
          | undefined
          | { suggestedSupplierName?: string }
      )?.suggestedSupplierName ??
      contract.value?.items.find((item) => item.id === line.contractItemId)
        ?.suggestedSupplierName,
    assignmentName: contract.value?.assignments?.find(
      (item) => item.id === line.assignmentId,
    )?.method,
    supplierName: contract.value?.quotes?.find(
      (item) => item.id === line.quoteId,
    )?.supplierName,
  })),
);
const sourceContext = computed(() =>
  contract.value && record.value
    ? relatedDocumentLinks(contract.value, props.kind, record.value).filter(
        (link) => !['contract', 'customer'].includes(link.target.type),
      )
    : [],
);
function contributionValue(key: string) {
  const value = contribution.value?.[key];
  return value && typeof value === 'object'
    ? ((value as Record<string, unknown>).contribution ?? '未完整')
    : '未完整';
}
const contribution = computed(
  () => contract.value?.profit as Record<string, unknown> | undefined,
);
/** 明细字段：本单据有数据的默认显示，其余在字段设置里可勾选 */
const lineColumns = computed<LineColumn[]>(() =>
  (
    [
      { key: 'productName', title: '产品名称', width: 220, locked: true },
      { key: 'shape', title: '形状', width: 110 },
      { key: 'suggestedSupplier', title: '建议采购工厂', width: 180 },
      {
        key: 'quantity',
        title: props.kind === 'requests' ? '申请数量' : '数量',
        width: 110,
        align: 'right',
      },
      ...(props.kind === 'requests'
        ? [
            {
              key: 'orderedQuantity',
              title: '已下单数量',
              width: 120,
              align: 'right',
            },
            {
              key: 'draftReservedQuantity',
              title: '草稿占用',
              width: 110,
              align: 'right',
            },
            {
              key: 'remainingQuantity',
              title: '未采购数量',
              width: 120,
              align: 'right',
            },
            {
              key: 'reservedQuantity',
              title: '任务及方案占用',
              width: 140,
              align: 'right',
            },
            {
              key: 'availableQuantity',
              title: '本次可转',
              width: 110,
              align: 'right',
            },
            { key: 'transferStatus', title: '转采购进度', width: 140 },
          ]
        : []),
      { key: 'requiredDate', title: '需求日期', width: 120 },
      { key: 'assignmentName', title: '采购方式', width: 120 },
      { key: 'supplierName', title: '供应商', width: 180 },
      { key: 'unitPrice', title: '单价', width: 110, align: 'right' },
      { key: 'arrivedQuantity', title: '已到数量', width: 110, align: 'right' },
      {
        key: 'acceptedQuantity',
        title: '合格数量',
        width: 110,
        align: 'right',
      },
      {
        key: 'cancelledQuantity',
        title: '已取消数量',
        width: 110,
        align: 'right',
      },
      { key: 'remark', title: '说明', width: 200 },
    ] as LineColumn[]
  ).map((column) => ({
    ...column,
    optional:
      !column.locked &&
      !lines.value.some(
        (line) => (line as BusinessRecord)[column.key] !== undefined,
      ),
  })),
);
async function load(
  force = false,
  initialContract?: Contract,
  keepRecord = false,
) {
  if (!props.open || !props.row || (childOpen.value && !force)) return;
  const { contractId, id } = props.row;
  const initial =
    initialContract?.id === contractId ? initialContract : undefined;
  const current = ++sequence;
  loading.value = true;
  pageError.value = '';
  if (!keepRecord) record.value = undefined;
  try {
    const [value, people] = await Promise.all([
      initial ?? getContract(contractId),
      initial ? getDirectory(0).catch(() => undefined) : getDirectory(0),
    ]);
    if (current !== sequence || !props.open) return;
    contract.value = value;
    directory.value = people;
    record.value = currentDocument(value, props.kind, id);
    void loadFiles();
  } catch (error) {
    if (current === sequence) pageError.value = errorText(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}
watch(
  () => [props.open, props.row?.id, props.row?.contractId, props.kind],
  () => {
    ++sequence;
    if (purchaseOrder.value) return;
    actionOpen.value = false;
    selectedAction.value = undefined;
    selectedKind.value = props.kind;
    relatedSource.value = undefined;
    attachmentBusy.value = false;
    contract.value = undefined;
    record.value = undefined;
    if (props.open) {
      filesOpen.value = !procurement.value;
      allContractFiles.value = false;
      attachments.value = undefined;
      contractFiles.value = undefined;
      attachmentError.value = '';
      void load(false, props.initialContract);
    } else {
      ++sequence;
      actionOpen.value = false;
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  ++sequence;
});
async function loadFiles() {
  if (!contract.value || !record.value) return;
  const contractId = contract.value.id;
  const recordId = record.value.id;
  const allFiles = allContractFiles.value;
  attachmentError.value = '';
  const current = () =>
    props.open &&
    contract.value?.id === contractId &&
    record.value?.id === recordId &&
    allContractFiles.value === allFiles;
  try {
    if (allFiles) {
      contractFilesLoading.value = true;
      const response = await getContractFiles(contractId);
      if (current()) contractFiles.value = response;
      return;
    }
    const response = await getAttachments(contractId, attachmentTarget.value);
    if (current()) attachments.value = response;
  } catch (error) {
    if (
      props.open &&
      contract.value?.id === contractId &&
      record.value?.id === recordId &&
      allContractFiles.value === allFiles
    )
      attachmentError.value = errorText(error);
  } finally {
    if (allFiles) contractFilesLoading.value = false;
  }
}
function openAction(action: string) {
  if (childOpen.value) return;
  selectedKind.value = props.kind;
  relatedSource.value = undefined;
  selectedAction.value = action;
  actionOpen.value = true;
}
function updated() {
  actionOpen.value = false;
  void load();
  emit('updated');
}
function approvalChanged(
  _target: DocumentApprovalTarget,
  view: DocumentApprovalView,
) {
  if (!view.synchronized) {
    updated();
    return;
  }
  void load(false, undefined, true);
  emit('updated', view);
}
function openRelated(launch: RelatedCreation) {
  if (!contract.value || !record.value || childOpen.value) return;
  relatedSource.value = { kind: props.kind, id: record.value.id };
  selectedKind.value = launch.kind;
  selectedAction.value = launch.action;
  actionOpen.value = true;
}
function close() {
  if (!childOpen.value) emit('close');
}
const related = computed(() =>
  !props.readOnly && record.value
    ? relatedCreations(props.kind, record.value).filter(
        (entry) =>
          contract.value?.allowedActions.includes(entry.action) &&
          !actions.value.includes(entry.action),
      )
    : [],
);
const mainAction = computed(() => {
  const candidates = new Set([
    ...actions.value.filter(
      (action) =>
        contract.value &&
        record.value &&
        !documentActionUnavailableReason(contract.value, action, record.value),
    ),
    ...related.value.map((entry) => entry.action),
  ]);
  return [
    'ASSIGN_FULFILLMENT',
    'SUBMIT_PLAN',
    'GENERATE_ORDERS',
    'RECORD_ARRIVAL',
    'UPDATE_PRODUCTION',
    'SAVE_PLAN',
    'CREATE_QUOTE',
    'TRANSFER_ASSIGNMENT',
  ].find((action) => candidates.has(action));
});
</script>
<template>
  <PurchaseOrderExecution
    v-if="purchaseOrder && open"
    :embedded-order="purchaseOrder"
    @close="emit('close')"
    @updated="emit('updated')"
  />
  <FdmResizableDrawer
    :resize-key="procurement ? 'procurement-record' : 'business-record'"
    v-else-if="!purchaseOrder"
    :open="open"
    :title="drawerTitle"
    :root-class-name="procurement ? 'procurement-record-drawer' : undefined"
    :width="procurement ? 'min(920px,96vw)' : 'min(1050px,96vw)'"
    :closable="!childOpen"
    :mask-closable="!childOpen"
    :keyboard="!childOpen"
    @close="close"
  >
    <template #extra>
      <Space>
        <DocumentPrintButton
          v-if="printTarget"
          :target="printTarget"
          :disabled="loading || childOpen"
        />
        <template v-if="canConvert">
          <Button
            v-if="contract?.allowedActions.includes('CREATE_QUOTES')"
            :disabled="childOpen"
            @click="convertTo = 'quote'"
          >
            转成供应商报价
          </Button>
          <Button
            v-if="canConvertOrder"
            type="primary"
            :disabled="childOpen"
            @click="convertTo = 'order'"
          >
            转成采购单
          </Button>
        </template>
        <Button :loading="loading" :disabled="childOpen" @click="load()">
          刷新当前单据
        </Button>
      </Space>
</template><Spin v-if="loading" /><Alert
      v-if="pageError"
      :message="pageError"
      type="error"
      show-icon
    /><Space
      v-if="record && contract"
      direction="vertical"
      size="large"
      style="width: 100%"
    >
      <AiCheckPanel
        v-if="open && aiCheckType"
        :doc-type="aiCheckType"
        :doc-id="record.id"
        :revision="contract.version"
        default-collapsed
      />
      <ReceiptSummary
        v-if="receipt"
        :contract="contract"
        :record="record"
        :company="company"
        :display="display"
      />
      <Descriptions
        v-else
        :bordered="!procurement"
        size="small"
        :column="{ xs: 1, sm: 2 }"
      >
        <Descriptions.Item label="关联合同">
          <RelatedLink :target="contractTarget(contract.id)">
            {{ contractLabel(contract) }}
          </RelatedLink>
</Descriptions.Item><Descriptions.Item label="客户">
          <RelatedLink :target="entityTarget('customer', contract.customerId)">
            {{ contract.customerName }}
          </RelatedLink>
</Descriptions.Item><Descriptions.Item label="订单所属公司">
          {{ company }}
</Descriptions.Item><Descriptions.Item label="当前状态">
          <Tag
            v-if="request && (historicalRequest || requestInApproval(record))"
            :color="requestInApproval(record) ? 'processing' : undefined"
          >
            {{ display('status') }}
          </Tag>
          <ProcurementStatusBadge
            v-else-if="procurement"
            :status="record.status"
          />
          <Tag v-else>{{ label(record.status) }}</Tag>
        </Descriptions.Item>
</Descriptions><Descriptions
        v-if="sourceContext.length && !receipt"
        :bordered="!procurement"
        size="small"
        :column="2"
      >
        <Descriptions.Item
          v-for="item in sourceContext"
          :key="JSON.stringify(item.target)"
          :label="item.label"
        >
          <RelatedLink :target="item.target">
            {{ item.value }}
          </RelatedLink>
        </Descriptions.Item>
</Descriptions><Space wrap :class="{ 'procurement-record-actions': procurement }">
        <Button
          v-for="launch in related"
          :key="launch.action"
          :type="
            procurement && launch.action === mainAction ? 'primary' : 'default'
          "
          :disabled="childOpen"
          @click="openRelated(launch)"
        >
          {{ launch.title }}
        </Button>
        <Button
          v-for="action in actions"
          :key="action"
          :type="!procurement || action === mainAction ? 'primary' : 'default'"
          :danger="
            action === 'CANCEL_RECEIPT' ||
            (procurement && /^(CANCEL|VOID|REVERSE|UNBIND)/.test(action))
          "
          :disabled="
            !!documentActionUnavailableReason(contract, action, record!)
          "
          :title="documentActionUnavailableReason(contract, action, record!)"
          @click="openAction(action)"
        >
          {{
            action === 'CREATE_QUOTE' ? '修订当前报价' : actionTitle(action)
          }}
</Button><Button
          @click="
            filesOpen = !filesOpen;
            filesOpen && loadFiles();
          "
        >
          {{ filesOpen ? '收起附件' : '凭证附件' }}
        </Button>
      </Space>
      <Alert
        v-if="approvalRemark"
        :message="approvalRemark"
        type="warning"
        show-icon
      />
      <DocumentApprovalPanel
        v-if="approvalTarget && open"
        :key="record.id"
        :target="approvalTarget"
        @changed="approvalChanged"
      />
      <ReceiptSections
        v-if="receipt"
        :contract="contract"
        :record="record"
        :directory="directory"
        :display="display"
      /><Descriptions
        v-else
        :bordered="!procurement"
        size="small"
        :column="{ xs: 1, sm: 2 }"
      >
        <Descriptions.Item
          v-for="item in fields"
          :key="item.key"
          :label="item.title"
        >
          <span
            :style="item.key === 'buyerInfo' ? 'white-space: pre-line' : ''"
            >{{ display(item.key) }}</span>
        </Descriptions.Item>
</Descriptions><Alert
        v-if="kind === 'requests' && record?.reconciliationRequired"
        type="warning"
        message="这张申请存在待核实的历史转单来源，请核对关联采购单后继续转采购。"
        show-icon
      /><MigrationSource
        v-if="contract && record"
        :migration="migration"
        :native-source="{
          kind: 'CONTRACT',
          nativeId: contract.id,
          recordId: record.id,
        }"
      /><Card v-if="lines.length" size="small">
        <LineTable
          :table="
            kind === 'requests' ? 'record-requests-transfer' : `record-${kind}`
          "
          title="当前单据明细"
          :columns="lineColumns"
          :data-source="lines"
          :pagination="lines.length > 10 ? { pageSize: 10 } : false"
        >
          <template #bodyCell="{ column, record: line }">
            <RelatedLink
              :target="lineTarget(contract, String(column.key), line)"
              :title="label(line[String(column.key)])"
            >
              {{
                column.key === 'transferStatus'
                  ? transferStatusLabel(line.transferStatus)
                  : label(line[String(column.key)])
              }}
            </RelatedLink>
          </template>
        </LineTable>
</Card><Card
        v-if="kind === 'costs' && contribution"
        title="当前合同成本与贡献口径"
        size="small"
      >
        <Descriptions bordered size="small" :column="2">
          <Descriptions.Item label="口径版本">
            {{ contribution.policyVersion }}
</Descriptions.Item><Descriptions.Item label="币种">
            {{ contribution.currency }}
</Descriptions.Item><Descriptions.Item label="预计贡献">
            {{ contributionValue('estimated') }}
</Descriptions.Item><Descriptions.Item label="归集贡献">
            {{ contributionValue('collected') }}
</Descriptions.Item><Descriptions.Item label="口径说明" :span="2">
            {{ contribution.notice }}
          </Descriptions.Item>
        </Descriptions>
</Card><Card
        v-if="filesOpen"
        :title="
          allContractFiles
            ? '合同全部附件'
            : `当前单据附件${attachments?.items.length ? `（${attachments.items.length}）` : ''}`
        "
        size="small"
      >
        <template v-if="!historicalRequest" #extra>
          <Button
            type="link"
            @click="
              allContractFiles = !allContractFiles;
              loadFiles();
            "
          >
            {{ allContractFiles ? '返回当前单据附件' : '查看合同全部附件' }}
          </Button>
        </template>
        <ContractFilesPanel
          v-if="allContractFiles"
          :contract-id="contract.id"
          :listing="contractFiles"
          :directory="directory"
          :error="attachmentError"
          :loading="contractFilesLoading"
          :read-only="readOnly"
          @refresh="loadFiles"
          @removed="load"
        />
        <AttachmentPanel
          v-else
          :contract-id="contract.id"
          :target="attachmentTarget"
          :view="attachments"
          :loading="false"
          :error="attachmentError"
          :categories="
            historicalRequest ? [] : (attachments?.uploadCategories ?? [])
          "
          :read-only="readOnly || !!historicalRequest"
          :default-category="
            ['receipts', 'refunds'].includes(kind) ? 'RECEIPT' : undefined
          "
          @refresh="loadFiles"
          @busy="(value) => (attachmentBusy = value)"
        />
      </Card>
      <details v-if="!receipt">
        <summary>单据追溯信息</summary>
        <p>单据引用：{{ record.id }} · 合同数据版本：{{ contract.version }}</p>
      </details>
</Space><Empty
      v-else-if="!loading && !pageError"
      description="请重新选择单据"
    />
</FdmResizableDrawer><DocumentAction
    :open="open && actionOpen"
    :kind="selectedKind"
    :action="selectedAction"
    :row="relatedSource ? undefined : row"
    :source="relatedSource"
    :contract-id="row?.contractId"
    :lock-contract="true"
    @close="actionOpen = false"
    @updated="updated"
  />
  <PurchaseOrderEditor
    v-if="convertTo === 'order'"
    :open="open"
    :contract-id="contract?.id"
    :request-id="record?.id ? String(record.id) : undefined"
    @close="convertTo = undefined"
    @saved="converted"
  />
  <RequestQuoteDialog
    v-if="convertTo === 'quote'"
    :open="open"
    :contract-id="contract?.id"
    :request-id="record?.id ? String(record.id) : undefined"
    @close="convertTo = undefined"
    @saved="quoted"
  />
  <PurchaseOrderExecution
    v-if="convertedOrder && open"
    :embedded-order="convertedOrder"
    @close="closeConvertedOrder"
    @updated="
      emit('updated');
      load(true);
    "
  />
</template>
