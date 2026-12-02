import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Match from './GroupMatch.vue';
import Summary from './GroupSummary.vue';
import Rules from './PostAttendanceGroups.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'isolated-group-0001' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const components = testComponents();
  return { ...components, InputNumber: components.Input };
});
let dispose: () => void;
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});
afterEach(() => dispose?.());
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function click(root: HTMLElement, label: string) {
  [...root.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === label)!
    .click();
}
const rule = {
  id: 11,
  companyId: 1,
  deptId: 2,
  postId: 3,
  version: 2,
  effectiveFrom: '2026-11-01',
  groupName: '晚班组',
  groupCode: 'NIGHT',
  weekdays: [1, 4],
  shiftStart: '21:00',
  shiftEnd: '05:00',
  basis: '夜班制度',
  status: 'PENDING',
  useDefault: false,
};
it('调岗日发生变化时丢弃旧班表回包，区分核准的恢复与从未分组', async () => {
  const date = ref('2026-11-07');
  let resolve!: (v: object) => void;
  api.get
    .mockImplementationOnce(
      () =>
        new Promise((ok) => {
          resolve = ok;
        }),
    )
    .mockResolvedValueOnce({
      source: 'PERIOD_DEFAULT',
      rule: { ...rule, version: 3, basis: '恢复文件' },
    });
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(Match, { companyId: 1, deptId: 2, postId: 3, date: date.value }),
    }),
  );
  const root = document.createElement('div');
  app.mount(root);
  dispose = () => app.unmount();
  date.value = '2026-12-01';
  await flush();
  resolve({ source: 'GROUP', rule });
  await flush();
  expect(root.textContent).toContain('恢复文件');
  expect(root.textContent).not.toContain('晚班组');
  expect(api.get.mock.lastCall?.[1]).toEqual({
    params: { companyId: 1, deptId: 2, postId: 3, date: '2026-12-01' },
  });
});
it('经办人打开待核准版本后凭真实版本号提交复核意见', async () => {
  const root = document.createElement('div');
  api.get.mockResolvedValue([rule]);
  api.post.mockResolvedValue(true);
  const app = createApp(Rules, {
    companyId: 1,
    deptId: 2,
    posts: [{ id: 3, name: '夜班岗位' }],
    manage: true,
  });
  app.mount(root);
  dispose = () => app.unmount();
  await flush();
  expect(root.textContent).toContain('晚班组');
  click(root, '复核规则');
  await flush();
  const field = root.querySelector<HTMLInputElement>(
    '[data-field="复核意见"] input',
  )!;
  field.value = '班表与文件一致';
  field.dispatchEvent(new Event('input'));
  await flush();
  click(root, '核准');
  await flush();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/attendance/groups/review', {
    id: 11,
    approve: true,
    reason: '班表与文件一致',
  });
});
it('锁月分组按选中的历史版本取数', async () => {
  const root = document.createElement('div');
  api.get.mockResolvedValue([]);
  const app = createApp(Summary, { periodId: 20, latest: 3 });
  app.mount(root);
  dispose = () => app.unmount();
  await flush();
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/attendance/groups/summary', {
    params: { periodId: 20, version: 3 },
  });
});
