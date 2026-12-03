<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import type { ShortageDispatchSeed } from '../../shared/schedule';

import type { FdmgongchangOrderSplitApi as Api } from '#/api/fdmgongchang/schedule';

import { computed, nextTick, ref, watch } from 'vue';

import { Alert, Button, Input, InputNumber, message, Select, Spin, Table, Tag } from 'ant-design-vue';

import { previewOrderSplit, releaseOrderSplit } from '#/api/fdmgongchang/schedule';
import { newIdempotencyKey } from '#/api/fdmplatform';

import { parameterText } from '../../production-order/manufacturing';
import { num } from '../../production-order/shared';
import { businessError } from '../../shared/business-error';
import FactoryDialog from '../../shared/factory-dialog.vue';
import { materialText, PROCESS_LABELS, TASK_STAGE_LABELS } from '../../shared/schedule';
import { formatQty } from '../../stage-stock/model';

const props = defineProps<{ factoryId?: null | number; seed: ShortageDispatchSeed }>();
const emit = defineEmits<{ released: [id: number] }>();
const open = defineModel<boolean>('open', { required: true });

const preview = ref<Api.Preview>();
const picks = ref<Record<number, number>>({});
const useSuggestedStock = ref(true);
const replenishmentQuantity = ref<number>();
const taskAdjustments = ref<Record<string, Api.TaskAdjustment>>({});
const expandedTaskKeys = ref<string[]>([]);
const inputsChanged = ref(false);
const stale = ref(false);
const adjustmentNotice = ref('');
const previewHeading = ref<HTMLElement>();
const loading = ref(false);
const previewing = ref(false);
const submitting = ref(false);
const loadError = ref('');
const previewError = ref('');
const releaseError = ref('');
const releaseRequest = ref<Api.ReleaseRequest>();
let version = 0;

const shortage = computed(() => preview.value?.shortage);
const hasShortage = computed(() => num(shortage.value?.netGoodShortage) > 0);
const line = computed(() => preview.value?.rows.find((row) => row.itemId === props.seed.itemId));
const productName = computed(() => line.value?.productName || props.seed.productName || `订单明细 #${props.seed.itemId}`);
const productCode = computed(() => line.value?.productCode || props.seed.productCode);
const unit = computed(() => line.value?.orderUnit || props.seed.unit || '成品');
const candidates = computed(() => (preview.value?.stockCandidates ?? []).filter((stock) =>
  stock.itemId === props.seed.itemId && !stock.deliverable));
const stockRows = computed(() => [
  {
    title: '可接做的半成品',
    candidates: candidates.value.filter((stock) => !['BOARD', 'CUT', 'SHEET'].includes(stock.stage)),
  },
  {
    title: '匹配片材',
    candidates: candidates.value.filter((stock) => stock.stage === 'CUT' || stock.stage === 'SHEET')
      .toSorted((a, b) => Number(b.stage === 'CUT') - Number(a.stage === 'CUT')),
  },
  {
    title: '匹配板材',
    candidates: candidates.value.filter((stock) => stock.stage === 'BOARD'),
  },
].flatMap(({ title, candidates }) => candidates.map((stock) => ({ ...stock, group: title }))));
const stockColumns: TableColumnsType<Api.StockCandidate & { group: string }> = [
  { key: 'material', title: '物料类别', width: 142 },
  { key: 'batch', title: '库存批次 / 物料编码' },
  { key: 'location', title: '仓库 / 层面', width: 150 },
  { key: 'process', title: '接做工序', width: 96 },
  { key: 'available', title: '可用量', width: 88 },
  { key: 'planned', title: '计划用量', width: 136 },
];
const taskColumns: TableColumnsType<Api.Row> = [
  { key: 'process', title: '工序', width: 82 },
  { key: 'layer', title: '层面', width: 86 },
  { key: 'color', title: '颜色', width: 128 },
  { key: 'orderUse', title: '本单需用', width: 88 },
  { key: 'yield', title: '预计产出', width: 130 },
  { key: 'surplus', title: '预计余料', width: 124 },
  { key: 'output', title: '产出规格', width: 186 },
  { key: 'inputs', title: '领料 / 上游工序' },
  { key: 'schedule', title: '任务安排', width: 142 },
];
const taskRows = computed(() => (preview.value?.rows ?? []).map((row) => {
  const mix = row.process === 'MIX' ? row.output?.mixPlan : undefined;
  const recipeBatches = mix ? row.output?.recipeBatches : undefined;
  const surplus = row.surplusQuantity ?? mix?.surplusBoards;
  let yieldNote: string | undefined;
  if (recipeBatches !== null && recipeBatches !== undefined) yieldNote = quantityText(recipeBatches, '锅');
  else if (row.orderUseQuantity !== null && row.orderUseQuantity !== undefined)
    yieldNote = row.process === 'SLICE' ? '整板开片' : '整批立切';
  return {
    ...row,
    colors: taskColors(row),
    orderUse: quantityText(row.orderUseQuantity ?? (mix ? row.quantity : undefined), row.unit),
    expectedYield: quantityText(mix ? mix.wholeBatchBoards : row.quantity, row.unit),
    yieldNote,
    surplus: num(surplus) > 0 ? quantityText(surplus, row.unit) : undefined,
  };
}));
const busy = computed(() => loading.value || previewing.value || submitting.value);
const selection = computed<Api.StockSelection[]>(() => Object.entries(picks.value)
  .filter(([, quantity]) => quantity !== 0)
  .map(([id, quantity]) => ({ itemId: props.seed.itemId, stockId: Number(id), quantity })));
