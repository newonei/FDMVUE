import type { FdmgongchangOrderSplitApi as Api } from '#/api/fdmgongchang/schedule';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { message } from 'ant-design-vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ShortageDispatchModal from './modules/shortage-dispatch-modal.vue';

const api = vi.hoisted(() => ({ preview: vi.fn(), release: vi.fn() }));
vi.mock('#/api/fdmgongchang/schedule', () => ({
  previewOrderSplit: api.preview,
  releaseOrderSplit: api.release,
}));

const itemId = 20;
const orderId = 30;
const selected = [{ itemId, stockId: 81, quantity: 4 }, { itemId, stockId: 91, quantity: 1 }];
const batches: Api.StockCandidate[] = [
  { itemId, stockId: 91, stage: 'BOARD', stageLabel: '板材', itemCode: 'B-91', batchNo: '板材批次甲', available: 3, unit: '张', deliverable: false, startProcess: 'SLICE' },
  { itemId, stockId: 81, stage: 'CUT', stageLabel: '片材', itemCode: 'C-81', batchNo: '片材批次甲', available: 6, unit: '片', deliverable: false, startProcess: 'LAMINATE' },
];

function plan(overrides: Partial<Api.Preview> = {}): Api.Preview {
  const baseRow = {
    orderId, orderNo: 'GD-30', itemId, productCode: 'TPE-20', productName: '双色瑜伽垫', orderUnit: '条',
    status: 'READY' as const, inputs: [], upstreamProcesses: [],
  };
  return {
    previewKey: 'shortage-plan-key',
    canRelease: true,
    orderCount: 1,
    itemCount: 1,
    taskCount: 4,
    replenishmentQuantity: 12,
    shortage: {
      orderQuantity: 120,
      fulfilledGoodQuantity: 100,
      remainingGoodQuantity: 20,
      pendingGoodQuantity: 8,
      netGoodShortage: 12,
    },
    stockCandidates: batches,
    stockCoverage: [{ itemId, covered: 12, remainingFromStart: 0 }],
    suggestedStockSelections: selected,
    workers: [
      { userId: 21, nickname: '开片班组', posts: ['SLICE'] },
      { userId: 22, nickname: '包装班组', posts: ['PACK'] },
    ],
    rows: [
      { ...baseRow, rowKey: '20-slice', process: 'SLICE', quantity: 4, unit: '片',
        inputs: [{ stage: 'BOARD', name: '发泡板材', quantity: 1, unit: '张', plannedStockId: 91, plannedBatchNo: '板材批次甲' }] },
      { ...baseRow, rowKey: '20-cut', process: 'CUT', quantity: 20, unit: '片', upstreamProcesses: ['SLICE'] },
      { ...baseRow, rowKey: '20-laminate', process: 'LAMINATE', quantity: 12, unit: '条', upstreamProcesses: ['CUT'],
        inputs: [{ stage: 'CUT', name: '立切片材', quantity: 4, unit: '片', plannedStockId: 81, plannedBatchNo: '片材批次甲' }] },
      { ...baseRow, rowKey: '20-pack', process: 'PACK', quantity: 12, unit: '条', upstreamProcesses: ['LAMINATE'] },
    ],
    errors: [],
    warnings: [],
    ...overrides,
  };
}

let unmount: (() => void) | undefined;
async function flush() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
    await nextTick();
  }
}

function button(text: string) {
  const found = [...document.querySelectorAll('button')].find((element) => element.textContent?.replaceAll(/\s/g, '') === text);
  if (!found) throw new Error(`找不到按钮 ${text}`);
  return found;
}

async function click(text: string) {
  button(text).click();
  await flush();
}

async function replaceInput(selector: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
}

function replaceQuantity(stockId: number, value: string) {
  return replaceInput(`#shortage-stock-${stockId}`, value);
}

function taskRows() {
  return [...document.querySelectorAll<HTMLTableRowElement>('[aria-label="补产工序清单"] tbody tr[data-row-key]')];
}

function taskCellText(row: HTMLTableRowElement | undefined, heading: string) {
  if (!row) return;
  const headers = row.closest('[aria-label="补产工序清单"]')!.querySelectorAll('thead th');
  const column = [...headers].findIndex((cell) => cell.textContent === heading);
  return row.cells[column]?.textContent?.trim();
}

