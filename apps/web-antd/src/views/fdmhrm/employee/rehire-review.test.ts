import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Review from './RehireReview.vue';

const api = vi.hoisted(() => ({
  getRehireReview: vi.fn(),
  recordRehireDecision: vi.fn(),
  manager: true,
}));
vi.mock('#/api/fdmhrm/rehire', () => api);
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => api.manager }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  const stubs = testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...stubs,
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            [
              h('option'),
              ...p.options.map((o: { label: string; value: string }) =>
                h('option', { value: o.value }, o.label),
              ),
            ],
          ),
    }),
  };
});

const base = {
  employeeId: 7,
  assignmentId: 20,
  lastWorkDate: '2026-11-01',
  latestDeparture: true,
  postName: '工程师',
  history: [],
};
const conditional = {
  id: 91,
  version: 1,
  status: 'CONDITIONAL',
  evidenceRef: '原卷-1',
  conditionText: '核实培训凭证',
  decidedBy: 7,
  decidedAt: '2026-11-01',
};
const approval = {
  ...conditional,
  id: 92,
  version: 2,
  status: 'ELIGIBLE',
  evidenceRef: '准-2',
  conditionText: null,
  reviewRef: '培训-3',
};
let cleanup = () => {};
const tick = async () => {
  await Promise.resolve();
  await nextTick();
  await nextTick();
};
function button(host: Element, text: string) {
  return [...host.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
}
function input(host: Element, i: number, value: string) {
  const el = host.querySelectorAll('input')[i]!;
  el.value = value;
  el.dispatchEvent(new Event('input'));
}
beforeEach(() => {
  api.getRehireReview.mockReset();
  api.recordRehireDecision.mockReset();
  api.manager = true;
});
afterEach(() => cleanup());

it('离职单登记新版本，未提供条件复核依据时无法放行', async () => {
  api.getRehireReview
    .mockResolvedValueOnce({ ...base, exitCaseId: 11, history: [conditional] })
    .mockResolvedValueOnce({
      ...base,
      exitCaseId: 11,
      history: [approval, conditional],
    });
  const app = createApp(Review, { exitCaseId: 11 });
  const root = document.createElement('div');
  app.mount(root);
  cleanup = () => app.unmount();
  await tick();
  expect(api.getRehireReview).toHaveBeenCalledWith('exit', 11);
  expect(root.textContent).toContain('已办结离职单 #11');
  button(root, '登记资格新版本')!.click();
  await tick();
  const select = root.querySelector('select')!;
  select.value = 'ELIGIBLE';
  select.dispatchEvent(new Event('change'));
  await tick();
  input(root, 0, '  准-2  ');
  await tick();
  button(root, '保存人工核定')!.click();
  await tick();
  expect(api.recordRehireDecision).not.toHaveBeenCalled();
  input(root, 1, ' 培训-3 ');
  await tick();
  button(root, '保存人工核定')!.click();
  await tick();
  expect(api.recordRehireDecision).toHaveBeenCalledWith({
    employeeId: 7,
    assignmentId: 20,
    expectedVersion: 1,
    status: 'ELIGIBLE',
    evidenceRef: '准-2',
    reviewRef: '培训-3',
    conditionText: undefined,
  });
  expect(root.textContent).toContain('第 2 版');
  expect(root.textContent).toContain('原卷-1');
  expect(button(root, '采用此放行版本')).toBeUndefined();
});
it('返聘经办的旧异步结果不会带入另一员工，未授权核定者只能选用已放行版本', async () => {
  api.manager = false;
  let resolve!: (value: unknown) => void;
  api.getRehireReview
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockResolvedValueOnce({ ...base, employeeId: 8, history: [approval] })
    .mockResolvedValueOnce({ ...base, employeeId: 9, history: [conditional] });
  const adopted = vi.fn();
  const host = document.createElement('div');
  const id = ref(7);
  const app = createApp(
    defineComponent(
      () => () => h(Review, { employeeId: id.value, onApproved: adopted }),
    ),
  );
  app.mount(host);
  cleanup = () => app.unmount();
  id.value = 8;
  await tick();
  resolve({
    ...base,
    history: [{ ...approval, evidenceRef: '前一员工不应显示' }],
  });
  await tick();
  expect(host.textContent).not.toContain('前一员工不应显示');
  expect(button(host, '登记资格新版本')).toBeUndefined();
  expect(host.textContent).toContain('历史离职任职段');
  button(host, '采用此放行版本')!.click();
  await tick();
  expect(adopted).toHaveBeenLastCalledWith(92);
  id.value = 9;
  await tick();
  expect(adopted).toHaveBeenLastCalledWith(undefined);
  expect(host.textContent).toContain('附条件待复核');
  expect(button(host, '采用此放行版本')).toBeUndefined();
});
