<script setup lang="ts">
import type {
  FdmgongchangProductionOrderApi as Api,
  OrderFinishedStockBoard,
} from '#/api/fdmgongchang/production-order';

import { computed, onMounted, ref, shallowRef, watch } from 'vue';

import { Alert, Button, Input, Radio, Select, Spin, Tag } from 'ant-design-vue';

import {
  getFactoryProductionOrders,
  getOrderFinishedStockBoard,
  getTargetOptions,
} from '#/api/fdmgongchang/production-order';

import { formatQty } from '../../stage-stock/model';
import { dateText, num } from '../shared';
import { finishedStockRows, stockRowStatus } from './finished-stock-board-model';

const props = defineProps<{ detailsOnly?: boolean; factoryId: number }>();
const orderId = defineModel<number | undefined>('orderId');

const orderKeyword = ref('');
const skuKeyword = ref('');
const filter = ref<'all' | 'gap' | 'pending'>('all');
const orders = shallowRef<Api.Order[]>([]);
const ordersLoading = ref(false);
const lookupError = ref(false);
const lookupRevision = ref(0);
const snapshot = shallowRef<OrderFinishedStockBoard>();
const loading = ref(false);
const loadError = ref(false);
const refreshRevision = ref(0);
const updatedAt = ref('');
const colorLabels = shallowRef(new Map<string, string>());

onMounted(async () => {
  try {
    const options = await getTargetOptions();
    colorLabels.value = new Map(options.colors.map(({ label, value }) => [value, label]));
  } catch {
    // 颜色字典不可用时，仍显示订单快照中的颜色和编码。
  }
});

watch(
  [() => props.factoryId, () => props.detailsOnly, orderKeyword, lookupRevision],
  ([factoryId, detailsOnly, keyword], _, onCleanup) => {
    if (detailsOnly) return;
    ordersLoading.value = true;
    lookupError.value = false;
    orders.value = [];
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const page = await getFactoryProductionOrders({
          keyword: keyword.trim() || undefined,
          pageNo: 1,
          pageSize: 20,
        }, factoryId);
        if (current) orders.value = page.list;
      } catch {
        if (current) lookupError.value = true;
      } finally {
        if (current) ordersLoading.value = false;
      }
    }, keyword ? 240 : 0);
    onCleanup(() => {
      current = false;
      clearTimeout(timer);
    });
  },
  { immediate: true },
);

watch(orderId, () => {
  skuKeyword.value = '';
  filter.value = 'all';
});

watch(
  [() => props.factoryId, orderId, refreshRevision],
  async ([factoryId, id], _, onCleanup) => {
    let current = true;
    onCleanup(() => { current = false; });
    snapshot.value = undefined;
    updatedAt.value = '';
    loadError.value = false;
    loading.value = id !== undefined;
    if (id === undefined) return;
    try {
      const result = await getOrderFinishedStockBoard(id, factoryId);
      if (!current) return;
      if (result.order.factoryId !== factoryId || result.order.id !== id) {
        loadError.value = true;
        return;
      }
      snapshot.value = result;
      updatedAt.value = new Intl.DateTimeFormat('zh-CN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Shanghai',
      }).format(new Date());
    } catch {
      if (current) loadError.value = true;
    } finally {
      if (current) loading.value = false;
    }
  },
  { immediate: true },
);

function orderLabel(order: Api.Order) {
  return [order.orderNo, order.sourceOrderSubject || order.purpose, order.customerName]
    .filter(Boolean).join(' · ');
}

const orderOptions = computed(() => {
  const options = orders.value.map((order) => ({ label: orderLabel(order), value: order.id }));
  const current = snapshot.value?.order;
  if (current && !options.some(({ value }) => value === current.id)) {
    options.unshift({ label: orderLabel(current), value: current.id });
  }
  return options;
});
const rows = computed(() => snapshot.value ? finishedStockRows(snapshot.value, colorLabels.value) : []);
const shortageCount = computed(() => rows.value.filter(({ status }) => status === 'gap').length);
const readyCount = computed(() => rows.value.filter(({ status }) => status === 'ready' || status === 'complete').length);
const pendingCount = computed(() => rows.value.filter(({ status }) => status === 'pending').length);
const visibleRows = computed(() => {
  const tokens = skuKeyword.value.toLocaleLowerCase().trim().split(/\s+/);
  return rows.value.filter((row) =>
    (filter.value === 'all' || row.status === filter.value) &&
    tokens.every((token) => row.searchText.includes(token)));
});
const fulfilledLabel = computed(() =>
  snapshot.value?.order.sourceType === 'PURCHASE_ORDER' ? '已入库' : '已交货',
);
</script>

