import type { FinishedStockOrderSummary, FinishedStockOverview } from '#/api/fdmgongchang/production-order';

import { createApp, defineComponent, h } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import FinishedStockOverviewPage from './index.vue';

const mocks = vi.hoisted(() => ({
  allowed: true,
  detail: vi.fn(),
  lookupOrders: vi.fn(),
  overview: vi.fn(),
}));

vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => mocks.allowed }),
}));
vi.mock('@vben/common-ui', () => ({
  Page: defineComponent({ setup: (_, ctx) => () => h('main', ctx.slots.default?.()) }),
}));
vi.mock('#/api/fdmgongchang/factory', () => ({
  getMyFactories: vi.fn().mockResolvedValue({ defaultFactoryId: 4, factories: [{ id: 4, name: '黄石工厂' }] }),
  setCurrentFactoryId: vi.fn(),
}));
vi.mock('#/api/fdmgongchang/production-order', () => ({
  getFactoryProductionOrders: mocks.lookupOrders,
  getFinishedStockOverview: mocks.overview,
  getOrderFinishedStockBoard: mocks.detail,
  getTargetOptions: vi.fn().mockResolvedValue({ colors: [] }),
}));

const shortage: FinishedStockOrderSummary = {
  completedCount: 1,
  customerName: '华东门店',
  deadline: '2026-12-03',
  factoryId: 4,
  id: 81,
  itemCount: 12,
  orderNo: 'GD20261128-081',
  pendingCount: 2,
  readyCount: 4,
  shortageCount: 5,
  status: 'ACCEPTED',
  statusLabel: '生产中',
  subject: '瑜伽垫补货',
};
const ready: FinishedStockOrderSummary = {
  ...shortage,
  completedCount: 0,
  id: 82,
  itemCount: 2,
  orderNo: 'GD20261128-082',
  pendingCount: 0,
  readyCount: 2,
  shortageCount: 0,
};
const counts = { all: 2, pending: 0, ready: 1, shortage: 1 };

function button(label: string) {
  const found = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim().includes(label));
  expect(found).toBeDefined();
  return found!;
}

describe('finished-stock overview menu page', () => {
  let unmount: (() => void) | undefined;

  function mount() {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp(FinishedStockOverviewPage);
    app.mount(host);
    unmount = () => app.unmount();
  }

  afterEach(() => {
    unmount?.();
    document.body.innerHTML = '';
    mocks.allowed = true;
    vi.clearAllMocks();
  });

  it('shows coverage for multiple orders, filters by shortage and opens SKU detail scoped to the factory', async () => {
    mocks.overview.mockImplementation(async ({ filter }): Promise<FinishedStockOverview> => {
      const list = filter === 'SHORTAGE' ? [shortage] : [shortage, ready];
      return { counts, list, total: list.length };
    });
    mocks.detail.mockResolvedValue({
      matches: [],
      order: {
        ...shortage,
        items: [
          { color: '柚子粉', completedQuantity: 0, id: 91, productCode: 'MAT-001', productId: 'prod1', productName: '瑜伽垫', quantity: 6, size: '183×61×0.6 cm', unit: '条' },
        ],
      },
      warehouseName: '黄石成品仓',
      warehouseStocks: [{ quantity: 20, skuId: 'prod1', unit: '条' }],
    });
    mount();

    await vi.waitFor(() => expect(document.body.textContent).toContain(ready.orderNo));
    expect(mocks.overview).toHaveBeenCalledWith({ filter: 'ALL', keyword: undefined, pageNo: 1, pageSize: 20 }, 4);
    expect(document.querySelector('tbody')?.textContent).toContain('成品不足 5');
    button('成品不足').click();
    await vi.waitFor(() => expect(document.body.textContent).not.toContain(ready.orderNo));
    expect(button('成品不足').getAttribute('aria-pressed')).toBe('true');
    expect(button('全部进行中').textContent).toContain('2');
    expect(mocks.overview).toHaveBeenLastCalledWith({ filter: 'SHORTAGE', keyword: undefined, pageNo: 1, pageSize: 20 }, 4);

    button('查看 SKU').click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('MAT-001'));
    expect(document.body.textContent).toContain('柚子粉');
    expect(document.body.textContent).toContain('20 条');
    expect(mocks.detail).toHaveBeenCalledWith(shortage.id, shortage.factoryId);
    expect(mocks.lookupOrders).not.toHaveBeenCalled();
  });

  it('does not request factory order data if the account lacks order handling permission', async () => {
    mocks.allowed = false;
    mount();
    await vi.waitFor(() => expect(document.body.textContent).toContain('需要工厂订单处理权限'));
    expect(mocks.overview).not.toHaveBeenCalled();
  });
});
