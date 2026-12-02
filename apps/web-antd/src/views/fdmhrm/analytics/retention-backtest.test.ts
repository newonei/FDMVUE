import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RetentionBacktest from './RetentionBacktest.vue';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
const period = ref('2025-12');
let unmount = () => {};
const stages = {
  training: {
    start: '2023-11-01',
    end: '2024-10-25',
    eligible: 4,
    total: 4,
    percent: 100,
  },
  validation: {
    start: '2024-10-26',
    end: '2025-07-22',
    eligible: 3,
    total: 3,
    percent: 100,
  },
};
beforeEach(() => {
  period.value = '2025-12';
  api.get.mockReset();
});
afterEach(() => unmount());
async function render() {
  const element = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(RetentionBacktest, {
          scope: { companyId: 2, deptId: 8, period: period.value },
        }),
    }),
  );
  app.mount(element);
  unmount = () => app.unmount();
  await nextTick();
  return element;
}
async function run(element: Element) {
  element.querySelector('button')!.click();
  await Promise.resolve();
  await nextTick();
}
it('按当前部门查询实际回测并并列显示同一验证期误差', async () => {
  api.get.mockResolvedValue({
    ...stages,
    status: 'OK',
    baselineRate: 35,
    baselineMae: 8.33,
    estimateMae: 7.5,
    reasons: [],
  });
  const page = await render();
  expect(api.get).not.toHaveBeenCalled();
  await run(page);
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/analytics/retention-backtest', {
    params: { companyId: 2, deptId: 8, period: '2025-12' },
  });
  expect(page.textContent).toContain('4/4');
  expect(page.textContent).toContain('3/3');
  expect(page.querySelector('table')?.textContent).toContain('8.33');
  expect(page.querySelector('table')?.textContent).toContain('7.5');
  period.value = '2026-01';
  await nextTick();
  expect(page.querySelector('table')).toBeNull();
});
it('窗口不足时显示覆盖与原因，不产生误差或保留已失效的查询结果', async () => {
  api.get.mockResolvedValue({
    ...stages,
    status: 'INSUFFICIENT',
    baselineRate: null,
    baselineMae: null,
    estimateMae: null,
    reasons: ['窗口结束时实际离职分类未全部核实'],
  });
  const page = await render();
  await run(page);
  expect(page.textContent).toContain('窗口结束时实际离职分类未全部核实');
  expect(page.querySelector('table')).toBeNull();
  let finish: (value: unknown) => void = () => {};
  api.get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await run(page);
  period.value = '2025-10';
  await nextTick();
  finish({
    ...stages,
    status: 'OK',
    baselineRate: 10,
    baselineMae: 7,
    estimateMae: 8,
    reasons: [],
  });
  await Promise.resolve();
  await nextTick();
  expect(page.querySelector('table')).toBeNull();
});
