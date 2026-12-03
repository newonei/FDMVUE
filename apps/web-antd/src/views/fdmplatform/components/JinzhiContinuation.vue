<script setup lang="ts">
import type {
  JinzhiContinuation,
  JinzhiContinuationItem,
  JinzhiHistoricalRequest,
} from '#/api/fdmplatform/jinzhi-continuation';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  message,
  Modal,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import { newIdempotencyKey } from '#/api/fdmplatform';
import {
  confirmJinzhiPurchaseCoverage,
  getJinzhiContinuation,
  submitJinzhiHistoricalApproval,
} from '#/api/fdmplatform/jinzhi-continuation';

import { errorText, money } from '../data';
import LegacyDetail from '../legacy/LegacyDetail.vue';
import { historicalApprovalLabel } from '../purchase/request-approval';
import DocumentApprovalPanel from './DocumentApprovalPanel.vue';

const props = defineProps<{
  contractId: string;
  disabled?: boolean;
  version: number;
}>();
const emit = defineEmits<{
  openOrder: [orderId: string];
  openTab: [tab: 'delivery' | 'finance' | 'purchase'];
  refresh: [];
}>();

type Selection =
  | {
      contractVersion: number;
      kind: 'approval';
      request: JinzhiHistoricalRequest;
    }
  | { contractVersion: number; kind: 'coverage' };

const expanded = ref(false);
const data = ref<JinzhiContinuation | null>();
const loading = ref(false);
const loadError = ref('');
const original = ref<string>();
const approvalRequest = ref<string>();
const selection = ref<Selection>();
const handoffConfirmed = ref(false);
const submitting = ref(false);
const submitError = ref('');
const idempotencyKeys = new Map<string, string>();
let sequence = 0;
let mounted = true;

const quantityColumns: {
  dataIndex: keyof JinzhiContinuationItem;
  title: string;
}[] = [
  { title: '合同量', dataIndex: 'contractQuantity' },
  { title: '已下采购单', dataIndex: 'orderedQuantity' },
  { title: '已到货', dataIndex: 'arrivedQuantity' },
  { title: '已发货', dataIndex: 'shippedQuantity' },
  { title: '待采购', dataIndex: 'remainingToPurchase' },
  { title: '待到货', dataIndex: 'remainingToReceive' },
  { title: '待发货', dataIndex: 'remainingToShip' },
];
const columns = [
  { title: '产品', dataIndex: 'productName' },
  { title: '单位', dataIndex: 'unit' },
  ...quantityColumns,
  { title: '待核对事项', dataIndex: 'issues' },
];
const financeRows = computed(() => {
  const finance = data.value?.finance;
  if (!finance) return [];
  return [
    { label: '已确认回款', value: finance.confirmedReceipts },
    { label: '待确认回款', value: finance.pendingReceipts },
    { label: '未回款金额', value: finance.unpaidAmount },
    { label: '有效开票金额', value: finance.effectiveInvoices },
  ].map(({ label, value }) => ({
    label,
    value: money(value, finance.currency, '待核对'),
  }));
});
const itemById = computed(
  () => new Map(data.value?.items.map((item) => [item.contractItemId, item])),
);
const selectionCurrent = computed(() => {
  const current = data.value;
  const selected = selection.value;
  if (
    !current ||
    !selected ||
    current.contractVersion !== props.version ||
    current.contractVersion !== selected.contractVersion
  )
    return false;
  if (selected.kind === 'coverage')
    return current.purchaseCoverage?.canConfirm === true;
  return current.historicalRequests.some(
    (request) =>
      request.sourceRecordId === selected.request.sourceRecordId &&
      request.sourceSha256 === selected.request.sourceSha256 &&
      request.canSubmit,
  );
});
const maySubmit = computed(
  () =>
    handoffConfirmed.value &&
    selectionCurrent.value &&
    !props.disabled &&
    !loading.value &&
    !loadError.value &&
    !submitting.value,
);
const approvalTarget = computed(() =>
  approvalRequest.value
    ? {
        contractId: props.contractId,
        docType: 'PURCHASE_REQUEST' as const,
        id: approvalRequest.value,
      }
    : undefined,
);

