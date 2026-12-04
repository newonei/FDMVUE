import type { Component } from 'vue';

import { createApp, defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Users from '../user/index.vue';
import Posts from './index.vue';

const api = vi.hoisted(() => ({
  grants: new Set<string>(),
  getMenuByPath: vi.fn(),
  getSimplePostList: vi.fn(),
  getPostPage: vi.fn(),
  hrmGet: vi.fn(),
  getUserPage: vi.fn(),
  openModal: vi.fn(),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.some((code) => api.grants.has(code)),
  }),
}));
vi.mock('@vben/stores', () => ({ useAccessStore: () => api }));
vi.mock('@vben/icons', async (original) => ({
  ...(await original<typeof import('@vben/icons')>()),
  IconifyIcon: { render: () => null },
}));
vi.mock('#/api/system/post', () => ({
  getSimplePostList: api.getSimplePostList,
  getPostPage: api.getPostPage,
}));
vi.mock('#/api/request', () => ({ requestClient: { get: api.hrmGet } }));
vi.mock('#/api/system/user', () => ({ getUserPage: api.getUserPage }));
vi.mock('#/api/fdmdingtalk/settings', () => ({}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('./data', () => ({
  useGridColumns: () => [],
  useGridFormSchema: () => [],
}));
vi.mock('../user/data', () => ({
  useGridColumns: () => [],
  useGridFormSchema: () => [],
}));
vi.mock('./modules/form.vue', () => ({ default: {} }));
vi.mock('./modules/assign-role-form.vue', () => ({ default: {} }));
vi.mock('../user/modules/form.vue', () => ({ default: {} }));
vi.mock('../user/modules/assign-role-form.vue', () => ({ default: {} }));
vi.mock('../user/modules/import-form.vue', () => ({ default: {} }));
vi.mock('../user/modules/reset-password-form.vue', () => ({ default: {} }));
vi.mock('#/views/system/dept/components', () => ({
  DeptTreeSelect: { render: () => null },
}));
vi.mock('@vben/common-ui', () => ({
  Page: defineComponent(
    (_, { slots }) =>
      () =>
        h('main', slots.default?.()),
  ),
  DocAlert: { render: () => null },
  useVbenModal: () => [
    { render: () => null },
    { setData: (data: unknown) => ({ open: () => api.openModal(data) }) },
  ],
}));
vi.mock('ant-design-vue', async (original) => ({
  ...(await original<typeof import('ant-design-vue')>()),
  DatePicker: defineComponent({
    props: ['value'],
    emits: ['update:value'],
    setup: (p, { emit }) => () => h('input', {
      type: 'date', value: p.value,
      onChange: (e: Event) => emit('update:value', (e.target as HTMLInputElement).value),
    }),
  }),
  Card: { render: () => null },
}));
vi.mock('#/adapter/vxe-table', async () => {
  const { TableAction, ACTION_ICON } =
    await import('#/components/table-action');
  return {
    TableAction,
    ACTION_ICON,
    useVbenVxeGrid: (options: typeof grid.config) => {
      grid.config = options;
      return [
        defineComponent(
          (_, { slots }) =>
            () =>
              h('section', [
                slots['toolbar-tools']?.(),
                ...(slots.actions && !slots.employeePosts ? [9, 10].map((id) => {
                  const row = { id, status: id === 9 ? 0 : 1 };
                  return h('div', { 'data-post': id }, [
                    h('span', { 'data-count': 'primary' }, slots.primaryCount?.({ row })),
                    h('span', { 'data-count': 'secondary' }, slots.secondaryCount?.({ row })),
                    slots.actions?.({ row }),
                  ]);
                }) : []),
                slots.employeePosts?.({ row: { postIds: [9] } }),
              ]),
        ),
        {},
      ];
    },
  };
});

const grid = {
  config: {} as {
    gridOptions: {
      proxyConfig: {
        ajax: {
          query: (
            paging: { page: { currentPage: number; pageSize: number } },
            filters: object,
          ) => Promise<unknown>;
        };
      };
    };
  },
};
const cleanup: Array<() => void> = [];
const systemUserPath = '/organization/staff';

async function mountPage(component: Component, haveUserRoute = true) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { name: 'Post', path: '/post', component: Posts },
      { name: 'FdmHrmEmployees', path: '/renshi/employees', component: { render: () => null } },
      ...(haveUserRoute
        ? [{ name: 'SystemUser', path: systemUserPath, component: Users }]
        : []),
    ],
  });
  await router.push('/post');
  const app = createApp(component);
  app.use(router);
  const root = document.createElement('main');
  app.mount(root);
  cleanup.push(() => app.unmount());
  return { root, router };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.grants.clear();
  api.grants.add('system:user:query');
  api.grants.add('system:user:update');
  api.getMenuByPath.mockImplementation((path) => ({ path }));
  api.getPostPage.mockResolvedValue({ list: [{ id: 9 }, { id: 10 }], total: 2 });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

