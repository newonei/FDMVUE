<script setup lang="ts">
import type {
  FinishedStockFilter,
  FinishedStockOrderSummary,
  FinishedStockOverview,
} from '#/api/fdmgongchang/production-order';

import { computed, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';

import { Alert, Button, Drawer, Input, Pagination, Result, Spin, Table, Tag } from 'ant-design-vue';

import { getFinishedStockOverview } from '#/api/fdmgongchang/production-order';

import OrderFinishedStockBoard from '../production-order/modules/order-finished-stock-board.vue';
import { dateText, ORDER_STATUS } from '../production-order/shared';
import FactorySwitch from '../shared/factory-switch.vue';
import { useFactory } from '../shared/use-factory';

defineOptions({ name: 'FdmGongchangFinishedStockOverview' });

const filters = [
  { key: 'all', label: '全部进行中', value: 'ALL' },
  { key: 'shortage', label: '成品不足', value: 'SHORTAGE' },
  { key: 'pending', label: '待核对', value: 'PENDING' },
  { key: 'ready', label: '成品齐备', value: 'READY' },
] as const;

const breakdown = [
  { label: '成品不足', value: 'shortageCount' },
  { label: '待核对', value: 'pendingCount' },
  { label: '可配足', value: 'readyCount' },
  { label: '已达量', value: 'completedCount' },
] as const;

const columns = [
  { fixed: 'left' as const, key: 'order', title: '生产订单', width: 220 },
  { key: 'deadline', title: '交期', width: 134 },
  { key: 'status', title: '订单状态', width: 108 },
  { key: 'itemCount', title: '明细数', width: 86 },
  { key: 'coverage', title: '成品覆盖情况' },
  { key: 'action', title: '明细', width: 102 },
];

const factory = useFactory();
const { hasAccessByCodes } = useAccess();
const canHandle = computed(() => hasAccessByCodes(['fdmgongchang:production-order:handle']));
const snapshot = shallowRef<FinishedStockOverview>();
const selected = shallowRef<FinishedStockOrderSummary>();
const searchText = ref('');
const keyword = ref('');
const filter = ref<FinishedStockFilter>('ALL');
const pageNo = ref(1);
const pageSize = ref(20);
const revision = ref(0);
const active = ref(true);
const loading = ref(false);
const error = ref(false);
const factoryError = ref(false);
const updatedAt = ref('');

const rows = computed(() => snapshot.value?.list ?? []);
const emptyText = computed(() => {
  if (loading.value) return '正在核对本厂订单库存…';
  if (filter.value !== 'ALL' || keyword.value) return '没有符合条件的订单';
  return '本厂暂无进行中的订单';
});

async function initialize() {
  factoryError.value = false;
  try {
    await factory.load();
  } catch {
    factoryError.value = true;
  }
}

watch(canHandle, (allowed) => {
  if (allowed && !factory.loaded.value) void initialize();
}, { immediate: true });

watch(
  [canHandle, active, factory.factoryId, keyword, filter, pageNo, pageSize, revision],
  async ([allowed, isActive, factoryId, search, status, page, size], _, onCleanup) => {
    let current = true;
    onCleanup(() => { current = false; });
    if (!allowed || !isActive || factoryId === null) return;
    loading.value = true;
    error.value = false;
    try {
      const result = await getFinishedStockOverview({
        filter: status, keyword: search || undefined, pageNo: page, pageSize: size,
      }, factoryId);
      if (!current) return;
      const lastPage = Math.max(1, Math.ceil(result.total / size));
      pageNo.value = Math.min(page, lastPage);
      if (page > lastPage) return;
      snapshot.value = result;
      updatedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
    } catch {
      if (!current) return;
      snapshot.value = undefined;
      updatedAt.value = '';
      error.value = true;
    } finally {
      if (current) loading.value = false;
    }
  },
);

onActivated(() => { active.value = true; });
onDeactivated(() => {
  active.value = false;
  selected.value = undefined;
});

function search(value: string) {
  pageNo.value = 1;
  keyword.value = value.trim();
}

function selectFilter(value: FinishedStockFilter) {
  pageNo.value = 1;
  filter.value = value;
}

function changePage(page: number, size: number) {
  pageNo.value = pageSize.value === size ? page : 1;
  pageSize.value = size;
}

function openDetails(id: number) {
  selected.value = rows.value.find((row) => row.id === id);
}

function orderStatusColor(status: FinishedStockOrderSummary['status']) {
  return ORDER_STATUS[status]?.color;
}

function switchFactory(id: number) {
  if (factory.factoryId.value === id) return;
  selected.value = undefined;
  snapshot.value = undefined;
  updatedAt.value = '';
  pageNo.value = 1;
  factory.select(id);
}
</script>

<template>
  <Page>
    <div class="flex min-w-0 flex-col gap-5">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="m-0 text-2xl font-semibold">订单成品库存</h1>
          <p class="mb-0 mt-1 text-sm text-muted-foreground">查看本厂进行中订单的成品覆盖情况，优先处理有缺口的订单。</p>
        </div>
        <div v-if="canHandle" class="flex flex-wrap items-center gap-3">
          <FactorySwitch
            v-if="factory.factories.value.length"
            :factories="factory.factories.value"
            :value="factory.factoryId.value"
            @change="switchFactory"
          />
          <Button :disabled="factory.factoryId.value === null" :loading="loading" @click="revision++">刷新库存</Button>
        </div>
      </header>

      <Result v-if="!canHandle" status="403" title="需要工厂订单处理权限" />
      <Result v-else-if="factoryError" status="warning" title="工厂信息加载失败">
        <template #extra><Button @click="initialize">重试</Button></template>
      </Result>
      <div v-else-if="!factory.loaded.value" class="flex items-center gap-2 py-10 text-muted-foreground" role="status">
        <Spin size="small" /> 正在加载工厂…
      </div>
      <Result v-else-if="factory.factoryId.value === null" status="info" title="当前账号没有可查看的工厂" />

      <template v-else>
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4" role="group" aria-label="按库存状态筛选订单">
          <button
            v-for="card in filters"
            :key="card.key"
            type="button"
            class="summary-card"
            :class="`summary-card--${card.key}`"
            :aria-pressed="filter === card.value"
            @click="selectFilter(card.value)"
          >
            <span class="text-sm font-medium">{{ card.label }}</span>
            <span class="flex items-baseline gap-2">
              <strong class="summary-number">{{ snapshot?.counts[card.key] ?? '—' }}</strong>
              <span class="text-xs text-muted-foreground">单</span>
            </span>
          </button>
        </div>

        <section class="min-w-0 rounded-lg border border-border bg-card" aria-label="订单库存概览">
          <div class="flex flex-wrap items-center justify-between gap-3 p-4">
            <Input.Search
              v-model:value="searchText"
              allow-clear
              aria-label="搜索订单"
              class="w-full max-w-sm"
              placeholder="搜索订单号、采购主题或客户"
              @search="search"
            />
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>共 {{ snapshot?.total ?? '—' }} 单</span>
              <span v-if="updatedAt" role="status">更新于 {{ updatedAt }}</span>
            </div>
          </div>
          <Alert v-if="error" class="mx-4 mb-4" message="订单成品库存加载失败" show-icon type="error">
            <template #action><Button size="small" @click="revision++">重试</Button></template>
          </Alert>
          <Table
            :columns="columns"
            :data-source="rows"
            :loading="loading"
            :locale="{ emptyText: error ? '暂时无法读取订单' : emptyText }"
            :pagination="false"
            :scroll="{ x: 970 }"
            row-key="id"
            size="middle"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'order'">
                <Button class="order-link" type="link" @click="openDetails(record.id)">{{ record.orderNo }}</Button>
                <p v-if="record.customerName || record.subject" class="m-0 text-xs text-muted-foreground">
                  {{ [record.customerName, record.subject].filter(Boolean).join(' · ') }}
                </p>
              </template>
              <template v-else-if="column.key === 'deadline'">
                <span class="whitespace-nowrap tabular-nums">{{ dateText(record.deadline) || '—' }}</span>
              </template>
              <template v-else-if="column.key === 'status'">
                <Tag :color="orderStatusColor(record.status)" class="m-0">{{ record.statusLabel }}</Tag>
              </template>
              <template v-else-if="column.key === 'itemCount'">
                <span class="tabular-nums">{{ record.itemCount }} 条</span>
              </template>
              <template v-else-if="column.key === 'coverage'">
                <div class="space-y-2">
                  <div v-if="record.itemCount" class="coverage-bar" aria-hidden="true">
                    <span
                      v-for="segment in breakdown"
                      :key="segment.value"
                      :class="`coverage--${segment.value}`"
                      :style="{ width: `${(record[segment.value] / record.itemCount) * 100}%` }"
                    ></span>
                  </div>
                  <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
                    <span
                      v-for="segment in breakdown"
                      :key="segment.value"
                      :class="record[segment.value] > 0 ? `legend--${segment.value}` : 'text-muted-foreground'"
                    >{{ segment.label }} <strong>{{ record[segment.value] }}</strong></span>
                  </div>
                </div>
              </template>
              <template v-else-if="column.key === 'action'">
                <Button size="small" type="link" @click="openDetails(record.id)">查看 SKU</Button>
              </template>
            </template>
          </Table>
          <div v-if="snapshot?.total" class="flex justify-end p-4">
            <Pagination
              :current="pageNo"
              :page-size="pageSize"
              :page-size-options="['10', '20', '50']"
              :total="snapshot.total"
              show-size-changer
              size="small"
              @change="changePage"
            />
          </div>
        </section>
        <p class="m-0 text-xs text-muted-foreground">每行按订单明细计数。订单有缺口时归入「成品不足」，其余按核对结果归入「待核对」或「成品齐备」。</p>
      </template>
    </div>

    <Drawer
      :body-style="{ padding: '0' }"
      :open="!!selected && canHandle"
      title="订单成品库存明细"
      width="min(1180px, 100vw)"
      @close="selected = undefined"
    >
      <OrderFinishedStockBoard
        v-if="selected"
        :key="`${selected.factoryId}-${selected.id}`"
        :factory-id="selected.factoryId"
        :order-id="selected.id"
        details-only
      />
    </Drawer>
  </Page>
</template>

<style scoped>
.summary-card {
  @apply flex min-h-24 flex-col justify-between gap-2 rounded-lg border border-border bg-card p-4 text-left transition-colors;
}

.summary-card:hover {
  @apply border-primary/60;
}

.summary-card[aria-pressed='true'] {
  @apply border-primary bg-primary/5;
}

.summary-card:focus-visible {
  @apply outline outline-2 outline-offset-2 outline-primary;
}

.summary-number {
  @apply text-3xl font-semibold leading-none tabular-nums;
}

.summary-card--shortage .summary-number,
.legend--shortageCount {
  @apply text-destructive;
}

.summary-card--pending .summary-number,
.legend--pendingCount {
  @apply text-amber-700 dark:text-amber-400;
}

.summary-card--ready .summary-number,
.legend--readyCount {
  @apply text-emerald-700 dark:text-emerald-300;
}

.legend--completedCount {
  @apply text-muted-foreground;
}

.coverage-bar {
  @apply flex h-2 w-full overflow-hidden rounded-full bg-muted;
}

.coverage--shortageCount {
  @apply bg-destructive;
}

.coverage--pendingCount {
  @apply bg-amber-500;
}

.coverage--readyCount {
  @apply bg-emerald-500;
}

.coverage--completedCount {
  @apply bg-slate-400;
}

.order-link {
  @apply h-auto whitespace-normal p-0 text-left font-medium;
}
</style>
