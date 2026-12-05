<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import type { Component } from 'vue';

import type {
  ApprovalDocType,
  DocumentApprovalTarget,
  DocumentApprovalView,
} from '#/api/fdmplatform/document-approval';
import type {
  MyApprovalRow,
  MyApprovalScope,
} from '#/api/fdmplatform/my-approvals';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import {
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  Inbox,
  InspectionPanel,
  ListOrdered,
  RefreshCw,
  Search,
  SquareCheckBig,
  SvgWalletIcon,
} from '@vben/icons';

import { Alert, Button, Input, Select, Table, Tag } from 'ant-design-vue';

import {
  getDocumentApproval,
  getInvoiceApprovalDocument,
  getPurchaseRequestApprovalDocument,
  getRefundApprovalDocument,
  getWarehouseApprovalDocument,
} from '#/api/fdmplatform/document-approval';
import { getMyApprovals } from '#/api/fdmplatform/my-approvals';
import ApprovalReminderButton from '#/components/approval-reminder/ApprovalReminderButton.vue';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';
import AiReviewStatus from '#/views/fdmaicheck/components/AiReviewStatus.vue';

import DocumentApprovalPanel from '../components/DocumentApprovalPanel.vue';
import { errorText } from '../data';
import { useRouteOwner } from '../documents/useRouteOwner';
import OriginalDocumentDrawer from './OriginalDocumentDrawer.vue';

defineOptions({ name: 'FdmPlatformMyApprovals' });

const scopes = [
  { key: 'TODO', label: '待我审批', empty: '当前没有待你审批的单据' },
  { key: 'DONE', label: '我已处理', empty: '暂无已处理的审批' },
  { key: 'INITIATED', label: '我发起的', empty: '暂无发起的审批' },
  { key: 'COPIED', label: '抄送我的', empty: '暂无抄送给你的审批' },
] as const;

const types: Record<ApprovalDocType, { icon: Component; label: string }> = {
  SALES_CONTRACT: { icon: BookOpenText, label: '合同订单' },
  SALES_INVOICE: { icon: InspectionPanel, label: '开票记录' },
  STOCK_IN: { icon: Inbox, label: '入库单' },
  STOCK_OUT: { icon: ListOrdered, label: '出库单' },
  PURCHASE_ORDER: { icon: ListOrdered, label: '采购单' },
  PURCHASE_REQUEST: { icon: ListOrdered, label: '采购申请单' },
  REIMBURSEMENT: { icon: InspectionPanel, label: '费用报销' },
  PAYMENT: { icon: SvgWalletIcon, label: '采购付款' },
  CUSTOMER_RECEIPT: { icon: SvgWalletIcon, label: '回款记录' },
  CUSTOMER_REFUND: { icon: SvgWalletIcon, label: '客户退款' },
};
const docTypes = Object.keys(types) as ApprovalDocType[];

const statuses: Record<string, { color: string; label: string }> = {
  AGREED: { color: 'green', label: '已通过' },
  CANCEL_REQUESTED: { color: 'default', label: '撤回处理中' },
  CANCELLED: { color: 'default', label: '已撤回' },
  REFUSED: { color: 'red', label: '已拒绝' },
  RUNNING: { color: 'blue', label: '审批中' },
  STALE: { color: 'default', label: '已失效' },
  STARTING: { color: 'orange', label: '正在发起' },
  TERMINATED: { color: 'default', label: '已撤销' },
};

const statusOptions = Object.entries(statuses).map(([value, item]) => ({
  value,
  label: item.label,
}));

const columns: TableColumnsType<MyApprovalRow> = [
  { key: 'document', title: '单据' },
  { key: 'aiReview', title: 'AI 审核', width: 144 },
  { key: 'originator', title: '发起人', width: 120 },
  { key: 'approvers', title: '当前审批人', width: 158 },
  { key: 'status', title: '审批状态', width: 110 },
  { key: 'time', title: '审批时间', width: 160 },
  { align: 'right', fixed: 'right', key: 'action', title: '操作', width: 164 },
];

const timestampFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  hourCycle: 'h23',
  timeStyle: 'short',
  timeZone: 'Asia/Shanghai',
});
const pageSize = 20;