function quantityText(value: unknown) {
  return value === null || value === undefined || value === ''
    ? '待核对'
    : String(value);
}

function historyStatus(request: JinzhiHistoricalRequest) {
  return (
    historicalApprovalLabel(request.approvalStatus) ||
    (request.requestId ? '已提交' : '未补审')
  );
}

async function load() {
  const run = ++sequence;
  loading.value = true;
  loadError.value = '';
  try {
    const result = await getJinzhiContinuation(props.contractId);
    if (run === sequence) data.value = result;
  } catch (error) {
    if (run === sequence) loadError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}

watch(
  () => props.version,
  () => {
    if (expanded.value) void load();
  },
);
watch(expanded, (value) => {
  if (value) void load();
});
onBeforeUnmount(() => {
  mounted = false;
  ++sequence;
});

function choose(request?: JinzhiHistoricalRequest) {
  if (
    props.disabled ||
    loading.value ||
    loadError.value ||
    !data.value ||
    !(request ? request.canSubmit : data.value.purchaseCoverage?.canConfirm) ||
    props.version !== data.value.contractVersion
  )
    return;
  handoffConfirmed.value = false;
  submitError.value = '';
  const contractVersion = data.value.contractVersion;
  selection.value = request
    ? { kind: 'approval', request, contractVersion }
    : { kind: 'coverage', contractVersion };
}

async function submit() {
  const selected = selection.value;
  if (!selected || !maySubmit.value) return;
  const { kind, contractVersion } = selected;
  const key = JSON.stringify(
    kind === 'approval'
      ? [
          props.contractId,
          kind,
          selected.request.sourceRecordId,
          selected.request.sourceSha256,
          contractVersion,
        ]
      : [props.contractId, kind, contractVersion],
  );
  const idempotencyKey = idempotencyKeys.get(key) ?? newIdempotencyKey();
  idempotencyKeys.set(key, idempotencyKey);
  submitting.value = true;
  submitError.value = '';
  try {
    const submission = {
      expectedContractVersion: contractVersion,
      idempotencyKey,
      sourceHandoffConfirmed: true as const,
    };
    await (kind === 'coverage'
      ? confirmJinzhiPurchaseCoverage(props.contractId, submission)
      : submitJinzhiHistoricalApproval(props.contractId, {
          ...submission,
          sourceRecordId: selected.request.sourceRecordId,
          sourceSha256: selected.request.sourceSha256,
        }));
    if (!mounted) return;
    selection.value = undefined;
    message.success(
      kind === 'coverage' ? '已确认已购数量关联' : '已提交历史采购申请补审',
    );
    emit('refresh');
    await load();
  } catch (error) {
    if (mounted) {
      submitError.value = errorText(error);
      await load();
    }
  } finally {
    if (mounted) submitting.value = false;
  }
}

function refresh() {
  emit('refresh');
  void load();
}
</script>

<template>
  <Card
    v-if="!data || data.sourceContract"
    class="jinzhi-continuation"
    size="small"
    title="金智合同接续"
  >
    <template #extra>
      <Button
        type="link"
        size="small"
        :aria-expanded="expanded"
        :disabled="submitting"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起' : '检查未办余额与历史补审' }}
      </Button>
    </template>
    <Space v-if="expanded" direction="vertical" class="continuation-body">
      <Space wrap>
        <span v-if="data?.sourceContract">
          原合同
          {{ data.sourceContract.documentNo || data.sourceContract.recordId }}
          <Tag v-if="data.sourceContract.sourceStatus">
            {{ data.sourceContract.sourceStatus }}
          </Tag>
        </span>
        <Button size="small" :loading="loading" @click="refresh">刷新</Button>
      </Space>
      <Alert v-if="loadError" :message="loadError" type="error" show-icon />
      <span v-else-if="loading && !data" role="status">正在核对未办余额…</span>
      <template v-if="data?.sourceContract">
        <Alert
          v-if="data.issues.length"
          type="warning"
          show-icon
          message="办理前请核对"
        >
          <template #description>
            <ul class="continuation-issues">
              <li v-for="issue in data.issues" :key="issue">{{ issue }}</li>
            </ul>
          </template>
        </Alert>
        <section aria-label="未办余额">
          <h3>未办余额</h3>
          <Table
            :columns="columns"
            :data-source="data.items"
            :loading="loading"
            :pagination="false"
            :scroll="{ x: 900 }"
            size="small"
            row-key="contractItemId"
            :locale="{ emptyText: '无已匹配的合同产品' }"
          >
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex === 'issues'">
                <span
                  v-if="record.issues.length"
                  class="continuation-line-issues"
                >
                  {{ record.issues.join('、') }}
                </span>
                <span v-else>—</span>
              </template>
              <template v-else>{{ quantityText(text) }}</template>
            </template>
          </Table>
          <Descriptions
            v-if="financeRows.length"
            :column="{ xs: 1, sm: 2, xl: 4 }"
            size="small"
            class="continuation-finance"
          >
            <Descriptions.Item
              v-for="item in financeRows"
              :key="item.label"
              :label="item.label"
            >
              {{ item.value }}
            </Descriptions.Item>
          </Descriptions>
          <div v-else class="continuation-finance">财务余额待核对</div>
          <p class="continuation-note">
            核对后可从合同现有入口办理剩余业务。待确认回款在财务确认后计入已回款。
          </p>
          <Space wrap>
            <Button
              size="small"
              :disabled="disabled"
              @click="emit('openTab', 'purchase')"
            >
              查看采购履约
            </Button>
            <Button
              size="small"
              :disabled="disabled"
              @click="emit('openTab', 'delivery')"
            >
              查看出库发货
            </Button>
            <Button
              size="small"
              :disabled="disabled"
              @click="emit('openTab', 'finance')"
            >
              查看收款与开票
            </Button>
          </Space>
        </section>
        <section v-if="data.purchaseCoverage" aria-label="已购数量关联">
          <h3>已购数量关联</h3>
          <ul
            v-if="data.purchaseCoverage.lines.length"
            class="continuation-requests"
          >
            <li
              v-for="line in data.purchaseCoverage.lines"
              :key="`${line.requestItemId}:${line.purchaseOrderLineId}`"
            >
              <strong>{{
                itemById.get(line.contractItemId)?.productName || '合同产品'
              }}</strong>
              {{ quantityText(line.quantity) }}
              {{ itemById.get(line.contractItemId)?.unit }} · 采购申请
              {{ line.requestCode || line.requestId }}
              · 已购订单
              <Button
                v-if="data.purchaseCoverage.confirmed"
                type="link"
                size="small"
                :disabled="disabled"
                @click="emit('openOrder', line.purchaseOrderId)"
              >
                {{ line.purchaseOrderCode || line.purchaseOrderId }}
              </Button>
              <template v-else>
                {{ line.purchaseOrderCode || line.purchaseOrderId }}
              </template>
            </li>
          </ul>
          <p
            v-if="data.purchaseCoverage.blockingReason"
            class="continuation-note"
          >
            {{ data.purchaseCoverage.blockingReason }}
          </p>
          <p v-if="data.purchaseCoverage.confirmed" class="continuation-note">
            <Tag color="success">已关联</Tag>
            如有未收货数量，可从采购单继续收货。
          </p>
          <Button
            v-else-if="data.purchaseCoverage.canConfirm"
            size="small"
            :disabled="
              disabled ||
              loading ||
              !!loadError ||
              version !== data.contractVersion
            "
            @click="choose()"
          >
            确认已购数量
          </Button>
        </section>
        <section aria-label="历史采购申请补审">
          <h3>历史采购申请补审</h3>
          <p v-if="!data.historicalRequests.length" class="continuation-note">
            当前无历史补审记录
          </p>
          <ul v-else class="continuation-requests">
            <li
              v-for="request in data.historicalRequests"
              :key="request.sourceRecordId"
            >
              <Space wrap>
                <strong>{{
                  request.sourceNumber || request.sourceRecordId
                }}</strong>
                <span v-if="request.sourceStatus">金智原状态 {{ request.sourceStatus }}</span>
                <Tag>{{ historyStatus(request) }}</Tag>
                <Button
                  type="link"
                  size="small"
                  @click="original = request.sourceRecordId"
                >
                  查看金智原单
                </Button>
                <Button
                  v-if="request.requestId && request.approvalInstanceKey"
                  type="link"
                  size="small"
                  @click="approvalRequest = request.requestId"
                >
                  查看审批流程
                </Button>
                <Button
                  v-if="request.canSubmit"
                  size="small"
                  :disabled="
                    disabled ||
                    loading ||
                    !!loadError ||
                    version !== data.contractVersion
                  "
                  @click="choose(request)"
                >
                  发起历史补审
                </Button>
              </Space>
              <p
                v-if="!request.canSubmit && request.blockingReason"
                class="continuation-note"
              >
                {{ request.blockingReason }}
              </p>
            </li>
          </ul>
        </section>
      </template>
    </Space>
  </Card>
  <LegacyDetail
    v-if="original"
    :native-source="{ kind: 'CONTRACT', nativeId: contractId }"
    :related-record-id="original"
    :open="true"
    @close="original = undefined"
  />
  <Modal
    :open="!!approvalRequest"
    :footer="null"
    :z-index="2100"
    title="历史采购申请审批流程"
    @cancel="approvalRequest = undefined"
  >
    <DocumentApprovalPanel
      v-if="approvalTarget"
      :target="approvalTarget"
      @changed="refresh"
    />
  </Modal>
  <Modal
    :open="!!selection"
    :closable="!submitting"
    :keyboard="!submitting"
    :mask-closable="!submitting"
    :confirm-loading="submitting"
    :ok-button-props="{ disabled: !maySubmit }"
    :cancel-button-props="{ disabled: submitting }"
    :z-index="2100"
    :title="
      selection?.kind === 'coverage'
        ? '确认已购数量关联'
        : '确认发起历史采购申请补审'
    "
    :ok-text="selection?.kind === 'coverage' ? '确认关联' : '确认提交审批'"
    @cancel="!submitting && (selection = undefined)"
    @ok="submit"
  >
    <Space v-if="selection" direction="vertical" class="continuation-body">
      <p v-if="selection.kind === 'coverage'" class="continuation-note">
        系统会将上方已购采购单明细与对应的采购申请明细关联，占用相应待派数量。
        关联后，未收货部分沿用原采购单办理。
      </p>
      <p v-else class="continuation-note">
        原采购申请
        {{
          selection.request.sourceNumber || selection.request.sourceRecordId
        }}。 提交后会按 FDM
        审批规则发起流程并通知审批人。审批通过后，此申请仍保留为历史记录，采购派单和转采购单入口继续禁用。
      </p>
      <Checkbox v-model:checked="handoffConfirmed" :disabled="submitting">
        <template v-if="selection.kind === 'coverage'">
          我已核对金智已采购单及对应数量，确认该部分采购已移交
          FDM，避免重复采购。
        </template>
        <template v-else>
          我已核对该单在金智的当前审批节点，确认金智端停止办理且此单已移交
          FDM，避免两端同时审核。
        </template>
      </Checkbox>
      <Alert v-if="submitError" :message="submitError" show-icon type="error" />
      <Alert
        v-if="!selectionCurrent && !loading && !submitError"
        message="合同或原采购申请已更新，请关闭此窗口并核对最新信息。"
        show-icon
        type="warning"
      />
    </Space>
  </Modal>
</template>

<style scoped>
.continuation-body {
  width: 100%;
}

.continuation-body h3 {
  margin: 4px 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.continuation-issues {
  padding-inline-start: 18px;
  margin: 0;
  list-style: disc;
}

.continuation-finance {
  margin-top: 12px;
}

.continuation-note {
  margin: 0 0 8px;
  line-height: 1.6;
}

.continuation-finance + .continuation-note {
  margin-top: 8px;
}

.continuation-requests {
  display: grid;
  gap: 8px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.continuation-line-issues {
  display: inline-block;
  min-width: 100px;
}
</style>
