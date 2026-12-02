import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RecruitmentMetrics from './RecruitmentMetrics.vue';
const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => false }),
}));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
let stop = () => {};
const period = ref('2025-04');
beforeEach(() => {
  period.value = '2025-04';
  http.get.mockReset();
});
afterEach(() => stop());
async function mount() {
  const el = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(RecruitmentMetrics, {
          scope: { companyId: 2, deptId: 8, period: period.value },
        }),
    }),
  );
  app.mount(el);
  stop = () => app.unmount();
  await nextTick();
  return el;
}
async function click(el: Element) {
  el.querySelector('button')!.click();
  await Promise.resolve();
  await nextTick();
}
const value = (v: number) => ({ value: v, status: 'OK' });
it('显示到场率、实际招期和按应聘分母的各渠道阶段', async () => {
  http.get.mockResolvedValue({
    period: '2025-04',
    attendanceRate: value(83.33),
    cycleDays: value(14.5),
    channelStatus: 'OK',
    channels: [
      {
        label: '内部推荐',
        rates: {
          invited: value(85),
          confirmed: value(75),
          attended: value(65),
          issued: value(55),
          accepted: value(45),
          arrived: value(35),
        },
      },
    ],
  });
  const el = await mount();
  await click(el);
  expect(http.get).toHaveBeenCalledWith(
    '/fdmhrm/analytics/recruitment-metrics',
    { params: { companyId: 2, deptId: 8, period: '2025-04' } },
  );
  expect(el.textContent).toContain('83.33%');
  expect(el.textContent).toContain('14.5 天');
  expect(el.querySelector('table')?.textContent).toContain('内部推荐');
  expect(el.querySelector('table')?.textContent).toContain('35%');
  period.value = '2025-03';
  await nextTick();
  expect(el.querySelector('table')).toBeNull();
});
it('抑制与缺失均可辨识，不显示假零', async () => {
  http.get.mockResolvedValue({
    period: '2025-04',
    attendanceRate: { value: null, status: 'SMALL_SAMPLE' },
    cycleDays: { value: null, status: 'NO_SOURCE' },
    channels: [],
    channelStatus: 'NO_SOURCE',
  });
  const el = await mount();
  await click(el);
  expect(el.textContent).toContain('样本不足');
  expect(el.textContent).toContain('资料不足');
  expect(el.textContent).toContain('缺少可统计的应聘记录');
  expect(el.querySelector('table')).toBeNull();
  expect(el.textContent).not.toContain('0%');
});
