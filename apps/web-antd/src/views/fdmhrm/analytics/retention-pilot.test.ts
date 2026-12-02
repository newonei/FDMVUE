import type {
  RetentionPilotDashboard,
  RetentionTrial,
} from '#/api/fdmhrm/retention-pilot';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RetentionPilot from './RetentionPilot.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return {
    ...testComponents(),
    InputNumber: defineComponent({
      props: ['value', 'disabled'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h('input', {
            type: 'number',
            value: p.value ?? '',
            disabled: p.disabled,
            onInput: (e: Event) => {
              const value = (e.target as HTMLInputElement).value;
              emit('update:value', value === '' ? undefined : Number(value));
            },
          }),
    }),
  };
});
const url = '/fdmhrm/analytics/retention-pilot';
const serverDay = '2033-07-19';
const trial = (overrides: Partial<RetentionTrial> = {}): RetentionTrial => ({
  id: 41,
  month: '2033-04',
  snapshotDate: '2033-04-19',
  startsOn: '2033-04-20',
  endsOn: '2033-07-18',
  method: 'TREND',
  threshold: 13.5,
  groupSize: 30,
  trainWindows: 4,
  validationWindows: 3,
  baseline: 12,
  baselineMae: 4,
  trendMae: 3,
  forecast: 16,
  status: 'OPEN',
  actual: null,
  evaluatedAt: null,
  facts: {
    attendanceCoverage: 60,
    overtimeHours: 2,
    leaveShare: null,
    handoverPositive: null,
    growthPositive: null,
  },
  ...overrides,
});
const dashboard = (
  trials: RetentionTrial[] = [],
  today = serverDay,
): RetentionPilotDashboard => ({ today, trials, score: null });
let dispose = () => {};
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => dispose());
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
function render(mode: boolean) {
  const el = document.createElement('div');
  const manage = ref(mode);
  const scope = ref({ companyId: 2, deptId: 8, period: '2025-02' });
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(RetentionPilot, { scope: scope.value, manage: manage.value }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  const buttons = (name: string) =>
    [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === name,
    );
  const click = async (name: string) => {
    const b = buttons(name)[0];
    expect(b).toBeTruthy();
    b!.click();
    await tick();
  };
  const input = async (field: string, value: string) => {
    const target = el.querySelector<HTMLInputElement>(field);
    expect(target).toBeTruthy();
    target!.value = value;
    target!.dispatchEvent(new Event('input'));
    await tick();
  };
  return { el, scope, manage, buttons, click, input };
}
it('只读角色可核对本部门历史及起点依据，不能登记或评估', async () => {
  http.get.mockResolvedValue(dashboard([trial()]));
  const page = render(false);
  expect(http.get).not.toHaveBeenCalled();
  await page.click('查询部门试点');
  expect(http.get).toHaveBeenCalledWith(url, {
    params: { companyId: 2, deptId: 8, threshold: undefined },
  });
  await page.click('起点依据');
  expect(page.el.textContent).toContain('历史训练合格 4/4');
  expect(page.el.textContent).toContain('2033-04-19 起点');
  expect(page.buttons('封存本月起点')).toHaveLength(0);
  expect(page.buttons('核验到期结果')).toHaveLength(0);
  expect(page.el.querySelector('input[placeholder]')).toBeNull();
  expect(http.post).not.toHaveBeenCalled();
});
it('登记要求企业依据与阈值，用服务端上海起点日封存并防止本月重复办理', async () => {
  http.get
    .mockResolvedValueOnce(dashboard())
    .mockResolvedValueOnce(
      dashboard([trial({ snapshotDate: serverDay, month: '2033-07' })]),
    );
  http.post.mockResolvedValue(48);
  const page = render(true);
  await page.click('查询部门试点');
  await page.click('封存本月起点');
  expect(http.post).not.toHaveBeenCalled();
  expect(page.el.textContent).toContain('试点依据档号');
  await page.input('input[type=number]', '13.5');
  await page.input('input[placeholder]', '  HR-CASE-42  ');
  await page.click('封存本月起点');
  expect(http.post).toHaveBeenCalledTimes(1);
  expect(http.post).toHaveBeenCalledWith(`${url}/start`, {
    companyId: 2,
    deptId: 8,
    threshold: 13.5,
    approvalRef: 'HR-CASE-42',
    snapshotDate: serverDay,
  });
  expect(http.get).toHaveBeenLastCalledWith(url, {
    params: { companyId: 2, deptId: 8, threshold: 13.5 },
  });
  expect(page.buttons('封存本月起点')).toHaveLength(0);
});
it('只在观察结束日次日开放评估，已封存和不可核验的起点不能再交', async () => {
  const ended = trial({ id: 52 });
  const lastDay = trial({ id: 66, endsOn: serverDay });
  const future = trial({ id: 67, endsOn: '2033-07-20' });
  const observed = trial({ id: 68, status: 'OBSERVED', actual: 10 });
  const unverifiable = trial({ id: 69, status: 'UNVERIFIABLE' });
  http.get
    .mockResolvedValueOnce(
      dashboard([lastDay, observed, ended, future, unverifiable]),
    )
    .mockResolvedValueOnce(
      dashboard([
        lastDay,
        observed,
        { ...ended, status: 'OBSERVED' },
        future,
        unverifiable,
      ]),
    );
  http.post.mockResolvedValue({ ...ended, status: 'OBSERVED' });
  const page = render(true);
  await page.click('查询部门试点');
  expect(page.buttons('核验到期结果')).toHaveLength(1);
  await page.click('核验到期结果');
  expect(http.post).toHaveBeenCalledWith(`${url}/evaluate`, undefined, {
    params: { companyId: 2, deptId: 8, id: 52 },
  });
  expect(page.buttons('核验到期结果')).toHaveLength(0);
});
it('切换组织后立即清空旧表单与资料，旧查询迟到不覆盖新组织', async () => {
  let resolveOld: (p: RetentionPilotDashboard) => void = () => {};
  http.get
    .mockResolvedValueOnce(dashboard([trial()]))
    .mockImplementationOnce(
      () => new Promise<RetentionPilotDashboard>((r) => (resolveOld = r)),
    )
    .mockResolvedValueOnce(
      dashboard([trial({ snapshotDate: '2033-05-10', id: 33 })]),
    );
  const page = render(true);
  await page.click('查询部门试点');
  await page.click('起点依据');
  await page.input('input[type=number]', '25');
  await page.input('input[placeholder]', 'OLD-DOC');
  await page.click('查询部门试点');
  page.scope.value = { companyId: 4, deptId: 9, period: '2025-02' };
  await tick();
  expect(page.el.textContent).not.toContain('2033-04-19');
  expect(page.el.textContent).not.toContain('历史训练合格');
  expect(page.el.querySelector('input[placeholder]')).toBeNull();
  expect(
    page.el.querySelector<HTMLInputElement>('input[type=number]')!.value,
  ).toBe('');
  await page.click('查询部门试点');
  expect(http.get).toHaveBeenLastCalledWith(url, {
    params: { companyId: 4, deptId: 9, threshold: undefined },
  });
  resolveOld(dashboard([trial({ snapshotDate: '2033-01-12' })]));
  await tick();
  expect(page.el.textContent).toContain('2033-05-10');
  expect(page.el.textContent).not.toContain('2033-01-12');
  expect(
    page.el.querySelector<HTMLInputElement>('input[placeholder]')!.value,
  ).toBe('');
});
it('旧部门评估完成时不发起跨组织刷新', async () => {
  let finish: (x: RetentionTrial) => void = () => {};
  http.get.mockResolvedValue(dashboard([trial()]));
  http.post.mockImplementation(
    () => new Promise<RetentionTrial>((r) => (finish = r)),
  );
  const page = render(true);
  await page.click('查询部门试点');
  await page.click('核验到期结果');
  page.scope.value = { companyId: 2, deptId: 9, period: '2025-02' };
  await tick();
  finish(trial({ status: 'OBSERVED' }));
  await tick();
  expect(http.get).toHaveBeenCalledTimes(1);
  expect(page.el.textContent).not.toContain('2033-04-19');
  expect(page.buttons('核验到期结果')).toHaveLength(0);
});
