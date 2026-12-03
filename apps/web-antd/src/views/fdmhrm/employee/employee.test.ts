import { createApp, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Roster from './index.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  grants: new Set<string>(),
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) => codes.some((p) => api.grants.has(p)),
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Page: defineComponent(
      (_, { slots }) =>
        () =>
          h('main', slots.default?.()),
    ),
  };
});
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  return testComponents();
});

const scope = {
  companies: [
    { id: 1, name: '甲公司' },
    { id: 2, name: '乙公司' },
  ],
  departments: [
    { id: 10, parentId: 0, name: '销售部' },
    { id: 11, parentId: 0, name: '研发部' },
  ],
  posts: [
    { id: 100, name: '销售专员' },
    { id: 101, name: '经理' },
  ],
  scopes: [
    { companyId: 1, deptId: 10 },
    { companyId: 2, deptId: null },
  ],
};
const primary = {
  id: 22,
  employeeId: 3,
  companyId: 1,
  deptId: 10,
  postId: 100,
  companyName: '甲公司',
  deptName: '销售部',
  postName: '销售专员',
  kind: 'PRIMARY',
  startDate: '2021-01-01',
  endDate: null,
  reason: 'ENTRY',
};
const secondary = {
  ...primary,
  id: 23,
  postId: 101,
  postName: '经理',
  kind: 'SECONDARY',
  reason: 'ADD_SECONDARY',
};
const employee = {
  id: 3,
  name: '林青',
  employeeNo: 'E100',
  userId: null,
  assignments: [primary, secondary],
  history: [primary, secondary],
};
let cleanup: (() => void) | undefined;
let mountedRouter: ReturnType<typeof createRouter>;

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.grants.clear();
  api.grants.add('fdmhrm:employee:query');
  api.grants.add('fdmhrm:employee:manage');
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('/rehire-eligibility/employee/3'))
      return Promise.resolve({
        employeeId: 3,
        assignmentId: 22,
        latestDeparture: true,
        history: [
          { id: 81, version: 1, status: 'ELIGIBLE', evidenceRef: '档-8' },
        ],
      });
    if (url.endsWith('/options')) return Promise.resolve(scope);
    if (url.endsWith('/page'))
      return Promise.resolve({ list: [employee], total: 1 });
    if (url.endsWith('/get')) return Promise.resolve(employee);
    if (url.endsWith('/grade/assignment'))
      return Promise.resolve({
        assignmentId: 22,
        employeeId: 3,
        companyId: 1,
        deptId: 10,
        postId: 100,
        activeOnDate: true,
        current: null,
        options: [],
        events: [],
      });
    if (url.endsWith('/users'))
      return Promise.resolve([
        { id: 91, name: '林青' },
        { id: 92, name: '林青' },
      ]);
    throw new Error(url);
  });
  api.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/identity-check'))
      return { employeeNos: ['E100'], reviewCode: 'proof-1' };
    return url.endsWith('/create') ? 4 : true;
  });
});
afterEach(() => cleanup?.());

async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(path = '/employees') {
  const node = document.createElement('div');
  const app = createApp(Roster);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/employees', component: Roster },
      { path: '/renshi/post', component: { render: () => null } },
    ],
  });
  mountedRouter = router;
  await router.push(path);
  app.use(router);
  app.mount(node);
  cleanup = () => app.unmount();
  await settle();
  return node;
}
function button(node: Element, name: string) {
  const found = [...node.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === name,
  );
  expect(found).toBeDefined();
  return found!;
}
async function click(node: Element, name: string) {
  button(node, name).click();
  await settle();
}
async function confirmCheckbox(node: Element) {
  const checkbox = node.querySelector<HTMLInputElement>(
    'input[type=checkbox]',
  )!;
  checkbox.checked = true;
  checkbox.dispatchEvent(new Event('change'));
  await settle();
}
function field(node: Element, label: string) {
  return node.querySelector<HTMLElement>(`[data-field="${label}"]`)!;
}
async function set(node: Element, label: string, value: string) {
  const el = field(node, label).querySelector<
    HTMLInputElement | HTMLSelectElement
  >('input,select')!;
  el.value = value;
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
  await settle();
}

