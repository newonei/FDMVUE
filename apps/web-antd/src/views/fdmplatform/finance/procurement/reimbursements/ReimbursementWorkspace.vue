<script setup lang="ts">
import type { ReimbursementView } from './workspace';

import type {
  ExpenseContext,
  ReimbursementGroup,
} from '#/api/fdmplatform/expense';
import type { ProcurementFinanceRecord } from '#/api/fdmplatform/procurement-finance';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { InspectionPanel, Plus, RefreshCw } from '@vben/icons';
import { formatDate } from '@vben/utils';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Select,
  Table,
  Tag,
} from 'ant-design-vue';

import { getExpenseContext, getExpensePage } from '#/api/fdmplatform/expense';
import AiReviewStatus from '#/views/fdmaicheck/components/AiReviewStatus.vue';
import { useAiReviewStatuses } from '#/views/fdmaicheck/components/useAiReviewStatuses';

import { useInMergedView } from '../../../components/merged-view';
import { errorText, expenseCategories } from '../../../data';
import { documentLabel } from '../../../document-label';
import BusinessDocumentDetail from '../../../documents/BusinessDocumentDetail.vue';
import {
  contractTarget,
  withoutDetailQuery,
} from '../../../documents/navigation';
import RelatedLink from '../../../documents/RelatedLink.vue';
import { useOwnedRoute } from '../../../documents/useOwnedRoute';
import { useRouteOwner } from '../../../documents/useRouteOwner';
import FinanceDocument from '../components/FinanceDocument.vue';
import { expenseStatus } from '../model';
import ExpenseSummaryPanel from './ExpenseSummaryPanel.vue';
import { reimbursementGroupLabels } from './groups';
import {
  expenseAction,
  expenseMoney,
  expensePayment,
  reimbursementQuery,
  reimbursementViews,
} from './workspace';