async function mount() {
  const released = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const open = ref(true);
  const app = createApp(defineComponent({ setup: () => () => h(ShortageDispatchModal, {
    factoryId: 1, open: open.value, seed: { itemId, orderId, orderNo: 'GD-30', productName: '双色瑜伽垫', remaining: 50, unit: '条' },
    'onUpdate:open': (value) => { open.value = value; },
    onReleased: released,
  }) }));
  app.mount(host);
  unmount = () => app.unmount();
  await flush();
  return released;
}

describe('order-line shortage dispatch', () => {
  beforeEach(() => {
    api.preview.mockReset();
    api.release.mockReset();
    vi.spyOn(message, 'success').mockImplementation(vi.fn());
  });
  afterEach(() => {
    unmount?.();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('automatically previews the recommended stock and releases the same plan once', async () => {
    api.preview.mockResolvedValueOnce(plan({
      protectedStock: [{ itemCode: 'CUT-4284C', quantity: 35, stage: 'CUT' }],
    }));
    api.release.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ scheduleId: 9, tasks: 4, warnings: [] });
    const released = await mount();

    expect(api.preview).toHaveBeenCalledExactlyOnceWith([orderId], [], itemId, expect.objectContaining({
      autoReplenish: true, useSuggestedStock: true,
    }));
    const summary = document.querySelector('[aria-label="订单良品缺口"]')!;
    expect(summary.textContent).toContain('双色瑜伽垫');
    expect(summary.querySelector('th:last-child')?.textContent).toBe('良品净缺口');
    expect(summary.querySelector('td:last-child')?.textContent).toBe('12 条');
    expect(document.body.textContent).toContain('原任务仍有预留库存');
    expect(document.body.textContent).toMatch(/CUT-4284C.*35 片/s);
    const stock = document.querySelector('[aria-labelledby="shortage-stock-heading"]')!;
    expect(stock.textContent!.indexOf('匹配片材')).toBeLessThan(stock.textContent!.indexOf('匹配板材'));
    expect(document.querySelector<HTMLInputElement>('#shortage-stock-81')?.value).toBe('4');
    expect(document.querySelector<HTMLInputElement>('#shortage-stock-91')?.value).toBe('1');
    expect(button('确认下发').disabled).toBe(false);
    expect(api.release).not.toHaveBeenCalled();

    const headings = [...document.querySelectorAll('[aria-label="补产工序清单"] thead th')].map((cell) => cell.textContent);
    expect(headings).toEqual(['工序', '层面', '颜色', '本单需用', '预计产出', '预计余料', '产出规格', '领料 / 上游工序', '任务安排']);
    const rows = taskRows();
    const sequence = rows.map((row) => row.textContent);
    expect(sequence).toEqual([
      expect.stringContaining('开片'),
      expect.stringContaining('等待开片报出合格批次后领料'),
      expect.stringContaining('等待立切报出合格批次后领料'),
      expect.stringContaining('等待贴合报出合格批次后领料'),
    ]);
    expect(taskCellText(rows[0], '预计产出')).toBe('4 片');
    expect(sequence[0]).toContain('批次 板材批次甲');
    expect(taskCellText(rows[2], '预计产出')).toBe('12 条');
    const confirm = button('确认下发');
    confirm.click();
    confirm.click();
    await flush();
    expect(api.release).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      productionOrderIds: [orderId], shortageItemId: itemId, stockSelections: [], previewKey: 'shortage-plan-key',
      autoReplenish: true, useSuggestedStock: true,
      requestId: expect.any(String),
    }));
    expect(document.body.textContent).toContain('沿用本次提交编号');
    expect(released).not.toHaveBeenCalled();

    await click('确认下发');
    expect(api.release.mock.calls[1]?.[0]).toEqual(api.release.mock.calls[0]?.[0]);
    expect(released).toHaveBeenCalledExactlyOnceWith(9);
  });

  it('repreviews edited stock, can mix stock and foaming, and can restore automatic stock', async () => {
    api.preview
      .mockResolvedValueOnce(plan())
      .mockResolvedValueOnce(plan({
        stockCoverage: [{ itemId, covered: 4, remainingFromStart: 8 }],
      }))
      .mockResolvedValueOnce(plan({
        canRelease: false, errors: ['配方用料不足'],
        stockCoverage: [{ itemId, covered: 0, remainingFromStart: 12 }],
      }))
      .mockResolvedValueOnce(plan());
    await mount();
    expect(button('确认下发').disabled).toBe(false);
    await replaceQuantity(91, '0');
    expect(document.body.textContent).toContain('方案已调整，请重新预览');
    expect(button('确认下发').disabled).toBe(true);
    await click('重新预览');
    expect(api.preview).toHaveBeenLastCalledWith([orderId], [selected[0]], itemId, expect.objectContaining({
      autoReplenish: true, useSuggestedStock: false,
    }));
    expect(document.body.textContent).toContain('库存已配齐 4 条');
    expect(button('确认下发').disabled).toBe(false);
    await replaceQuantity(81, '0');
    expect(button('重新预览').disabled).toBe(false);
    await click('重新预览');
    expect(api.preview).toHaveBeenLastCalledWith([orderId], [], itemId, expect.objectContaining({
      autoReplenish: true, useSuggestedStock: false,
    }));
    expect(document.body.textContent).toContain('配方用料不足');
    expect(button('确认下发').disabled).toBe(true);
    await click('确认下发');
    expect(api.release).not.toHaveBeenCalled();
    await click('恢复自动选料');
    expect(api.preview).toHaveBeenLastCalledWith([orderId], [], itemId, expect.objectContaining({
      autoReplenish: true, useSuggestedStock: true,
    }));
    expect(button('确认下发').disabled).toBe(false);
  });

  it('previews and releases a separate foaming route when no matching stock exists', async () => {
    const slice = plan().rows[0]!;
    api.preview.mockResolvedValue(plan({
      taskCount: 3,
      stockCandidates: [],
      stockCoverage: [{ itemId, covered: 0, remainingFromStart: 12 }],
      suggestedStockSelections: [],
      rows: [
        { ...slice, rowKey: '20-mix', process: 'MIX', quantity: 1, unit: '张', inputs: [],
          output: { stage: 'BOARD', recipeBatches: 1, mixPlan: { wholeBatchBoards: 11, surplusBoards: 10 } } },
        { ...slice, inputs: [], upstreamProcesses: ['MIX'] },
        { ...slice, rowKey: '20-cut', process: 'CUT', quantity: 12, inputs: [], upstreamProcesses: ['SLICE'] },
      ],
    }));
    api.release.mockResolvedValue({ scheduleId: 9, tasks: 3, warnings: [] });
    const released = await mount();

    expect(api.preview).toHaveBeenCalledExactlyOnceWith([orderId], [], itemId, expect.objectContaining({
      autoReplenish: true, useSuggestedStock: true,
    }));
    expect(button('确认下发').disabled).toBe(false);
    const rows = taskRows();
    const sequence = rows.map((row) => row.textContent);
    expect(sequence).toEqual([
      expect.stringContaining('发泡'),
      expect.stringContaining('等待发泡报出合格批次后领料'),
      expect.stringContaining('等待开片报出合格批次后领料'),
    ]);
    expect(taskCellText(rows[0], '本单需用')).toBe('1 张');
    expect(taskCellText(rows[0], '预计产出')).toBe('11 张1 锅');
    expect(taskCellText(rows[0], '预计余料')).toBe('10 张按实际良品入库');
    expect(taskCellText(rows[1], '预计产出')).toBe('4 片');
    await click('确认下发');
    expect(api.release).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      productionOrderIds: [orderId], shortageItemId: itemId, stockSelections: [], previewKey: 'shortage-plan-key',
      autoReplenish: true, useSuggestedStock: true,
    }));
    expect(released).toHaveBeenCalledExactlyOnceWith(9);
  });

  it('shows whole-board and whole-sheet yields separately from the order use and surplus', async () => {
    const current = plan();
    const colors = { colorMode: 'DUAL' as const, frontColor: '4114C', frontColorName: '正面紫', backColor: '4284C' };
    api.preview.mockResolvedValueOnce(plan({
      rows: [
        { ...current.rows[0]!, ...colors, quantity: '15', orderUseQuantity: '1', side: 'FRONT', stageColor: '4114C', stageColorName: '正面紫' },
        { ...current.rows[1]!, ...colors, quantity: '30', orderUseQuantity: '1', surplusQuantity: '29', side: 'BACK' },
        { ...current.rows[2]!, ...colors },
        current.rows[3]!,
      ],
    }));
    await mount();

    const rows = taskRows();
    expect(taskCellText(rows[0], '颜色')).toBe('正面紫 (4114C)');
    expect(taskCellText(rows[0], '本单需用')).toBe('1 片');
    expect(taskCellText(rows[0], '预计产出')).toBe('15 片整板开片');
    expect(taskCellText(rows[0], '预计余料')).toBe('—');
    expect(taskCellText(rows[1], '颜色')).toBe('4284C');
    expect(taskCellText(rows[1], '本单需用')).toBe('1 片');
    expect(taskCellText(rows[1], '预计产出')).toBe('30 片整批立切');
    expect(taskCellText(rows[1], '预计余料')).toBe('29 片按实际良品入库');
    expect(taskCellText(rows[2], '颜色')).toBe('正面 正面紫 (4114C)反面 4284C');
    expect(taskCellText(rows[2], '预计产出')).toBe('12 条');
    expect(taskCellText(rows[3], '颜色')).toBe('—');
  });

  it('requires a fresh preview after adjusting a task, then submits the same date, worker and note', async () => {
    const current = plan();
    const edit = { rowKey: '20-slice', workDate: '2026-12-03', workerIds: [21], note: '反面到料后开工' };
    api.preview.mockResolvedValueOnce(current).mockResolvedValueOnce(plan({
      previewKey: 'adjusted',
      rows: [{ ...current.rows[0]!, ...edit, workerNames: ['开片班组'] }, ...current.rows.slice(1)],
    }));
    api.release.mockResolvedValue({ scheduleId: 9, tasks: 4, warnings: [] });
    await mount();

    const adjust = taskRows()[0]!.querySelector<HTMLButtonElement>('button')!;
    adjust.click();
    await flush();
    expect(adjust.getAttribute('aria-expanded')).toBe('true');
    await replaceInput('[aria-label="20-slice 计划日期"]', '2026-12-03');
    await replaceInput('[aria-label="20-slice 任务备注"]', '反面到料后开工');
    document.querySelector('[aria-label="20-slice 负责人"]')!.closest('.ant-select')!.querySelector('.ant-select-selector')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await flush();
    const options = [...document.querySelectorAll<HTMLElement>('.ant-select-item-option')];
    expect(options.map((option) => option.title)).toEqual(['开片班组']);
    options[0]!.click();
    await flush();
    expect(button('确认下发').disabled).toBe(true);
    await click('重新预览');
    expect(api.preview).toHaveBeenLastCalledWith([orderId], [], itemId, expect.objectContaining({
      taskAdjustments: [edit],
    }));
    expect(document.querySelector('[aria-label="补产工序清单"]')?.textContent).toContain('2026-12-03');
    await click('确认下发');
    expect(api.release).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      previewKey: 'adjusted', taskAdjustments: [edit],
    }));
  });

  it('removes obsolete task overrides when the replenishment quantity changes the generated stages', async () => {
    const current = plan();
    api.preview.mockResolvedValueOnce(current).mockResolvedValueOnce(plan({
      previewKey: 'split-quantity',
      replenishmentQuantity: 4,
      rows: current.rows.slice(2),
    }));
    await mount();
    taskRows()[0]!.querySelector<HTMLButtonElement>('button')!.click();
    await flush();
    await replaceInput('[aria-label="20-slice 任务备注"]', '先开片');
    await replaceInput('#shortage-replenishment-quantity', '4');

    expect(button('确认下发').disabled).toBe(true);
    await click('重新预览');
    expect(api.preview).toHaveBeenLastCalledWith([orderId], [], itemId, expect.objectContaining({
      replenishmentQuantity: 4, taskAdjustments: [],
    }));
    expect(api.preview).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('不再需要的工序调整');
    expect(document.body.textContent).toContain('本次补产 4 条');
    expect(button('确认下发').disabled).toBe(false);
  });

  it('shows a completed shortage using the latest server quantity', async () => {
    const current = plan();
    api.preview.mockResolvedValue(plan({
      canRelease: false,
      taskCount: 0,
      shortage: { ...current.shortage!, netGoodShortage: 0 },
    }));
    await mount();
    expect(document.body.textContent).toContain('这条明细已无需要补单的良品缺口');
    expect(document.querySelector('#shortage-stock-heading')).toBeNull();
    expect(api.release).not.toHaveBeenCalled();
  });
});
