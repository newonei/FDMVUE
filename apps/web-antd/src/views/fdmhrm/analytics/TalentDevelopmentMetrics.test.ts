import type { TeamPeriod } from '#/api/fdmhrm/analytics';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import TalentDevelopmentMetrics from './TalentDevelopmentMetrics.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
let done = () => {};
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => done());
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function mount() {
  const el = document.createElement('div');
  const scope = ref<TeamPeriod>({ companyId: 2, deptId: 3, period: '2020-03' });
  const app = createApp(
    defineComponent({
      setup: () => () => h(TalentDevelopmentMetrics, { scope: scope.value }),
    }),
  );
  app.mount(el);
  done = () => app.unmount();
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(label),
    )!;
  return { el, scope, button };
}
it('明确区分学习班完成、技能独立复评与缺失分母，切换部门不会展示旧请求', async () => {
  const { el, scope, button } = mount();
  let finish: (v: unknown) => void = () => {};
  http.get.mockImplementationOnce(
    () => new Promise((resolve) => (finish = resolve)),
  );
  button('查看人才储备指标').click();
  await tick();
  scope.value = { companyId: 2, deptId: 8, period: '2020-03' };
  await tick();
  finish({
    period: '2020-03',
    through: '2020-03-31',
    metrics: { readyNow: { percent: 77, status: 'OK' } },
    openActions: [],
  });
  await tick();
  expect(el.textContent).not.toContain('77%');
  http.get.mockResolvedValue({
    period: '2020-03',
    through: '2020-03-31',
    metrics: {
      classCompleted: { percent: 55.5, status: 'OK' },
      skillMet: { percent: null, status: 'NO_SOURCE' },
    },
    openActions: [],
  });
  button('查看人才储备指标').click();
  await tick();
  expect(http.get).toHaveBeenLastCalledWith(
    '/fdmhrm/analytics/talent-development',
    { params: scope.value },
  );
  expect(el.textContent).toContain('学习班结业率55.5%');
  expect(el.textContent).toContain('技能证据达标率未知');
  expect(el.textContent).not.toContain('可立即接任');
});
it('仅从所选范围打开盘点行动，使用原版本跟进并在刷新后清空说明', async () => {
  const initial = {
    period: '2020-03',
    through: '2020-03-31',
    metrics: { readyNow: { percent: null, status: 'SMALL_SAMPLE' } },
    openActions: [{ id: 61, nextDate: '2020-04-12', revision: 2 }],
  };
  const { el, button } = mount();
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('/action')
      ? { ...initial.openActions[0], action: '安排带教' }
      : initial,
  );
  http.post.mockResolvedValue(true);
  button('查看人才储备指标').click();
  await tick();
  expect(el.textContent).toContain('样本不足');
  button('行动 #61').click();
  await tick();
  expect(http.get).toHaveBeenLastCalledWith(
    '/fdmhrm/analytics/talent-development/action',
    { params: { companyId: 2, deptId: 3, period: '2020-03', id: 61 } },
  );
  expect(el.textContent).toContain('安排带教');
  const result = el.querySelector('textarea')!;
  result.value = '已复访';
  result.dispatchEvent(new Event('input'));
  await tick();
  button('保存跟进').click();
  await tick();
  expect(http.post).toHaveBeenCalledWith('/fdmhrm/analytics/follow-up', {
    id: 61,
    revision: 2,
    result: '已复访',
    close: false,
    nextDate: '2020-04-12',
  });
  expect(el.querySelector('textarea')).toBeNull();
});
