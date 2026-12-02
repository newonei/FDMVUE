import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import OrgHistory from './OrgHistory.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'retry-test-key' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  const result = testComponents();
  return {
    ...result,
    Input: Object.assign(result.Input, { TextArea: result.Textarea }),
  };
});
const directory = {
  companies: [{ id: 8, name: '甲' }],
  departments: [
    { id: 11, name: '实时中心', parentId: 0 },
    { id: 12, name: '实时组', parentId: 11 },
  ],
  posts: [],
  scopes: [{ companyId: 8, deptId: null }],
};
const one = {
  id: 3,
  effectiveDate: '2025-01-01',
  status: 'APPROVED',
  sourceRef: '公司批件',
  reason: '改组',
};
const two = {
  id: 4,
  effectiveDate: '2025-06-01',
  status: 'PENDING',
  sourceRef: '草稿文件',
  reason: '调整',
};
const snap = {
  companyWide: true,
  version: one,
  nodes: [
    { deptId: 11, parentId: null, name: '原中心' },
    { deptId: 12, parentId: 11, name: '旧组' },
  ],
};
let stop = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function mount(canManage = true) {
  const host = document.createElement('div');
  const roster = vi.fn();
  const app = createApp(OrgHistory, {
    directory,
    companyId: 8,
    asOf: '2025-03-15',
    canManage,
    onRoster: roster,
  });
  app.mount(host);
  stop = () => app.unmount();
  await tick();
  return { host, roster };
}
async function click(host: Element, label: string) {
  const b = [...host.querySelectorAll('button')].find(
    (el) => el.textContent?.trim() === label,
  );
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
async function field(host: Element, placeholder: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(
    `[placeholder="${placeholder}"]`,
  )!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => stop());

it('按查询日看已冻结名称，窄权限历史无资料时不会显示实时组织作为历史', async () => {
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('snapshot')
      ? { companyWide: false, version: null, nodes: [] }
      : [],
  );
  const { host } = await mount();
  expect(host.textContent).toContain('没有您可见的已确认组织记录');
  expect(host.textContent).not.toContain('实时中心');
  expect(host.textContent).not.toContain('登记或更正当日组织');
  expect(http.get).toHaveBeenCalledWith(
    '/fdmhrm/employee/org-history/versions',
    { params: { companyId: 8, before: undefined } },
  );
});
it('查看当日任职携带准确的公司部门和查询日期，查看单个老版本不会误筛花名册', async () => {
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('versions') ? [one] : snap,
  );
  const { host, roster } = await mount(false);
  expect(host.textContent).toContain('旧组');
  expect(host.textContent).not.toContain('实时组');
  await click(host, '查看当日任职');
  expect(roster).toHaveBeenCalledWith(8, 11, '2025-03-15');
  await click(host, '#3 · 2025-01-01 · 已核准');
  expect(host.textContent).not.toContain('查看当日任职');
});
it('更正沿用当日已确认版本，网络重试保留同一申请号，待核准版本支持独立核对', async () => {
  http.get.mockImplementation(async (url: string) => {
    if (url.endsWith('register')) return [two, one];
    return url.endsWith('review-detail') ? { ...snap, version: two } : snap;
  });
  http.post.mockRejectedValueOnce(new Error('网络错误')).mockResolvedValue(7);
  const { host } = await mount();
  await click(host, '登记或更正当日组织');
  await field(host, '批准依据编号', 'B-9');
  await field(host, '组织调整或更正说明', '核准历史名称');
  await field(host, '生效时部门名称', '财务部');
  await click(host, '提交复核');
  await click(host, '提交复核');
  const body = http.post.mock.calls[0]![1];
  expect(body).toMatchObject({
    companyId: 8,
    effectiveDate: '2025-03-15',
    baseId: 3,
    sourceRef: 'B-9',
    requestKey: 'retry-test-key',
  });
  expect(body.nodes[0].name).toBe('财务部');
  expect(http.post.mock.calls[1]![1]).toEqual(body);
  await click(host, '#4 · 2025-06-01 · 待复核');
  await field(host, '复核意见', '已核对批件');
  await click(host, '核准');
  expect(http.post).toHaveBeenLastCalledWith(
    '/fdmhrm/employee/org-history/decide',
    { companyId: 8, id: 4, approve: true, note: '已核对批件' },
  );
});