it('按岗位查看任职人员且保留目标岗位', async () => {
  api.grants.add('fdmhrm:employee:query');
  const { root, router } = await mountPage(Posts);
  const button = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('任职人员'));
  expect(button).toBeDefined();
  button!.click();
  await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/renshi/employees?postId=9'));
});

function queryPostPage(pageNo = 1, pageSize = 20) {
  return grid.config.gridOptions.proxyConfig.ajax.query(
    { page: { currentPage: pageNo, pageSize } }, {},
  );
}
function values(root: HTMLElement, postId: number) {
  return [...root.querySelectorAll(`[data-post="${postId}"] [data-count]`)].map((el) => el.textContent);
}
function changeDay(root: HTMLElement, date: string) {
  const picker = root.querySelector<HTMLInputElement>('#post-usage-date')!;
  picker.value = date;
  picker.dispatchEvent(new Event('change'));
}
function authorizeCounts() {
  api.grants.add('fdmhrm:employee:query');
  api.grants.add('system:post:query');
}

it('同页岗位一次读取两类去重人数，确认为零时仍可分岗，花名册收到相同岗位和截止日期', async () => {
  authorizeCounts();
  api.grants.add('fdmhrm:employee:manage');
  api.hrmGet.mockImplementation(async (_, { params }) => ({
    date: params.date, scope: 'AVAILABLE', items: [
      { postId: 9, primaryCount: 0, secondaryCount: 0 },
      { postId: 10, primaryCount: 3, secondaryCount: 2 },
    ],
  }));
  const { root, router } = await mountPage(Posts);
  changeDay(root, '2026-05-31');
  await queryPostPage();
  await nextTick();
  expect(api.hrmGet).toHaveBeenCalledTimes(1);
  expect(api.hrmGet).toHaveBeenCalledWith('/fdmhrm/employee/post-usage', { params: { date: '2026-05-31', postIds: '9,10' } });
  expect(values(root, 9)).toEqual(['0', '0']);
  expect(values(root, 10)).toEqual(['3', '2']);
  expect(root.querySelector('[data-post="9"]')?.textContent).toContain('为此岗位分岗');
  expect(root.textContent).toContain('当前人事授权范围');
  [...root.querySelectorAll('[data-post="10"] button')].find((b) => b.textContent?.includes('任职人员'))!.dispatchEvent(new MouseEvent('click'));
  await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ postId: '10', asOf: '2026-05-31' }));
});

it.each(['system:post:query', 'fdmhrm:employee:query'])('缺少 %s 时保留岗位页查询，人数保持未知', async (missing) => {
  authorizeCounts();
  api.grants.delete(missing);
  const { root } = await mountPage(Posts);
  await queryPostPage();
  expect(api.getPostPage).toHaveBeenCalledOnce();
  expect(api.hrmGet).not.toHaveBeenCalled();
  expect(values(root, 9)).toEqual(['—', '—']);
});

