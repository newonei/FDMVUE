import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PostPlanDrawer from '../employee/PostPlanDrawer.vue';
import Attendance from './index.vue';

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  grants: new Set<string>(),
}));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every((c) => http.grants.has(c)),
  }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 8 } }),
}));
vi.mock('@vben/common-ui', async () => {
  const { testComponents } = await import('../employee/test-components');
  return { Page: testComponents().Card };
});
vi.mock('ant-design-vue', async () => {
  const real =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  const { testComponents } = await import('../employee/test-components');
  const controls = testComponents();
  const form = defineComponent({
    emits: ['finish'],
    setup(_, { emit, slots }) {
      return () =>
        h(
          'form',
          {
            onSubmit: (e: Event) => {
              e.preventDefault();
              emit('finish');
            },
          },
          slots.default?.(),
        );
    },
  });
  return {
    ...real,
    ...controls,
    Form: form,
    InputNumber: controls.Input,
    Pagination: controls.Empty,
  };
});
const base = '/fdmhrm/attendance/pay/post-bands';
const dir = {
  companies: [
    { id: 1, name: '甲公司' },
    { id: 2, name: '乙公司' },
  ],
  departments: [
    { id: 10, parentId: 0, name: '甲部门' },
    { id: 20, parentId: 0, name: '乙部门' },
  ],
  posts: [{ id: 4, name: '电商运营' }],
  scopes: [
    { companyId: 1, deptId: 10 },
    { companyId: 2, deptId: 20 },
  ],
};
const standard = {
  id: 9,
  post_id: 4,
  post_name: '电商运营',
  grade: 'P3',
  effective_date: '2030-01-01',
};
let cleanup: (() => void) | undefined;
let periods: {
  company_id: number;
  dept_id: number;
  id: number;
  lock_version: number;
  period: string;
  status: string;
}[];
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(view: 'periods' | 'post') {
  const root = document.createElement('div');
  const app =
    view === 'periods'
      ? createApp(Attendance)
      : createApp(PostPlanDrawer, {
          directory: dir,
          companyId: 1,
          deptId: 10,
          postId: 4,
          asOf: '2030-02-07',
          canManage: false,
        });
  app.mount(root);
  cleanup = () => app.unmount();
  await flush();
  return root;
}
function button(root: HTMLElement, label: string) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
}
async function click(root: HTMLElement, label: string) {
  const target = button(root, label);
  expect(target).toBeTruthy();
  target!.click();
  await flush();
}
async function set(root: HTMLElement, selector: string, value: string) {
  const input = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    selector,
  )!;
  input.value = value;
  input.dispatchEvent(
    new Event(input.tagName === 'SELECT' ? 'change' : 'input'),
  );
  await flush();
}
async function org(root: HTMLElement, companyId: string, deptId: string) {
  await set(root, 'select[placeholder="全部公司"]', companyId);
  await set(root, 'select[placeholder="全部部门"]', deptId);
}
const salaryGrants = ['fdmhrm:attendance:payroll', 'fdmplatform:payroll:query'];
beforeEach(() => {
  periods = [];
  http.grants.clear();
  salaryGrants.forEach((p) => http.grants.add(p));
  http.get.mockReset();
  http.post.mockReset();
  http.post.mockResolvedValue(1);
  http.get.mockImplementation(async (url: string) => {
    if (url === '/fdmhrm/directory/options') return dir;
    if (url === '/fdmhrm/attendance/periods')
      return { list: periods, total: periods.length };
    if (url === `${base}/posts`) return [standard];
    if (url === base || url.endsWith('/records')) return { list: [], total: 0 };
    if (url === '/fdmhrm/post-plan/capacity')
      return { plan: null, primaryCount: 0, secondaryCount: 0, balance: null };
    if (url === '/fdmhrm/post-plan/history') return [];
    throw new Error(url);
  });
});
afterEach(() => cleanup?.());