<template>
  <section class="min-w-0 space-y-4 p-4 sm:p-5" aria-label="订单成品库存看板">
    <div class="flex flex-wrap items-end gap-3" :class="detailsOnly ? 'justify-end' : 'justify-between'">
      <div v-if="!detailsOnly" class="w-full space-y-1 sm:w-[29rem]">
        <label for="finished-stock-order" class="block text-sm font-medium">生产订单</label>
        <Select
          id="finished-stock-order"
          v-model:value="orderId"
          :filter-option="false"
          :loading="ordersLoading"
          :not-found-content="ordersLoading ? '正在查找订单…' : '未找到本厂订单'"
          :options="orderOptions"
          allow-clear
          class="w-full"
          placeholder="搜索订单号、采购主题或客户"
          show-search
          @search="orderKeyword = $event"
        />
      </div>
      <div class="flex items-center gap-3">
        <span v-if="updatedAt" class="text-xs text-muted-foreground" role="status">更新于 {{ updatedAt }}</span>
        <Button :disabled="orderId === undefined" :loading="loading" @click="refreshRevision++">
          刷新库存
        </Button>
      </div>
    </div>

    <Alert v-if="lookupError" type="warning" show-icon message="订单列表加载失败。">
      <template #action><Button size="small" @click="lookupRevision++">重试</Button></template>
    </Alert>
    <Alert v-if="loadError" type="error" show-icon message="订单成品库存加载失败，请刷新重试。" />
    <div v-else-if="loading" class="flex items-center gap-2 py-12 text-muted-foreground" role="status">
      <Spin size="small" /> 正在核对成品库存…
    </div>
    <p v-else-if="!snapshot" class="m-0 rounded-md border border-border py-12 text-center text-muted-foreground">
      选择订单后查看产品需求和成品库存
    </p>

    <template v-if="snapshot">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 class="m-0 text-base font-semibold">{{ snapshot.order.orderNo }}</h2>
        <span v-if="snapshot.order.sourceOrderSubject || snapshot.order.purpose" class="text-sm">
          {{ snapshot.order.sourceOrderSubject || snapshot.order.purpose }}
        </span>
        <span class="text-sm text-muted-foreground">
          {{ snapshot.order.statusLabel }}
          <template v-if="dateText(snapshot.order.promisedDate || snapshot.order.requiredDate)">
            · 交期 {{ dateText(snapshot.order.promisedDate || snapshot.order.requiredDate) }}
          </template>
        </span>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="成品覆盖概况">
        <div class="stock-metric">
          <span>订单明细</span><strong>{{ rows.length }}</strong>
        </div>
        <div class="stock-metric">
          <span>成品不足</span><strong class="text-destructive">{{ shortageCount }}</strong>
        </div>
        <div class="stock-metric">
          <span>足够或已达量</span><strong class="text-success">{{ readyCount }}</strong>
        </div>
        <div class="stock-metric">
          <span>待核对</span><strong>{{ pendingCount }}</strong>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <Input
            v-model:value="skuKeyword"
            allow-clear
            aria-label="搜索订单明细"
            class="w-56 max-w-full"
            placeholder="搜索 SKU、颜色或规格"
          />
          <Radio.Group v-model:value="filter" aria-label="筛选成品库存状态">
            <Radio.Button value="all">全部</Radio.Button>
            <Radio.Button value="gap">成品不足</Radio.Button>
            <Radio.Button value="pending">待核对</Radio.Button>
          </Radio.Group>
        </div>
        <span class="text-xs text-muted-foreground">显示 {{ visibleRows.length }} / {{ rows.length }} 条</span>
      </div>

      <div class="stock-table-wrap" role="region" tabindex="0" aria-label="订单成品库存明细">
        <table class="stock-table">
          <thead>
            <tr>
              <th scope="col" class="pinned">SKU / 产品</th>
              <th scope="col">规格 / 颜色</th>
              <th scope="col" class="amount">应做</th>
              <th scope="col" class="amount">{{ fulfilledLabel }}</th>
              <th scope="col" class="amount">待交</th>
              <th scope="col" class="amount">成品仓现存</th>
              <th scope="col" class="amount">本单可配</th>
              <th scope="col" class="amount">成品缺口</th>
              <th scope="col">状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in visibleRows" :key="row.item.id">
              <th scope="row" class="pinned font-medium">
                <span class="block">{{ row.item.productCode || row.item.productName }}</span>
                <span v-if="row.item.productCode" class="block text-xs font-normal text-muted-foreground">{{ row.item.productName }}</span>
              </th>
              <td>
                <span class="block" :title="row.spec">{{ row.spec || '—' }}</span>
                <span v-if="row.color" class="block text-xs text-muted-foreground">{{ row.color }}</span>
              </td>
              <td class="amount">{{ formatQty(num(row.item.quantity)) }} {{ row.item.unit }}</td>
              <td class="amount">{{ formatQty(num(row.item.completedQuantity)) }}</td>
              <td class="amount font-medium">{{ formatQty(row.remaining) }}</td>
              <td class="amount">
                <span v-if="!row.warehouseStocks" class="text-muted-foreground">—</span>
                <span v-else-if="row.warehouseStocks.length === 0">0</span>
                <span
                  v-for="stock in row.warehouseStocks"
                  :key="stock.unit ?? ''"
                  class="block"
                  :class="{ 'text-destructive': num(stock.quantity) < 0 }"
                >{{ formatQty(num(stock.quantity)) }} {{ stock.unit }}</span>
              </td>
              <td class="amount">{{ row.covered === undefined ? '—' : formatQty(row.covered) }}</td>
              <td class="amount font-semibold" :class="{ 'text-destructive': row.status === 'gap' }">
                {{ row.gap === undefined ? '—' : formatQty(row.gap) }}
              </td>
              <td>
                <Tag :color="stockRowStatus[row.status].tone" class="m-0">{{ stockRowStatus[row.status].label }}</Tag>
                <span v-if="row.note" class="mt-1 block text-xs text-muted-foreground">{{ row.note }}</span>
              </td>
            </tr>
            <tr v-if="visibleRows.length === 0">
              <td colspan="9" class="text-center text-muted-foreground">{{ rows.length ? '没有符合筛选条件的明细' : '订单暂无产品明细' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="m-0 text-xs leading-relaxed text-muted-foreground">
        {{ snapshot.warehouseName ? `成品仓现存取自「${snapshot.warehouseName}」，按 SKU 汇总各规格版本。` : '本厂暂无可读取的成品仓现存。' }}
        本单可配只计匹配的末道现货，成品缺口按待交减本单可配计算。
      </p>
    </template>
  </section>
</template>

<style scoped>
.stock-metric {
  @apply flex flex-col gap-1 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground;
}

.stock-metric strong {
  @apply text-xl font-semibold tabular-nums;
}

.stock-table-wrap {
  @apply rounded-md border border-border;

  max-height: min(64dvh, 720px);
  overflow: auto;
}

.stock-table {
  @apply text-sm;

  width: 100%;
  min-width: 1080px;
  border-spacing: 0;
}

.stock-table :is(th, td) {
  @apply border-b border-border/70 px-3 py-2 align-top;
}

.stock-table thead th {
  @apply whitespace-nowrap bg-muted text-left font-medium;

  position: sticky;
  top: 0;
  z-index: 2;
}

.stock-table :is(th, td).amount {
  @apply whitespace-nowrap text-right tabular-nums;
}

.stock-table .pinned {
  @apply border-r border-border/70 text-left;

  position: sticky;
  inset-inline-start: 0;
  min-width: 150px;
  max-width: 225px;
}

.stock-table tbody .pinned {
  @apply bg-background;

  z-index: 1;
}

.stock-table thead .pinned {
  z-index: 3;
}

.stock-table tbody tr:last-child :is(th, td) {
  @apply border-b-0;
}
</style>
