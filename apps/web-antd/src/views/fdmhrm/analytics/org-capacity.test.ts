import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import OrgCapacity from './OrgCapacity.vue';
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const b = testComponents();
  const { defineComponent: comp, h: render } = await import('vue');
  const blank = comp(() => () => render('div'));
  const column = comp({
    props: ['title'],
    setup(p, { slots }) {
      return () =>
        p.title === '有效任职'
          ? render(
              'div',
              slots.default?.({ record: { postId: 9, postName: '岗位甲' } }),
            )
          : null;
    },
  });
  return {
    ...b,
    Pagination: blank,
    Table: Object.assign(
      comp(
        (_, { slots }) =>
          () =>
            render('section', slots.default?.()),
      ),
      { Column: column },
    ),
    Select: comp({
      props: ['value'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          render('input', {
            class: 'family',
            value: p.value,
            onInput: (e: Event) =>
              emit('update:value', (e.target as HTMLInputElement).value),
          });
      },
    }),
  };
});
let unmount = () => {};
beforeEach(() => {
  api.get.mockReset();
});
afterEach(() => unmount());
const response = {
  asOf: '2025-01-31',
  monthStart: '2025-01-01',
  queriedAt: '2025-03-01T10:00:00',
  rosterObserved: true,
  handoverSource: 'NO_HISTORY',
  knownPositions: 3,
  knownVacancies: 2,
  knownExcess: 0,
  postsWithPlan: 1,
  postsWithoutPlan: 1,
  totals: {
    people: 1,
    primary: 1,
    secondary: 1,
    entries: 0,
    exits: 0,
    confirmed: null,
    transferIn: 0,
    transferOut: 0,
    handover: null,
  },
  families: [{ code: 'MFG', name: '制造' }],
  rows: [
    {
      postId: 9,
      postName: '岗位甲',
      directoryStatus: 'DISABLED',
      vacancies: 2,
    },
  ],
};
async function settle() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function render() {
  const el = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(OrgCapacity, {
          scope: { companyId: 2, deptId: 3, period: '2025-01' },
        }),
    }),
  );
  app.mount(el);
  unmount = () => app.unmount();
  await settle();
  return el;
}
it('carries the same company, department, historical date and post into the protected drill-down', async () => {
  api.get.mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/roster') ? { list: [], total: 0 } : response,
    ),
  );
  const el = await render();
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/analytics/org-capacity', {
    params: {
      companyId: 2,
      deptId: 3,
      asOf: '2025-01-31',
      familyCode: undefined,
      unclassified: false,
    },
  });
  expect(el.textContent).toContain('已登记在岗 1 人');
  expect(el.textContent).toContain('待交接 未观测');
  expect(el.textContent).toContain('需先核对目录及编制');
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.includes('花名册'))!
    .click();
  await settle();
  expect(api.get).toHaveBeenCalledWith(
    '/fdmhrm/analytics/org-capacity/roster',
    {
      params: {
        companyId: 2,
        deptId: 3,
        postId: 9,
        asOf: '2025-01-31',
        pageNo: 1,
        pageSize: 20,
      },
    },
  );
  const family = el.querySelector<HTMLInputElement>('input.family')!;
  family.value = 'MFG';
  family.dispatchEvent(new Event('input'));
  await settle();
  expect(api.get).toHaveBeenLastCalledWith('/fdmhrm/analytics/org-capacity', {
    params: {
      companyId: 2,
      deptId: 3,
      asOf: '2025-01-31',
      familyCode: 'MFG',
      unclassified: false,
    },
  });
});
it('displays a failed authorized fetch without retaining a stale dashboard or emitting an unhandled rejection', async () => {
  api.get.mockRejectedValue(new Error('denied'));
  const el = await render();
  expect(el.textContent).toContain('组织编制载入失败');
  expect(el.textContent).not.toContain('已登记在岗');
});