it('范围未授权与响应缺项均显示未知，失败支持单独重试且不阻塞岗位目录', async () => {
  authorizeCounts();
  api.hrmGet.mockResolvedValueOnce({ date: '2026-05-01', scope: 'NO_SCOPE', items: [] });
  const { root } = await mountPage(Posts);
  changeDay(root, '2026-05-01');
  await queryPostPage();
  await nextTick();
  expect(values(root, 9)).toEqual(['—', '—']);
  expect(root.textContent).toContain('暂无可读取的人事范围');
  api.hrmGet.mockRejectedValueOnce(new Error('失联'));
  changeDay(root, '2026-05-02');
  await vi.waitFor(() => expect(root.textContent).toContain('任职人数无法读取'));
  expect(values(root, 9)).toEqual(['—', '—']);
  api.hrmGet.mockResolvedValueOnce({ date: '2026-05-02', scope: 'AVAILABLE', items: [{ postId: 9, primaryCount: 1, secondaryCount: 0 }] });
  [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('重试人数查询'))!.click();
  await vi.waitFor(() => expect(values(root, 9)).toEqual(['1', '0']));
  expect(values(root, 10)).toEqual(['—', '—']);
  expect(api.getPostPage).toHaveBeenCalledOnce();
});

it('翻页后的查询仅含新页岗位，上一页的慢响应不会覆盖空项或新人数', async () => {
  authorizeCounts();
  const rows = Array.from({ length: 200 }, (_, i) => ({ id: i + 1 }));
  api.getPostPage.mockResolvedValueOnce({ list: rows, total: 204 });
  let release!: (value: unknown) => void;
  api.hrmGet.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  api.hrmGet.mockImplementationOnce(async (_, { params }) => ({
    date: params.date, scope: 'AVAILABLE', items: [{ postId: 10, primaryCount: 2, secondaryCount: 0 }],
  }));
  const { root } = await mountPage(Posts);
  changeDay(root, '2026-05-03');
  await queryPostPage(1, 200);
  expect(api.hrmGet).toHaveBeenCalledTimes(1);
  expect(api.hrmGet.mock.calls[0]?.[1].params.postIds.split(',')).toHaveLength(200);
  api.getPostPage.mockResolvedValueOnce({ list: [{ id: 10 }], total: 204 });
  await queryPostPage(2, 200);
  expect(api.hrmGet.mock.calls[1]?.[1].params.postIds).toBe('10');
  release({ date: '2026-05-03', scope: 'AVAILABLE', items: [{ postId: 9, primaryCount: 88, secondaryCount: 88 }] });
  await nextTick();
  expect(values(root, 9)).toEqual(['—', '—']);
  expect(values(root, 10)).toEqual(['2', '0']);
});

it('切换历史日马上清除原数，旧日期后到的响应不能覆盖选定日期', async () => {
  authorizeCounts();
  api.hrmGet.mockResolvedValueOnce({ date: '2026-05-01', scope: 'AVAILABLE', items: [{ postId: 9, primaryCount: 4, secondaryCount: 2 }] });
  const { root } = await mountPage(Posts);
  changeDay(root, '2026-05-01');
  await queryPostPage();
  await nextTick();
  expect(values(root, 9)).toEqual(['4', '2']);
  let release!: (value: unknown) => void;
  api.hrmGet.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  changeDay(root, '2026-04-01');
  await nextTick();
  expect(values(root, 9)).toEqual(['—', '—']);
  api.hrmGet.mockResolvedValueOnce({ date: '2026-03-01', scope: 'AVAILABLE', items: [{ postId: 9, primaryCount: 1, secondaryCount: 1 }] });
  changeDay(root, '2026-03-01');
  await vi.waitFor(() => expect(values(root, 9)).toEqual(['1', '1']));
  release({ date: '2026-04-01', scope: 'AVAILABLE', items: [{ postId: 9, primaryCount: 7, secondaryCount: 7 }] });
  await nextTick();
  expect(values(root, 9)).toEqual(['1', '1']);
  expect(api.getPostPage).toHaveBeenCalledTimes(1);
});

