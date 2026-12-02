import type { ProbationGoalSource } from '#/api/fdmhrm/lifecycle';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import GoalSource from './ProbationGoalSource.vue';

const get = vi.hoisted(() => vi.fn());
vi.mock('#/api/request', () => ({ requestClient: { get } }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const { Button } = loaded.testComponents();
  return { Button };
});

const url = '/fdmhrm/lifecycle/probation-goal-source';
const legacy: ProbationGoalSource = {
  caseId: 10,
  mode: 'LEGACY',
  goal: '历史约定',
  confirmedBy: null,
  templateId: null,
  templateRevision: null,
  templateName: null,
  defaultProbationGoal: null,
  sourceRef: null,
};
const revised: ProbationGoalSource = {
  caseId: 11,
  mode: 'OVERRIDE',
  goal: '独立核验三笔试点单',
  confirmedBy: 46,
  templateId: 730,
  templateRevision: 3,
  templateName: '运营试用要求',
  defaultProbationGoal: '独立核验两笔试点单\n经理复核',
  sourceRef: 'HR-2026-116',
};
const manual: ProbationGoalSource = {
  ...legacy,
  caseId: 12,
  mode: 'MANUAL',
  goal: '由双方单独约定',
  confirmedBy: 81,
};
let dispose: (() => void) | undefined;
function mount(initial: number) {
  const caseId = ref(initial);
  const root = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () => h(GoalSource, { caseId: caseId.value }),
    }),
  );
  app.mount(root);
  dispose = () => app.unmount();
  return { caseId, root };
}
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function pending() {
  let reject!: (e: Error) => void,
    resolve!: (value: ProbationGoalSource) => void;
  const promise = new Promise<ProbationGoalSource>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}
beforeEach(() => get.mockReset());
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

it('identifies legacy records without fabricating an approver or template version', async () => {
  get.mockResolvedValue(legacy);
  const { root } = mount(10);
  await flush();
  expect(get).toHaveBeenCalledWith(url, { params: { caseId: 10 } });
  expect(root.textContent).toContain('历史报到单未登记目标来源');
  expect(root.textContent).not.toContain('经办人');
  expect(root.querySelector('details')).toBeNull();
});

it('shows the approval and original frozen wording for a manually revised goal', async () => {
  get.mockResolvedValue(revised);
  const { root } = mount(11);
  await flush();
  for (const evidence of [
    '经办人按模板修改',
    '运营试用要求',
    '版本 3',
    'HR-2026-116',
    '经办人 #46',
  ]) {
    expect(root.textContent).toContain(evidence);
  }
  const details = root.querySelector('details')!;
  expect(details.querySelector('summary')?.textContent).toContain(
    '查看报到时的模板原文',
  );
  expect(details.querySelector('p')?.textContent).toBe(
    revised.defaultProbationGoal,
  );
  expect(details.querySelector('p')?.textContent).not.toBe(revised.goal);
});

it('clears the previous case immediately and ignores late success and failure from older cases', async () => {
  const latest = pending();
  const slow = pending();
  const slower = pending();
  get
    .mockResolvedValueOnce(revised)
    .mockReturnValueOnce(slow.promise)
    .mockReturnValueOnce(slower.promise)
    .mockReturnValueOnce(latest.promise);
  const { caseId, root } = mount(11);
  await flush();
  expect(root.textContent).toContain('运营试用要求');
  caseId.value = 13;
  await nextTick();
  expect(root.textContent).not.toContain('运营试用要求');
  caseId.value = 14;
  await nextTick();
  caseId.value = 12;
  await nextTick();
  latest.resolve(manual);
  await flush();
  slow.resolve({ ...revised, caseId: 13, templateName: '上一单资料' });
  slower.reject(new Error('上一单已失效'));
  await flush();
  expect(root.textContent).toContain('经办人 #81 填写');
  expect(root.textContent).not.toContain('上一单资料');
  expect(root.querySelector('details, button')).toBeNull();
  expect(get.mock.calls.map(([, options]) => options.params.caseId)).toEqual([
    11, 13, 14, 12,
  ]);
});

it('retries the failed case from its real action and restores its registered source', async () => {
  get
    .mockRejectedValueOnce(new Error('网络超时'))
    .mockResolvedValueOnce({ ...revised, mode: 'TEMPLATE' });
  const { root } = mount(11);
  await flush();
  expect(root.textContent).toContain('试用目标来源暂时无法读取');
  const retry = root.querySelector('button')!;
  expect(retry.textContent).toContain('重读来源');
  retry.click();
  await flush();
  expect(get).toHaveBeenNthCalledWith(2, url, { params: { caseId: 11 } });
  expect(root.textContent).toContain('采用模板目标');
  expect(root.textContent).not.toContain('暂时无法读取');
  expect(root.querySelector('details, button')).toBeNull();
});