it('首个考勤月之前可按所选组织和明确生效日提交薪档，日期未选时不查岗位', async () => {
  const root = await mount('periods');
  expect(button(root, '岗位薪档')?.disabled).toBe(true);
  await org(root, '1', '10');
  await click(root, '岗位薪档');
  expect(http.get).toHaveBeenCalledWith(base, {
    params: { companyId: 1, deptId: 10, pageNo: 1, pageSize: 10 },
  });
  expect(root.textContent).toContain('甲公司 · 甲部门');
  expect(root.textContent).toContain('当前范围尚无岗位薪档');
  await click(root, '提报岗位薪档');
  expect(root.textContent).toContain('请选择薪档生效日');
  expect(http.get).not.toHaveBeenCalledWith(`${base}/posts`, expect.anything());
  await set(root, '[data-field="生效日"] input', '2030-04-08');
  expect(http.get).toHaveBeenCalledWith(`${base}/posts`, {
    params: { companyId: 1, deptId: 10, date: '2030-04-08' },
  });
  await set(root, '[data-field^="生效日已核准"] select', '9');
  for (const [label, value] of Object.entries({
    薪档编码: 'OPS',
    薪档名称: '运营薪档',
    '月标准下限（元）': '20',
    '月标准上限（元）': '35.5',
    批准文件编号: '演练批准单',
  })) {
    await set(root, `[data-field="${label}"] input`, value);
  }
  expect(button(root, '提报复核')?.disabled).toBe(false);
  root.querySelector('form')!.dispatchEvent(new Event('submit'));
  await flush();
  expect(http.post).toHaveBeenCalledWith(base, {
    companyId: 1,
    deptId: 10,
    postPlanId: 9,
    item: 'base',
    minCents: 2000,
    maxCents: 3550,
    bandCode: 'OPS',
    label: '运营薪档',
    effectiveDate: '2030-04-08',
    endDate: null,
    approvalRef: '演练批准单',
    requestKey: expect.any(String),
    coefficientRuleId: undefined,
  });
  expect(button(root, '打开账期')).toBeUndefined();
});

it('换组织后关闭弹窗并丢弃上一主体的迟到历史回包', async () => {
  const root = await mount('periods');
  await org(root, '1', '10');
  let finish!: (value: object) => void;
  http.get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await click(root, '岗位薪档');
  await org(root, '2', '20');
  expect(button(root, '提报岗位薪档')).toBeUndefined();
  await click(root, '岗位薪档');
  finish({
    list: [
      {
        id: 33,
        post_name: '旧公司限阅档位',
        post_id: 4,
        label: '甲公司标准',
        band_code: 'A',
        item_code: 'base',
        status: 'PENDING',
      },
    ],
    total: 1,
  });
  await flush();
  expect(root.textContent).not.toContain('旧公司限阅档位');
  expect(root.textContent).toContain('乙公司 · 乙部门');
  expect(http.get).toHaveBeenLastCalledWith(base, {
    params: { companyId: 2, deptId: 20, pageNo: 1, pageSize: 10 },
  });
});
it('打开实际账期时继续按该月首日和原 periodId 查询', async () => {
  periods = [
    {
      id: 48,
      company_id: 1,
      dept_id: 10,
      period: '2030-08',
      status: 'LOCKED',
      lock_version: 1,
    },
  ];
  const root = await mount('periods');
  await click(root, '打开账期');
  await click(root, '岗位薪档');
  await click(root, '提报岗位薪档');
  expect(http.get).toHaveBeenCalledWith(base, {
    params: { periodId: 48, pageNo: 1, pageSize: 10 },
  });
  expect(http.get).toHaveBeenCalledWith(`${base}/posts`, {
    params: { periodId: 48, date: '2030-08-01' },
  });
});
it('已取得薪酬两项权限的岗位经办可从岗位说明带入岗位、日期与批准版本', async () => {
  const root = await mount('post');
  await click(root, '本岗薪档');
  expect(http.get).toHaveBeenCalledWith(base, {
    params: { companyId: 1, deptId: 10, postId: 4, pageNo: 1, pageSize: 10 },
  });
  expect(root.textContent).toContain('甲公司 · 甲部门 · 电商运营');
  await click(root, '提报岗位薪档');
  expect(http.get).toHaveBeenCalledWith(`${base}/posts`, {
    params: { companyId: 1, deptId: 10, postId: 4, date: '2030-02-07' },
  });
  expect(
    root.querySelector<HTMLSelectElement>(
      '[data-field^="生效日已核准"] select',
    )!.value,
  ).toBe('9');
  http.get.mockResolvedValueOnce([]);
  await set(root, '[data-field="生效日"] input', '2030-01-01');
  expect(root.textContent).toContain('该日期没有适用的已核准岗位说明');
  expect(button(root, '提报复核')?.disabled).toBe(true);
});
it.each(salaryGrants)(
  '缺少 %s 时考勤和岗位说明都不能发起薪档查询',
  async (grant) => {
    http.grants.delete(grant);
    const root = await mount('periods');
    await org(root, '1', '10');
    expect(button(root, '岗位薪档')).toBeUndefined();
    expect(button(root, '按月逐人对账')).toBeUndefined();
    cleanup!();
    const post = await mount('post');
    expect(button(post, '本岗薪档')).toBeUndefined();
    expect(http.get).not.toHaveBeenCalledWith(base, expect.anything());
  },
);

