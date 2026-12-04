<script setup lang="ts">
import type { SalesChannel } from '../sales-channel';
import type { CompletionScope } from './completion-scope';
import type { DocumentKind } from './model';
import type { RelatedDocumentSource } from './related-creation';

import type { Directory, DocumentRow } from '#/api/fdmplatform';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getBusinessPage, getContract, getDirectory } from '#/api/fdmplatform';
import AiReviewStatus from '#/views/fdmaicheck/components/AiReviewStatus.vue';
import { useAiReviewStatuses } from '#/views/fdmaicheck/components/useAiReviewStatuses';

import CompletionScopeFilter from '../components/CompletionScope.vue';
import LineColumnSettings from '../components/LineColumnSettings.vue';
import { useInMergedView } from '../components/merged-view';
import { useListColumns } from '../components/useListColumns';
import {
  errorText,
  invoiceStatusLabel,
  label,
  money,
  receiptStatusLabel,
  statusLabels,
} from '../data';
import { formatTemporalField } from '../date-display';
import { personLabel } from '../directory';
import {
  contractLabel as displayContract,
  documentRowLabel,
} from '../document-label';
import { receiptFxDisplay } from '../finance/exchange-rates/model';
import { requestApprovalLabel } from '../purchase/request-approval';
import {
  transferStatusLabel,
  transferStatusOptions,
} from '../purchase/request-transfer';
import { channelFilter, salesChannelOf } from '../sales-channel';
import {
  contractRecordAiCheckTypes,
  documentRowAiReviewTarget,
} from './ai-check-types';
import BusinessDocumentDetail from './BusinessDocumentDetail.vue';
import {
  completionFilter,
  defaultCompletionScope,
  scopeFromQuery,
} from './completion-scope';
import DocumentAction from './DocumentAction.vue';
import { documentListNextStep } from './list-actions';
import { contractReferenceText, migrationCell } from './migration-display';
import {
  actionTitle,
  allocationKind,
  canCancelReceipt,
  documentDefinitions,
  documentStatuses,
  factoryHandoff,
  invoiceBuyerText,
  invoiceIssuer,
  procurementDocumentDefinition,
  procurementDocumentKind,
  queryContractId,
  RETIRED_STOCK_ACTIONS,
} from './model';
import {
  contractTarget,
  detailLocation,
  entityTarget,
  resolveDocumentRow,
  standaloneLocation,
  withoutDetailQuery,
} from './navigation';
import RecordDetail from './RecordDetail.vue';
import RelatedLink from './RelatedLink.vue';
import { useOwnedRoute } from './useOwnedRoute';
import { useRouteOwner } from './useRouteOwner';

import '../components/compact-tables.css';

