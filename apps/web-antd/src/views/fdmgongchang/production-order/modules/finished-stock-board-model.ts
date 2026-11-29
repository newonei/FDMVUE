import type {
  FdmgongchangProductionOrderApi as Api,
  OrderFinishedStockBoard,
  FdmgongchangSupplyMatchApi as SupplyApi,
} from '#/api/fdmgongchang/production-order';

import { formatQty } from '../../stage-stock/model';
import { num, ORDER_STATUS, remainingOrderItemQuantity } from '../shared';

export const stockRowStatus = {
  complete: { label: '已达量', tone: 'default' },
  gap: { label: '成品不足', tone: 'red' },
  inactive: { label: '无需求', tone: 'default' },
  pending: { label: '待核对', tone: 'orange' },
  ready: { label: '成品足够', tone: 'green' },
} as const;

type RowStatus = keyof typeof stockRowStatus;
const statusOrder: Record<RowStatus, number> = {
  complete: 3,
  gap: 0,
  inactive: 4,
  pending: 1,
  ready: 2,
};

function dimensions(item: Api.Item) {
  const values = [item.targetLength, item.targetWidth, item.targetThickness];
  if (item.targetConfirmedAt && values.every((value) => num(value) > 0)) {
    return `${values.map((value) => formatQty(num(value))).join(' × ')} cm`;
  }
  return item.size?.trim() || item.specification?.replaceAll('\n', ' ').trim() || '';
}

function colorsOf(item: Api.Item, labels: Map<string, string>) {
  const front = item.targetFrontColor?.trim();
  const back = item.targetBackColor?.trim();
  if (!item.targetConfirmedAt || !front) return item.color?.trim() ?? '';
  if (!back || front === back) return labels.get(front) ?? front;
  return `正 ${labels.get(front) ?? front} · 反 ${labels.get(back) ?? back}`;
}

function orderCoverage(
  order: Api.Order,
  item: Api.Item,
  remaining: number,
  match?: SupplyApi.Match,
): { covered?: number; gap?: number; note?: string; status: RowStatus } {
  if (num(item.quantity) <= 0) return { status: 'inactive' };
  if (remaining <= 0) return { status: 'complete', gap: 0 };
  if (order.status !== 'ACCEPTED') {
    return { status: 'pending', note: ORDER_STATUS[order.status]?.label };
  }
  if (!match || match.pending) {
    return { status: 'pending', note: match?.pending || '暂无匹配结果' };
  }
  const finishedStage = item.deliveryStage || 'PACKED';
  let finished = 0;
  for (const line of match.lines) {
    if (
      (line.source === 'STOCK' || line.source === 'OWN') &&
      line.stage === finishedStage &&
      line.nextProcesses.length === 0
    ) {
      finished += num(line.covers);
    }
  }
  const covered = Math.min(remaining, Math.max(0, Number(finished.toFixed(3))));
  const gap = Number((remaining - covered).toFixed(3));
  return { status: gap > 0 ? 'gap' : 'ready', covered, gap };
}

export function finishedStockRows(
  snapshot: OrderFinishedStockBoard,
  labels: Map<string, string>,
) {
  const matches = new Map(snapshot.matches.map((match) => [match.itemId, match]));
  const stocks = new Map<string, OrderFinishedStockBoard['warehouseStocks']>();
  for (const stock of snapshot.warehouseStocks) {
    const rows = stocks.get(stock.skuId) ?? [];
    rows.push(stock);
    stocks.set(stock.skuId, rows);
  }
  return snapshot.order.items
    .map((item) => {
      const remaining = remainingOrderItemQuantity(item);
      const color = colorsOf(item, labels);
      const spec = dimensions(item);
      const sku = item.productId?.trim();
      const warehouseStocks =
        snapshot.warehouseName && sku && !sku.startsWith('PO:')
          ? stocks.get(sku) ?? []
          : undefined;
      return {
        ...orderCoverage(snapshot.order, item, remaining, matches.get(item.id)),
        color,
        item,
        remaining,
        searchText: [
          item.productCode, item.productName, color, item.color,
          item.targetFrontColor, item.targetBackColor, spec, item.size,
          item.specification, item.material,
        ].filter(Boolean).join(' ').toLocaleLowerCase(),
        spec,
        warehouseStocks,
      };
    })
    .toSorted((a, b) => statusOrder[a.status] - statusOrder[b.status]);
}