const coverageUrl = '/fdmhrm/attendance/pay/reconciliation-coverage';
const zeroRoster = {
  month: '2030-08',
  periodStatus: 'MISSING',
  rosterTotal: 0,
  restrictedCount: 0,
  counts: {},
  rows: { list: [], total: 0 },
  payrollUniverse: 'UNPROVEN',
  orphanPayrollRows: null,
};
it('尚未建月也能按授权部门核对当月人员，空名册不能被当成已经对账', async () => {
  const root = await mount('periods');
  expect(button(root, '按月逐人对账')?.disabled).toBe(true);
  await org(root, '1', '10');
  await click(root, '按月逐人对账');
  expect(root.textContent).toContain('选择月份');
  expect(http.get).not.toHaveBeenCalledWith(coverageUrl, expect.anything());
  http.get.mockResolvedValueOnce(zeroRoster);
  await set(root, '[aria-label="核薪月份"]', '2030-08');
  expect(http.get).toHaveBeenLastCalledWith(coverageUrl, {
    params: {
      companyId: 1,
      deptId: 10,
      month: '2030-08',
      pageNo: 1,
      pageSize: 20,
    },
  });
  expect(root.textContent).toContain('尚未建月');
  expect(root.textContent).toContain('本月没有可核对的主岗');
  expect(root.textContent).not.toContain('100%');
});

it('从实际账期带入月份，显示本月的两个岗位，切换部门丢弃迟到的名册', async () => {
  periods = [
    {
      id: 48,
      company_id: 1,
      dept_id: 10,
      period: '2030-08',
      status: 'OPEN',
      lock_version: 0,
    },
  ];
  const root = await mount('periods');
  await click(root, '打开账期');
  http.get.mockResolvedValueOnce({
    ...zeroRoster,
    periodStatus: 'OPEN',
    rosterTotal: 2,
    restrictedCount: 1,
    counts: {
      NO_TRIAL: 0,
      REVIEWED: 0,
      SOURCE_CHANGED: 1,
      UNVERIFIED: 0,
      PENDING_REVIEW: 0,
    },
    rows: {
      list: [
        {
          employeeId: 7,
          employeeNo: 'S7',
          name: '测试同事',
          state: 'SOURCE_CHANGED',
          identity: 'LINKED',
          payrollMatch: 'ONE',
          lockedAttendance: true,
          postNames: ['运营', '运营主管'],
          trialId: 88,
          reviewMode: 'ITEMIZED',
          reasons: ['ASSIGNMENTS_CHANGED'],
        },
      ],
      total: 1,
    },
  });
  await click(root, '按月逐人对账');
  expect(root.textContent).toContain('运营、运营主管');
  expect(root.textContent).toContain('试算后任职已变更');
  expect(button(root, '打开试算')).toBeDefined();
  expect(root.textContent).toContain('跨部门受限 1');
  let resolve!: (data: unknown) => void;
  http.get.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  await click(root, '刷新对账');
  await org(root, '2', '20');
  resolve({ ...zeroRoster, rosterTotal: 23 });
  await flush();
  expect(root.textContent).not.toContain('部门名册 23');
  expect(root.textContent).not.toContain('运营主管');
  expect(button(root, '刷新对账')).toBeUndefined();
});

it('在已锁账期从缺试算行按本人工号核对月度快照', async () => {
  periods = [
    {
      id: 48,
      company_id: 1,
      dept_id: 10,
      period: '2030-08',
      status: 'LOCKED',
      lock_version: 1,
    },
  ];
  const root = await mount('periods');
  await click(root, '打开账期');
  http.get.mockResolvedValueOnce({
    ...zeroRoster,
    periodId: 48,
    periodStatus: 'LOCKED',
    rosterTotal: 1,
    counts: {
      NO_TRIAL: 1,
      REVIEWED: 0,
      SOURCE_CHANGED: 0,
      UNVERIFIED: 0,
      PENDING_REVIEW: 0,
    },
    rows: {
      list: [
        {
          employeeId: 7,
          employeeNo: 'S7',
          name: '测试同事',
          state: 'NO_TRIAL',
          identity: 'LINKED',
          payrollMatch: 'ONE',
          lockedAttendance: true,
          postNames: ['运营'],
          trialId: null,
          reviewMode: null,
          reasons: ['NO_TRIAL'],
        },
      ],
      total: 1,
    },
  });
  await click(root, '按月逐人对账');
  await click(root, '查看员工月度快照');
  expect(http.get).toHaveBeenLastCalledWith(
    '/fdmhrm/attendance/periods/48/records',
    {
      params: { snapshots: true, pageNo: 1, pageSize: 20, keyword: 'S7' },
    },
  );
  expect(button(root, '刷新对账')).toBeUndefined();
});