const props = withDefaults(
  defineProps<{
    department?: string;
    initialGroup?: ReimbursementGroup;
    /** 外贸、内销只办报销本身；付款与成本归集归采购、财务。 */
    payable?: boolean;
  }>(),
  { department: '财务管理', initialGroup: undefined, payable: true },
);
const inMergedView = useInMergedView();
const route = useOwnedRoute();
const router = useRouter();
const active = useRouteOwner();
const view = ref<ReimbursementView>('all');
const keyword = ref('');
const search = ref('');
const page = ref(1);
const pageSize = ref(15);
const result = ref<{ list: ProcurementFinanceRecord[]; total: number }>();
const { statusFor, refresh: refreshReviewStatuses } = useAiReviewStatuses(() =>
  active.value
    ? (result.value?.list ?? []).map((row) => ({
        docType: 'REIMBURSEMENT',
        docId: row.standaloneId ?? row.id,
      }))
    : [],
);
const loading = ref(false);
const pageError = ref('');
const me = ref<ExpenseContext>();
const showSummary = ref(false);
const category = ref<string>();
const dateRange = ref<[string, string] | undefined>();
/** 付款只有财务能办，外贸、内销入口的 payable=false 继续生效。 */
const canPay = computed(() => props.payable && me.value?.canPay === true);
const open = ref(false);
const selectedId = ref<string>();
const context = ref<Record<string, unknown>>({});
const contractId = computed(() =>
  typeof route.query.contractId === 'string'
    ? route.query.contractId
    : undefined,
);
const orderId = computed(() =>
  typeof route.query.orderId === 'string' ? route.query.orderId : undefined,
);
const visibleGroups = computed(
  () => new Set(me.value?.visibleReimbursementGroups),
);
const groupOptions = computed(() => [
  { key: 'ALL' as const, label: '全部分类' },
  ...(Object.keys(reimbursementGroupLabels) as ReimbursementGroup[])
    .filter((key) => visibleGroups.value.has(key))
    .map((key) => ({
      key,
      label:
        key === 'CONTRACT'
          ? `${reimbursementGroupLabels[key]}（外贸、内销、采购共用）`
          : reimbursementGroupLabels[key],
    })),
]);
const selectedGroup = ref<'ALL' | ReimbursementGroup>();
const group = computed(() => {
  const selected = selectedGroup.value;
  if (selected === 'ALL' || (selected && visibleGroups.value.has(selected)))
    return selected;
  if (contractId.value || orderId.value) return 'ALL';
  if (props.initialGroup && visibleGroups.value.has(props.initialGroup))
    return props.initialGroup;
  const own = me.value?.reimbursementGroup;
  return own && !me.value?.canAudit && visibleGroups.value.has(own)
    ? own
    : 'ALL';
});
const groupFilter = computed(() =>
  group.value === 'ALL' ? undefined : group.value,
);
const canCreate = computed(
  () =>
    group.value === 'ALL' ||
    group.value === (me.value?.reimbursementGroup ?? 'GENERAL'),
);
const standaloneId = computed(() =>
  typeof route.query.standaloneId === 'string'
    ? route.query.standaloneId
    : undefined,
);
let sequence = 0;
let lastQuery = '';
let disposed = false;
let openedFromRoute = false;
function applicant(record: ProcurementFinanceRecord) {
  return (
    record.applicantName ||
    record.createdByName ||
    (record.createdBy ? `用户 #${record.createdBy}` : '未记录申请人')
  );
}
function dateText(value: unknown) {
  return typeof value === 'number' || typeof value === 'string'
    ? formatDate(value) || '日期待核实'
    : '日期待核实';
}
async function load() {
  if (!active.value) return;
  const params = {
    ...reimbursementQuery(view.value),
    category: category.value,
    from: dateRange.value?.[0],
    group: groupFilter.value,
    to: dateRange.value?.[1],
    contractId: contractId.value,
    orderId: orderId.value,
    keyword: search.value || undefined,
    pageNo: page.value,
    pageSize: pageSize.value,
  };
  const signature = JSON.stringify(params);
  if (signature !== lastQuery) result.value = undefined;
  lastQuery = signature;
  const run = ++sequence;
  loading.value = true;
  pageError.value = '';
  try {
    const value = await getExpensePage(params);
    if (disposed || run !== sequence) return;
    if (!active.value) {
      listNeedsResume = true;
      return;
    }
    const lastPage = Math.max(1, Math.ceil(value.total / pageSize.value));
    if (page.value > lastPage) {
      page.value = lastPage;
      await load();
      return;
    }
    result.value = value;
    void refreshReviewStatuses();
  } catch (error) {
    if (run === sequence && !disposed) pageError.value = errorText(error);
  } finally {
    if (run === sequence && !disposed) loading.value = false;
  }
}
function filter(value: ReimbursementView) {
  showSummary.value = false;
  if (view.value === value) return;
  view.value = value;
  page.value = 1;
  void load();
}
function searchRecords() {
  search.value = keyword.value.trim();
  page.value = 1;
  void load();
}
function create() {
  openedFromRoute = false;
  if (route.query.financeId || standaloneId.value) {
    const query = withoutDetailQuery(route.query);
    delete query.financeId;
    void router.replace({ query });
  }
  selectedId.value = undefined;
  context.value = { contractId: contractId.value, orderId: orderId.value };
  open.value = true;
}
function show(record: ProcurementFinanceRecord) {
  openedFromRoute = false;
  if (record.standaloneId) {
    open.value = false;
    const query = withoutDetailQuery(route.query);
    delete query.financeId;
    void router.push({
      query: { ...query, standaloneId: record.standaloneId },
    });
  } else {
    selectedId.value = record.id;
    context.value = {};
    open.value = true;
  }
}
function close() {
  openedFromRoute = false;
  open.value = false;
  if (!active.value) return;
  const query = withoutDetailQuery(route.query);
  delete query.financeId;
  void router.replace({ query });
}
function clearSource() {
  const query = withoutDetailQuery(route.query);
  delete query.financeId;
  delete query.contractId;
  delete query.orderId;
  void router.replace({ query });
}
let listContext: string | undefined;
let listNeedsResume = false;
let locatedQuery: string | undefined;
watch(
  () => [active.value, contractId.value, orderId.value, group.value],
  () => {
    if (!active.value) return;
    const context = JSON.stringify([
      contractId.value,
      orderId.value,
      group.value,
    ]);
    if (context === listContext) {
      if (listNeedsResume) {
        listNeedsResume = false;
        void load();
      }
      return;
    }
    listContext = context;
    ++sequence;
    open.value = false;
    page.value = 1;
    if (active.value) void load();
  },
  { immediate: true },
);
watch(
  () => [
    active.value,
    route.query.financeId,
    standaloneId.value,
    contractId.value,
    orderId.value,
  ],
  () => {
    if (!active.value) return;
    const key = JSON.stringify([
      route.query.financeId,
      standaloneId.value,
      contractId.value,
      orderId.value,
    ]);
    if (key === locatedQuery) return;
    locatedQuery = key;
    if (
      active.value &&
      !standaloneId.value &&
      typeof route.query.financeId === 'string'
    ) {
      openedFromRoute = true;
      selectedId.value = route.query.financeId;
      context.value = {};
      open.value = true;
    } else if (openedFromRoute || standaloneId.value) {
      openedFromRoute = false;
      open.value = false;
      selectedId.value = undefined;
    }
  },
  { immediate: true, flush: 'post' },
);
onMounted(async () => {
  try {
    me.value = await getExpenseContext();
    // 有待审批的单时，审批人打开就看到自己要办的
    if (me.value.canAudit && view.value === 'all') filter('pending');
  } catch {
    /* 取不到身份时不显示财务操作，列表照常。 */
  }
});
onBeforeUnmount(() => {
  disposed = true;
  ++sequence;
});
</script>

