import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import AssignmentRelation from './AssignmentRelation.vue';
import MyDirectTeam from './MyDirectTeam.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'request-A' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  return testComponents();
});
const assignment = {
  id: 9,
  employeeId: 1,
  companyId: 2,
  companyName: '甲企',
  deptId: 8,
  deptName: '运营',
  postId: 6,
  postName: '主管助理',
  kind: 'PRIMARY' as const,
  startDate: '2025-01-01',
  endDate: null,
  reason: 'ENTRY',
};
let stop = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(module: any, props?: Record<string, unknown>) {
  const host = document.createElement('div');
  const app = createApp(module, props);
  app.mount(host);
  stop = () => app.unmount();
  await tick();
  return host;
}
async function click(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (k) => k.textContent?.trim() === label,
  );
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
function input(el: Element, label: string, value: string) {
  const c = el.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  c.value = value;
  c.dispatchEvent(new Event('input'));
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => stop());
it('人事按任职和归属生效日选取主管、成本中心及依据，同一业务重试使用原号', async () => {
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('manager-options')
      ? [
          {
            id: 19,
            employeeNo: 'M3',
            name: '经理甲',
            deptName: '运营',
            postName: '主管',
          },
        ]
      : { revision: 0, effective: null, history: [] },
  );
  http.post
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(1);
  const el = await mount(AssignmentRelation, {
    assignment,
    asOf: '2025-03-01',
    canManage: true,
  });
  await click(el, '登记生效归属');
  expect(el.textContent).toContain('经理甲');
  const select = el.querySelector('select')!;
  select.value = '19';
  select.dispatchEvent(new Event('change'));
  input(el, '成本中心编码', 'OPS');
  input(el, '成本中心名称', '运营中心');
  input(el, '批准或更正依据编号', 'HR-17');
  await tick();
  await click(el, '保存归属记录');
  await click(el, '保存归属记录');
  const payload = http.post.mock.calls[0]![1];
  expect(payload).toMatchObject({
    assignmentId: 9,
    managerAssignmentId: 19,
    costCenterCode: 'OPS',
    sourceRef: 'HR-17',
    effectiveDate: '2025-03-01',
    expectedRevision: 0,
  });
  expect(http.post.mock.calls[1]![1]).toEqual(payload);
});
it('直属团队只发当前登录身份查询，显示岗位日期数据', async () => {
  http.get.mockResolvedValue({
    total: 1,
    list: [
      {
        id: 4,
        name: '李甲',
        employeeNo: 'E3',
        kind: 'SECONDARY',
        companyName: '甲企',
        deptName: '运营',
        postName: '产品顾问',
        costCenterCode: 'OPS',
        costCenterName: '运营中心',
      },
    ],
  });
  const el = await mount(MyDirectTeam);
  expect(http.get).toHaveBeenCalledWith(
    '/fdmhrm/employee/assignment-relation/my-team',
    {
      params: {
        asOf: expect.any(String),
        pageNo: 1,
        pageSize: 20,
        keyword: undefined,
      },
    },
  );
  expect(el.textContent).toContain('产品顾问 · 兼岗');
  expect(el.textContent).toContain('OPS · 运营中心');
  expect(el.textContent).not.toContain('办理直属团队申请');
});
it('从直属任职列表进入主管待办时保留专用经办权限', async () => {
  http.get.mockResolvedValue({ total: 0, list: [] });
  const review = vi.fn();
  const el = await mount(MyDirectTeam, { canReview: true, onReview: review });
  await click(el, '办理直属团队申请');
  expect(review).toHaveBeenCalledOnce();
});
