import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Lifecycle from './index.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  manage: true,
  query: true,
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes[0]?.endsWith(':query') ? api.query : api.manage,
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
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});

const directory = {
  companies: [{ id: 1, name: '甲公司' }],
  departments: [{ id: 2, parentId: 0, name: '研发部' }],
  posts: [{ id: 3, name: '技术主管' }],
  scopes: [{ companyId: 1, deptId: null }],
};
const task = {
  id: 77,
  offerId: 66,
  name: '赵辰',
  companyId: 1,
  deptId: 2,
  postId: 3,
  expectedStartDate: '2027-01-01',
  status: 'PENDING',
};
const person = { id: 7, name: '赵辰', employeeNo: 'E77' };
const employeeCase = {
  id: 12,
  employeeId: 7,
  employeeName: '赵辰',
  companyId: 1,
  deptId: 2,
  postId: 3,
  type: 'EXIT',
  status: 'OPEN',
  effectiveDate: '2027-05-01',
  dueDate: '2027-04-30',
  goal: '交接业务资料',
};
let completedTask = false;
let defaultGoal: string | undefined;
let status = 'OPEN';
let cleanup: () => void = () => {};
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.query = true;
  api.manage = true;
  completedTask = false;
  defaultGoal = undefined;
  status = 'OPEN';
  api.get.mockImplementation(
    async (
      url: string,
      config?: {
        params?: { caseId?: number; startDate?: string; taskId?: number };
      },
    ) => {
      if (url.endsWith('/arrival-goal'))
        return {
          taskId: config?.params?.taskId,
          startDate: config?.params?.startDate,
          ...(defaultGoal
            ? {
                defaultProbationGoal: defaultGoal,
                templateId: 51,
                templateRevision: 3,
                templateName: '电商运营岗位试用模板',
                sourceRef: '电商试用核准单',
              }
            : {
                defaultProbationGoal: null,
                templateId: null,
                templateRevision: null,
                templateName: null,
                sourceRef: null,
              }),
        };
      if (url.endsWith('/probation-goal-source'))
        return { caseId: config?.params?.caseId, mode: 'LEGACY' };
      if (url.includes('/rehire-eligibility/'))
        return {
          employeeId: 7,
          assignmentId: 23,
          latestDeparture: true,
          history: [
            { id: 92, version: 1, status: 'ELIGIBLE', evidenceRef: '核准-9' },
          ],
        };
      if (url.endsWith('/options')) return directory;
      if (url.endsWith('/pending')) return { list: [task], total: 1 };
      if (url.endsWith('/exit-classification')) return [];
      if (url.endsWith('/workflow/case')) return { configured: false };
      if (url.endsWith('/documents/page')) return { list: [], total: 0 };
      if (url.endsWith('/page'))
        return { list: [{ ...employeeCase, status }], total: 1 };
      if (url.endsWith('/get'))
        return {
          ...employeeCase,
          status,
          tasks: [
            {
              id: 90,
              title: '交回工作设备',
              status: completedTask ? 'DONE' : 'OPEN',
            },
          ],
          conclusion: status === 'OPEN' ? null : '已交接',
        };
      if (url.endsWith('/employee-options')) return [person];
      if (url.endsWith('/contracts')) return [];
      if (url.endsWith('/users')) return [];
      throw new Error(url);
    },
  );
  api.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/identity-check')) return { employeeNos: [] };
    if (url.endsWith('/task')) completedTask = true;
    if (url.endsWith('/finish')) status = 'COMPLETED';
    if (url.endsWith('/cancel')) status = 'CANCELLED';
    return (() => {
      if (url.endsWith('/open')) {
        return 12;
      }
      if (url.endsWith('/arrive')) {
        return 7;
      }
      return true;
    })();
  });
});
afterEach(() => cleanup());
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const app = createApp(Lifecycle);
  const el = document.createElement('div');
  app.mount(el);
  cleanup = () => app.unmount();
  await tick();
  return el;
}
function button(el: Element, label: string) {
  const node = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(node).toBeDefined();
  return node!;
}
async function click(el: Element, label: string) {
  button(el, label).click();
  await tick();
}
async function set(el: Element, label: string, value: string) {
  const control = el.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input, [data-field="${label}"] select`,
  )!;
  control.value = value;
  control.dispatchEvent(
    new Event(control.tagName === 'SELECT' ? 'change' : 'input'),
  );
  await tick();
}
async function chooseEmployee(el: Element) {
  const select =
    el.querySelector<HTMLSelectElement>('[data-field="员工档案"] select') ??
    el.querySelector<HTMLSelectElement>('label select')!;
  select.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(select.textContent).toContain('赵辰 · E77'));
  select.value = '7';
  select.dispatchEvent(new Event('change'));
  await tick();
}

it('查询角色可以复查清单但不能发起、结案或更改清单', async () => {
  api.manage = false;
  const root = await mount();
  expect(root.textContent).not.toContain('发起离职');
  await click(root, '查看事项');
  expect(
    root.querySelector<HTMLInputElement>('article input[type=checkbox]')
      ?.disabled,
  ).toBe(true);
  expect(root.textContent).not.toContain('办结事项');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/get', {
    params: { id: 12 },
  });
});

it('按待报到 Offer 建立新员工，重复网络重试沿用同一请求号', async () => {
  const root = await mount();
  await click(root, '待报到');
  await click(root, '登记报到');
  await set(root, '新员工工号', 'E88');
  await set(root, '试用到期日', '2027-03-31');
  await set(root, '试用目标', '独立完成上岗培训');
  api.post
    .mockResolvedValueOnce({ employeeNos: [] })
    .mockRejectedValueOnce(new Error('临时中断'));
  await click(root, '确认保存');
  expect(root.textContent).toContain('临时中断');
  await click(root, '确认保存');
  const attempts = api.post.mock.calls.filter(([url]) =>
    url.endsWith('/arrive'),
  );
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toEqual(attempts[1]);
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/lifecycle/arrive',
    expect.objectContaining({
      taskId: 77,
      employeeNo: 'E88',
      startDate: '2027-01-01',
      probationDueDate: '2027-03-31',
      goal: '独立完成上岗培训',
      goalSelection: { mode: 'MANUAL' },
    }),
  );
});
it.each(['RESELECT', 'DEFER'] as const)(
  '报到账号失效后经办人可恢复，报到任务和已核对的试用目标保留：%s',
  async (mode) => {
    defaultGoal = '从工作样例复核本岗要求';
    const root = await mount();
    await click(root, '待报到');
    await click(root, '登记报到');
    await set(root, '新员工工号', 'E89');
    await set(root, '试用到期日', '2027-03-31');
    await set(root, '试用目标', '由导师核对现场实操');
    const box = root.querySelector('[data-field="待绑定系统账号"]')!;
    const select = box.querySelector('select')!;
    const confirm = async () => {
      const field = box.querySelector<HTMLInputElement>(
        'input[type="checkbox"]',
      )!;
      field.checked = true;
      field.dispatchEvent(new Event('change'));
      await tick();
    };
    api.get.mockResolvedValueOnce([{ id: 71, name: '原账号' }]);
    select.dispatchEvent(new Event('focus'));
    await tick();
    await set(root, '待绑定系统账号', '71');
    await confirm();

    let finish!: (users: { id: number; name: string }[]) => void;
    api.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    select.dispatchEvent(new Event('focus'));
    await tick();
    api.get.mockRejectedValueOnce(new Error('目录暂不可读'));
    api.post.mockResolvedValueOnce({ employeeNos: [] }).mockRejectedValueOnce({
      code: 4_091_002,
      msg: '账号核验：账号不可用于本次办理',
    });
    await click(root, '确认保存');
    finish([{ id: 71, name: '过时条目' }]);
    await tick();
    expect(root.textContent).toContain('Offer #66');
    expect(root.textContent).toContain('账号核验：账号不可用于本次办理');
    expect(root.textContent).toContain('账号目录加载失败');
    expect(select.textContent).not.toContain('#71');
    expect(box.querySelector('input[type="checkbox"]')).toBeNull();
    const arrivals = () =>
      api.post.mock.calls.filter(([u]) => u.endsWith('/arrive'));
    await click(root, '确认保存');
    expect(arrivals()).toHaveLength(1);
    const retryState: {
      arrivals: number;
      checked?: boolean;
      showsNetworkError?: boolean;
    }[] = [];
    if (mode === 'RESELECT') {
      api.get.mockResolvedValueOnce([{ id: 72, name: '已核对候选' }]);
      await click(root, '重新查询账号');
      await set(root, '待绑定系统账号', '72');
      await click(root, '确认保存');
      const arrivalsBeforeConfirmation = arrivals().length;
      await confirm();
      api.post.mockRejectedValueOnce(new Error('网络中断'));
      await click(root, '确认保存');
      retryState.push({
        arrivals: arrivalsBeforeConfirmation,
        checked: box.querySelector<HTMLInputElement>('input[type="checkbox"]')
          ?.checked,
        showsNetworkError: root.textContent?.includes('网络中断'),
      });
    } else {
      await click(root, '报到后补绑账号');
    }
    await click(root, '确认保存');
    const attempted = arrivals();
    const data = attempted.at(-1)![1];
    expect(data).toMatchObject({
      taskId: 77,
      employeeNo: 'E89',
      startDate: '2027-01-01',
      probationDueDate: '2027-03-31',
      goal: '由导师核对现场实操',
      goalSelection: { mode: 'OVERRIDE', templateId: 51, templateRevision: 3 },
    });
    expect(data.userId).toBe(mode === 'RESELECT' ? 72 : undefined);
    expect(data.requestId).not.toBe(attempted[0]![1].requestId);
    expect(retryState).toEqual(
      mode === 'RESELECT'
        ? [{ arrivals: 1, checked: true, showsNetworkError: true }]
        : [],
    );
    expect(mode === 'RESELECT' ? attempted[1] : undefined).toEqual(
      mode === 'RESELECT' ? attempted[2] : undefined,
    );
  },
);

it.each(['TEMPLATE', 'OVERRIDE'] as const)(
  '试用岗位模板预填并向报到事务提交选用版本 %s',
  async (mode) => {
    defaultGoal = '从活动数据中定位转化问题并说明依据';
    const root = await mount();
    await click(root, '待报到');
    await click(root, '登记报到');
    expect(root.textContent).toContain('电商运营岗位试用模板');
    expect(
      root.querySelector<HTMLInputElement>('[data-field="试用目标"] input')
        ?.value,
    ).toBe(defaultGoal);
    await set(root, '新员工工号', 'E88');
    await set(root, '试用到期日', '2027-03-31');
    if (mode === 'OVERRIDE')
      await set(root, '试用目标', '在导师复核后独立完成月报');
    await click(root, '确认保存');
    expect(api.post).toHaveBeenCalledWith(
      '/fdmhrm/lifecycle/arrive',
      expect.objectContaining({
        taskId: 77,
        goal: mode === 'TEMPLATE' ? defaultGoal : '在导师复核后独立完成月报',
        goalSelection: { mode, templateId: 51, templateRevision: 3 },
      }),
    );
  },
);
it('同名新增只有确认后才提交，凭证过期须重新确认，申请号沿用', async () => {
  const root = await mount();
  await click(root, '待报到');
  await click(root, '登记报到');
  await set(root, '新员工工号', 'E88');
  await set(root, '试用到期日', '2027-03-31');
  await set(root, '试用目标', '实操');
  api.post.mockResolvedValueOnce({
    employeeNos: ['E77'],
    reviewCode: 'proof1',
  });
  await click(root, '确认保存');
  expect(root.textContent).toContain('E77');
  expect(
    api.post.mock.calls.filter(([u]) => u.endsWith('/arrive')),
  ).toHaveLength(0);
  const confirm = async () => {
    const input = root.querySelector<HTMLInputElement>(
      '[role="dialog"] input[type=checkbox]',
    )!;
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    await tick();
  };
  await confirm();
  api.post.mockRejectedValueOnce(new Error('同名核验：核验已过期，请重新核验'));
  await click(root, '确认保存');
  expect(root.textContent).toContain('核验已过期');
  api.post.mockResolvedValueOnce({
    employeeNos: ['E77', 'E80'],
    reviewCode: 'proof2',
  });
  await click(root, '确认保存');
  expect(root.textContent).toContain('E80');
  await confirm();
  await click(root, '确认保存');
  const calls = api.post.mock.calls.filter(([u]) => u.endsWith('/arrive'));
  expect(calls).toHaveLength(2);
  expect(calls[0]![1].requestId).toEqual(calls[1]![1].requestId);
  expect(calls.map((c) => c[1].identityReviewCode)).toEqual([
    'proof1',
    'proof2',
  ]);
});
it('从同名提示改办返聘，沿用员工档案且不带新建核验码', async () => {
  const root = await mount();
  await click(root, '待报到');
  await click(root, '登记报到');
  await set(root, '新员工工号', 'E88');
  await set(root, '试用到期日', '2027-03-31');
  await set(root, '试用目标', '实操');
  api.post.mockResolvedValueOnce({ employeeNos: ['E77'], reviewCode: 'old' });
  await click(root, '确认保存');
  await click(root, '改办原员工返聘');
  await chooseEmployee(root);
  await click(root, '采用此放行版本');
  await click(root, '确认保存');
  const call = api.post.mock.calls.find(([u]) => u.endsWith('/arrive'))!;
  expect(call[1].rehireEmployeeId).toBe(7);
  expect(call[1].identityReviewCode).toBeUndefined();
  expect(call[1].employeeNo).toBeUndefined();
});
it('返聘通过最小员工接口核对原工号，不提交新员工工号', async () => {
  const root = await mount();
  await click(root, '待报到');
  await click(root, '登记报到');
  await set(root, '报到方式', 'REHIRE');
  await chooseEmployee(root);
  await click(root, '采用此放行版本');
  await set(root, '试用到期日', '2027-03-31');
  await set(root, '试用目标', '岗位交接');
  await click(root, '确认保存');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/arrive', {
    taskId: 77,
    rehireEmployeeId: 7,
    rehireDecisionId: 92,
    startDate: '2027-01-01',
    probationDueDate: '2027-03-31',
    goal: '岗位交接',
    goalSelection: { mode: 'MANUAL' },
    requestId: expect.any(String),
  });
});
it.each([
  ['发起调岗', 'TRANSFER'],
  ['发起离职', 'EXIT'],
])('%s 按人员 ID 保存，调岗记录目标任职', async (label, type) => {
  const root = await mount();
  await click(root, label);
  await set(root, '生效日期', '2027-05-01');
  await chooseEmployee(root);
  await set(root, '办理截止日', '2027-04-30');
  await set(root, '办理要求', '交接业务资料');
  if (type === 'TRANSFER') {
    await set(root, '调入公司', '1');
    await set(root, '调入部门', '2');
    await set(root, '调入岗位', '3');
  }
  await click(root, '确认保存');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/open', {
    employeeId: 7,
    type,
    effectiveDate: '2027-05-01',
    dueDate: '2027-04-30',
    goal: '交接业务资料',
    requestId: expect.any(String),
    ...(type === 'TRANSFER'
      ? { targetCompanyId: 1, targetDeptId: 2, targetPostId: 3 }
      : {}),
  });
});
it('离职事项在清单全完成后可带结论办结并回查', async () => {
  const root = await mount();
  await click(root, '查看事项');
  expect(button(root, '办结事项').disabled).toBe(true);
  const box = root.querySelector<HTMLInputElement>(
    'article input[type=checkbox]',
  )!;
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  await tick();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/task', {
    caseId: 12,
    taskId: 90,
    done: true,
  });
  expect(button(root, '办结事项').disabled).toBe(false);
  await click(root, '办结事项');
  expect(root.textContent).toContain('请填写办理结论');
  const note = root.querySelector<HTMLInputElement>(
    'article label input:not([type])',
  )!;
  note.value = '已交接';
  note.dispatchEvent(new Event('input'));
  await click(root, '办结事项');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/finish', {
    caseId: 12,
    conclusion: '已交接',
  });
  expect(root.textContent).toContain('已办结');
});
it('劳动合同按所选员工读取，检查日期后登记并刷新', async () => {
  const root = await mount();
  await click(root, '劳动合同');
  await chooseEmployee(root);
  await click(root, '登记合同');
  await set(root, '合同编号', 'FD-001');
  await set(root, '合同类型', '固定期限');
  await set(root, '开始日期', '2027-01-01');
  await set(root, '结束日期', '2026-12-01');
  await click(root, '确认保存');
  expect(api.post).not.toHaveBeenCalled();
  await set(root, '结束日期', '2027-12-31');
  await click(root, '确认保存');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/contract', {
    employeeId: 7,
    contractNo: 'FD-001',
    type: '固定期限',
    startDate: '2027-01-01',
    endDate: '2027-12-31',
    reference: undefined,
  });
  expect(
    api.get.mock.calls.filter(([url]) => url === '/fdmhrm/lifecycle/contracts'),
  ).toHaveLength(2);
});

it('无生命周期查询授权不读取报到或者员工事项数据', async () => {
  api.query = false;
  const root = await mount();
  expect(root.textContent).toContain('当前账号没有查询权限');
  expect(api.get).not.toHaveBeenCalled();
});

it('取消进行中的交接需要记录原因并重新读取状态', async () => {
  const root = await mount();
  await click(root, '查看事项');
  await click(root, '取消事项');
  expect(root.textContent).toContain('请填写取消原因');
  expect(api.post).not.toHaveBeenCalled();
  const note = root.querySelector<HTMLInputElement>(
    'article label input:not([type])',
  )!;
  note.value = '员工撤回申请';
  note.dispatchEvent(new Event('input'));
  await click(root, '取消事项');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/cancel', {
    caseId: 12,
    conclusion: '员工撤回申请',
  });
  expect(root.textContent).toContain('已取消');
});
