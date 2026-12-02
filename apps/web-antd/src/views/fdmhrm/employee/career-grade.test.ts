import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import TransferGradeEntry from '../lifecycle/TransferGradeEntry.vue';
import AssignmentGrade from './AssignmentGrade.vue';
import CareerGradeCatalog from './CareerGradeCatalog.vue';
import PostPlanDrawer from './PostPlanDrawer.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  allow: new Set<string>(),
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 7 } }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (xs: string[]) => xs.every((v) => api.allow.has(v)),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const all =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  const { testComponents } = await import('./test-components');
  const f = testComponents();
  return { ...all, ...f, InputNumber: f.Input };
});
const asOf = '2030-06-10';
const base = '/fdmhrm/employee/grade';
const directory = {
  companies: [{ id: 1, name: '测试公司' }],
  departments: [{ id: 2, name: '测试部门', parentId: 0 }],
  posts: [
    { id: 3, name: '岗位甲' },
    { id: 4, name: '岗位乙' },
  ],
  scopes: [{ companyId: 1, deptId: 2 }],
};
const opts = [
  { versionId: 7, code: 'G1', label: '初阶', rankOrder: 1 },
  { versionId: 8, code: 'G2', label: '进阶', rankOrder: 2 },
  { versionId: 9, code: 'G3', label: '高阶', rankOrder: 3 },
];
const version = {
  id: 7,
  code: 'G1',
  label: '初阶',
  rankOrder: 1,
  enabled: true,
  effectiveDate: '2029-01-01',
  postIds: [3],
  basis: '依据七',
  status: 'APPROVED',
  reviewNote: null,
  withdrawNote: null,
  canReview: false,
  canWithdraw: false,
};
const assignment = {
  assignmentId: 21,
  employeeId: 11,
  companyId: 1,
  deptId: 2,
  postId: 3,
  activeOnDate: true,
  current: null,
  options: opts,
  events: [],
};
let destroy: (() => void) | undefined;
function render(view: () => ReturnType<typeof h>) {
  const host = document.createElement('div');
  const app = createApp(defineComponent({ setup: () => view }));
  app.mount(host);
  destroy = () => app.unmount();
  return host;
}
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function button(parent: Element, txt: string) {
  return [...parent.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === txt,
  );
}
async function click(parent: Element, txt: string) {
  const b = button(parent, txt);
  expect(b).toBeTruthy();
  b!.click();
  await flush();
}
async function set(parent: Element, label: string, value: string) {
  const box = [...parent.querySelectorAll('label')].find((l) =>
    l.textContent?.trim().startsWith(label),
  );
  const el = box?.querySelector<HTMLInputElement | HTMLSelectElement>(
    'input,select',
  );
  expect(el).toBeTruthy();
  el!.value = value;
  el!.dispatchEvent(new Event(el!.tagName === 'SELECT' ? 'change' : 'input'));
  await flush();
}
function mountPlan(manage = true) {
  return render(() =>
    h(PostPlanDrawer, {
      directory,
      companyId: 1,
      deptId: 2,
      postId: 3,
      asOf,
      canManage: manage,
    }),
  );
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset().mockResolvedValue(31);
  api.allow.clear();
  api.allow.add('fdmhrm:employee:query');
});
afterEach(() => destroy?.());

it('即使具备员工管理权限，部门范围也不能提报企业级目录；切换组织后不显示上一公司的历史', async () => {
  const org = ref(1);
  let release!: (r: unknown) => void;
  api.get.mockImplementation(
    (_url: string, c: { params: { companyId: number } }) =>
      c.params.companyId === 1
        ? new Promise((r) => {
            release = r;
          })
        : Promise.resolve({
            canManageCompany: false,
            versions: [{ ...version, basis: '当前组织记录' }],
            options: [],
          }),
  );
  const host = render(() =>
    h(CareerGradeCatalog, {
      companyId: org.value,
      deptId: 2,
      postId: 3,
      asOf,
      canManage: true,
      posts: directory.posts,
    }),
  );
  org.value = 2;
  await flush();
  release({
    canManageCompany: true,
    versions: [{ ...version, basis: '过时企业记录' }],
    options: opts,
  });
  await flush();
  expect(host.textContent).toContain('当前组织记录');
  expect(host.textContent).not.toContain('过时企业记录');
  expect(button(host, '新增职级')).toBeUndefined();
});

