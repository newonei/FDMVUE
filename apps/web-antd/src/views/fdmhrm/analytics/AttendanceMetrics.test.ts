import { createApp, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import AttendanceMetrics from './AttendanceMetrics.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), route: vi.fn(), push: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: { get: api.get } }));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: api.route, push: api.push }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
let close: () => void;
const sample = {
  period: '2025-04',
  through: '2025-04-30',
  lockStatus: 'REOPENED',
  lockVersion: 2,
  lockTime: '2025-05-02 09:00:00',
  metrics: {
    exceptionRate: { status: 'OK', value: 25, numerator: 1, denominator: 4 },
    overScheduled: { status: 'NOT_CONFIGURED', value: null },
    unresolved: { status: 'OK', value: 0 },
    missingClock: { status: 'INCOMPLETE_SCHEDULE', value: null },
  },
};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function mount() {
  const scope = reactive({ companyId: 2, deptId: 3, period: '2025-04' });
  const el = document.createElement('div');
  const app = createApp(AttendanceMetrics, { scope });
  app.mount(el);
  close = () => app.unmount();
  return {
    el,
    scope,
    async click(s: string) {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent?.trim() === s,
      );
      expect(b).toBeTruthy();
      b!.click();
      await tick();
    },
  };
}
beforeEach(() => {
  api.get.mockReset().mockResolvedValue(sample);
  api.route.mockReset().mockReturnValue(true);
  api.push.mockReset();
});
afterEach(() => close());
it('实际月份及公司部门传给服务器，重开、缺源、真实零和无标准均可区分，仅授权时展示调休', async () => {
  const { el, click } = mount();
  expect(api.get).not.toHaveBeenCalled();
  await click('查看所选月份');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/analytics/attendance', {
    params: { companyId: 2, deptId: 3, period: '2025-04' },
  });
  expect(el.textContent).toContain('等待重新锁月');
  expect(el.textContent).toContain('25%（1 / 4）');
  expect(el.textContent).toContain('0 人日');
  expect(el.textContent).toContain('未配置排班上限标准');
  expect(el.textContent).toContain('排班覆盖或日结资料不足');
  expect(el.textContent).not.toContain('调休台账');
  await click('进入考勤核对');
  expect(api.push).toHaveBeenCalledWith({ name: 'FdmHrmAttendance' });
});
it('旧范围返回不得覆盖新范围，权限不足的余额保持未知', async () => {
  let resolve!: (x: typeof sample) => void;
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const { el, scope, click } = mount();
  await click('查看所选月份');
  scope.deptId = 4;
  await tick();
  resolve(sample);
  await tick();
  expect(el.textContent).not.toContain('25%');
  api.get.mockResolvedValueOnce({
    ...sample,
    metrics: {
      ...sample.metrics,
      timeOffBalance: { status: 'SCOPE_INCOMPLETE', value: null },
    },
  });
  await click('查看所选月份');
  expect(el.textContent).toContain('部分账户的流水超出授权范围');
  expect(api.get.mock.calls.at(-1)?.[1].params.deptId).toBe(4);
});
