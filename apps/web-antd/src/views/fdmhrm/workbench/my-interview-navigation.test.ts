import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Workbench from './index.vue';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (c: string[]) => c.includes('fdmhrm:workbench:self'),
  }),
}));
vi.mock('@vben/common-ui', () => ({
  Page: defineComponent(
    (_, { slots }) =>
      () =>
        h('main', slots.default?.()),
  ),
}));
vi.mock('vue-router', async (importActual) => ({
  ...(await importActual<typeof import('vue-router')>()),
  useRoute: () => ({ query: {} }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const s = loaded.testComponents();
  const pane = defineComponent({ props: ['tab'], setup: () => () => null });
  const Tabs = Object.assign(
    defineComponent({
      emits: ['update:activeKey'],
      setup(_, { slots, emit }) {
        return () =>
          h(
            'nav',
            slots
              .default?.()
              .filter((v) => v.type === pane)
              .map((v) =>
                h(
                  'button',
                  { onClick: () => emit('update:activeKey', v.key) },
                  v.props?.tab,
                ),
              ),
          );
      },
    }),
    { TabPane: pane },
  );
  return {
    ...s,
    Tabs,
    Table: Object.assign(
      defineComponent(() => () => null),
      { Column: s.Space },
    ),
    Form: Object.assign(s.Form, { Item: s.FormItem }),
    InputNumber: s.Input,
    Pagination: s.Space,
    Popconfirm: s.Space,
  };
});
const empty = { list: [], total: 0 };
const root = '/fdmhrm/recruitment/my-interviews';
const meeting = {
  id: 12,
  roundNo: 1,
  startAt: '2026-12-02 08:00',
  endAt: '2026-12-02 08:30',
  venue: '面谈室',
  status: 'CONFIRMED',
  role: 'LEAD',
  postId: 7,
  positionTitle: '运营',
  candidateName: '隔离应试者',
  reminded: 0,
};
const item = {
  kind: 'INTERVIEW',
  sourceId: 12,
  at: '2026-12-02T08:00',
  allDay: false,
  acknowledged: false,
};
let unmount = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function click(el: Element, title: string) {
  const b = [...el.querySelectorAll('button')].find(
    (e) => e.textContent?.trim() === title,
  );
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.get.mockImplementation(async (url: string) => {
    if (url === `${root}/12`)
      return { meeting, evidence: [], opinion: null, canEdit: false };
    if (url === `${root}/page`) return { list: [meeting], total: 1 };
    if (url.endsWith('/reminders')) return { leadDays: 7, items: [item] };
    if (url.endsWith('/month')) return [item];
    if (url.endsWith('/mine')) return { assignments: [], deadlines: [] };
    return empty;
  });
});
afterEach(() => unmount());
it('仅有工作台权限，从标签和提前提醒都可进入本人真实场次，无需招聘菜单', async () => {
  const host = document.createElement('div');
  const app = createApp(Workbench);
  app.mount(host);
  unmount = () => app.unmount();
  await tick();
  expect(host.textContent).not.toContain('我的面评催办');
  await click(host, '我的面试');
  await click(host, '查看场次 #12');
  expect(host.textContent).toContain('本人面评 · 场次 #12');
  await click(host, '我的申请');
  await click(host, '打开我的面试');
  expect(host.textContent).toContain('本人面评 · 场次 #12');
  expect(http.get.mock.calls.filter(([p]) => p === `${root}/12`)).toHaveLength(
    2,
  );
});