const invalidStock = computed(() => !useSuggestedStock.value && selection.value.some(({ stockId, quantity }) => {
  const batch = candidates.value.find((stock) => stock.stockId === stockId);
  const count = Number(quantity);
  return !batch || !Number.isInteger(count) || count <= 0 || count > num(batch.available);
}));
const invalidQuantity = computed(() => replenishmentQuantity.value !== undefined
  && (!Number.isInteger(replenishmentQuantity.value) || replenishmentQuantity.value <= 0
    || replenishmentQuantity.value > num(shortage.value?.netGoodShortage)));
const canPreview = computed(() => !busy.value && hasShortage.value && !invalidStock.value && !invalidQuantity.value);
const canRelease = computed(() => !busy.value && !stale.value && !invalidStock.value && !invalidQuantity.value && !!preview.value?.canRelease
  && preview.value.taskCount > 0 && preview.value.errors.length === 0 && !!releaseRequest.value
  && !preview.value.rows.some((row) => row.status === 'BLOCKED'));
const coverage = computed(() => preview.value?.stockCoverage?.find((stock) => stock.itemId === props.seed.itemId));
const sideLabels = { BACK: '反面层', BOTH: '正反两面', FRONT: '正面层' };
const stageUnits: Record<string, string> = { BOARD: '张', CUT: '片', EMBOSSED: '片', LAMINATED: '片', SHEET: '片' };

function processLabel(process: string) {
  return PROCESS_LABELS[process] || process;
}

function taskColors(row: Api.Row) {
  if (row.stageColor?.trim()) return [parameterText(row.stageColor, row.stageColorName)];
  if (row.side === 'BACK') return [parameterText(row.backColor, row.backColorName)];
  if (row.side === 'FRONT' || row.colorMode === 'SINGLE') return [parameterText(row.frontColor, row.frontColorName)];
  if (row.process && row.colorMode === 'DUAL') {
    return [`正面 ${parameterText(row.frontColor, row.frontColorName)}`, `反面 ${parameterText(row.backColor, row.backColorName)}`];
  }
  return ['—'];
}

function quantityText(quantity: Api.Row['quantity'], unit: Api.Row['unit']) {
  return quantity === null || quantity === undefined ? '—' : [formatQty(quantity), unit].filter(Boolean).join(' ');
}

function toggleTask(rowKey: string) {
  expandedTaskKeys.value = expandedTaskKeys.value.includes(rowKey)
    ? expandedTaskKeys.value.filter((key) => key !== rowKey)
    : [...expandedTaskKeys.value, rowKey];
}

function invalidatePlan(planningInputs = false) {
  stale.value = true;
  if (planningInputs) inputsChanged.value = true;
  previewError.value = '';
  releaseError.value = '';
  releaseRequest.value = undefined;
}

function showSuggestions(result: Api.Preview) {
  picks.value = Object.fromEntries((result.suggestedStockSelections ?? [])
    .filter((suggestion) => suggestion.itemId === props.seed.itemId)
    .map(({ stockId, quantity }) => [stockId, num(quantity)]));
}

