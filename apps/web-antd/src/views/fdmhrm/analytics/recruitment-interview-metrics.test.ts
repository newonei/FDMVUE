import { createApp, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RecruitmentInterviewMetrics from './RecruitmentInterviewMetrics.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: { get: api.get } }));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: () => true, push: api.push }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
const ok = (value: number) => ({ value, status: 'OK' });
const base = {
  rescheduleRate: ok(20),
  attendanceRate: ok(80),
  noShowRate: ok(20),
  lateFeedbackRate: { value: null, status: 'SMALL_SAMPLE' },
  unreviewedRate: { value: null, status: 'NO_SOURCE' },
};
const report = {
  period: '2025-04',
  windowHours: 48,
  status: 'OK',
  rounds: [
    { ...base, postId: 7, postName: '运营', roundNo: 1 },
    { ...base, postId: 7, postName: '运营', roundNo: 2 },
    { ...base, postId: 8, postName: '采购', roundNo: 1 },
  ],
};
let dispose: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function mount() {
  const scope = reactive({ companyId: 2, deptId: 3, period: '2025-04' });
  const app = createApp(RecruitmentInterviewMetrics, { scope });
  const el = document.createElement('div');
  app.mount(el);
  dispose = () => app.unmount();
  return {
    scope,
    el,
    async click(name: string) {
      [...el.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === name)!
        .click();
      await tick();
    },
    async pick(name: string, id: number) {
      const select = el.querySelector<HTMLSelectElement>(
        `select[aria-label="${name}"]`,
      )!;
      select.value = String(id);
      select.dispatchEvent(new Event('change'));
      await tick();
    },
  };
}
beforeEach(() => {
  api.get.mockReset().mockResolvedValue(report);
  api.push.mockReset();
});
afterEach(() => dispose());
it('显式选择窗口、按真实岗位与轮次筛选并区分未披露的指标', async () => {
  const { el, click, pick } = mount();
  expect(api.get).not.toHaveBeenCalled();
  await click('查询轮次指标');
  expect(api.get).toHaveBeenCalledWith(
    '/fdmhrm/analytics/recruitment-metrics/interviews',
    { params: { companyId: 2, deptId: 3, period: '2025-04', windowHours: 48 } },
  );
  expect(el.querySelectorAll('tbody tr')).toHaveLength(3);
  await pick('招聘岗位', 7);
  await pick('面试轮次', 2);
  expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(el.querySelector('tbody')?.textContent).toContain('运营 #7');
  expect(el.querySelector('tbody')?.textContent).toContain('样本不足');
  expect(el.querySelector('tbody')?.textContent).toContain('资料不足');
  await click('进入招聘办理');
  expect(api.push).toHaveBeenCalledWith({ name: 'FdmHrmRecruitment' });
  await pick('面评分析窗口', 72);
  expect(el.querySelector('table')).toBeNull();
  await click('查询轮次指标');
  expect(api.get.mock.calls.at(-1)?.[1].params.windowHours).toBe(72);
});
it('组织切换不复用旧返回，不展示低频岗位名单', async () => {
  let resolve!: (r: typeof report) => void;
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const { el, click, scope } = mount();
  await click('查询轮次指标');
  scope.deptId = 4;
  await tick();
  resolve(report);
  await tick();
  expect(el.textContent).not.toContain('运营');
  api.get.mockResolvedValueOnce({
    ...report,
    status: 'SMALL_SAMPLE',
    rounds: [],
  });
  await click('查询轮次指标');
  expect(el.textContent).toContain('岗位或轮次样本不足');
  expect(el.textContent).not.toContain('运营');
});