it('opens the authorized user menu at its configured path', async () => {
  const { root, router } = await mountPage(Posts);
  const button = [...root.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('维护系统账号岗位'),
  );
  expect(button).toBeDefined();
  button!.click();
  await vi.waitFor(() =>
    expect(router.currentRoute.value.path).toBe(systemUserPath),
  );
});

it('从启用岗位带入新任职，停用岗位没有分岗操作',async()=>{
  api.grants.add('fdmhrm:employee:query');api.grants.add('fdmhrm:employee:manage');
  const {root,router}=await mountPage(Posts);
  const buttons=[...root.querySelectorAll('button')].filter(b=>b.textContent?.includes('为此岗位分岗'));
  expect(buttons).toHaveLength(1);buttons[0]!.click();
  await vi.waitFor(()=>expect(router.currentRoute.value.query).toEqual({action:'import-roster',postId:'9'}));
});

it.each(['system:permission:assign-user-role', 'system:post:update'])(
  '缺少 %s 时隐藏岗位角色分配',
  async (missing) => {
    api.grants.add('system:permission:assign-user-role');
    api.grants.add('system:post:update');
    api.grants.delete(missing);
    const { root } = await mountPage(Posts);
    expect(root.textContent).not.toContain('分配角色');
  },
);

it('从岗位行打开对应岗位的角色分配', async () => {
  api.grants.add('system:permission:assign-user-role');
  api.grants.add('system:post:update');
  const { root } = await mountPage(Posts);
  const button = [
    ...root.querySelectorAll<HTMLButtonElement>('[data-post="10"] button'),
  ].find((item) => item.textContent?.includes('分配角色'));
  expect(button).toBeDefined();
  button!.click();
  expect(api.openModal).toHaveBeenCalledWith({ id: 10, status: 1 });
});

it('opens the dated roster import from the post directory only for authorized HR',async()=>{
  api.grants.add('fdmhrm:employee:query');api.grants.add('fdmhrm:employee:manage');
  const {root,router}=await mountPage(Posts);
  const button=[...root.querySelectorAll('button')].find(b=>b.textContent?.includes('批量建立主岗'));
  expect(button).toBeDefined();button!.click();
  await vi.waitFor(()=>expect(router.currentRoute.value.fullPath).toBe('/renshi/employees?action=import-roster'));
});

it.each(['system:user:query', 'system:user:update', 'menu', 'route'])(
  'hides maintenance without %s',
  async (missing) => {
    api.grants.delete(missing);
    if (missing === 'menu') api.getMenuByPath.mockReturnValue(undefined);
    const { root } = await mountPage(Posts, missing !== 'route');
    expect(root.textContent).not.toContain('维护系统账号岗位');
  },
);

it('returns the employee page if the directory stalls or fails and resolves names on retry', async () => {
  const result = { list: [{ id: 1, postIds: [9] }], total: 1 };
  api.getUserPage.mockResolvedValue(result);
  let rejectDirectory!: (reason: Error) => void;
  api.getSimplePostList.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectDirectory = reject;
      }),
  );
  const { root } = await mountPage(Users);
  const query = () =>
    grid.config.gridOptions.proxyConfig.ajax.query(
      { page: { currentPage: 2, pageSize: 10 } },
      { nickname: '示例' },
    );
  expect(await query()).toBe(result);
  expect(api.getUserPage).toHaveBeenCalledWith({
    pageNo: 2,
    pageSize: 10,
    nickname: '示例',
    deptId: undefined,
  });
  rejectDirectory(new Error('offline'));
  await nextTick();
  expect(root.textContent).toContain('岗位 #9（名称未加载）');
  api.getSimplePostList.mockResolvedValue([{ id: 9, name: '销售专员' }]);
  expect(await query()).toBe(result);
  await nextTick();
  expect(root.textContent).toContain('销售专员');
});
