import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ArchiveIndexDrawer from './ArchiveIndexDrawer.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), grant: false }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => api.grant }),
}));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'archive-test-request' }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const stubs = loaded.testComponents();
  return { ...stubs, Pagination: stubs.Space };
});
const grant = {
  id: 7,
  userId: 3,
  companyId: 1,
  deptId: 2,
  category: 'CONTRACT',
  revision: 3,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  purposes: ['CONTRACT_REVIEW'],
  readFields: ['TITLE'],
  exportFields: [],
  revoked: 0,
  canFile: 0,
};
let dispose: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const app = createApp(ArchiveIndexDrawer, { canManage: true });
  const el = document.createElement('div');
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return {
    el,
    async click(label: string) {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent?.trim() === label,
      );
      expect(b).toBeTruthy();
      b!.click();
      await tick();
    },
    async basis(value: string) {
      const x = el.querySelector<HTMLInputElement>(
        '[data-field="办理单或凭据编号"] input',
      )!;
      x.value = value;
      x.dispatchEvent(new Event('input'));
      await tick();
    },
  };
}
beforeEach(() => {
  api.grant = false;
  api.get.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      (() => {
        if (url.endsWith('/options')) {
          return { companies: [], departments: [], posts: [], scopes: [] };
        }
        if (url.endsWith('/my-audit')) {
          return { list: [], total: 0 };
        }
        return { list: [grant], total: 1 };
      })(),
    ),
  );
  api.post.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/catalog')
        ? {
            list: [
              {
                id: 9,
                category: 'CONTRACT',
                asOf: '2026-01-03',
                retainUntil: '2026-12-31',
              },
            ],
            total: 1,
          }
        : { id: 9, fields: { TITLE: '仅本次查阅材料' } },
    ),
  );
});
afterEach(() => dispose());
it('基础经办只看已授权类别和操作，用途与办理依据随每次查阅单独提交', async () => {
  const { el, click, basis } = await mount();
  expect(el.textContent).not.toContain('分类授权管理');
  expect(el.textContent).not.toContain('登记现场档案');
  expect(el.textContent).not.toContain('按档号查阅');
  expect(api.post).not.toHaveBeenCalled();
  await basis('CASE-001');
  await click('查看授权目录');
  expect(el.textContent).not.toContain('仅本次查阅材料');
  expect(el.textContent).not.toContain('导出授权字段');
  await click('查阅字段');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/archive/read', {
    grantId: 7,
    purpose: 'CONTRACT_REVIEW',
    reasonRef: 'CASE-001',
    recordId: 9,
  });
  expect(el.textContent).toContain('仅本次查阅材料');
  await basis('CASE-002');
  expect(el.textContent).not.toContain('仅本次查阅材料');
  expect(el.textContent).not.toContain('查阅字段');
});
it('撤权或到期后的再次查阅必须重新请求，旧字段和目录随失败清空', async () => {
  const { el, click, basis } = await mount();
  await basis('CASE-003');
  await click('查看授权目录');
  await click('查阅字段');
  api.post.mockRejectedValueOnce(new Error('授权已撤回'));
  await click('查阅字段');
  expect(el.textContent).toContain('授权已撤回');
  expect(el.textContent).not.toContain('仅本次查阅材料');
  expect(el.textContent).not.toContain('索引 #9');
  expect(
    api.post.mock.calls.filter(([url]) => url.endsWith('/read')),
  ).toHaveLength(2);
});
it('分类管理员可审核授权版本和操作历史，打开管理页不会取档案字段', async () => {
  api.grant = true;
  const { el, click } = await mount();
  await click('分类授权管理');
  expect(el.textContent).toContain('新建分类授权');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/archive/policies', {
    params: { pageNo: 1, pageSize: 20 },
  });
  expect(api.post).not.toHaveBeenCalled();
  api.get.mockResolvedValueOnce([
    { ...grant, approvalRef: 'APP-1', actorId: 19 },
  ]);
  await click('授权历史');
  expect(el.textContent).toContain('APP-1');
  api.get.mockResolvedValueOnce({
    list: [
      {
        actorId: 3,
        policyRevision: 3,
        action: 'EXPORT',
        purpose: 'CONTRACT_REVIEW',
        reasonRef: 'CASE-7',
        fieldCodes: '["TITLE"]',
      },
    ],
    total: 1,
  });
  await click('操作记录');
  expect(el.textContent).toContain('CASE-7');
  expect(el.textContent).toContain('资料名称');
});
