<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import type { ApprovalDocType } from '#/api/fdmplatform/document-approval';
import type {
  MyApprovalRow,
  MyApprovalScope,
} from '#/api/fdmplatform/my-approvals';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
} from 'ant-design-vue';

import { getMyApprovals } from '#/api/fdmplatform/my-approvals';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';

import DocumentApprovalPanel from '../components/DocumentApprovalPanel.vue';
import { errorText } from '../data';
import { useRouteOwner } from '../documents/useRouteOwner';

defineOptions({ name: 'FdmPlatformMyApprovals' });

const scopes: { key: MyApprovalScope; label: string }[] = [
  { key: 'TODO', label: '待我审批' },
  { key: 'DONE', label: '我已处理' },
  { key: 'INITIATED', label: '我发起的' },
  { key: 'COPIED', label: '抄送我的' },
];

const types: Record<ApprovalDocType, string> = {
  PAYMENT: '采购付款',
  PURCHASE_ORDER: '采购单',
  REIMBURSEMENT: '费用报销',
  SALES_CONTRACT: '合同订单',
};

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

const typeOptions = Object.entries(types).map(([value, label]) => ({
  value,
  label,
}));
const statusOptions = Object.entries(statuses).map(([value, item]) => ({
  value,
  label: item.label,
}));
const columns: TableColumnsType<MyApprovalRow> = [
  { key: 'document', title: '单据', width: 280 },
  { key: 'docType', title: '单据类型', width: 105 },
  { dataIndex: 'originatorName', title: '发起人', width: 105 },
  { key: 'approvers', title: '当前审批人', width: 160 },
  { key: 'status', title: '审批状态', width: 120 },
  { key: 'time', title: '时间', width: 165 },
  { key: 'action', title: '操作', width: 110 },
];
const timestampFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  hour12: false,
  timeStyle: 'short',
  timeZone: 'Asia/Shanghai',
});
const pageSize = 20;

const router = useRouter();
const routeActive = useRouteOwner();
const scope = ref<MyApprovalScope>('TODO');
const page = ref(1);
const rows = ref<MyApprovalRow[]>([]);
const total = ref(0);
const partial = ref(false);
const loading = ref(false);
const loadError = ref('');
const filter = ref<{
  docType?: ApprovalDocType;
  keyword: string;
  status?: string;
}>({
  keyword: '',
});
const selected = ref<MyApprovalRow>();
let sequence = 0;

const approvalTarget = computed(
  () =>
    selected.value && {
      approvalId: selected.value.approvalId,
      contractId: selected.value.contractId,
      docType: selected.value.docType,
      id: selected.value.id,
    },
);
const detailLocation = computed(() => {
  const path = selected.value?.detailPath;
  if (!path || !path.startsWith('/') || path.startsWith('//')) return undefined;
  const location = router.resolve(path);
  return location.matched.some((record) => record.path === location.path)
    ? location
    : undefined;
});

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
      keyword: filter.value.keyword.trim() || undefined,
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

function changeScope(key: number | string) {
  const tab = scopes.find((item) => item.key === key);
  if (!tab || tab.key === scope.value) return;
  scope.value = tab.key;
  applyFilters();
}

function changePage(value: number) {
  page.value = value;
  void load();
}

function showDetail(row: MyApprovalRow) {
  selected.value = row;
}

function closeDetail() {
  selected.value = undefined;
}

