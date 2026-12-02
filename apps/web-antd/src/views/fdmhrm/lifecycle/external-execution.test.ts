import type { CaseDetail } from '#/api/fdmhrm/lifecycle';

import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ExternalCaseLedger from './ExternalCaseLedger.vue';
import ExternalQueue from './ExternalQueue.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), user: 7 }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'cmd-test' }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: api.user } }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const s = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...s,
    Pagination: s.Space,
    Select: defineComponent({
      props: ['options', 'value', 'fieldNames'],
      emits: ['update:value', 'change'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (ev: Event) => {
                const k = p.fieldNames?.value ?? 'value';
                const x = (ev.target as HTMLSelectElement).value;
                const v = p.options.find(
                  (o: Record<string, unknown>) => String(o[k]) === x,
                )?.[k];
                emit('update:value', v);
                emit('change', v);
              },
            },
            p.options?.map((o: Record<string, number | string>) =>
              h(
                'option',
                { value: o[p.fieldNames?.value ?? 'value'] },
                o[p.fieldNames?.label ?? 'label'],
              ),
            ),
          ),
    }),
  };
});
const row = {
  id: 4,
  caseId: 2,
  taskId: 8,
  taskTitle: '资产归还',
  kind: 'ASSET',
  systemCode: 'AS01',
  expectedOp: '归还设备',
  approvalRef: 'AP-07',
  revision: 2,
  attempt: 1,
  status: 'REPORTED',
  reporterId: 7,
};
const detail: CaseDetail = {
  id: 2,
  employeeId: 5,
  employeeName: '隔离',
  companyId: 1,
  deptId: 2,
  postId: 3,
  type: 'EXIT',
  status: 'OPEN',
  effectiveDate: '2025-01-01',
  dueDate: '2025-01-04',
  goal: '交接',
  tasks: [{ id: 8, title: '资产归还', status: 'OPEN' }],
};
let stop: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(
  opts: {
    canManage?: boolean;
    queue?: boolean;
    state?: 'COMPLETED' | 'OPEN';
  } = {},
) {
  const el = document.createElement('div');
  const app = opts.queue
    ? createApp(ExternalQueue, {
        directory: {
          companies: [{ id: 1, name: '隔离公司' }],
          departments: [{ id: 2, name: '隔离部门', parentId: 0 }],
          posts: [],
          scopes: [{ companyId: 1, deptId: 2 }],
        },
      })
    : createApp(ExternalCaseLedger, {
        canManage: opts.canManage ?? true,
        detail: { ...detail, status: opts.state ?? 'OPEN' },
      });
  app.mount(el);
  stop = () => app.unmount();
  await tick();
  return {
    el,
    async click(s: string) {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent?.trim() === s,
      );
      expect(b).toBeTruthy();
      b!.click();
      await tick();
    },
    async input(label: string, v: string) {
      const x = el.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-field="${label}"] input,[data-field="${label}"] select`,
      )!;
      x.value = v;
      x.dispatchEvent(new Event(x.tagName === 'SELECT' ? 'change' : 'input'));
      await tick();
    },
  };
}
beforeEach(() => {
  api.user = 7;
  api.get.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      (() => {
        if (url.endsWith('/list')) {
          return [row];
        }
        if (url.endsWith('/pending')) {
          return {
            list: [
              {
                ...row,
                type: 'EXIT',
                companyId: 1,
                deptId: 2,
                dueDate: '2025-06-01',
              },
            ],
            total: 1,
          };
        }
        return [];
      })(),
    ),
  );
  api.post.mockReset();
});
afterEach(() => stop());
it('回执登记人不能从界面给自己的结果放行，已关闭的单据仅可复查历史', async () => {
  let w = await mount();
  expect(w.el.textContent).toContain('等待其他经办人独立核对');
  expect(w.el.textContent).not.toContain('独立复核通过');
  stop();
  api.user = 9;
  w = await mount({ state: 'COMPLETED' });
  expect(w.el.textContent).not.toContain('登记期望操作');
  expect(w.el.textContent).not.toContain('独立复核通过');
  await w.click('对账历史');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/external/history', {
    params: { id: 4, caseId: 2 },
  });
});
it('独立复核关联原版本与核对依据，网络重试沿用命令号，只写对账接口', async () => {
  api.user = 8;
  const { click, input, el } = await mount();
  await click('独立复核通过');
  await input('审批或核对凭据编号', 'AP-NEW');
  await input('核对或处置说明', '已核对回执原记录');
  api.post
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(4);
  await click('保存对账记录');
  expect(el.textContent).toContain('网络中断');
  await click('保存对账记录');
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post.mock.calls[0]).toEqual([
    '/fdmhrm/lifecycle/external/decision',
    {
      caseId: 2,
      id: 4,
      expectedRevision: 2,
      decision: 'VERIFY',
      basisRef: 'AP-NEW',
      note: '已核对回执原记录',
      requestKey: 'cmd-test',
    },
  ]);
});
it('待回执必须录入真实回执内容，不预填成功结果和实际操作', async () => {
  api.get.mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/list') ? [{ ...row, status: 'WAITING', revision: 1 }] : [],
    ),
  );
  const { click, input, el } = await mount();
  await click('登记实际回执');
  await input('审批或核对凭据编号', 'REF-1');
  await click('保存对账记录');
  expect(api.post).not.toHaveBeenCalled();
  expect(el.textContent).toContain('请按外部原始凭据');
  await input('外部回执编号', 'R-1');
  await input('外部回执日期', '2025-01-01');
  await input('外部实际操作', '归还设备');
  await input('外部记录结果', 'FAILURE');
  api.post.mockResolvedValueOnce(4);
  await click('保存对账记录');
  expect(api.post.mock.calls[0]?.[1]).toMatchObject({
    attempt: 1,
    expectedRevision: 1,
    receiptNo: 'R-1',
    result: 'FAILURE',
    actualOp: '归还设备',
  });
});
it('公司与部门待办向服务端传递选定组织，展示源单和到期日', async () => {
  const { el, input } = await mount({ queue: true });
  expect(el.textContent).toContain('隔离公司 / 隔离部门');
  expect(el.textContent).toContain('2025-06-01');
  await input('办理公司', '1');
  await input('办理部门', '2');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/external/pending', {
    params: { companyId: 1, deptId: 2, pageNo: 1, pageSize: 20 },
  });
});