const routeActive = useRouteOwner();
const route = useRoute();
const router = useRouter();
const scope = ref<MyApprovalScope>('TODO');
const page = ref(1);
const rows = ref<MyApprovalRow[]>([]);
const total = ref(0);
const partial = ref(false);
const loading = ref(false);
const loadError = ref('');
const linkedApprovalError = ref('');
const keywordInput = ref('');
const filter = ref<{
  docType?: ApprovalDocType;
  keyword?: string;
  status?: string;
}>({});
const selected = ref<MyApprovalRow>();
const initialApprovalView = ref<DocumentApprovalView>();
const showOriginal = ref(false);
const detailContent = ref<HTMLElement>();
const approvalPanel = ref<InstanceType<typeof DocumentApprovalPanel>>();
const continuationIndex = ref<number>();
let sequence = 0;
let linkSequence = 0;
interface LinkedApproval {
  approvalId: string;
  docType: ApprovalDocType;
}
const linkedApproval = computed<LinkedApproval | undefined>(() => {
  const { approvalId, docType } = route.query ?? {};
  if (
    typeof approvalId === 'string' &&
    typeof docType === 'string' &&
    Object.hasOwn(types, docType)
  )
    return { approvalId, docType: docType as ApprovalDocType };
  return undefined;
});

const activeScope = computed(() =>
  scopes.find((tab) => tab.key === scope.value)!,
);
const hasFilters = computed(() => Object.values(filter.value).some(Boolean));
const submitting = computed(() => !!approvalPanel.value?.submitting);
const selectedIndex = computed(() =>
  rows.value.findIndex((row) => row.approvalId === selected.value?.approvalId),
);
const nextPending = computed(() => {
  if (continuationIndex.value === undefined || loading.value || loadError.value)
    return undefined;

  const start =
    selectedIndex.value < 0 ? continuationIndex.value : selectedIndex.value + 1;
  const candidates = [
    ...rows.value.slice(start),
    ...rows.value.slice(0, start),
  ];
  return candidates.find(
    (row) => row.canAction && row.approvalId !== selected.value?.approvalId,
  );
});

const approvalTarget = computed(
  () =>
    selected.value && {
      approvalId: selected.value.approvalId,
      contractId: selected.value.contractId,
      docType: selected.value.docType,
      id: selected.value.id,
    },
);

function dateText(value?: number) {
  return value ? timestampFormat.format(value) : '—';
}

function statusLabel(value: string) {
  return statuses[value]?.label ?? value;
}

