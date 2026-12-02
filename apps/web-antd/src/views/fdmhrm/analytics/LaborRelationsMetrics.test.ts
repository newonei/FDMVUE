import { createApp, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import LaborRelationsMetrics from './LaborRelationsMetrics.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), route: vi.fn(), push: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: { get: api.get } }));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: api.route, push: api.push }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const s = testComponents();
  return s;
});
let dispose: () => void;
const report = {
  asOf: '2025-07-31',
  windowEnd: '2025-08-30',
  metrics: {
    pendingArrival: { value: 0, status: 'OK' },
    completeMaterials: {
      value: 50,
      numerator: 1,
      denominator: 2,
      status: 'OK',
    },
    exitProjects: { value: null, status: 'UNKNOWN_HISTORY' },
  },
};
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function mount() {
  const scope = reactive({ companyId: 2, deptId: 3, period: '2025-07' });
  const el = document.createElement('div');
  const app = createApp(LaborRelationsMetrics, { scope });
  app.mount(el);
  dispose = () => app.unmount();
  return {
    el,
    scope,
    async click(label: string) {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent?.trim() === label,
      );
      expect(b).toBeTruthy();
      b!.click();
      await settle();
    },
  };
}
beforeEach(() => {
  api.get.mockReset().mockResolvedValue(report);
  api.route.mockReset().mockReturnValue(true);
  api.push.mockReset();
});
afterEach(() => dispose());
it('送出选择的日期与授权组织，区分真实零、来源不足及历史未知，并列示分母', async () => {
  const { el, click } = mount();
  expect(api.get).not.toHaveBeenCalled();
  await click('按观察日查询');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/analytics/labor-relations', {
    params: { companyId: 2, deptId: 3, asOf: '2025-07-31' },
  });
  expect(el.textContent).toContain('0 项');
  expect(el.textContent).toContain('50%（1 / 2）');
  expect(el.textContent).toContain('未知 · 无可用来源');
  expect(el.textContent).toContain('未知 · 状态不能还原');
  await click('进入入转调离办理');
  expect(api.push).toHaveBeenCalledWith({ name: 'FdmHrmLifecycle' });
});
it('切换范围清除已展示或迟到的旧数据，仅提供已加载的办理路由', async () => {
  let resolve!: (x: typeof report) => void;
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  api.route.mockReturnValue(false);
  const { el, scope, click } = mount();
  await click('按观察日查询');
  scope.deptId = 4;
  await settle();
  resolve(report);
  await settle();
  expect(el.textContent).not.toContain('50%');
  expect(el.textContent).not.toContain('进入入转调离办理');
  await click('按观察日查询');
  expect(api.get.mock.calls.at(-1)?.[1].params.deptId).toBe(4);
});