it('目录版本可独立签核、退回或撤回草稿，并传递本部门授权上下文', async () => {
  api.get.mockResolvedValue({
    canManageCompany: true,
    options: [],
    versions: [
      { ...version, status: 'PENDING', canReview: true },
      { ...version, id: 18, status: 'PENDING', canWithdraw: true },
    ],
  });
  const host = render(() =>
    h(CareerGradeCatalog, {
      companyId: 1,
      deptId: 2,
      postId: 3,
      asOf,
      canManage: true,
      posts: directory.posts,
    }),
  );
  await flush();
  await click(host, '退回');
  await set(host, '办理依据', '修订目录批准依据');
  await click(host, '确认退回');
  expect(api.post).toHaveBeenCalledWith(`${base}/catalog/7/review`, {
    deptId: 2,
    approve: false,
    note: '修订目录批准依据',
  });
  await click(host, '撤回申请');
  await set(host, '办理依据', '重新核对生效日期');
  await click(host, '确认撤回');
  expect(api.post).toHaveBeenCalledWith(
    `${base}/catalog/18/withdraw`,
    expect.objectContaining({
      deptId: 2,
      note: '重新核对生效日期',
      requestKey: expect.any(String),
    }),
  );
});

it('从真实岗位编制页带入目录，修订保留原版本、岗位范围和新批准依据', async () => {
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('/catalog'))
      return { canManageCompany: true, options: opts, versions: [version] };
    return url.endsWith('/history') ? [] : {};
  });
  const host = mountPlan();
  await flush();
  await click(host, '本岗职级目录');
  expect(api.get).toHaveBeenCalledWith(`${base}/catalog`, {
    params: { companyId: 1, deptId: 2, postId: 3, asOf },
  });
  await click(host, '修订此职级');
  await set(host, '批准依据', '人事档-18');
  await click(host, '提报职级版本');
  expect(api.post).toHaveBeenCalledWith(
    `${base}/catalog`,
    expect.objectContaining({
      companyId: 1,
      deptId: 2,
      postIds: [3],
      code: 'G1',
      rankOrder: 1,
      priorVersionId: 7,
      effectiveDate: asOf,
      basis: '人事档-18',
      requestKey: expect.any(String),
    }),
  );
});
it('只读角色不能新建、复核或撤回，即使组织范围覆盖整个公司', async () => {
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('/catalog')) {
      return {
        canManageCompany: true,
        options: opts,
        versions: [{ ...version, canReview: true, canWithdraw: true }],
      };
    }
    return url.endsWith('/history') ? [] : {};
  });
  const host = mountPlan(false);
  await flush();
  await click(host, '本岗职级目录');
  expect(host.textContent).toContain('依据七');
  for (const name of ['新增职级', '修订此职级', '核准', '撤回申请'])
    expect(button(host, name)).toBeUndefined();
});
it('主岗可首次定级，提交真实任职段、生效日、目录版本及依据', async () => {
  api.get.mockResolvedValue(assignment);
  const host = render(() =>
    h(AssignmentGrade, { assignmentId: 21, asOf, canManage: true }),
  );
  await flush();
  await click(host, '首次定级');
  await set(host, '目标职级', '7');
  await set(host, '批准依据', '初定-1');
  await click(host, '提报定级复核');
  expect(api.post).toHaveBeenCalledWith(
    `${base}/assignment`,
    expect.objectContaining({
      assignmentId: 21,
      effectiveDate: asOf,
      action: 'INITIAL',
      targetVersionId: 7,
      basis: '初定-1',
      requestKey: expect.any(String),
    }),
  );
});
it('晋降按当日基线和审批目录方向筛选，历史凭据走独立复核', async () => {
  const current = { ...opts[1]!, eventId: 55, effectiveDate: '2030-04-01' };
  const event = {
    ...version,
    id: 55,
    action: 'INITIAL',
    effectiveDate: '2030-04-01',
    fromCode: null,
    fromLabel: null,
    toCode: 'G2',
    toLabel: '进阶',
    toVersionId: 8,
    priorEventId: null,
  };
  let events = [event];
  api.get.mockImplementation(() => ({ ...assignment, current, events }));
  const host = render(() =>
    h(AssignmentGrade, { assignmentId: 21, asOf, canManage: true }),
  );
  await flush();
  await click(host, '晋级');
  expect(host.querySelector('select')?.textContent).toContain('高阶');
  expect(host.querySelector('select')?.textContent).not.toContain('初阶');
  await set(host, '目标职级', '9');
  await set(host, '批准依据', '任职决定-4');
  await click(host, '提报定级复核');
  expect(api.post).toHaveBeenCalledWith(
    `${base}/assignment`,
    expect.objectContaining({
      action: 'PROMOTE',
      priorEventId: 55,
      targetVersionId: 9,
    }),
  );
  await click(host, '降级');
  expect(host.querySelector('select')?.textContent).toContain('初阶');
  expect(host.querySelector('select')?.textContent).not.toContain('高阶');
  events = [{ ...event, id: 62, status: 'PENDING', canReview: true }];
  await click(host, '刷新职级');
  await click(host, '核准');
  await set(host, '办理依据', '复核-6');
  await click(host, '确认核准');
  expect(api.post).toHaveBeenCalledWith(`${base}/assignment/62/review`, {
    approve: true,
    note: '复核-6',
  });
  events = [{ ...event, id: 62, status: 'APPROVED', canWithdraw: true }];
  await click(host, '刷新职级');
  await click(host, '提请撤销未来事项');
  await set(host, '办理依据', '未来计划更正');
  await click(host, '确认撤回');
  expect(api.post).toHaveBeenCalledWith(
    `${base}/assignment/62/withdraw`,
    expect.objectContaining({
      note: '未来计划更正',
      requestKey: expect.any(String),
    }),
  );
});
it('切换任职段立即清空旧页，迟到响应不会泄漏上一个人的职级', async () => {
  const id = ref(21);
  let resolve!: (value: unknown) => void;
  api.get.mockImplementation(
    (_url: string, cfg: { params: { assignmentId: number } }) =>
      cfg.params.assignmentId === 21
        ? new Promise((r) => {
            resolve = r;
          })
        : Promise.resolve({
            ...assignment,
            assignmentId: 22,
            activeOnDate: false,
          }),
  );
  const host = render(() =>
    h(AssignmentGrade, { assignmentId: id.value, asOf, canManage: true }),
  );
  id.value = 22;
  await flush();
  resolve({
    ...assignment,
    current: {
      ...opts[0]!,
      eventId: 3,
      effectiveDate: asOf,
      label: '不可串出的原职级',
    },
  });
  await flush();
  expect(host.textContent).toContain('该任职段之外');
  expect(host.textContent).not.toContain('不可串出');
  expect(button(host, '首次定级')).toBeUndefined();
});
it('调岗单按原员工、两端真实组织与主岗匹配，兼岗和其他员工不产生入口', async () => {
  const row = {
    id: 21,
    employeeId: 11,
    kind: 'PRIMARY',
    companyId: 1,
    deptId: 2,
    postId: 3,
    companyName: '测试公司',
    deptName: '测试部门',
    postName: '原岗位',
    startDate: '2029-01-01',
    endDate: null,
  };
  api.get.mockImplementation((url: string) =>
    url.endsWith('/get')
      ? {
          id: 11,
          history: [
            row,
            { ...row, id: 22, kind: 'SECONDARY', postName: '只有兼岗' },
            { ...row, id: 23, employeeId: 20, postName: '其他人员' },
            { ...row, id: 24, postId: 90, postName: '其他岗位' },
          ],
        }
      : assignment,
  );
  const c = {
    id: 5,
    employeeId: 11,
    employeeName: '隔离账户',
    companyId: 1,
    deptId: 2,
    postId: 3,
    targetCompanyId: 1,
    targetDeptId: 9,
    targetPostId: 4,
    type: 'TRANSFER' as const,
    status: 'COMPLETED' as const,
    effectiveDate: asOf,
    dueDate: asOf,
    goal: '',
  };
  const host = render(() => h(TransferGradeEntry, { record: c }));
  await click(host, '核对调岗相关主岗职级');
  expect(host.textContent).toContain('原岗位');
  expect(host.textContent).not.toMatch(/只有兼岗|其他人员|其他岗位/);
  await click(host, '职级与晋降');
  expect(api.get).toHaveBeenCalledWith(`${base}/assignment`, {
    params: { assignmentId: 21, asOf },
  });
  expect(button(host, '首次定级')).toBeUndefined();
});