async function load() {
  if (!routeActive.value) return;
  const run = ++sequence;
  loading.value = true;
  loadError.value = '';
  try {
    const result = await getMyApprovals({
      ...filter.value,
      scope: scope.value,
      pageNo: page.value,
      pageSize,
    });
    if (run !== sequence || !routeActive.value) return;
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
    if (page.value > lastPage) {
      page.value = lastPage;
      await load();
      return;
    }
    rows.value = result.list;
    total.value = result.total;
    partial.value = result.partial;
  } catch (error) {
    if (run === sequence) loadError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  rows.value = [];
  total.value = 0;
  partial.value = false;
  void load();
}

function search(keyword: string) {
  filter.value.keyword = keyword.trim() || undefined;
  applyFilters();
}

function resetFilters() {
  keywordInput.value = '';
  filter.value = {};
  applyFilters();
}

function changeScope(key: MyApprovalScope) {
  if (key === scope.value) return;
  closeDetail();
  scope.value = key;
  applyFilters();
}

function changeType(docType?: ApprovalDocType) {
  if (docType === filter.value.docType) return;
  filter.value.docType = docType;
  applyFilters();
}

function changePage(value: number) {
  page.value = value;
  void load();
}

function resetDetailScroll() {
  void nextTick(() => {
    if (detailContent.value) detailContent.value.scrollTop = 0;
  });
}

function showDetail(row: MyApprovalRow, initialView?: DocumentApprovalView) {
  initialApprovalView.value = initialView;
  selected.value = row;
  showOriginal.value = false;
  continuationIndex.value = undefined;
  resetDetailScroll();
}

function closeDetail() {
  linkSequence++;
  initialApprovalView.value = undefined;
  selected.value = undefined;
  showOriginal.value = false;
  continuationIndex.value = undefined;
  if (routeActive.value && linkedApproval.value) {
    const query = { ...route.query };
    delete query.approvalId;
    delete query.docType;
    void router.replace({ query });
  }
}

async function readLinkedDocument(
  docType: LinkedApproval['docType'],
  approvalId: string,
): Promise<
  Pick<MyApprovalRow, 'contractId' | 'docNo' | 'id' | 'title'> | undefined
> {
  if (docType === 'STOCK_IN' || docType === 'STOCK_OUT') {
    const document = await getWarehouseApprovalDocument(approvalId);
    if (document.docType !== docType)
      throw new Error('仓储审批类型与链接不匹配');
    return {
      id: document.id,
      contractId: document.contractId,
      docNo: document.code,
      title: document.title || document.code || types[docType].label,
    };
  }
  if (docType === 'SALES_INVOICE') {
    const invoice = await getInvoiceApprovalDocument(approvalId);
    if (!invoice.contractId) throw new Error('开票审批缺少关联合同');
    return {
      id: invoice.id,
      contractId: invoice.contractId,
      docNo: invoice.docNo,
      title: invoice.content || invoice.docNo || types[docType].label,
    };
  }
  if (docType === 'CUSTOMER_REFUND') {
    const refund = await getRefundApprovalDocument(approvalId);
    if (!refund.contractId) throw new Error('退款审批缺少关联合同');
    return {
      id: refund.id,
      contractId: refund.contractId,
      docNo: refund.docNo,
      title: refund.customerName
        ? `${refund.customerName}退款`
        : types[docType].label,
    };
  }
  if (docType !== 'PURCHASE_REQUEST') return;
  const request = await getPurchaseRequestApprovalDocument(approvalId);
  if (!request.contractId) throw new Error('采购申请审批记录不完整');
  return {
    id: request.id,
    contractId: request.contractId,
    docNo: request.docNo,
    title: request.name || request.docNo || types[docType].label,
  };
}

async function openLinkedApproval(link?: LinkedApproval) {
  const run = ++linkSequence;
  linkedApprovalError.value = '';
  if (!routeActive.value || !link) return;
  const { approvalId, docType } = link;
  try {
    const [original, view] = await Promise.all([
      readLinkedDocument(docType, approvalId),
      getDocumentApproval({ approvalId, docType, id: '' }),
    ]);
    if (run !== linkSequence || !routeActive.value) return;
    if (view?.approvalId && view.approvalId !== approvalId)
      throw new Error('审批记录与链接不匹配');
    if (view?.docType && view.docType !== docType)
      throw new Error('审批单据类型与链接不匹配');
    const document =
      original ??
      (view?.documentId
        ? {
            contractId: view.contractId ?? undefined,
            docNo: view.documentNo,
            id: view.documentId,
            title:
              view.documentTitle || view.documentNo || types[docType].label,
          }
        : undefined);
    if (!view || !document?.id)
      throw new Error(`${types[docType].label}审批记录不完整`);
    showDetail(
      {
        ...document,
        approvalId,
        docType,
        canAction: view.canAction,
        createTime: view.createTime ?? 0,
        currentApproverNames: view.nodes.flatMap((node) =>
          node.users
            .filter((person) => person.state === 'RUNNING')
            .map((person) => person.name),
        ),
        detailPath: route.fullPath,
        originatorName: view.originator.name,
        status:
          view.status === 'STALE' ? view.status : (view.state ?? view.status),
      },
      { ...view, approvalId },
    );
  } catch (error) {
    if (run === linkSequence) linkedApprovalError.value = errorText(error);
  }
}

function refreshAfterOriginalUpdate(approval?: DocumentApprovalView) {
  if (
    approval?.synchronized &&
    approval.approvalId &&
    approval.approvalId === selected.value?.approvalId
  ) {
    initialApprovalView.value = approval;
    return;
  }
  if (!approval?.synchronized) void approvalPanel.value?.reload();
  void load();
}

function showNeighbor(offset: number) {
  const row = rows.value[selectedIndex.value + offset];
  if (selectedIndex.value >= 0 && row) showDetail(row);
}

function continueApproval() {
  if (nextPending.value) showDetail(nextPending.value);
}

function onApprovalChanged(
  target: DocumentApprovalTarget,
  view: DocumentApprovalView,
) {
  if (selected.value && target.approvalId === selected.value.approvalId) {
    selected.value = {
      ...selected.value,
      canAction: view.canAction,
      status:
        view.status === 'STALE' ? view.status : (view.state ?? view.status),
    };
    if (scope.value === 'TODO' && !view.canAction) {
      continuationIndex.value = Math.max(0, selectedIndex.value);
      resetDetailScroll();
    }
  }
  void load();
}

watch(
  routeActive,
  (active) => {
    if (active) void load();
    else {
      sequence++;
      loading.value = false;
      closeDetail();
    }
  },
  { immediate: true },
);
watch(
  [linkedApproval, routeActive],
  ([link]) => {
    void openLinkedApproval(link);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  sequence++;
  linkSequence++;
});
</script>

<template>
  <Page>
    <main class="approval-workbench">
      <header class="workbench-header">
        <div class="workbench-heading">
          <div class="workbench-icon">
            <SquareCheckBig aria-hidden="true" />
          </div>
          <h1>我的审批</h1>
        </div>
        <Button :loading="loading" @click="load">
          <template #icon>
            <RefreshCw aria-hidden="true" />
          </template>
          刷新
        </Button>
      </header>

      <Alert
        v-if="linkedApprovalError"
        :message="linkedApprovalError"
        show-icon
        type="warning"
      />

      <div class="queue-layout">
        <aside class="category-rail" aria-label="审批分类">
          <nav aria-labelledby="approval-scope-label">
            <h2 id="approval-scope-label">审批范围</h2>
            <div class="category-buttons">
              <button
                v-for="tab in scopes"
                :key="tab.key"
                type="button"
                :aria-pressed="scope === tab.key"
                @click="changeScope(tab.key)"
              >
                {{ tab.label }}
              </button>
            </div>
          </nav>

          <nav aria-labelledby="approval-type-label">
            <h2 id="approval-type-label">单据类型</h2>
            <div class="category-buttons">
              <button
                type="button"
                :aria-pressed="!filter.docType"
                @click="changeType()"
              >
                <Inbox aria-hidden="true" />
                全部单据
              </button>
              <button
                v-for="docType in docTypes"
                :key="docType"
                type="button"
                :aria-pressed="filter.docType === docType"
                @click="changeType(docType)"
              >
                <component :is="types[docType].icon" aria-hidden="true" />
                {{ types[docType].label }}
              </button>
            </div>
          </nav>
        </aside>

        <section class="queue" aria-label="审批列表">
          <header class="queue-heading">
            <h2>{{ activeScope.label }}</h2>
            <div class="queue-count" aria-live="polite">
              <template v-if="loading">正在读取…</template>
              <template v-else-if="!loadError">
                {{ partial ? '已读取' : '共' }} <strong>{{ total }}</strong> 条
              </template>
            </div>
          </header>

          <div class="queue-toolbar">
            <div class="queue-filters" role="search" aria-label="筛选审批">
              <Input.Search
                v-model:value="keywordInput"
                class="keyword-filter"
                aria-label="搜索审批"
                allow-clear
                :maxlength="100"
                placeholder="搜索单据、单号、发起人"
                @search="search"
              />
              <Select
                v-model:value="filter.status"
                :options="statusOptions"
                class="select-filter"
                aria-label="按审批状态筛选"
                allow-clear
                placeholder="全部审批状态"
                @change="applyFilters"
              />
              <Button v-if="hasFilters" type="link" @click="resetFilters">
                重置
              </Button>
            </div>
          </div>

          <Alert
            v-if="loadError"
            :message="loadError"
            class="queue-alert"
            show-icon
            type="error"
          />
          <Alert
            v-else-if="partial"
            message="部分钉钉任务暂未读取，或已超出本次查询范围。"
            class="queue-alert"
            show-icon
            type="warning"
          />

          <Table
            :columns="columns"
            :data-source="rows"
            :loading="loading"
            :pagination="{
              current: page,
              pageSize,
              total,
              hideOnSinglePage: true,
              showSizeChanger: false,
              onChange: changePage,
            }"
            :scroll="{ x: 1044 }"
            row-key="approvalId"
          >
            <template #emptyText>
              <div class="queue-empty">
                <div class="empty-icon">
                  <Inbox aria-hidden="true" />
                </div>
                <strong>
                  {{
                    loading
                      ? '正在读取审批记录'
                      : loadError
                        ? '审批列表加载失败'
                        : partial
                          ? '已读取范围内暂无审批记录'
                          : hasFilters
                            ? '没有符合筛选条件的审批'
                            : activeScope.empty
                  }}
                </strong>
                <Button v-if="!loading && loadError" type="link" @click="load">
                  重新加载
                </Button>
                <Button
                  v-else-if="!loading && hasFilters"
                  type="link"
                  @click="resetFilters"
                >
                  清除筛选
                </Button>
              </div>
            </template>
            <template #bodyCell="{ column, record }">
              <div v-if="column.key === 'document'" class="document-cell">
                <div class="document-icon" :data-type="record.docType">
                  <component
                    :is="types[record.docType as ApprovalDocType].icon"
                    aria-hidden="true"
                  />
                </div>
                <div class="min-w-0">
                  <button
                    class="document-button"
                    type="button"
                    @click="showDetail(record as MyApprovalRow)"
                  >
                    {{ record.title }}
                  </button>
                  <div class="secondary">
                    {{
                      [
                        types[record.docType as ApprovalDocType].label,
                        record.docNo,
                        record.ruleName,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    }}
                  </div>
                </div>
              </div>
              <AiReviewStatus
                v-else-if="column.key === 'aiReview'"
                :status="record.aiReview ?? { state: 'LOAD_ERROR' }"
                show-zero-counts
              />
              <span v-else-if="column.key === 'originator'">
                {{ record.originatorName || '—' }}
              </span>
              <span v-else-if="column.key === 'approvers'" class="approvers">
                {{ record.currentApproverNames.join('、') || '—' }}
              </span>
              <Tag
                v-else-if="column.key === 'status'"
                class="status-tag"
                :color="statuses[record.status]?.color"
              >
                {{ statusLabel(record.status) }}
              </Tag>
              <span
                v-else-if="column.key === 'time'"
                class="secondary item-time"
              >
                {{
                  dateText(
                    record.handledAt ?? record.finishTime ?? record.createTime,
                  )
                }}
              </span>
              <template v-else-if="column.key === 'action'">
                <Button
                  :type="record.canAction ? 'primary' : 'default'"
                  @click="showDetail(record as MyApprovalRow)"
                >
                  {{ record.canAction ? '办理审批' : '查看审批' }}
                </Button>
                <ApprovalReminderButton
                  v-if="scope === 'INITIATED' && record.status === 'RUNNING'"
                  :approval-id="record.approvalId"
                  source="DOCUMENT"
                />
              </template>
            </template>
          </Table>
        </section>
      </div>
    </main>

    <FdmResizableDrawer
      :open="!!selected && routeActive"
      title="审批详情"
      :body-style="{ padding: 0, overflow: 'hidden' }"
      :closable="!submitting && !showOriginal"
      :keyboard="!submitting && !showOriginal"
      :mask-closable="!submitting && !showOriginal"
      resize-key="my-approvals"
      width="min(820px, 100vw)"
      @close="closeDetail"
    >
      <template #extra>
        <Button
          v-if="selected?.id"
          :disabled="submitting || showOriginal"
          class="original-toggle"
          @click="showOriginal = true"
        >
          <template #icon>
            <Search aria-hidden="true" />
          </template>
          打开原单
        </Button>
      </template>

      <div v-if="selected" ref="detailContent" class="detail-scroll">
        <header class="detail-heading">
          <div class="detail-tags">
            <span class="document-type">
              <component
                :is="types[selected.docType].icon"
                aria-hidden="true"
              />
              {{ types[selected.docType].label }}
            </span>
            <Tag class="status-tag" :color="statuses[selected.status]?.color">
              {{ statusLabel(selected.status) }}
            </Tag>
          </div>
          <h2>{{ selected.title }}</h2>

          <dl class="detail-facts">
            <div>
              <dt>单号</dt>
              <dd>{{ selected.docNo || '—' }}</dd>
            </div>
            <div>
              <dt>发起人</dt>
              <dd>{{ selected.originatorName || '—' }}</dd>
            </div>
            <div>
              <dt>发起时间</dt>
              <dd>{{ dateText(selected.createTime) }}</dd>
            </div>
          </dl>

          <nav
            v-if="
              continuationIndex === undefined &&
              selectedIndex >= 0 &&
              rows.length > 1
            "
            class="detail-navigation"
            aria-label="切换审批记录"
          >
            <Button
              aria-label="上一条"
              :disabled="selectedIndex <= 0 || loading || submitting"
              @click="showNeighbor(-1)"
            >
              <template #icon>
                <ChevronLeft aria-hidden="true" />
              </template>
              上一条
            </Button>
            <Button
              aria-label="下一条"
              :disabled="
                selectedIndex >= rows.length - 1 || loading || submitting
              "
              @click="showNeighbor(1)"
            >
              下一条
              <ChevronRight aria-hidden="true" />
            </Button>
          </nav>
        </header>

        <div class="detail-approval">
          <div v-if="continuationIndex !== undefined" class="decision-banner">
            <div role="status" class="decision-status">
              <CircleCheckBig aria-hidden="true" />
              <span>本条已办理</span>
            </div>
            <Button v-if="nextPending" type="primary" @click="continueApproval">
              下一条待办
              <ChevronRight aria-hidden="true" />
            </Button>
            <Button v-else-if="loadError" @click="load">重新读取待办</Button>
            <span v-else-if="loading" class="secondary">正在读取待办…</span>
            <Button v-else @click="closeDetail">返回列表</Button>
          </div>
          <DocumentApprovalPanel
            :key="selected.approvalId"
            ref="approvalPanel"
            :initial-view="initialApprovalView"
            :target="approvalTarget"
            class="workbench-approval-panel"
            @changed="onApprovalChanged"
          />
        </div>
      </div>

      <OriginalDocumentDrawer
        v-if="selected && showOriginal && routeActive"
        :key="selected.approvalId"
        :target="selected"
        @close="showOriginal = false"
        @updated="refreshAfterOriginalUpdate"
      />
    </FdmResizableDrawer>
  </Page>
</template>

<style scoped>
.approval-workbench {
  display: grid;
  gap: 20px;
  max-width: 1600px;
  margin-inline: auto;
}

.workbench-header,
.workbench-heading,
.queue-heading,
.queue-toolbar,
.queue-filters,
.document-cell,
.detail-tags,
.detail-navigation,
.decision-banner,
.decision-status {
  display: flex;
  gap: 12px;
  align-items: center;
}

.workbench-header,
.queue-heading,
.decision-banner {
  flex-wrap: wrap;
  justify-content: space-between;
}

.workbench-header {
  min-height: 56px;
  padding-inline: 4px;
}

.workbench-heading h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 650;
  line-height: 1.2;
}

