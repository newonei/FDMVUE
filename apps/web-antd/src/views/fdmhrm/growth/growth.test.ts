import { createApp, nextTick } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import Plans from './Plans.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
let cleanup = () => {};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('员工只能通过本人接口提交带来源的实践计划，复评交回经办人', async () => {
  let status = 'ACTIVE';
  const row = {
    id: 7,
    employeeName: '员工甲',
    goal: '毛利归因',
    status,
    dueDate: '2027-01-01',
    reviewId: 14,
    reviewSnapshot: '利润归因不足',
  };
  api.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/self/context'))
      return {
        courses: [],
        reviews: [],
        postId: 1,
        employeeId: 1,
        name: '员工甲',
      };
    if (url.endsWith('/self/page'))
      return { list: [{ ...row, status }], total: 1 };
    if (url.endsWith('/self/get'))
      return { ...row, status, steps: [], evidence: [] };
    throw new Error(url);
  });
  api.post.mockImplementation(async () => {
    status = 'SUBMITTED';
    return true;
  });
  const root = document.createElement('div');
  const app = createApp(Plans, { self: true });
  app.mount(root);
  cleanup = () => app.unmount();
  const tick = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };
  await tick();
  const click = (label: string) =>
    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === label)!
      .click();
  click('查看计划');
  await tick();
  expect(root.textContent).toContain('来源复盘 #14');
  const input = root.querySelector('article input') as HTMLInputElement;
  input.value = '复盘报告已补充成本数据';
  input.dispatchEvent(new Event('input'));
  await tick();
  click('提交复评');
  await tick();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/growth/self/submit', {
    planId: 7,
    evidence: input.value,
  });
  expect(root.textContent).toContain('待复评');
  expect(root.textContent).not.toContain('保存复评意见');
});