<template>
  <Page>
    <section class="expense-workspace">
      <header class="expense-heading">
        <div v-if="!inMergedView" class="expense-heading-main">
          <span class="expense-heading-icon" aria-hidden="true">
            <InspectionPanel />
          </span>
          <div>
            <h1>费用报销</h1>
            <span v-if="props.department" class="expense-department">
              {{ props.department }}
            </span>
          </div>
        </div>
        <Button
          v-if="canCreate"
          class="expense-create"
          type="primary"
          @click="create"
        >
          <template #icon><Plus aria-hidden="true" /></template>
          新建报销
        </Button>
      </header>
      <Alert v-if="pageError" type="error" :message="pageError" show-icon />
      <Alert
        v-if="contractId || orderId"
        type="info"
        message="正在查看来源合同 / 采购单的费用报销"
        show-icon
      >
        <template #action>
          <Button size="small" @click="clearSource"> 查看全部报销 </Button>
        </template>
      </Alert>
      <section class="expense-records">
        <nav class="expense-views" aria-label="报销分类">
          <button
            v-for="option in groupOptions"
            :key="option.key"
            type="button"
            :aria-pressed="group === option.key"
            :class="{ active: group === option.key }"
            :title="option.key === 'ALL' ? '查看你有权限的各类报销' : undefined"
            @click="selectedGroup = option.key"
          >
            {{ option.label }}
          </button>
        </nav>
        <nav class="expense-views" aria-label="报销状态">
          <button
            v-for="item in reimbursementViews"
            :key="item.key"
            type="button"
            :aria-pressed="!showSummary && view === item.key"
            :class="{ active: !showSummary && view === item.key }"
            @click="filter(item.key)"
          >
            {{ item.label }}
          </button>
          <button
            v-if="me?.canSummarize"
            type="button"
            :aria-pressed="showSummary"
            :class="{ active: showSummary }"
            @click="showSummary = true"
          >
            费用汇总
          </button>
        </nav>
        <ExpenseSummaryPanel
          v-if="showSummary"
          :key="group"
          :group="groupFilter"
        />
        <div
          v-show="!showSummary"
          class="expense-toolbar"
          role="search"
          aria-label="筛选费用报销"
        >
          <Input.Search
            v-model:value="keyword"
            allow-clear
            placeholder="搜索主题或收款人"
            aria-label="搜索主题或收款人"
            @search="searchRecords"
          />
          <Select
            v-model:value="category"
            allow-clear
            class="expense-filter"
            placeholder="费用类别"
            aria-label="费用类别"
            :options="expenseCategories"
            @change="searchRecords"
          />
          <DatePicker.RangePicker
            v-model:value="dateRange"
            value-format="YYYY-MM-DD"
            allow-clear
            @change="searchRecords"
          />
          <div class="expense-toolbar-meta">
            <span class="expense-count" aria-live="polite">
              {{
                loading
                  ? '正在查询…'
                  : result
                    ? `共 ${result.total} 笔报销`
                    : ''
              }}
            </span>
            <Button :loading="loading" @click="load">
              <template #icon><RefreshCw aria-hidden="true" /></template>
              刷新
            </Button>
          </div>
        </div>
        <Table
          v-show="!showSummary"
          :data-source="result?.list ?? []"
          :loading="loading"
          row-key="id"
          size="middle"
          :scroll="{ x: 1135 }"
          :pagination="{
            current: page,
            pageSize,
            total: result?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: ['15', '30', '50'],
          }"
          :columns="[
            { title: '报销单', key: 'subject', width: 210 },
            { title: '合同内部单号', key: 'contracts', width: 155 },
            { title: '申请人 / 日期', key: 'applicant', width: 115 },
            { title: '部门 / 费用归属', key: 'company', width: 135 },
            { title: '报销金额', key: 'amount', width: 130, align: 'right' },
            { title: '审批与付款', key: 'status', width: 145 },
            { title: 'AI 审核', key: 'aiReview', width: 145 },
            { title: '办理', key: 'action', width: 100, fixed: 'right' },
          ]"
          @change="
            (value) => {
              page = value.pageSize !== pageSize ? 1 : (value.current ?? 1);
              pageSize = value.pageSize ?? 15;
              load();
            }
          "
        >
          <template #bodyCell="{ column, record: row }">
            <template v-if="column.key === 'subject'">
              <button
                class="expense-subject"
                type="button"
                @click="show(row as ProcurementFinanceRecord)"
              >
                {{ documentLabel(row, '查看报销单') }}
              </button>
              <small v-if="row.code" class="expense-code">{{ row.code }}</small>
              <small v-if="group === 'ALL'">
                {{
                  reimbursementGroupLabels[
                    (row as ProcurementFinanceRecord).reimbursementGroup ??
                      'GENERAL'
                  ]
                }}
              </small>
            </template>
            <template v-else-if="column.key === 'contracts'">
              <ul v-if="row.relatedContracts?.length" class="expense-contracts">
                <li
                  v-for="contract in row.relatedContracts"
                  :key="contract.contractId"
                >
                  <RelatedLink
                    :target="
                      contractTarget(contract.contractId, contract.salesChannel)
                    "
                  >
                    {{ contract.internalOrderNo || '内部单号待补齐' }}
                  </RelatedLink>
                </li>
              </ul>
              <span
                v-else
                class="expense-unlinked"
                aria-label="无可显示的关联合同"
              >
                —
              </span>
            </template>
            <template v-else-if="column.key === 'applicant'">
              <span>{{ applicant(row as ProcurementFinanceRecord) }}</span><small>{{ dateText(row.createdAt) }}</small>
            </template>
            <template v-else-if="column.key === 'company'">
              <span>{{ row.applicantDeptName || '未记录部门' }}</span><small>{{
                row.expenseEntitySnapshot?.name || '财务审核时确认'
              }}</small>
            </template>
            <strong
              v-else-if="column.key === 'amount'"
              class="expense-amount"
              >{{ expenseMoney(row.amount, row.currency) }}</strong>
            <div v-else-if="column.key === 'status'" class="expense-status">
              <Tag
                :color="
                  row.status === 'APPROVED'
                    ? 'green'
                    : row.status === 'SUBMITTED'
                      ? 'blue'
                      : row.status === 'REJECTED'
                        ? 'orange'
                        : undefined
                "
              >
                {{ expenseStatus(row) }}
              </Tag>
              <Tag
                :color="expensePayment(row as ProcurementFinanceRecord).color"
              >
                {{ expensePayment(row as ProcurementFinanceRecord).label }}
              </Tag>
              <small
                v-if="
                  expensePayment(row as ProcurementFinanceRecord).unpaid !==
                  undefined
                "
              >
                未付
                {{
                  expenseMoney(
                    expensePayment(row as ProcurementFinanceRecord).unpaid,
                    row.currency,
                  )
                }}
              </small>
            </div>
            <AiReviewStatus
              v-else-if="column.key === 'aiReview'"
              :status="statusFor('REIMBURSEMENT', row.standaloneId ?? row.id)"
            />
            <Button
              v-else-if="column.key === 'action'"
              type="link"
              @click="show(row as ProcurementFinanceRecord)"
            >
              {{ expenseAction(row as ProcurementFinanceRecord, canPay) }}
            </Button>
          </template>
          <template #emptyText>
            <Empty
              :description="
                loading
                  ? '正在读取报销单'
                  : pageError
                    ? '查询未完成，请重试'
                    : '当前条件下没有报销单'
              "
            />
          </template>
        </Table>
      </section>
    </section>
    <FinanceDocument
      :open="open && active"
      type="REIMBURSEMENT"
      :hide-payment="!canPay"
      :record-id="selectedId"
      :context="context"
      @close="close"
      @updated="load"
    />
    <BusinessDocumentDetail
      :id="standaloneId"
      :open="Boolean(standaloneId) && active"
      @close="close"
      @updated="load"
    />
  </Page>