.workbench-icon,
.document-icon,
.empty-icon {
  display: grid;
  flex: none;
  place-items: center;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 9%);
}

.workbench-icon {
  width: 48px;
  height: 48px;
  font-size: 24px;
  border: 1px solid hsl(var(--primary) / 12%);
  border-radius: 14px;
}

.queue-layout {
  display: grid;
  grid-template-columns: 182px minmax(0, 1fr);
  gap: 14px;
}

.category-rail,
.queue {
  min-width: 0;
  overflow: hidden;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
}

.category-rail {
  padding: 14px 10px;
}

.category-rail nav + nav {
  padding-top: 12px;
  margin-top: 12px;
  border-top: 1px solid hsl(var(--border));
}

.category-rail h2 {
  margin: 0 10px 6px;
  font-size: 12px;
  font-weight: 600;
  color: hsl(var(--muted-foreground));
}

.category-buttons {
  display: grid;
  gap: 3px;
}

.category-buttons button {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 36px;
  padding: 6px 10px;
  text-align: start;
  border-radius: 7px;
}

.category-buttons button :deep(svg) {
  width: 16px;
  height: 16px;
}

.category-buttons button:hover {
  background: hsl(var(--muted));
}

.category-buttons button[aria-pressed='true'] {
  font-weight: 600;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
}