const props = defineProps<{
  kind: DocumentKind;
  readOnly?: boolean;
  /** 外贸 / 内销部门的列表只看本业务线；不传不分业务线 */
  salesChannel?: SalesChannel;
}>();
const route = useOwnedRoute();
const router = useRouter();
const inMergedView = useInMergedView();
const routeActive = useRouteOwner();
const procurementQueue = computed<'intake' | 'tasks'>({
  get: () => (route.query.queue === 'tasks' ? 'tasks' : 'intake'),
  set: (queue) => {
    if (routeActive.value)
      void router.push({
        query: { ...withoutDetailQuery(route.query), queue },
      });
  },
});
const isIntake = computed(
  () => props.kind === 'tasks' && procurementQueue.value === 'intake',
);
const purchaseInvoice = computed(
  () =>
    props.kind === 'invoices' &&
    !props.salesChannel &&
    route.query.invoiceType === 'PURCHASE',
);
const invoiceTab = computed({
  get: () => (purchaseInvoice.value ? 'PURCHASE' : 'SALES'),
  set: (invoiceType: string) => {
    void router.push({
      query: { ...withoutDetailQuery(route.query), invoiceType },
    });
  },
});
const effectiveKind = computed(() =>
  procurementDocumentKind(props.kind, procurementQueue.value),
);
const config = computed(() =>
  purchaseInvoice.value
    ? {
        ...procurementDocumentDefinition(props.kind, procurementQueue.value),
        resource: 'purchase-invoices' as const,
        title: '采购进项票',
        description: '核实供应商提供的实际进项发票，保留原状态与金额。',
        create: [],
        fields: [
          'invoiceNo|发票号码',
          'currency|币种',
          'amount|金额',
          'issuedAt|开票日期',
          'status|状态',
        ],
      }
    : procurementDocumentDefinition(props.kind, procurementQueue.value),
);
const contractId = computed(() => queryContractId(route.query.contractId));
const listSalesChannel = computed(() =>
  props.readOnly
    ? props.salesChannel
    : channelFilter(props.salesChannel, contractId.value),
);
const contractLabel = ref('');
const directory = ref<Directory>();
const records = ref<DocumentRow[]>([]);
const reviewDocType = computed(() =>
  purchaseInvoice.value
    ? 'PURCHASE_INVOICE'
    : contractRecordAiCheckTypes[effectiveKind.value],
);
const reviewTargets = computed(() =>
  records.value.map((row) =>
    documentRowAiReviewTarget(row, reviewDocType.value),
  ),
);
const { statusFor, refresh: refreshReviewStatuses } = useAiReviewStatuses(() =>
  routeActive.value ? reviewTargets.value : [],
);
function reviewStatus(row: DocumentRow) {
  const { docType, docId } = documentRowAiReviewTarget(
    row,
    reviewDocType.value,
  );
  return docType
    ? statusFor(docType, docId)
    : { state: 'UNAVAILABLE' as const };
}
const loading = ref(false);
const pageError = ref('');
const keyword = ref('');
/** 采购申请默认只看有效的；合同取消后申请也随之取消，不再占列表 */
const defaultStatus = () => (props.kind === 'requests' ? 'ACTIVE' : undefined);
const status = ref<string | undefined>(defaultStatus());
const assignmentStatus = ref<string>();
const scope = ref<CompletionScope>(
  scopeFromQuery(route.query.scope) ?? defaultCompletionScope(contractId.value),
);
const defaultTransferStatus = () =>
  props.kind === 'requests' &&
  status.value === 'ACTIVE' &&
  !contractId.value &&
  scope.value === 'current'
    ? 'PENDING'
    : undefined;