function openDocument() {
  if (!detailLocation.value) return;
  void router.push(detailLocation.value.fullPath);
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
onBeforeUnmount(() => {
  sequence++;
});
</script>

<template>
  <Page title="我的审批">
    <Card>
      <Tabs :active-key="scope" @change="changeScope">
        <Tabs.TabPane v-for="tab in scopes" :key="tab.key" :tab="tab.label" />
      </Tabs>
      <Space class="mb-4" wrap>
        <Input.Search
          v-model:value="filter.keyword"
          aria-label="搜索审批"
          allow-clear
          :maxlength="100"
          placeholder="搜索单据、单号、发起人"
          style="width: 240px"
          @search="applyFilters"
        />
        <Select
          v-model:value="filter.docType"
          :options="typeOptions"
          aria-label="按单据类型筛选"
          allow-clear
          placeholder="全部单据类型"
          style="width: 150px"
          @change="applyFilters"
        />
        <Select
          v-model:value="filter.status"
          :options="statusOptions"
          aria-label="按审批状态筛选"
          allow-clear
          placeholder="全部审批状态"
          style="width: 150px"
          @change="applyFilters"
        />
        <Button :loading="loading" @click="load">刷新</Button>
      </Space>

      <Alert
        v-if="loadError"
        :message="loadError"
        class="mb-4"
        show-icon
        type="error"
      />
      <Alert
        v-else-if="partial"
        message="当前显示部分审批记录。部分钉钉任务暂未读取，或已超出本次查询范围。"
        class="mb-4"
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
          showSizeChanger: false,
          onChange: changePage,
        }"
        :scroll="{ x: 1020 }"
        row-key="approvalId"
      >
        <template #emptyText>
          {{ loading ? '正在读取审批记录' : '暂无符合条件的审批记录' }}
        </template>
        <template #bodyCell="{ column, record }">
          <div v-if="column.key === 'document'">
            <Button
              class="document-button"
              type="link"
              @click="showDetail(record as MyApprovalRow)"
            >
              {{ record.title }}
            </Button>
            <div v-if="record.docNo || record.ruleName" class="secondary">
              {{ [record.docNo, record.ruleName].filter(Boolean).join(' · ') }}
            </div>
          </div>
          <span v-else-if="column.key === 'docType'">{{
            types[record.docType as ApprovalDocType]
          }}</span>
          <span v-else-if="column.key === 'approvers'">
            {{ record.currentApproverNames.join('、') || '—' }}
          </span>
          <Tag
            v-else-if="column.key === 'status'"
            :color="statuses[record.status]?.color"
          >
            {{ statusLabel(record.status) }}
          </Tag>
          <span v-else-if="column.key === 'time'">
            {{
              dateText(
                record.handledAt ?? record.finishTime ?? record.createTime,
              )
            }}
          </span>
          <Button
            v-else-if="column.key === 'action'"
            size="small"
            :type="record.canAction ? 'primary' : 'default'"
            @click="showDetail(record as MyApprovalRow)"
          >
            {{ record.canAction ? '办理审批' : '查看审批' }}
          </Button>
        </template>
      </Table>
    </Card>

    <FdmResizableDrawer
      :open="!!selected && routeActive"
      :title="selected?.title || '审批详情'"
      resize-key="my-approvals"
      width="min(780px, 96vw)"
      @close="closeDetail"
    >
      <template v-if="selected">
        <Descriptions :column="2" bordered class="mb-4" size="small">
          <Descriptions.Item label="单据类型">
            {{ types[selected.docType] }}
          </Descriptions.Item>
          <Descriptions.Item label="单号">
            {{ selected.docNo || '—' }}
          </Descriptions.Item>
          <Descriptions.Item label="申请人">
            {{ selected.originatorName }}
          </Descriptions.Item>
          <Descriptions.Item label="申请时间">
            {{ dateText(selected.createTime) }}
          </Descriptions.Item>
          <Descriptions.Item
            v-if="selected.ruleName"
            label="审批规则"
            :span="2"
          >
            {{ selected.ruleName }}
          </Descriptions.Item>
        </Descriptions>
        <Button v-if="detailLocation" class="mb-4" @click="openDocument">
          打开原单
        </Button>
        <DocumentApprovalPanel
          :key="selected.approvalId"
          :target="approvalTarget"
          @changed="load"
        />
      </template>
    </FdmResizableDrawer>
  </Page>
</template>

<style scoped>
.document-button {
  height: auto;
  padding: 0;
  text-align: start;
  white-space: normal;
}

.secondary {
  font-size: 12px;
  color: var(--ant-color-text-secondary, #8c8c8c);
}
</style>