function applySuggestions() {
  useSuggestedStock.value = true;
  invalidatePlan(true);
  void prepare();
}

function changeQuantity(stockId: number, quantity: null | number | string) {
  const count = quantity === null ? 0 : Number(quantity);
  if ((picks.value[stockId] ?? 0) === count) return;
  picks.value = { ...picks.value, [stockId]: count };
  useSuggestedStock.value = false;
  invalidatePlan(true);
}

function changeReplenishmentQuantity(value: null | number | string) {
  replenishmentQuantity.value = value === null ? undefined : Number(value);
  invalidatePlan(true);
}

function taskDraft(row: Api.Row): Api.TaskAdjustment {
  return taskAdjustments.value[row.rowKey] ?? {
    rowKey: row.rowKey,
    workDate: row.workDate ?? undefined,
    workerIds: row.workerIds ?? [],
    note: row.note ?? undefined,
  };
}

function updateTask(row: Api.Row, change: Partial<Omit<Api.TaskAdjustment, 'rowKey'>>) {
  taskAdjustments.value[row.rowKey] = { ...taskDraft(row), ...change };
  invalidatePlan();
}

function workerOptions(process: Api.Row['process']) {
  return (preview.value?.workers ?? []).filter((worker) => process && worker.posts.includes(process))
    .map((worker) => ({ value: worker.userId, label: [worker.nickname, worker.team].filter(Boolean).join(' · ') }));
}

function workerSummary(row: Api.Row) {
  const draft = taskAdjustments.value[row.rowKey];
  if (!draft) return row.workerNames?.join('、') || '任务大厅';
  const ids = draft.workerIds ?? [];
  return (preview.value?.workers ?? []).filter((worker) => ids.includes(worker.userId))
    .map((worker) => worker.nickname).join('、') || '任务大厅';
}

async function load() {
  const current = ++version;
  loading.value = true;
  previewing.value = false;
  submitting.value = false;
  preview.value = undefined;
  picks.value = {};
  useSuggestedStock.value = true;
  replenishmentQuantity.value = undefined;
  taskAdjustments.value = {};
  expandedTaskKeys.value = [];
  inputsChanged.value = false;
  adjustmentNotice.value = '';
  loadError.value = '';
  invalidatePlan();
  try {
    await requestPlan(current);
  } catch {
    if (current === version) loadError.value = '补单预览加载失败，请重试。';
  } finally {
    if (current === version) loading.value = false;
  }
}

watch([open, () => props.factoryId, () => props.seed.orderId, () => props.seed.itemId], ([isOpen]) => {
  if (isOpen) void load();
  else ++version;
}, { immediate: true });

async function requestPlan(current: number) {
  const productionOrderIds = [props.seed.orderId];
  const shortageItemId = props.seed.itemId;
  const stockSelections = useSuggestedStock.value ? [] : selection.value;
  const requestedAdjustments = Object.values(taskAdjustments.value);
  const adjustAfterPlanning = inputsChanged.value && requestedAdjustments.length > 0;
  let options: Api.ReplenishmentOptions = {
    autoReplenish: true,
    useSuggestedStock: useSuggestedStock.value,
    replenishmentQuantity: replenishmentQuantity.value,
    taskAdjustments: adjustAfterPlanning ? [] : requestedAdjustments,
  };
  const fetchPlan = (requestOptions: Api.ReplenishmentOptions) =>
    previewOrderSplit(productionOrderIds, stockSelections, shortageItemId, requestOptions);
  let result = await fetchPlan(options);
  if (current !== version || !open.value) return;
  if (adjustAfterPlanning) {
    const rowKeys = new Set(result.rows.filter((row) => row.status === 'READY').map((row) => row.rowKey));
    const retained = requestedAdjustments.filter((edit) => rowKeys.has(edit.rowKey));
    if (retained.length > 0) {
      options = { ...options, taskAdjustments: retained };
      result = await fetchPlan(options);
      if (current !== version || !open.value) return;
    }
    taskAdjustments.value = Object.fromEntries(retained.map((edit) => [edit.rowKey, edit]));
    adjustmentNotice.value = retained.length === requestedAdjustments.length
      ? ''
      : '工序方案已变更，已取消原方案中不再需要的工序调整。';
  }
  preview.value = result;
  expandedTaskKeys.value = expandedTaskKeys.value.filter((key) =>
    result.rows.some((row) => row.rowKey === key && row.status === 'READY' && row.process));
  if (useSuggestedStock.value) showSuggestions(result);
  stale.value = false;
  inputsChanged.value = false;
  releaseRequest.value = {
    productionOrderIds,
    shortageItemId,
    stockSelections,
    ...options,
    previewKey: result.previewKey,
    requestId: newIdempotencyKey(),
  };
}

