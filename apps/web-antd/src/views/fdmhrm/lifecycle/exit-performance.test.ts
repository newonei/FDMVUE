import type { ExitPerformance } from '#/api/fdmhrm/exit-performance';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Handoff from './ExitPerformanceHandoff.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
const roles = ref(new Set<string>());
vi.mock('#/api/request', () => ({
  requestClient: { get: api.get, post: api.post },
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: () => true, push: api.push }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.some((c) => roles.value.has(c)),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});

const url = '/fdmhrm/lifecycle/exit-performance';
const example: ExitPerformance = {
  caseId: 1,
  status: 'OPEN',
  receipts: [],
  items: [
    {
      instanceId: 11,
      batchId: 10,
      batchName: '本人月考',
      periodKey: '2025-02',
      subject: true,
      assigned: true,
      handling: 'PERSONAL',
      taskName: '自评',
      taskId: null,
    },
    {
      instanceId: 12,
      batchId: 10,
      batchName: '团队月考',
      periodKey: '2025-02',
      subject: false,
      assigned: true,
      handling: 'TRANSFER',
      taskName: '主管评分',
      taskId: 't12',
    },
  ],
};
const cases = ref(1);
const status = ref('OPEN');
let el: HTMLDivElement;
let destroy: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  el = document.createElement('div');
  document.body.append(el);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(Handoff, {
          caseId: cases.value,
          caseStatus: status.value,
          canManage: true,
        }),
    }),
  );
  app.mount(el);
  destroy = () => {
    app.unmount();
    el.remove();
  };
  await tick();
}
function button(text: string) {
  return [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockReset();
  api.post.mockReset();
  cases.value = 1;
  status.value = 'OPEN';
  roles.value = new Set([
    'fdmhrm:lifecycle:query',
    'fdmperformance:assessment:query',
    'fdmperformance:hr',
  ]);
});
afterEach(() => destroy?.());

it('opens original assessment, submits the checked live task and refreshes its receipt', async () => {
  api.get
    .mockResolvedValueOnce(example)
    .mockResolvedValueOnce([{ id: 43, name: '接替人' }])
    .mockResolvedValueOnce({
      ...example,
      items: [example.items[0]],
      receipts: [
        {
          instanceId: 12,
          batchId: 10,
          batchName: '团队月考',
          periodKey: '2025-02',
          transferredAt: '2025-03-03T10:30:00',
        },
      ],
    });
  api.post.mockResolvedValue(true);
  await mount();
  expect(el.textContent).toContain('须由被考核人办理');
  expect(
    [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === '转交待办',
    ),
  ).toHaveLength(1);
  button('考核详情')!.click();
  expect(api.push).toHaveBeenCalledWith({
    name: 'FdmPerformanceInstanceDetail',
    params: { batchId: '10', instanceId: '11' },
  });
  button('转交待办')!.click();
  await tick();
  expect(api.get).toHaveBeenCalledWith(`${url}/recipients`, {
    params: { caseId: 1, instanceId: 12, taskId: 't12', keyword: '' },
  });
  const select = el.querySelector('select')!;
  select.value = '43';
  select.dispatchEvent(new Event('change'));
  const reason = el.querySelector<HTMLInputElement>(
    '[placeholder="转交原因"]',
  )!;
  reason.value = '岗位交接';
  reason.dispatchEvent(new Event('input'));
  await tick();
  el.querySelector('form')!.dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  );
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${url}/transfer`, {
    caseId: 1,
    instanceId: 12,
    taskId: 't12',
    assigneeUserId: 43,
    reason: '岗位交接',
  });
  expect(el.textContent).toContain('本单已转交');
  expect(button('转交待办')).toBeUndefined();
});
it('prevents late case data from rendering and suppresses actions after permission changes', async () => {
  let stale!: (r: ExitPerformance) => void;
  api.get
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          stale = resolve;
        }),
    )
    .mockResolvedValue({ ...example, caseId: 2, status: 'CLOSED', items: [] });
  await mount();
  cases.value = 2;
  status.value = 'COMPLETED';
  await tick();
  stale(example);
  await tick();
  expect(el.textContent).toContain('离职单已关闭');
  expect(el.textContent).not.toContain('团队月考');
  roles.value = new Set(['fdmhrm:lifecycle:query']);
  await tick();
  expect(el.textContent).toContain('需要离职单与智能绩效查询权限');
});
it('with original read access alone allows lookup and hides transfers', async () => {
  roles.value = new Set([
    'fdmhrm:lifecycle:query',
    'fdmperformance:assessment:query',
  ]);
  api.get.mockResolvedValue(example);
  await mount();
  expect(el.textContent).toContain('本人月考');
  expect(button('转交待办')).toBeUndefined();
});