.queue-heading {
  padding: 15px 20px 0;
}

.queue-heading h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 550;
}

.queue-toolbar {
  padding: 12px 20px;
}

.queue-filters {
  flex-wrap: wrap;
}

.keyword-filter {
  width: 280px;
  max-width: 100%;
}

.select-filter {
  width: 144px;
}

.queue-count,
.secondary,
.detail-facts dt {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.queue-count strong {
  margin-inline: 3px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
}

.queue-count {
  white-space: nowrap;
}

.queue-alert {
  margin: 0 20px 12px;
}

.queue :deep(.ant-table-thead > tr > th) {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted));
}

.queue :deep(.ant-table-thead > tr > th:first-child),
.queue :deep(.ant-table-tbody > tr > td:first-child) {
  padding-inline-start: 20px;
}

.queue :deep(.ant-table-thead > tr > th:last-child),
.queue :deep(.ant-table-tbody > tr > td:last-child) {
  padding-inline-end: 20px;
}

.queue :deep(.ant-table-pagination) {
  margin-inline: 20px;
}

.document-icon {
  width: 36px;
  height: 36px;
  font-size: 17px;
  border-radius: 9px;
}

.document-icon[data-type='PAYMENT'] {
  color: light-dark(#087664, #5ddac6);
  background: light-dark(#e3f7f0, #173a36);
}

.document-icon[data-type='REIMBURSEMENT'] {
  color: light-dark(#884a10, #fac687);
  background: light-dark(#fff1de, #3d2b1b);
}

.document-icon[data-type='PURCHASE_ORDER'] {
  color: light-dark(#6d45b1, #d0b4f7);
  background: light-dark(#f1eafa, #332847);
}

.document-button {
  padding: 0;
  font-weight: 600;
  text-align: start;
  overflow-wrap: anywhere;
}

.document-button:hover {
  color: hsl(var(--primary));
}

.document-cell .secondary {
  margin-top: 3px;
  overflow-wrap: anywhere;
}

.approvers {
  overflow-wrap: anywhere;
}

.item-time {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.status-tag {
  padding-inline: 9px;
  margin: 0;
  border-radius: 999px;
}

.queue-empty {
  display: grid;
  gap: 10px;
  justify-items: center;
  padding: 48px 16px 54px;
}

.queue-empty strong {
  color: hsl(var(--muted-foreground));
}

.empty-icon {
  width: 48px;
  height: 48px;
  font-size: 23px;
  border-radius: 14px;
}

.detail-scroll {
  height: 100%;
  padding: 20px;
  overflow: auto;
}

.detail-heading {
  padding: 18px;
  margin-bottom: 14px;
  background: hsl(var(--primary) / 4.5%);
  border: 1px solid hsl(var(--border));
  border-radius: 12px;
}

.detail-heading h2 {
  margin: 8px 0 14px;
  font-size: 22px;
  font-weight: 650;
  overflow-wrap: anywhere;
}

.document-type {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  color: hsl(var(--primary));
}

.detail-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 10px 16px;
  margin: 0;
}

.detail-facts dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}

.detail-navigation {
  gap: 8px;
  justify-content: end;
  margin-top: 12px;
}

.decision-banner {
  padding: 10px 12px;
  margin-bottom: 14px;
  background: hsl(var(--primary) / 6.5%);
  border: 1px solid hsl(var(--primary) / 16%);
  border-radius: 8px;
}

.decision-status {
  gap: 7px;
  font-weight: 600;
}

.decision-status svg {
  color: hsl(var(--primary));
}

.detail-scroll :deep(.ant-btn svg),
.original-toggle :deep(svg),
.workbench-header :deep(.ant-btn svg) {
  display: inline-block;
  width: 1em;
  height: 1em;
  vertical-align: -0.14em;
}

.workbench-icon :deep(svg),
.empty-icon :deep(svg),
.document-icon :deep(svg),
.document-type :deep(svg),
.decision-status :deep(svg) {
  width: 1em;
  height: 1em;
}

.workbench-approval-panel :deep(.approval-actions) {
  position: sticky;
  bottom: -20px;
  z-index: 1;
  padding: 12px 14px;
  margin-inline: -14px;
  background: hsl(var(--card));
  border-top: 1px solid hsl(var(--border));
  box-shadow: 0 -5px 12px hsl(var(--foreground) / 3.5%);
}

@media (max-width: 960px) {
  .queue-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .category-buttons {
    display: flex;
    flex-wrap: wrap;
  }
}

@media (max-width: 640px) {
  .queue-heading,
  .queue-toolbar {
    padding-inline: 12px;
  }

  .keyword-filter {
    width: 100%;
  }

  .detail-scroll {
    padding: 12px;
  }

  .workbench-approval-panel :deep(.approval-actions) {
    bottom: -12px;
  }
}
</style>