async function prepare() {
  if (!canPreview.value) return;
  const current = ++version;
  invalidatePlan();
  previewing.value = true;
  try {
    await requestPlan(current);
    if (current !== version || !open.value) return;
    await nextTick();
    previewHeading.value?.focus({ preventScroll: true });
    previewHeading.value?.scrollIntoView?.({ block: 'nearest' });
  } catch {
    if (current === version) {
      previewError.value = '工序预览加载失败，当前调整已保留，请重试。';
    }
  } finally {
    if (current === version) previewing.value = false;
  }
}

async function release() {
  if (!canRelease.value || !releaseRequest.value) return;
  const current = version;
  submitting.value = true;
  releaseError.value = '';
  try {
    const result = await releaseOrderSplit(releaseRequest.value);
    if (current !== version || !open.value) return;
    message.success(`已下发 ${result.tasks} 道补产工序任务`);
    if (result.warnings?.length) message.warning(result.warnings.join('；'));
    open.value = false;
    emit('released', result.scheduleId);
  } catch (error) {
    if (current !== version) return;
    const { code, msg } = businessError(error);
    if (code >= 1_000_000_000 || /预览过期|重新预览/.test(msg)) {
      invalidatePlan();
      releaseError.value = `${msg}。请重新预览工序。`;
    } else {
      releaseError.value = '暂未收到下发结果。可再次确认，系统会沿用本次提交编号。';
    }
  } finally {
    if (current === version) submitting.value = false;
  }
}
</script>