const transferStatus = ref<string | undefined>(defaultTransferStatus());
let transferStatusExplicit = false;
function changeTransferStatus() {
  transferStatusExplicit = true;
  search();
}
function changeStatus() {
  if (effectiveKind.value === 'requests' && status.value !== 'ACTIVE') {
    assignmentStatus.value = undefined;
    transferStatus.value = undefined;
  }
  search();
}
function changeScope() {
  if (!transferStatusExplicit) transferStatus.value = defaultTransferStatus();
  search();
}
const pendingTotal = ref(0);
const pageNo = ref(1);
const pageSize = ref(10);
const total = ref(0);
const detailOpen = ref(false);
const selectedRow = ref<DocumentRow>();
const selectedStandaloneId = ref<string>();
const actionOpen = ref(false);
const selectedAction = ref<string>();
const actionKind = ref<DocumentKind>(props.kind);
const actionRow = ref<DocumentRow>();
const actionSource = ref<RelatedDocumentSource>();
const actionContractId = ref<string>();
let sequence = 0;
let locateSequence = 0;
const locateError = ref('');
function rowSubject(row: DocumentRow) {
  const fallback =
    effectiveKind.value === 'requests'
      ? displayContract({ name: row.contractName }, '')
      : '';
  return documentRowLabel(row, fallback);
}
function openRow(row: DocumentRow) {
  ++locateSequence;
  locateError.value = '';
  actionOpen.value = false;
  if (row.standaloneId) {
    detailOpen.value = false;
    selectedRow.value = undefined;
    selectedStandaloneId.value = row.standaloneId;
    return;
  }
  selectedStandaloneId.value = undefined;
  selectedRow.value = row;
  detailOpen.value = true;
}
function closeDetail() {
  detailOpen.value = false;
  selectedStandaloneId.value = undefined;
  ++locateSequence;
  if (routeActive.value)
    void router.replace({ query: withoutDetailQuery(route.query) });
}
async function locateDocument() {
  if (!routeActive.value) return;
  const key = JSON.stringify([
    route.query.documentId,
    route.query.standaloneId,
    route.query.contractId,
    effectiveKind.value,
    purchaseInvoice.value,
  ]);
  if (key === locatedQuery) return;
  locatedQuery = key;
  const run = ++locateSequence;
  locateError.value = '';
  detailOpen.value = false;
  selectedRow.value = undefined;
  selectedStandaloneId.value = undefined;
  actionOpen.value = false;
  try {
    const standaloneId = standaloneLocation(route.query);
    if (standaloneId) {
      selectedStandaloneId.value = standaloneId;
      return;
    }
    const location = detailLocation(route.query);
    if (!location) return;
    const contract = await getContract(location.contractId);
    if (run !== locateSequence) return;
    if (!routeActive.value) {
      locatedQuery = undefined;
      return;
    }
    if (
      props.readOnly &&
      props.salesChannel &&
      salesChannelOf(contract.businessType) !== props.salesChannel
    ) {
      throw new Error('该回款记录不属于当前业务线');
    }
    selectedRow.value = resolveDocumentRow(
      contract,
      effectiveKind.value,
      location.documentId,
    );
    detailOpen.value = true;
  } catch (error) {
    if (run === locateSequence)
      locateError.value = `无法打开关联单据：${errorText(error)}。可关闭定位并返回列表。`;
  }
}
let locatedQuery: string | undefined;
watch(
  () => [
    route.query.documentId,
    route.query.standaloneId,
    route.query.contractId,
    effectiveKind.value,
    purchaseInvoice.value,
    routeActive.value,
  ],
  () => {
    void locateDocument();
  },
  { immediate: true, flush: 'post' },
);
const updateOrder = ref<'ASC' | 'DESC'>('DESC');
const documentColumns = computed(() => [
  { title: '单据 / 关联合同', key: 'contract', width: 280, locked: true },
  ...(reviewDocType.value || reviewTargets.value.some(({ docType }) => docType)
    ? [{ title: 'AI 审核', key: 'aiReview', width: 180, locked: true }]
    : []),
  ...(props.kind === 'requests' && props.salesChannel === 'FOREIGN'
    ? [
        {
          title: '业务员',
          key: 'contractCreatorName',
          width: 120,
          ellipsis: true,
          locked: true,
        },
      ]
    : []),
  { title: '客户', key: 'customer', width: 190, ellipsis: true },
  { title: '订单所属公司', key: 'company', width: 180 },
  ...config.value.fields.map((pair) => {
    const [key, title] = pair.split('|');
    return { key: key!, title: title!, width: 150, ellipsis: true };
  }),
  {
    title: '办理',
    key: 'action',
    width: 235,
    fixed: 'right' as const,
  },
]);
const {
  columns,
  listWidth,
  settingsColumns,
  setting,
  settingsOpen,
  saveColumns,
  resizeColumn,
} = useListColumns(
  () => `documents:${config.value.resource}:${props.salesChannel ?? 'all'}`,
  documentColumns,
);
/** 已改到工序库存的动作不再在列表上新建 */
const createActions = computed(() =>
  props.readOnly
    ? []
    : config.value.create.filter(
        (action) => !RETIRED_STOCK_ACTIONS.has(action),
      ),
);
const handoff = computed(() =>
  purchaseInvoice.value ? undefined : factoryHandoff[effectiveKind.value],
);
const statusOptions = computed(() =>
  (isIntake.value ? [] : documentStatuses(effectiveKind.value)).map((value) => {
    let statusLabel = statusLabels[value];
    if (['receipts', 'refunds'].includes(effectiveKind.value))
      statusLabel = receiptStatusLabel(value);
    else if (effectiveKind.value === 'invoices')
      statusLabel = invoiceStatusLabel(value);
    else if (effectiveKind.value === 'requests')
      statusLabel = requestApprovalLabel(value) ?? statusLabel;
    return { value, label: statusLabel };
  }),
);
const assignmentOptions = computed(() =>
  (isIntake.value
    ? ['UNASSIGNED', 'PARTIALLY_ASSIGNED']
    : ['UNASSIGNED', 'PARTIALLY_ASSIGNED', 'ASSIGNED']
  ).map((value) => ({ value, label: label(value) })),
);
const PEOPLE = /UserId$|^actorId$|^confirmedBy$|^createdBy$|^cancelledBy$/i;
const INSTANTS = new Set([
  'confirmedAt',
  'createdAt',
  'occurredAt',
  'updatedAt',
]);
const AMOUNTS = new Set(['amount', 'rmbAmount', 'unitPrice']);
/** 采购申请：首个产品名 + 项数 + 总数量；需求日期取最早一项 */
function requestCell(record: Record<string, unknown>, key: string) {
  const items = Array.isArray(record.items)
    ? (record.items as Record<string, unknown>[])
    : [];
  if (key === 'requiredDate') {
    const dates = items
      .map((item) => String(item.requiredDate ?? ''))
      .filter(Boolean)
      .toSorted();
    return dates[0] ?? '未填写';
  }
  if (items.length === 0) return '没有明细';
  const snapshot = (items[0]!.specificationSnapshot ?? {}) as Record<
    string,
    unknown
  >;
  const name = String(snapshot.skuName ?? snapshot.skuCode ?? '产品');
  const units = new Set(
    items.map((item) =>
      String(
        (item.specificationSnapshot as Record<string, unknown> | undefined)
          ?.unit ?? '',
      ),
    ),
  );
  const total = items.reduce(
    (sum, item) => sum + Number(item.quantity ?? 0),
    0,
  );
  const quantity = `${total.toLocaleString('en-US')}${units.size === 1 ? ` ${[...units][0]}` : ''}`;
  return items.length > 1
    ? `${name} 等 ${items.length} 项 · 共 ${quantity}`
    : `${name} · ${quantity}`;
}
/** 金智迁入的出入库单把产品和数量放在明细行里，单头没有 */
function lineCell(row: DocumentRow, key: string) {
  const lines = Array.isArray(row.record.lines)
    ? (row.record.lines as Record<string, unknown>[])
    : [];
  const value = row.record[key];
  if (key === 'product') {
    if (lines.length === 0) return undefined;
    const first = lines[0]!;
    const snapshot = (first.specificationSnapshot ?? {}) as Record<
      string,
      unknown
    >;
    const name = String(first.skuName ?? snapshot.skuName ?? '产品');
    return lines.length > 1 ? `${name} 等 ${lines.length} 项` : name;
  }
  if (
    key === 'quantity' &&
    (value === null || value === undefined) &&
    lines.length > 0
  ) {
    const units = new Set(lines.map((line) => String(line.unit ?? '')));
    const total = lines.reduce(
      (sum, line) => sum + Number(line.quantity ?? 0),
      0,
    );
    return `${total.toLocaleString('en-US')}${units.size === 1 ? ` ${[...units][0]}` : ''}`;
  }
  if (key === 'shippedDate' && !value) {
    const source = (row as { migration?: { sourceDate?: string } }).migration
      ?.sourceDate;
    if (source) return source.slice(0, 10);
    const occurred = row.record.occurredAt;
    return typeof occurred === 'string'
      ? dayjs(occurred).format('YYYY-MM-DD')
      : undefined;
  }
  return undefined;
}
function cell(row: DocumentRow, key: string) {
  if (key === 'contractCreatorName') return row.contractCreatorName || '—';
  if (effectiveKind.value === 'requests') {
    const approval = requestApprovalLabel(
      row.record.status,
      row.record.approvalStage,
    );
    if (key === 'status' && approval) return approval;
    if (
      approval &&
      ['assignmentStatus', 'availableQuantity', 'transferStatus'].includes(key)
    )
      return '—';
  }
  if (key === 'transferStatus')
    return transferStatusLabel(row.record.transferStatus);
  if (['receipts', 'refunds'].includes(effectiveKind.value) && key === 'status')
    return receiptStatusLabel(row.record.status, row.record.approvalStage);
  if (effectiveKind.value === 'invoices' && key === 'status')
    return invoiceStatusLabel(row.record.status);
  if (key === 'allocationType') return allocationKind(row.record);
  if (key === 'issuerName') return invoiceIssuer(row.record) ?? '未填写';
  if (key === 'buyerInfo')
    return invoiceBuyerText(row.record)?.replaceAll('\n', ' ') ?? '未填写';
  const fromLines = lineCell(row, key);
  if (fromLines !== undefined) return fromLines;
  if (key === 'product') return '—';
  if (
    key === 'requestItems' ||
    (key === 'requiredDate' && Array.isArray(row.record.items))
  )
    return requestCell(row.record, key);
  const value = row.record[key];
  const special =
    migrationCell(row.record, key) ??
    receiptFxDisplay(row.record, key) ??
    formatTemporalField(key, value);
  if (special !== undefined) return special;
  if (PEOPLE.test(key))
    return value === null || value === undefined || value === ''
      ? '—'
      : personLabel(directory.value, value);
  // 时间按本地时区到分钟；日期字段原样显示
  if (INSTANTS.has(key) && typeof value === 'string' && value.includes('T'))
    return dayjs(value).format('YYYY-MM-DD HH:mm');
  if (AMOUNTS.has(key) && value !== null && value !== undefined && value !== '')
    return money(
      value,
      typeof row.record.currency === 'string' ? row.record.currency : '',
    );
  return label(value);
}
async function load() {
  const current = ++sequence;
  loading.value = true;
  pageError.value = '';
  try {
    const result = await getBusinessPage<DocumentRow>(config.value.resource, {
      companyId: 0,
      pageNo: pageNo.value,
      pageSize: pageSize.value,
      keyword: keyword.value.trim() || undefined,
      status: status.value,
      assignmentStatus:
        effectiveKind.value === 'requests' ? assignmentStatus.value : undefined,
      transferStatus:
        effectiveKind.value === 'requests' && transferStatus.value !== 'PENDING'
          ? transferStatus.value
          : undefined,
      pendingTransfer:
        effectiveKind.value === 'requests' && transferStatus.value === 'PENDING'
          ? true
          : undefined,
      contractId: contractId.value,
      pendingCompletion: completionFilter(scope.value),
      salesChannel: listSalesChannel.value,
      oldestFirst: updateOrder.value === 'ASC' || undefined,
    });
    if (current === sequence) {
      records.value = result.list;
      total.value = result.total;
    }
  } catch (error) {
    if (current === sequence) pageError.value = errorText(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}
/** Only the queue size; it decides whether the scope switch is shown at all. */
let pendingSequence = 0;
async function loadPendingTotal() {
  const current = ++pendingSequence;
  try {
    const result = await getBusinessPage<DocumentRow>(config.value.resource, {
      companyId: 0,
      pageNo: 1,
      pageSize: 1,
      contractId: contractId.value,
      pendingCompletion: true,
      salesChannel: listSalesChannel.value,
    });
    if (current === pendingSequence) pendingTotal.value = result.total;
  } catch {
    if (current === pendingSequence) pendingTotal.value = 0;
  }
}
function search() {
  pageNo.value = 1;
  void load();
}
async function refreshDocuments() {
  await load();
  void refreshReviewStatuses();
}
async function loadContext() {
  contractLabel.value = '';
  if (contractId.value) {
    try {
      const current = contractId.value;
      const contract = await getContract(current);
      if (
        current === contractId.value &&
        (!props.readOnly ||
          !props.salesChannel ||
          salesChannelOf(contract.businessType) === props.salesChannel)
      )
        contractLabel.value = displayContract(contract);
    } catch (error) {
      pageError.value = errorText(error);
    }
  }
}
function clearContext() {
  const query = withoutDetailQuery(route.query);
  delete query.contractId;
  void router.replace({ query });
}
function create(action: string) {
  actionRow.value = undefined;
  actionSource.value = undefined;
  actionKind.value = effectiveKind.value;
  actionContractId.value = contractId.value;
  selectedAction.value = action;
  actionOpen.value = true;
}
function quickAction(row: DocumentRow) {
  const launch = documentListNextStep(effectiveKind.value, row).action;
  if (!launch || actionOpen.value) return;
  actionKind.value = launch.kind;
  actionRow.value = launch.related ? undefined : row;
  actionSource.value = launch.related
    ? { kind: effectiveKind.value, id: row.id }
    : undefined;
  actionContractId.value = row.contractId;
  selectedAction.value = launch.action;
  actionOpen.value = true;
}
const hasSearch = computed(() =>
  Boolean(
    keyword.value.trim() ||
    (status.value && status.value !== defaultStatus()) ||
    assignmentStatus.value ||
    transferStatus.value !== defaultTransferStatus(),
  ),
);
const emptyMessage = computed(() =>
  hasSearch.value ? '没有符合当前查询条件的单据' : kindEmptyMessage(),
);
function kindEmptyMessage() {
  if (effectiveKind.value === 'requests' && transferStatus.value === 'PENDING')
    return '当前没有可转采购的申请，可切换转采购进度查看历史申请';
  if (props.kind === 'tasks')
    return isIntake.value
      ? '当前没有未分派或部分分派的采购申请'
      : '尚无采购任务，请先在待接单申请中接单分派';
  return contractId.value
    ? `该合同尚无${config.value.title}`
    : `尚无${config.value.title}`;
}
function clearSearch() {
  keyword.value = '';
  status.value = defaultStatus();
  assignmentStatus.value = undefined;
  transferStatusExplicit = false;
  transferStatus.value = defaultTransferStatus();
  search();
}
function actionSaved() {
  actionOpen.value = false;
  void refreshDocuments();
}
function cancelReceipt(row: DocumentRow) {
  if (
    row.standaloneId ||
    row.blockReasons?.length ||
    !canCancelReceipt(row.record, row.allowedActions)
  )
    return;
  actionRow.value = row;
  actionSource.value = undefined;
  actionContractId.value = row.contractId;
  selectedAction.value = 'CANCEL_RECEIPT';
  actionOpen.value = true;
}
let workspaceContext = JSON.stringify([
  props.kind,
  procurementQueue.value,
  purchaseInvoice.value,
  contractId.value,
  scopeFromQuery(route.query.scope),
]);
watch(
  () => [
    props.kind,
    procurementQueue.value,
    purchaseInvoice.value,
    contractId.value,
    scopeFromQuery(route.query.scope),
    routeActive.value,
  ],
  () => {
    if (!routeActive.value) return;
    const context = JSON.stringify([
      props.kind,
      procurementQueue.value,
      purchaseInvoice.value,
      contractId.value,
      scopeFromQuery(route.query.scope),
    ]);
    if (context === workspaceContext) return;
    workspaceContext = context;
    pageNo.value = 1;
    detailOpen.value = false;
    actionOpen.value = false;
    selectedRow.value = undefined;
    selectedAction.value = undefined;
    actionRow.value = undefined;
    actionSource.value = undefined;
    actionContractId.value = undefined;
    status.value = defaultStatus();
    assignmentStatus.value = undefined;
    scope.value =
      scopeFromQuery(route.query.scope) ??
      defaultCompletionScope(contractId.value);
    transferStatusExplicit = false;
    transferStatus.value = defaultTransferStatus();
    pendingTotal.value = 0;
    if (!routeActive.value) return;
    void loadContext();
    void load();
    void loadPendingTotal();
  },
);
onBeforeUnmount(() => {
  sequence++;
  locateSequence++;
});
onMounted(async () => {
  void loadContext();
  void load();
  void loadPendingTotal();
  try {
    directory.value = await getDirectory(0);
  } catch (error) {
    pageError.value = errorText(error);
  }
});
</script>
<template>
  <Page
    :title="
      inMergedView
        ? undefined
        : kind === 'tasks'
          ? documentDefinitions.tasks.title
          : config.title
    "
    :description="readOnly ? undefined : (handoff?.note ?? config.description)"
  >
    <Card>
      <Space direction="vertical" size="middle" style="width: 100%">
        <Tabs
          v-if="kind === 'invoices' && !salesChannel"
          v-model:active-key="invoiceTab"
        >
          <TabPane key="SALES" tab="销售开票" /><TabPane
            key="PURCHASE"
            tab="采购进项票"
          />
        </Tabs>
        <Tabs v-if="kind === 'tasks'" v-model:active-key="procurementQueue">
          <TabPane key="intake" tab="待接单申请" />
          <TabPane key="tasks" tab="采购任务" />
        </Tabs>
        <Space wrap>
          <Button
            v-if="handoff?.path"
            type="primary"
            @click="router.push({ path: handoff.path, query: handoff.query })"
          >
            {{ handoff.label }}
          </Button>
          <Button
            v-for="(action, index) in createActions"
            :key="action"
            :type="index === 0 ? 'primary' : 'default'"
            @click="create(action)"
          >
            {{
              index === 0 && kind !== 'tasks'
                ? `新建${config.title}`
                : actionTitle(action)
            }}
</Button><Button :loading="loading" @click="refreshDocuments">
            刷新
          </Button>
</Space><Alert v-if="contractId" type="info" show-icon>
          <template #message>
            <Space>
              仅查看关联合同：{{ contractLabel || '读取中'
              }}<Button size="small" @click="clearContext">
                清除合同筛选，查看全部
              </Button>
            </Space>
          </template>
</Alert><Space wrap>
          <CompletionScopeFilter
            v-model="scope"
            :pending-total="pendingTotal"
            @change="changeScope"
          />
          <Input.Search
            v-model:value="keyword"
            :placeholder="
              readOnly
                ? '搜索客户、合同号或到账日期（YYYY-MM-DD）'
                : '搜索内部单号、主题、客户或单据内容'
            "
            style="width: 310px"
            allow-clear
            @search="search"
          /><Select
            v-if="statusOptions.length"
            v-model:value="status"
            :options="statusOptions"
            allow-clear
            placeholder="全部状态"
            style="width: 160px"
            @change="changeStatus"
          />
          <Select
            v-if="effectiveKind === 'requests'"
            v-model:value="assignmentStatus"
            :options="assignmentOptions"
            :disabled="!!requestApprovalLabel(status)"
            allow-clear
            placeholder="全部分派进度"
            style="width: 180px"
            @change="search"
          />
          <Select
            v-if="effectiveKind === 'requests'"
            v-model:value="transferStatus"
            :options="transferStatusOptions"
            :disabled="!!requestApprovalLabel(status)"
            allow-clear
            placeholder="全部转采购进度"
            style="width: 180px"
            @change="changeTransferStatus"
          />
          <Button v-if="hasSearch" @click="clearSearch"> 清除查询 </Button>
          <Select
            v-model:value="updateOrder"
            aria-label="按更新时间排序"
            :options="[
              { value: 'DESC', label: '最近更新优先' },
              { value: 'ASC', label: '最早更新优先' },
            ]"
            style="width: 140px"
            @change="search"
          />
          <Button @click="settingsOpen = true">列设置</Button>
        </Space>
        <LineColumnSettings
          v-if="settingsOpen"
          v-model:open="settingsOpen"
          :columns="settingsColumns"
          :setting="setting"
          :title="`${config.title}列`"
          @save="saveColumns"
        />
        <Alert
          v-if="locateError"
          :message="locateError"
          type="warning"
          show-icon
        >
          <template #action>
            <Button @click="closeDetail">关闭定位</Button>
          </template>
</Alert><Alert
          v-if="pageError"
          :message="pageError"
          type="error"
          show-icon
        /><Table
          class="fdm-business-table"
          size="small"
          table-layout="fixed"
          :columns="columns"
          :data-source="records"
          :loading="loading"
          row-key="id"
          :scroll="{ x: listWidth }"
          :pagination="{
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count: number) => `共 ${count} 张单据`,
          }"
          @change="
            (pagination) => {
              pageNo = pagination.current ?? 1;
              pageSize = pagination.pageSize ?? 10;
              load();
            }
          "
          @resize-column="resizeColumn"
        >
          <template #emptyText>
            <Space direction="vertical" class="py-6">
              <span>{{ emptyMessage }}</span>
              <Button v-if="hasSearch" @click="clearSearch">
                清除查询，查看当前范围
              </Button>
              <Button
                v-else-if="kind === 'tasks' && !isIntake"
                @click="procurementQueue = 'intake'"
              >
                查看待接单申请
              </Button>
              <Button
                v-else-if="createActions[0]"
                type="primary"
                @click="create(createActions[0])"
              >
                {{ actionTitle(createActions[0]) }}
              </Button>
              <Button v-else-if="contractId" @click="clearContext">
                查看全部合同的单据
              </Button>
            </Space>
          </template>
          <template #bodyCell="{ column, record }">
            <div v-if="column.key === 'contract'">
              <Button
                v-if="rowSubject(record as DocumentRow) || record.standaloneId"
                type="link"
                @click="openRow(record as DocumentRow)"
              >
                {{ rowSubject(record as DocumentRow) || '查看单据' }}
              </Button>
              <div class="fdm-cell-line">
                <Tag v-if="record.migration?.sourceSystem === 'JINZHI'">
                  金智
                </Tag>
                <RelatedLink
                  :style="{
                    maxWidth:
                      record.migration?.sourceSystem === 'JINZHI'
                        ? 'calc(100% - 50px)'
                        : '100%',
                  }"
                  :title="displayContract({ name: record.contractName })"
                  :target="contractTarget(record.contractId)"
                >
                  <strong>{{
                    rowSubject(record as DocumentRow) ===
                    displayContract({ name: record.contractName }, '')
                      ? record.contractId
                        ? '查看关联合同'
                        : '尚未关联合同'
                      : contractReferenceText(
                          record.contractCode,
                          record.contractName,
                          record.contractId,
                        )
                  }}</strong>
                </RelatedLink>
              </div>
            </div>
            <AiReviewStatus
              v-else-if="column.key === 'aiReview'"
              :status="reviewStatus(record as DocumentRow)"
            />
            <RelatedLink
              v-else-if="column.key === 'customer'"
              class="fdm-cell-line"
              :title="record.customerName"
              :target="entityTarget('customer', record.customerId)"
            >
              {{ record.customerName || '未注明' }}
            </RelatedLink>
            <span v-else-if="column.key === 'company'">{{
              directory?.companies.find(
                (item) => item.companyId === record.companyId,
              )?.companyName ??
              record.companyName ??
              (record.companyId ? `公司 #${record.companyId}` : '待补齐')
            }}</span>
            <div v-else-if="column.key === 'action'">
              <Space wrap size="small">
                <Button
                  v-if="
                    !readOnly &&
                    documentListNextStep(effectiveKind, record as DocumentRow)
                      .action
                  "
                  type="link"
                  @click="quickAction(record as DocumentRow)"
                >
                  {{
                    documentListNextStep(effectiveKind, record as DocumentRow)
                      .action?.title
                  }}
                </Button>
                <Button type="link" @click="openRow(record as DocumentRow)">
                  {{ isIntake ? '查看申请' : '查看详情' }}
                </Button>
                <Button
                  v-if="
                    !readOnly &&
                    effectiveKind === 'receipts' &&
                    !record.standaloneId &&
                    !record.blockReasons?.length &&
                    canCancelReceipt(record.record, record.allowedActions)
                  "
                  type="link"
                  danger
                  @click="cancelReceipt(record as DocumentRow)"
                >
                  撤销登记
                </Button>
              </Space>
              <div
                v-if="
                  !readOnly &&
                  documentListNextStep(effectiveKind, record as DocumentRow)
                    .hint
                "
                class="text-muted-foreground px-3 text-xs"
              >
                {{
                  documentListNextStep(effectiveKind, record as DocumentRow)
                    .hint
                }}
              </div>
            </div>
            <Tag v-else-if="column.key === 'status'">
              {{ cell(record as DocumentRow, String(column.key)) }}
</Tag><span
              v-else
              class="fdm-cell-line"
              :title="cell(record as DocumentRow, String(column.key))"
              >{{ cell(record as DocumentRow, String(column.key)) }}</span>
          </template>
        </Table>
      </Space>
</Card><BusinessDocumentDetail
      :id="selectedStandaloneId"
      :open="Boolean(selectedStandaloneId) && routeActive"
      :kind="effectiveKind"
      :read-only="readOnly"
      @close="closeDetail"
      @updated="refreshDocuments"
    /><RecordDetail
      :open="detailOpen && routeActive"
      :kind="effectiveKind"
      :row="selectedRow"
      :read-only="readOnly"
      @close="closeDetail"
      @updated="refreshDocuments"
    /><DocumentAction
      :open="actionOpen && routeActive"
      :kind="actionKind"
      :action="selectedAction"
      :row="actionRow"
      :source="actionSource"
      :contract-id="actionContractId"
      :sales-channel="salesChannel"
      :lock-contract="Boolean(actionContractId)"
      @close="actionOpen = false"
      @updated="actionSaved"
    />
  </Page>
</template>
