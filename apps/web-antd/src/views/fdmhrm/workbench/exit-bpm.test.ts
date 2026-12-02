import type { Component } from 'vue';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Shared from '../lifecycle/ExitBpmShared.vue';
import MyExit from './MyExitBpm.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
const permissions = ref(new Set<string>());
vi.mock('#/api/request', () => ({
  requestClient: { get: api.get, post: api.post },
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: () => true, push: api.push }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.some((c) => permissions.value.has(c)),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const c = loaded.testComponents();
  return { ...c, Pagination: c.Space };
});
const base = '/fdmhrm/lifecycle/exit-bpm';
const cases = [{ caseId: 5, status: 'OPEN', effectiveDate: '2025-03-31' }];
const task = {
  taskId: 't5',
  processInstanceId: 'proc5',
  taskName: '本人原审批标题',
};
const proof = {
  taskId: 't5',
  revision: 1,
  status: 'ASSIGNED_TO_ME',
  evidenceRef: 't5',
  sharedAt: '2025-03-20 09:00:00',
};
let destroy: () => void, el: HTMLDivElement;
const selected = ref(5);
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
  await nextTick();
}
async function mount(component: Component) {
  el = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(component, component === Shared ? { caseId: selected.value } : {}),
    }),
  );
  app.mount(el);
  destroy = () => {
    app.unmount();
    el.remove();
  };
  await tick();
}
function btn(label: string) {
  return [...el.querySelectorAll('button')].find(
    (x) => x.textContent?.trim() === label,
  );
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.push.mockReset();
  selected.value = 5;
  permissions.value = new Set(['bpm:task:query', 'fdmhrm:workbench:self']);
});
afterEach(() => destroy?.());
it('selects a real own task, opens original BPM, previews after the transfer and publishes only on explicit confirmation', async () => {
  let stage = 0;
  const real = { status: 'TRANSFER_RECORDED', evidenceRef: 'bpm-comment-3' };
  api.get.mockImplementation(async (url: string) => {
    if (url === `${base}/cases`) return cases;
    if (url === `${base}/preview`) return real;
    if (url === `${base}/mine`)
      return {
        tasks: stage === 0 ? [task] : [],
        total: stage === 0 ? 1 : 0,
        history: (() => {
          if (stage === 0) {
            return [];
          }
          if (stage === 1) {
            return [proof];
          }
          return [{ ...proof, ...real, revision: 2 }, proof];
        })(),
      };
    throw new Error(`unexpected ${url}`);
  });
  api.post.mockImplementation(async () => {
    stage++;
    return true;
  });
  await mount(MyExit);
  expect(el.textContent).toContain('本人原审批标题');
  expect(api.post).not.toHaveBeenCalled();
  btn('到原审批办理')!.click();
  expect(api.push).toHaveBeenCalledWith({
    name: 'BpmProcessInstanceDetail',
    query: { id: 'proc5', taskId: 't5' },
  });
  btn('向本单分享待办编号和状态')!.click();
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${base}/share`, {
    caseId: 5,
    taskId: 't5',
  });
  btn('核对最新状态')!.click();
  await tick();
  expect(el.textContent).toContain('原 BPM 有本人转派回执');
  expect(api.post).toHaveBeenCalledTimes(1);
  btn('确认向本单分享核验结果')!.click();
  await tick();
  expect(api.post).toHaveBeenCalledWith(`${base}/publish`, {
    caseId: 5,
    taskId: 't5',
    ...real,
  });
});
it('hR sees only case-bound publications and cannot open BPM details, publish, or query personal tasks', async () => {
  permissions.value = new Set(['fdmhrm:lifecycle:query']);
  api.get.mockResolvedValue([proof]);
  await mount(Shared);
  expect(api.get.mock.calls).toEqual([
    [`${base}/published`, { params: { caseId: 5 } }],
  ]);
  expect(el.textContent).toContain('t5');
  expect(el.textContent).not.toContain(task.taskName);
  expect(btn('到原审批办理')).toBeUndefined();
  expect(btn('确认向本单分享核验结果')).toBeUndefined();
  expect(api.post).not.toHaveBeenCalled();
});
it('does not render an old disclosure after switching cases and does not load BPM without its own right', async () => {
  permissions.value = new Set(['fdmhrm:lifecycle:query']);
  let resolve!: (r: unknown[]) => void;
  api.get
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockResolvedValueOnce([]);
  await mount(Shared);
  selected.value = 9;
  await tick();
  resolve([proof]);
  await tick();
  expect(el.textContent).not.toContain('t5');
  destroy();
  api.get.mockClear();
  await mount(MyExit);
  expect(api.get).not.toHaveBeenCalled();
  expect(el.textContent).toContain('需要员工自助和 BPM 待办查询权限');
});
