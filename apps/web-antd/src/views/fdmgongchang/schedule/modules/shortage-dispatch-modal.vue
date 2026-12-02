<script setup lang="ts">
import type { ShortageDispatchSeed } from '../../shared/schedule';

import type { FdmgongchangOrderSplitApi as Api } from '#/api/fdmgongchang/schedule';

import { computed, nextTick, ref, watch } from 'vue';

import { Alert, Button, Input, InputNumber, message, Select, Spin, Tag } from 'ant-design-vue';

import { previewOrderSplit, releaseOrderSplit } from '#/api/fdmgongchang/schedule';
import { newIdempotencyKey } from '#/api/fdmplatform';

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
const groups = computed(() => [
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
].filter((group) => group.candidates.length > 0));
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
        <section v-if="shortage" class="rounded-lg border border-border bg-muted/30 p-4" aria-label="订单良品缺口">
          <h3 class="m-0 break-words text-base font-semibold">{{ productName }}</h3>
          <p v-if="productCode" class="mb-0 mt-1 break-words text-sm text-muted-foreground">{{ productCode }}</p>
          <dl class="mb-0 mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div class="rounded-md border border-border bg-card p-2 sm:p-3">
              <dt class="text-sm text-muted-foreground">订单应交</dt>
              <dd class="m-0 mt-1 text-base font-semibold tabular-nums">{{ formatQty(shortage.orderQuantity) }} {{ unit }}</dd>
            </div>
            <div class="rounded-md border border-border bg-card p-2 sm:p-3">
              <dt class="text-sm text-muted-foreground">已达成良品</dt>
              <dd class="m-0 mt-1 text-base font-semibold tabular-nums">{{ formatQty(shortage.fulfilledGoodQuantity) }} {{ unit }}</dd>
            </div>
            <div class="rounded-md border border-border bg-card p-2 sm:p-3">
              <dt class="text-sm text-muted-foreground">在制预计覆盖</dt>
              <dd class="m-0 mt-1 text-base font-semibold tabular-nums">{{ formatQty(shortage.pendingGoodQuantity) }} {{ unit }}</dd>
            </div>
            <div class="rounded-md border border-warning/30 bg-warning/10 p-2 sm:p-3">
              <dt class="text-sm font-semibold">良品净缺口</dt>
              <dd class="m-0 mt-1 text-base font-bold tabular-nums">{{ formatQty(shortage.netGoodShortage) }} {{ unit }}</dd>
            </div>
          </dl>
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
            <div class="grid items-start gap-3 lg:grid-cols-2" aria-labelledby="shortage-stock-heading">
              <section v-for="group in groups" :key="group.title" class="rounded-lg border border-border">
                <h4 class="m-0 rounded-t-lg bg-muted/35 px-4 py-3 text-sm font-semibold">{{ group.title }}</h4>
                <ul class="m-0 max-h-72 list-none divide-y divide-border overflow-auto p-0">
                  <li v-for="stock in group.candidates" :key="stock.stockId" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                    <div class="min-w-0 break-words">
                      <div class="font-medium">{{ stock.stageLabel }} · {{ stock.batchNo || stock.itemCode }}</div>
                      <div class="mt-1 text-sm text-muted-foreground">
                        {{ [stock.batchNo && stock.itemCode, stock.location, stock.side && sideLabels[stock.side]].filter(Boolean).join(' · ') }}
                      </div>
                      <div class="mt-1 text-sm text-muted-foreground">
                        可用 {{ formatQty(stock.available) }} {{ stock.unit }}
                        <template v-if="stock.startProcessLabel || stock.startProcess">
                          · 从{{ stock.startProcessLabel || processLabel(stock.startProcess!) }}接做
                        </template>
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <label :for="`shortage-stock-${stock.stockId}`" class="text-sm">拟用</label>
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
                  </li>
                </ul>
              </section>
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
            <ol v-if="preview.rows.length" aria-label="补产工序清单" class="m-0 list-none divide-y divide-border rounded-lg border border-border p-0">
              <li
                v-for="row in preview.rows"
                :key="row.rowKey"
                class="grid gap-2 px-4 py-3 md:grid-cols-[minmax(10rem,0.7fr)_minmax(8rem,0.45fr)_minmax(0,2fr)]"
              >
                <div>
                  <div class="flex flex-wrap items-center gap-2 font-semibold">
                    <span>{{ row.processLabel || (row.process && processLabel(row.process)) || '订单明细' }}</span>
                    <Tag v-if="row.side" class="m-0">{{ sideLabels[row.side] }}</Tag>
                  </div>
                  <div v-if="row.reason" class="mt-1 text-sm text-muted-foreground">{{ row.reason }}</div>
                </div>
                <div v-if="row.quantity != null" class="tabular-nums">
                  <span class="text-sm text-muted-foreground">{{ row.orderUseQuantity != null || (row.process === 'MIX' && row.output?.mixPlan) ? '本单需用' : '计划产出' }}</span>
                  <b class="ml-2 text-base">{{ formatQty(row.orderUseQuantity ?? row.quantity) }} {{ row.unit }}</b>
                  <template v-if="row.orderUseQuantity != null">
                    <p class="mb-0 mt-1 text-sm text-muted-foreground">
                      {{ row.process === 'SLICE' ? '整板预计开片' : '整批预计出片' }}
                      {{ formatQty(row.quantity) }} {{ row.unit }}
                    </p>
                    <p v-if="num(row.surplusQuantity) > 0" class="mb-0 mt-1 text-sm text-muted-foreground">
                      预计余片 {{ formatQty(row.surplusQuantity) }} {{ row.unit }}，按实际良品报工后入库存
                    </p>
                  </template>
                  <template v-else-if="row.process === 'MIX' && row.output?.mixPlan">
                    <p v-if="row.output.mixPlan.wholeBatchBoards != null" class="mb-0 mt-1 text-sm text-muted-foreground">
                      <template v-if="row.output.recipeBatches != null">{{ formatQty(row.output.recipeBatches) }} 锅 · </template>
                      整锅预计出板 {{ formatQty(row.output.mixPlan.wholeBatchBoards) }} 张
                    </p>
                    <p v-if="num(row.output.mixPlan.surplusBoards) > 0" class="mb-0 mt-1 text-sm text-muted-foreground">
                      预计余板 {{ formatQty(row.output.mixPlan.surplusBoards) }} 张，按实际良品报工后入半成品库存
                    </p>
                  </template>
                  <p v-if="row.output" class="mb-0 mt-1 break-words text-sm text-muted-foreground">
                    {{ materialText({ ...row.output, quantity: undefined }) }}
                  </p>
                </div>
                <ul v-if="row.inputs.length || row.upstreamProcesses.length" class="m-0 list-none space-y-1 break-words p-0 text-sm">
                  <li v-for="(input, index) in row.inputs" :key="index">
                    <span class="font-medium">{{ input.plannedStockId ? '选定库存' : input.requiresUpstreamBatch ? '待上道合格批次' : '计划领料' }}</span>
                    {{ materialText(input) }}
                    <span v-if="input.plannedBatchNo" class="text-muted-foreground"> · 批次 {{ input.plannedBatchNo }}</span>
                  </li>
                  <li v-if="row.upstreamProcesses.length" class="font-medium text-primary">
                    等待{{ row.upstreamProcesses.map(processLabel).join('、') }}报出合格批次后领料
                  </li>
                </ul>
                <details
                  v-if="row.status === 'READY' && row.process && !inputsChanged"
                  class="text-sm md:col-span-3"
                >
                  <summary class="cursor-pointer text-primary">
                    调整任务
                    <span class="ml-1 text-muted-foreground">
                      · {{ taskDraft(row).workDate || '未定日期' }} · {{ workerSummary(row) }}
                    </span>
                  </summary>
                  <div class="mt-2 grid gap-3 rounded-md bg-muted/30 p-3 md:grid-cols-[minmax(9rem,1fr)_minmax(12rem,1.3fr)_minmax(12rem,1.5fr)]">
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
                </details>
              </li>
            </ol>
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