<template>
  <FactoryDialog
    v-model:open="open"
    :busy="submitting"
    :title="`一键补单 · ${seed.orderNo}`"
    :width="1360"
    :z-index="2100"
  >
    <div aria-label="一键补单表单" class="space-y-5">
      <div v-if="loading" class="flex items-center gap-3 py-6" role="status">
        <Spin size="small" /> 正在核算良品缺口和匹配库存…
      </div>
      <Alert v-else-if="loadError" :message="loadError" show-icon type="warning">
        <template #action><Button @click="load">重试</Button></template>
      </Alert>
      <template v-else-if="preview">
        <section v-if="shortage" aria-label="订单良品缺口">
          <h3 class="m-0 break-words text-base font-semibold">{{ productName }}</h3>
          <p v-if="productCode" class="mb-0 mt-1 break-words text-sm text-muted-foreground">{{ productCode }}</p>
          <div class="mt-3 overflow-x-auto rounded-md border border-border">
            <table aria-label="良品数量汇总" class="w-full min-w-[26rem] table-fixed border-collapse whitespace-nowrap text-left text-sm">
              <thead class="border-b border-border bg-muted/40">
                <tr>
                  <th class="px-2 py-2 sm:px-3" scope="col">订单应交</th>
                  <th class="border-l border-border px-2 py-2 sm:px-3" scope="col">已达成良品</th>
                  <th class="border-l border-border px-2 py-2 sm:px-3" scope="col">在制预计覆盖</th>
                  <th class="border-l border-border px-2 py-2 sm:px-3" scope="col">良品净缺口</th>
                </tr>
              </thead>
              <tbody class="font-semibold tabular-nums">
                <tr>
                  <td class="px-2 py-2 sm:px-3">{{ quantityText(shortage.orderQuantity, unit) }}</td>
                  <td class="border-l border-border px-2 py-2 sm:px-3">{{ quantityText(shortage.fulfilledGoodQuantity, unit) }}</td>
                  <td class="border-l border-border px-2 py-2 sm:px-3">{{ quantityText(shortage.pendingGoodQuantity, unit) }}</td>
                  <td class="border-l border-border bg-warning/10 px-2 py-2 sm:px-3">{{ quantityText(shortage.netGoodShortage, unit) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <Alert v-if="shortage && !hasShortage" message="这条明细已无需要补单的良品缺口。" show-icon type="success" />
        <Alert v-else-if="!shortage" message="暂时无法核算这条订单明细的良品缺口。" show-icon type="warning">
          <template v-if="preview.errors.length" #description>
            <ul class="m-0 list-disc pl-5"><li v-for="error in preview.errors" :key="error">{{ error }}</li></ul>
          </template>
        </Alert>
        <template v-else>
          <div class="flex flex-wrap items-center gap-3">
            <label for="shortage-replenishment-quantity" class="font-semibold">本次计划补产</label>
            <InputNumber
              id="shortage-replenishment-quantity"
              aria-label="本次计划补产"
              :disabled="busy"
              :max="num(shortage?.netGoodShortage)"
              :min="1"
              :precision="0"
              :value="replenishmentQuantity ?? num(shortage?.netGoodShortage)"
              class="w-28"
              @update:value="(value) => changeReplenishmentQuantity(value ?? null)"
            />
            <span>{{ unit }}</span>
            <span class="text-sm text-muted-foreground">调整数量或用料后，重新计算各道工序的产出。</span>
          </div>
          <Alert v-if="invalidQuantity" message="计划补产数量须为正整数，且不能超过良品净缺口。" show-icon type="warning" />
          <Alert v-if="preview.protectedStock?.length" message="原任务仍有预留库存，不计入本次可用量。" show-icon type="info">
            <template #description>
              <ul class="m-0 list-disc pl-5">
                <li v-for="stock in preview.protectedStock" :key="`${stock.stage}-${stock.itemCode}`">
                  {{ TASK_STAGE_LABELS[stock.stage] || stock.stage }} · {{ stock.itemCode }} ·
                  {{ formatQty(stock.quantity) }} {{ stageUnits[stock.stage] || '件' }}
                </li>
              </ul>
            </template>
          </Alert>
          <details v-if="candidates.length" class="rounded-lg border border-border px-4 py-3">
            <summary id="shortage-stock-heading" class="cursor-pointer font-semibold">
              调整库存批次
              <span class="ml-1 text-sm font-normal text-muted-foreground">
                {{ useSuggestedStock ? '自动选料' : '手动选料' }}
              </span>
            </summary>
            <div class="my-3 flex flex-wrap items-center justify-between gap-2">
              <p class="m-0 text-sm text-muted-foreground">核对批次并填写计划用量。留空或填 0 表示本次不用。</p>
              <Button v-if="!useSuggestedStock" :disabled="busy || invalidQuantity" @click="applySuggestions">恢复自动选料</Button>
            </div>
            <div aria-labelledby="shortage-stock-heading" role="region">
              <Table :columns="stockColumns" :data-source="stockRows" :pagination="false" :scroll="{ x: 840, y: 288 }" bordered row-key="stockId" size="small">
                <template #bodyCell="{ column, record: stock }">
                  <template v-if="column.key === 'material'">
                    <div class="font-medium">{{ stock.group }}</div>
                    <div class="text-xs text-muted-foreground">{{ stock.stageLabel }}</div>
                  </template>
                  <template v-else-if="column.key === 'batch'">
                    <div class="break-words">{{ stock.batchNo || stock.itemCode }}</div>
                    <div v-if="stock.batchNo && stock.batchNo !== stock.itemCode" class="break-words text-xs text-muted-foreground">{{ stock.itemCode }}</div>
                  </template>
                  <template v-else-if="column.key === 'location'">
                    {{ [stock.location, stock.side && sideLabels[stock.side as keyof typeof sideLabels]].filter(Boolean).join(' · ') || '—' }}
                  </template>
                  <template v-else-if="column.key === 'process'">
                    {{ stock.startProcessLabel || (stock.startProcess && processLabel(stock.startProcess)) || '—' }}
                  </template>
                  <template v-else-if="column.key === 'available'">{{ quantityText(stock.available, stock.unit) }}</template>
                  <div v-else-if="column.key === 'planned'" class="flex items-center gap-2">
                    <InputNumber
                      :id="`shortage-stock-${stock.stockId}`"
                      :aria-label="`${stock.batchNo || stock.itemCode} 计划用量`"
                      :disabled="busy"
                      :max="num(stock.available)"
                      :min="0"
                      :precision="0"
                      :value="picks[stock.stockId] || undefined"
                      class="w-24"
                      placeholder="0"
                      @update:value="(value) => changeQuantity(stock.stockId, value ?? null)"
                    />
                    <span>{{ stock.unit }}</span>
                  </div>
                </template>
              </Table>
            </div>
          </details>
          <Alert v-if="invalidStock" message="部分批次可用量已变化，或所填数量无效。请核对用量后再预览。" show-icon type="warning">
              <template #action><Button :disabled="busy || invalidQuantity" @click="applySuggestions">恢复自动选料</Button></template>
          </Alert>
          <Alert v-if="previewError" :message="previewError" show-icon type="warning" />
          <Alert v-if="adjustmentNotice" :message="adjustmentNotice" show-icon type="info" />
          <section aria-labelledby="shortage-preview-heading" class="space-y-3">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="shortage-preview-heading" ref="previewHeading" tabindex="-1" class="m-0 text-base font-semibold">工序预览</h3>
              <span v-if="stale" role="status" class="text-sm text-warning">
                方案已调整，请重新预览。
              </span>
              <span v-else-if="coverage" class="text-sm text-muted-foreground">
                本次补产 {{ formatQty(preview.replenishmentQuantity ?? shortage?.netGoodShortage) }} {{ unit }}
                · 库存已配齐 {{ formatQty(coverage.covered) }} {{ unit }}
              </span>
            </div>
            <Alert v-if="preview.errors.length" message="请处理以下问题后重新预览" show-icon type="warning">
              <template #description>
                <ul class="m-0 list-disc pl-5"><li v-for="error in preview.errors" :key="error">{{ error }}</li></ul>
              </template>
            </Alert>
            <dl v-if="preview.stockPlan?.length" class="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg bg-muted/30 px-4 py-3 text-sm">
              <dt class="font-semibold">计划领用批次</dt>
              <dd v-for="(stock, index) in preview.stockPlan" :key="`${stock.stockId}-${index}`" class="m-0 break-words text-muted-foreground">
                {{ stock.batchNo || stock.itemCode }} · {{ formatQty(stock.quantity) }} {{ stock.unit }}
                <span v-if="stock.side"> · {{ sideLabels[stock.side] }}</span>
              </dd>
            </dl>
            <div v-if="taskRows.length" aria-label="补产工序清单" role="region">
              <Table
                :columns="taskColumns"
                :data-source="taskRows"
                :expanded-row-keys="inputsChanged ? [] : expandedTaskKeys"
                :pagination="false"
                :scroll="{ x: 1200 }"
                :show-expand-column="false"
                bordered
                row-key="rowKey"
                size="small"
              >
                <template #bodyCell="{ column, record: row }">
                  <template v-if="column.key === 'process'">
                    <span class="font-semibold">{{ row.processLabel || (row.process && processLabel(row.process)) || '订单明细' }}</span>
                  </template>
                  <template v-else-if="column.key === 'layer'">
                    <Tag v-if="row.side" class="m-0">{{ sideLabels[row.side as keyof typeof sideLabels] }}</Tag>
                    <span v-else>—</span>
                  </template>
                  <template v-else-if="column.key === 'color'">
                    <div v-for="color in row.colors" :key="color" class="break-words">{{ color }}</div>
                  </template>
                  <template v-else-if="column.key === 'orderUse'">
                    <span class="whitespace-nowrap font-medium tabular-nums">{{ row.orderUse }}</span>
                  </template>
                  <template v-else-if="column.key === 'yield'">
                    <div class="whitespace-nowrap font-medium tabular-nums">
                      {{ row.expectedYield }}
                    </div>
                    <div v-if="row.yieldNote" class="text-xs text-muted-foreground">{{ row.yieldNote }}</div>
                  </template>
                  <template v-else-if="column.key === 'surplus'">
                    <template v-if="row.surplus">
                      <div class="whitespace-nowrap font-medium tabular-nums">{{ row.surplus }}</div>
                      <div class="text-xs text-muted-foreground">按实际良品入库</div>
                    </template>
                    <span v-else>—</span>
                  </template>
                  <template v-else-if="column.key === 'output'">
                    <div class="break-words text-xs">{{ row.output ? materialText({ ...row.output, quantity: undefined }) : '—' }}</div>
                  </template>
                  <template v-else-if="column.key === 'inputs'">
                    <component
                      :is="row.process === 'MIX' && row.inputs.length > 3 ? 'details' : 'div'"
                      v-if="row.inputs.length"
                    >
                      <summary v-if="row.process === 'MIX' && row.inputs.length > 3" class="cursor-pointer text-primary">
                        查看 {{ row.inputs.length }} 项领料
                      </summary>
                      <ul class="m-0 list-none space-y-1 break-words p-0 text-xs">
                        <li v-for="(input, index) in row.inputs" :key="index">
                          <span class="font-medium">{{ input.plannedStockId ? '选定库存' : input.requiresUpstreamBatch ? '待上道合格批次' : '计划领料' }}</span>
                          {{ materialText(input) }}
                          <span v-if="input.plannedBatchNo" class="text-muted-foreground"> · 批次 {{ input.plannedBatchNo }}</span>
                        </li>
                      </ul>
                    </component>
                    <div v-if="row.upstreamProcesses.length" class="text-xs font-medium text-primary" :class="{ 'mt-1': row.inputs.length }">
                      等待{{ row.upstreamProcesses.map(processLabel).join('、') }}报出合格批次后领料
                    </div>
                    <span v-if="!row.inputs.length && !row.upstreamProcesses.length">—</span>
                  </template>
                  <template v-else-if="column.key === 'schedule'">
                    <template v-if="row.status === 'READY' && row.process">
                      <div class="break-words text-xs text-muted-foreground">{{ taskDraft(row as Api.Row).workDate || '未定日期' }} · {{ workerSummary(row as Api.Row) }}</div>
                      <Button
                        v-if="!inputsChanged"
                        :aria-expanded="expandedTaskKeys.includes(row.rowKey)"
                        class="!px-0"
                        size="small"
                        type="link"
                        @click="toggleTask(row.rowKey)"
                      >
                        {{ expandedTaskKeys.includes(row.rowKey) ? '收起调整' : '调整任务' }}
                      </Button>
                    </template>
                    <div v-if="row.reason" class="break-words text-xs text-muted-foreground">{{ row.reason }}</div>
                    <span v-else-if="row.status !== 'READY' || !row.process">{{ row.status === 'DONE' ? '无需下发' : '待核对' }}</span>
                  </template>
                </template>
                <template #expandedRowRender="{ record: row }">
                  <div v-if="!inputsChanged" class="grid max-w-3xl gap-3 text-sm sm:grid-cols-3">
                    <label class="block">
                      <span class="mb-1 block">计划日期</span>
                      <Input
                        type="date"
                        :aria-label="`${row.rowKey} 计划日期`"
                        :disabled="busy"
                        :value="taskDraft(row).workDate ?? ''"
                        @update:value="(value) => updateTask(row, { workDate: value || undefined })"
                      />
                    </label>
                    <label class="block">
                      <span class="mb-1 block">负责人</span>
                      <Select
                        :aria-label="`${row.rowKey} 负责人`"
                        :disabled="busy"
                        :options="workerOptions(row.process)"
                        :value="taskDraft(row).workerIds ?? []"
                        class="w-full"
                        mode="multiple"
                        option-filter-prop="label"
                        placeholder="留空时进入任务大厅"
                        show-search
                        @update:value="(value) => updateTask(row, { workerIds: (value ?? []) as number[] })"
                      />
                    </label>
                    <label class="block">
                      <span class="mb-1 block">任务备注</span>
                      <Input
                        :aria-label="`${row.rowKey} 任务备注`"
                        :disabled="busy"
                        :maxlength="200"
                        :value="taskDraft(row).note ?? ''"
                        @update:value="(value) => updateTask(row, { note: value || undefined })"
                      />
                    </label>
                  </div>
                </template>
              </Table>
            </div>
            <Alert v-if="preview.warnings.length" message="开工前核对" show-icon type="info">
              <template #description>
                <ul class="m-0 list-disc pl-5"><li v-for="warning in preview.warnings" :key="warning">{{ warning }}</li></ul>
              </template>
            </Alert>
          </section>
        </template>
      </template>
    </div>
    <template #footer>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <p v-if="releaseError" class="m-0 mr-auto text-left text-sm text-destructive" role="alert">{{ releaseError }}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <Button :disabled="submitting" size="large" @click="open = false">取消</Button>
          <Button v-if="hasShortage" :disabled="!canPreview" :loading="previewing" size="large" @click="prepare">重新预览</Button>
          <Button v-if="hasShortage" :disabled="!canRelease" :loading="submitting" size="large" type="primary" @click="release">
            确认下发
          </Button>
        </div>
      </div>
    </template>
  </FactoryDialog>
</template>
