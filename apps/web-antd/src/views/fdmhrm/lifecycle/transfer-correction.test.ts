import type {
  TransferImpact,
  TransferRevision,
} from '#/api/fdmhrm/transfer-correction';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Correction from './TransferDateCorrection.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const actor = ref(51);
const permissions = ref(new Set<string>());
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) => permissions.value.has(code!),
  }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({
    get userInfo() {
      return { id: actor.value };
    },
  }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
const base = '/fdmhrm/lifecycle/transfer-correction';
const impact: TransferImpact = {
  oldDate: '2026-05-16',
  newDate: '2026-05-12',
  fromDate: '2026-05-12',
  toDate: '2026-05-15',
  months: ['2026-05'],
  attendanceDays: 4,
  lockedSnapshots: 2,
  confirmedTrials: 1,
  impactHash: 'v1',
};
const request: TransferRevision = {
  id: 7,
  oldDate: impact.oldDate,
  newDate: impact.newDate,
  sourceRef: 'HR-001',
  reason: '批件核验',
  impact,
  status: 'PENDING',
  authorId: 20,
  attendanceReviewer: null,
  payrollReviewer: null,
  attendanceNote: null,
  payrollNote: null,
  closeNote: null,
};
let records: TransferRevision[] = [];
let dispose = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
beforeEach(() => {
  vi.resetAllMocks();
  records = [];
  actor.value = 51;
  permissions.value = new Set([
    'fdmhrm:attendance:manage',
    'fdmhrm:attendance:payroll',
    'fdmhrm:lifecycle:manage',
    'fdmhrm:lifecycle:query',
    'fdmplatform:payroll:query',
  ]);
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/preview')
      ? impact
      : { currentDate: impact.oldDate, records },
  );
  api.post.mockResolvedValue(true);
});
afterEach(() => dispose());
function mount() {
  const applied = vi.fn();
  const el = document.createElement('div');
  const id = ref(42);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(Correction, { caseId: id.value, onApplied: applied }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  const find = (name: string) =>
    [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === name,
    );
  return {
    id,
    applied,
    el,
    find,
    click: async (name: string) => {
      const b = find(name);
      expect(b).toBeDefined();
      b!.click();
      await tick();
    },
    fill: async (label: string, value: string) => {
      const field = el.querySelector<HTMLInputElement>(
        `[data-field="${label}"] input`,
      )!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await tick();
    },
  };
}
it('更正须先预览两部门的受影响期间，重试沿用原申请号，修改依据须重新预览', async () => {
  const m = mount();
  await m.click('查看调岗日期与更正记录');
  await m.fill('更正后的生效日', impact.newDate);
  await m.fill('批准依据档号', 'HR-001');
  await m.fill('更正原因', '复核原批件');
  await m.click('预览受影响账期');
  expect(m.el.textContent).toContain('锁月快照 2 条');
  expect(m.el.textContent).toContain('2026-05-12 至 2026-05-15');
  api.post.mockRejectedValueOnce(new Error('连接中断'));
  await m.click('提交日期更正申请');
  const args = api.post.mock.calls[0];
  await m.click('提交日期更正申请');
  expect(api.post.mock.calls[1]).toEqual(args);
  expect(args?.[1]).toEqual({
    caseId: 42,
    newDate: impact.newDate,
    sourceRef: 'HR-001',
    reason: '复核原批件',
    impactHash: 'v1',
    requestKey: expect.any(String),
  });
  await m.fill('更正后的生效日', impact.newDate);
  await m.fill('批准依据档号', 'HR-002');
  await m.fill('更正原因', '新批件');
  await m.click('预览受影响账期');
  await m.fill('更正原因', '补充核对');
  expect(m.find('提交日期更正申请')).toBeUndefined();
});
it('本人及同一复核人不能签两次，核薪独立权限必需', async () => {
  records = [{ ...request, attendanceReviewer: 51, attendanceNote: '已核对' }];
  const m = mount();
  await m.click('查看调岗日期与更正记录');
  expect(m.find('薪酬核验通过')).toBeUndefined();
  expect(m.find('应用已复核的日期')).toBeUndefined();
  actor.value = 52;
  await tick();
  await m.click('查看调岗日期与更正记录');
  await m.fill('办理意见', '原账差额转下期核对');
  await m.click('薪酬核验通过');
  expect(api.post).toHaveBeenCalledWith(`${base}/review`, {
    caseId: 42,
    id: 7,
    domain: 'PAYROLL',
    approve: true,
    note: '原账差额转下期核对',
  });
  permissions.value.delete('fdmplatform:payroll:query');
  await tick();
  await m.click('查看调岗日期与更正记录');
  expect(m.find('薪酬核验通过')).toBeUndefined();
});
it('两项复核齐全后才显示应用入口，办理单切换清除历史', async () => {
  records = [{ ...request, attendanceReviewer: 21, payrollReviewer: 22 }];
  const m = mount();
  await m.click('查看调岗日期与更正记录');
  await m.fill('办理意见', '依据两项复核修正任职');
  await m.click('应用已复核的日期');
  expect(api.post).toHaveBeenCalledWith(`${base}/apply`, {
    caseId: 42,
    id: 7,
    note: '依据两项复核修正任职',
  });
  expect(m.applied).toHaveBeenCalledOnce();
  m.id.value = 99;
  await tick();
  expect(m.el.textContent).not.toContain('HR-001');
});
