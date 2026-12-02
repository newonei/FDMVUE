import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import EnterpriseCalendar from './EnterpriseCalendar.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const b = testComponents();
  const { defineComponent: component, h: render } = await import('vue');
  const box = component(
    (_, { slots }) =>
      () =>
        render('div', slots.default?.()),
  );
  return {
    ...b,
    Form: Object.assign(box, { Item: box }),
    Table: Object.assign(
      component(() => () => render('table')),
      { Column: box },
    ),
  };
});
let unmount = () => {};
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});
afterEach(() => unmount());
const preview = {
  periodStatus: 'OPEN',
  date: '2025-01-01',
  fingerprint: 'scoped-evidence',
  days: [],
  changeable: 2,
  protectedDays: 1,
};
async function settle() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function page(manage: boolean) {
  const node = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(EnterpriseCalendar, {
          companyId: 3,
          deptId: 4,
          companyName: '公司甲',
          deptName: '一组',
          manage,
          posts: [],
          periodId: 8,
          period: '2025-01',
        }),
    }),
  );
  app.mount(node);
  unmount = () => app.unmount();
  await settle();
  return node;
}
function button(node: Element, text: string) {
  return [...node.querySelectorAll('button')].find((e) =>
    e.textContent?.includes(text),
  );
}
it('checks the selected period and requires a separate confirmation with the exact preview fingerprint', async () => {
  api.get.mockImplementation((url: string) =>
    Promise.resolve(url.endsWith('/list') ? [] : preview),
  );
  api.post.mockResolvedValue({ updated: 2 });
  const node = await page(true);
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/attendance/calendar/list', {
    params: { companyId: 3, deptId: 4, month: '2025-01' },
  });
  expect(button(node, '确认应用')).toBeUndefined();
  button(node, '预览选中日期差异')!.click();
  await settle();
  expect(api.post).not.toHaveBeenCalled();
  expect(node.textContent).toContain('保护 1 项');
  button(node, '确认应用 2 项')!.click();
  await settle();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/attendance/calendar/apply', {
    periodId: 8,
    date: '2025-01-01',
    fingerprint: 'scoped-evidence',
  });
});
it('read-only operators can preview and see protection counts without a publishing or applying action', async () => {
  api.get.mockImplementation((url: string) =>
    Promise.resolve(url.endsWith('/list') ? [] : preview),
  );
  const node = await page(false);
  button(node, '预览选中日期差异')!.click();
  await settle();
  expect(node.textContent).toContain('保护 1 项');
  expect(button(node, '确认应用')).toBeUndefined();
  expect(button(node, '提报此日日历')).toBeUndefined();
  expect(api.post).not.toHaveBeenCalled();
});
