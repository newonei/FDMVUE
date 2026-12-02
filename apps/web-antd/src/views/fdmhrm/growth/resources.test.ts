import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ResourceMatches from './ResourceMatches.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'model-request' }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
let stop = () => {};
const mentor = {
  id: 81,
  type: 'MENTOR',
  sourceId: 7,
  title: '利润分析导师',
  minutes: 40,
  remaining: 1,
  weekly: {
    weeklyBudget: 90,
    weeks: [],
    unknownExisting: 0,
    candidateUndated: false,
    impreciseTime: true,
    timeConflict: false,
    exceedsBudget: false,
    past: false,
  },
  when: '2027-01-01',
  reasons: ['对应本人已确认复盘中的能力项'],
  refs: ['REVIEW-3', 'MENTOR-7'],
};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const el = document.createElement('div');
  const app = createApp(ResourceMatches, { planId: 5, active: true });
  app.mount(el);
  stop = () => app.unmount();
  await tick();
  return el;
}
function button(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (t) => t.textContent?.trim() === label,
  );
  expect(b).toBeTruthy();
  return b!;
}
async function click(el: Element, label: string) {
  button(el, label).click();
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => stop());
it('没有启用模型也可核实名额、理由与来源，员工填写本人意向后沿用原报名凭证', async () => {
  let booked = false;
  http.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/book')) {
      booked = true;
      return 61;
    }
    return {
      options: booked ? [] : [mentor],
      bookings: booked
        ? [
            {
              id: 81,
              kind: 'MENTOR',
              title: mentor.title,
              sourceId: 7,
              reasons: '岗位',
              refs: 'MENTOR-7',
              bookingId: 61,
              status: 'APPLIED',
            },
          ]
        : [],
      aiStatus: 'MANUAL',
    };
  });
  const el = await mount();
  expect(http.post).not.toHaveBeenCalled();
  await click(el, '查看匹配资源');
  expect(el.textContent).toContain('剩余 1 个名额');
  expect(el.textContent).toContain('REVIEW-3');
  await click(el, '选择此项');
  expect(button(el, '确认报名').disabled).toBe(true);
  const input = el.querySelector('input')!;
  input.value = '我愿意参加';
  input.dispatchEvent(new Event('input'));
  await tick();
  await click(el, '确认报名');
  expect(http.post).toHaveBeenCalledWith('/fdmhrm/growth/self/resources/book', {
    planId: 5,
    matchId: 81,
    intent: '我愿意参加',
  });
  expect(el.textContent).toContain('原报名 #61');
  expect(el.textContent).toContain('待甄选');
  expect(http.post.mock.calls.some((x) => x[0].endsWith('/model'))).toBe(false);
});
it('没有符合条件的资源显示真实空态；模型异常时保留人工入口与原请求号', async () => {
  http.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/model')) throw new Error('unavailable');
    return { options: [], bookings: [], aiStatus: 'MANUAL' };
  });
  const el = await mount();
  await click(el, '查看匹配资源');
  expect(el.textContent).toContain('当前没有符合本计划、时间和有效名额');
  await click(el, '参考模型课程建议');
  await click(el, '参考模型课程建议');
  expect(el.textContent).toContain('模型课程建议暂不可用');
  const calls = http.post.mock.calls
    .filter((x) => x[0].endsWith('/model'))
    .map((x) => x[1]);
  expect(calls).toEqual([
    { planId: 5, requestKey: 'model-request' },
    { planId: 5, requestKey: 'model-request' },
  ]);
});