describe('员工花名册和任职时间线', () => {
  it('首段在岗确认显示确认日，且不会把该日期当作实际入职日', async () => {
    const root = await mount();
    api.get.mockResolvedValueOnce({
      ...employee,
      history: [
        { ...primary, startDate: '2026-02-25', reason: 'EXISTING_STAFF' },
      ],
    });
    await click(root, '查看档案');
    const timeline = root.querySelector('.timeline')!;
    expect(timeline.textContent).toContain('存量在岗登记');
    expect(timeline.textContent).toContain('在岗确认日 2026-02-25');
    expect(timeline.textContent).toContain('未记录实际入职日期');
    expect(timeline.textContent).not.toContain('EXISTING_STAFF');
  });
  it('从岗位目录打开时首屏按对应岗位、同一截止日期查询', async () => {
    await mount('/employees?postId=101&asOf=2026-05-31');
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/employee/page', {
      params: expect.objectContaining({ postId: 101, asOf: '2026-05-31' }),
    });
  });
  it('花名册保留手动检索；由岗位目录再次进入相同的岗位、日期时清除旧公司、部门和员工筛选', async () => {
    const path = '/employees?postId=101&asOf=2026-04-30';
    const root = await mount(path);
    const labels = [...root.querySelectorAll('label.filter')];
    const company = labels
      .find((label) => label.textContent?.startsWith('公司'))!
      .querySelector('select')!;
    const dept = labels
      .find((label) => label.textContent?.startsWith('部门'))!
      .querySelector('select')!;
    const keyword = root.querySelector<HTMLInputElement>(
      'input[placeholder="输入姓名或工号"]',
    )!;
    company.value = '1';
    company.dispatchEvent(new Event('change'));
    await settle();
    dept.value = '10';
    dept.dispatchEvent(new Event('change'));
    keyword.value = '林青';
    keyword.dispatchEvent(new Event('input'));
    await click(root, '查询');
    expect(api.get).toHaveBeenLastCalledWith('/fdmhrm/employee/page', {
      params: expect.objectContaining({
        postId: 101,
        companyId: 1,
        deptId: 10,
        keyword: '林青',
      }),
    });
    api.get.mockClear();
    await mountedRouter.push('/renshi/post');
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    await mountedRouter.push(path);
    await settle();
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/employee/page', {
      params: expect.objectContaining({
        postId: 101,
        asOf: '2026-04-30',
        pageNo: 1,
        companyId: undefined,
        deptId: undefined,
        keyword: undefined,
      }),
    });
    expect(keyword.value).toBe('');
  });
  it('无查询授权不请求数据，只读角色可以查档但不能办理', async () => {
    api.grants.clear();
    const denied = await mount();
    expect(denied.textContent).toContain('没有员工花名册查询权限');
    expect(api.get).not.toHaveBeenCalled();
    cleanup?.();
    api.grants.add('fdmhrm:employee:query');
    const root = await mount();
    expect(root.textContent).toContain('E100');
    expect(root.textContent).not.toContain('新建员工档案');
    await click(root, '查看档案');
    expect(root.querySelector('.timeline')?.textContent).toContain(
      '甲公司 / 销售部 / 销售专员',
    );
    expect(
      [...root.querySelectorAll('article button')].map((button) =>
        button.textContent?.trim(),
      ),
    ).toEqual(['查看主管与成本中心', '查看主管与成本中心', '职级与晋降']);
    await click(root, '职级与晋降');
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/employee/grade/assignment', {
      params: { assignmentId: 22, asOf: expect.any(String) },
    });
    expect(root.textContent).toContain('当日尚无已核准的个人职级');
    expect(root.textContent).not.toContain('提报定级复核');
  });

  it('同名必须人工核对，允许新工号在未绑定账号时建档', async () => {
    const root = await mount();
    await click(root, '新建员工档案');
    await set(root, '员工姓名', '林青');
    await set(root, '员工工号', 'E103');
    await set(root, '公司', '1');
    expect(field(root, '部门').textContent).not.toContain('研发部');
    await set(root, '部门', '10');
    await set(root, '岗位', '100');
    await set(root, '生效日期', '2026-12-04');
    await click(root, '确认保存');
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/employee/identity-check', {
      name: '林青',
      employeeNo: 'E103',
      deptId: 10,
      companyId: 1,
      effectiveDate: '2026-12-04',
    });
    expect(api.post.mock.calls.some(([url]) => url.endsWith('/create'))).toBe(
      false,
    );
    expect(root.querySelector('[role="dialog"]')?.textContent).toContain(
      '已登记工号 E100',
    );
    await confirmCheckbox(root.querySelector('[role="dialog"]')!);
    await click(root, '确认保存');
    expect(api.post).toHaveBeenCalledWith(
      '/fdmhrm/employee/create',
      expect.objectContaining({
        employeeNo: 'E103',
        name: '林青',
        companyId: 1,
        deptId: 10,
        postId: 100,
        userId: undefined,
        effectiveDate: '2026-12-04',
        identityReviewCode: 'proof-1',
      }),
    );
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/employee/get', {
      params: { id: 4, asOf: expect.any(String) },
    });
  });

  it('按公司部门检索账号，同名需核对选中编号，失败重试沿用请求号', async () => {
    const root = await mount();
    await click(root, '查看档案');
    await click(root, '绑定系统账号');
    const selector = field(root, '系统账号').querySelector('select')!;
    selector.dispatchEvent(new Event('focus'));
    await vi.waitFor(() =>
      expect(selector.textContent).toContain('林青 · #92'),
    );
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/directory/users', {
      params: { companyId: 1, deptId: 10, keyword: '' },
    });
    await set(root, '系统账号', '92');
    await click(root, '确认保存');
    expect(api.post).not.toHaveBeenCalled();
    await confirmCheckbox(field(root, '系统账号'));
    api.post.mockRejectedValueOnce(new Error('连接中断'));
    await click(root, '确认保存');
    expect(root.textContent).toContain('连接中断');
    await click(root, '确认保存');
    expect(api.post).toHaveBeenNthCalledWith(
      1,
      '/fdmhrm/employee/bind-user',
      expect.objectContaining({ employeeId: 3, userId: 92 }),
    );
    expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  });

  it('后补绑定遇到明确的账号失效，清除旧勾选并作废迟到的候选，查询失败后仍可手工重查', async () => {
    const root = await mount();
    await click(root, '查看档案');
    await click(root, '绑定系统账号');
    const selector = field(root, '系统账号').querySelector('select')!;
    selector.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(selector.textContent).toContain('#92'));
    await set(root, '系统账号', '92');
    await confirmCheckbox(field(root, '系统账号'));

    let finish!: (users: { id: number; name: string }[]) => void;
    const stale = new Promise<{ id: number; name: string }[]>((resolve) => {
      finish = resolve;
    });
    api.get.mockImplementationOnce(() => stale);
    const before = api.get.mock.calls.length;
    selector.dispatchEvent(new Event('focus'));
    await vi.waitFor(() =>
      expect(api.get.mock.calls.length).toBeGreaterThan(before),
    );
    api.get.mockRejectedValueOnce(new Error('目录暂不可用'));
    api.post.mockRejectedValueOnce({
      code: 4_091_002,
      msg: '该账号已停用或不在当前授权范围，请重新核验',
    });
    await click(root, '确认保存');
    await vi.waitFor(() =>
      expect(root.textContent).toContain('账号目录加载失败'),
    );
    finish([{ id: 92, name: '旧候选' }]);
    await settle();
    expect(selector.textContent).not.toContain('#92');
    expect(
      field(root, '系统账号').querySelector('input[type=checkbox]'),
    ).toBeNull();
    expect(root.textContent).toContain('原账号的核对已清除');
    expect(root.textContent).not.toContain('本次先不绑定账号');
    await click(root, '确认保存');
    expect(api.post.mock.calls).toHaveLength(1);
    api.get.mockResolvedValueOnce([{ id: 93, name: '新候选' }]);
    await click(root, '重新查询账号');
    await vi.waitFor(() =>
      expect(selector.textContent).toContain('新候选 · #93'),
    );
    await set(root, '系统账号', '93');
    await click(root, '确认保存');
    expect(api.post.mock.calls).toHaveLength(1);
    await confirmCheckbox(field(root, '系统账号'));
    await click(root, '确认保存');
    expect(api.post).toHaveBeenLastCalledWith(
      '/fdmhrm/employee/bind-user',
      expect.objectContaining({ employeeId: 3, userId: 93 }),
    );
    expect(api.post.mock.calls[1]![1].requestId).not.toBe(
      api.post.mock.calls[0]![1].requestId,
    );
  });

  it('建档选择的账号失效后保留任职资料，须重新选人或明确选择稍后绑定', async () => {
    const root = await mount();
    await click(root, '新建员工档案');
    await set(root, '员工姓名', '新员工');
    await set(root, '员工工号', 'E200');
    await set(root, '公司', '1');
    await set(root, '部门', '10');
    await set(root, '岗位', '100');
    await set(root, '生效日期', '2026-12-04');
    const selector = field(root, '系统账号').querySelector('select')!;
    selector.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(selector.textContent).toContain('#91'));
    await set(root, '系统账号', '91');
    await confirmCheckbox(field(root, '系统账号'));
    api.post
      .mockResolvedValueOnce({ employeeNos: [], reviewCode: null })
      .mockRejectedValueOnce({
        response: { data: { code: 4_091_002, msg: '账号已移出授权部门' } },
      });
    api.get.mockResolvedValueOnce([]);
    await click(root, '确认保存');
    await vi.waitFor(() =>
      expect(
        api.get.mock.calls.filter(([url]) => url === '/fdmhrm/directory/users'),
      ).toHaveLength(2),
    );
    expect(root.textContent).toContain('账号已移出授权部门');
    expect(
      field(root, '系统账号').querySelector('input[type=checkbox]'),
    ).toBeNull();
    await click(root, '确认保存');
    expect(
      api.post.mock.calls.filter(([u]) => u.endsWith('/create')),
    ).toHaveLength(1);
    await click(root, '本次先不绑定账号');
    await click(root, '确认保存');
    expect(api.post).toHaveBeenLastCalledWith(
      '/fdmhrm/employee/create',
      expect.objectContaining({
        name: '新员工',
        employeeNo: 'E200',
        companyId: 1,
        deptId: 10,
        postId: 100,
        effectiveDate: '2026-12-04',
        userId: undefined,
      }),
    );
  });

  it.each([
    ['主岗调动', 'TRANSFER'],
    ['办理返聘', 'REHIRE'],
    ['增加兼岗', 'ADD_SECONDARY'],
    ['办理离职', 'LEAVE'],
    ['结束兼岗', 'END_SECONDARY'],
  ])('%s 使用同一员工身份，成功后重新查询时间线', async (label, type) => {
    const root = await mount();
    await click(root, '查看档案');
    await click(root, label);
    await set(root, '生效日期', '2026-12-04');
    if (type === 'REHIRE') await click(root, '采用此放行版本');
    if (type === 'END_SECONDARY') await set(root, '拟结束的兼岗', '23');
    else if (type !== 'LEAVE') {
      await set(root, '公司', '2');
      await set(root, '部门', '11');
      await set(root, '岗位', '101');
    }
    await set(root, '经办备注', '经员工确认');
    await click(root, '确认保存');
    let expected: {
      assignmentId?: number;
      companyId?: number;
      deptId?: number;
      postId?: number;
    } = {};
    if (type === 'END_SECONDARY') expected = { assignmentId: 23 };
    else if (type !== 'LEAVE')
      expected = { companyId: 2, deptId: 11, postId: 101 };
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/employee/change', {
      employeeId: 3,
      type,
      effectiveDate: '2026-12-04',
      note: '经员工确认',
      requestId: expect.any(String),
      ...(type === 'REHIRE' ? { rehireDecisionId: 81 } : {}),
      ...expected,
    });
    expect(
      api.get.mock.calls.filter(([url]) => url === '/fdmhrm/employee/get'),
    ).toHaveLength(2);
  });
});