</template>

<style scoped>
.expense-filter {
  min-width: 140px;
}

.expense-workspace {
  display: grid;
  gap: 16px;
}

.expense-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 0;
  padding: 8px 0 4px;
}

.expense-heading-main {
  display: flex;
  gap: 12px;
  align-items: center;
}

.expense-heading-icon {
  display: grid;
  flex: 0 0 44px;
  place-items: center;
  width: 44px;
  height: 44px;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
  border-radius: 12px;
}

.expense-heading h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 650;
  line-height: 1.25;
}

.expense-department {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.expense-create {
  margin-inline-start: auto;
}

.expense-workspace :deep(.ant-btn-icon svg) {
  width: 16px;
  height: 16px;
  vertical-align: middle;
}

.expense-records {
  overflow: hidden;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 12px;
}

.expense-views {
  display: flex;
  gap: 6px;
  padding: 12px 16px;
  overflow-x: auto;
  border-bottom: 1px solid hsl(var(--border));
}

.expense-views button {
  flex-shrink: 0;
  padding: 6px 10px;
  color: hsl(var(--muted-foreground));
  cursor: pointer;
  border-radius: 6px;
}

.expense-views button:hover {
  background: hsl(var(--accent));
}

.expense-views button.active {
  font-weight: 600;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
}

.expense-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
}

.expense-toolbar :deep(.ant-input-search) {
  max-width: 370px;
}

.expense-toolbar-meta {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-inline-start: auto;
}

.expense-count,
.expense-unlinked {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.expense-subject {
  display: block;
  max-width: 100%;
  font-weight: 600;
  color: hsl(var(--primary));
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.expense-subject:hover {
  text-decoration: underline;
}

.expense-contracts {
  display: grid;
  gap: 4px;
  padding: 0;
  margin: 0;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  list-style: none;
}

.expense-code {
  overflow-wrap: anywhere;
}

.expense-records small {
  display: block;
  margin-top: 5px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.expense-amount {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.expense-status {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}

.expense-status small {
  margin-top: 0;
}

.expense-records :deep(.ant-pagination) {
  margin-right: 20px;
  margin-left: 20px;
}

@media (width <= 640px) {
  .expense-heading {
    align-items: flex-start;
  }

  .expense-heading h1 {
    font-size: 22px;
  }

  .expense-toolbar :deep(.ant-input-search) {
    max-width: none;
  }

  .expense-toolbar-meta {
    justify-content: space-between;
    width: 100%;
    margin-inline-start: 0;
  }
}
</style>
