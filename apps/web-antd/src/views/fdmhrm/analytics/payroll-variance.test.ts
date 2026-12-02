import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PayrollFinanceMetrics from './PayrollFinanceMetrics.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 2 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const c = testComponents();
  return { ...c, InputNumber: c.Input };
});
const period = { companyId: 2, deptId: 3, period: '2024-11' };
const base = '/fdmhrm/analytics/pay-finance';
const summary = { status: 'OK' as const, value: 152.84 };
let dispose = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
beforeEach(() => {
  http.get.mockReset();
});
afterEach(() => dispose());
function page(formal: boolean) {
  const el = document.createElement('div');
  const full = ref(formal);
  const scope = ref(period);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(PayrollFinanceMetrics, {
          scope: scope.value,
          formal: full.value,
          manage: false,
          summary,
        }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  const click = async (s: string) => {
    const b = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(s),
    );
    expect(b).toBeTruthy();
    b!.click();
    await tick();
  };
  return { el, click, full, scope };
}
it('部门经理沿用授权成本汇总，原工资、银行和人员数据接口均不调用', async () => {
  const { el } = page(false);
  await tick();
  expect(el.textContent).toContain('152.84 元');
  expect(el.querySelector('button')).toBeNull();
  expect(el.textContent).not.toContain('银行回执');
  expect(http.get).not.toHaveBeenCalled();
});
it('从正式金额构成核对原工资版本和考勤快照，受限绩效不展示等级，收回权限后清空明细', async () => {
  http.get.mockImplementation(async (url: string) => {
    if (url === base) {
      return {
        matchedRows: 1,
        formalGross: 7200,
        items: {},
        deliveries: {},
        baseTrialDifference: 200,
      };
    }
    if (url.endsWith('variance-rows')) {
      return {
        total: 1,
        rows: [
          {
            rowId: 'FORMAL',
            version: 4,
            grossCents: 7200,
            netCents: 6000,
            differenceCents: null,
            trials: [42],
          },
        ],
      };
    }
    return {
      trialId: 42,
      wagePeriod: '2024-10',
      bookingPeriod: '2024-11',
      kind: 'BASE',
      sourceGrossCents: 7000,
      trialGrossCents: 7200,
      sourceNetCents: 5800,
      trialNetCents: 6000,
      sourceRow: { rowId: 'SOURCE', version: 2, period: '2024-10' },
      attendanceStatus: 'VERIFIED',
      attendance: [
        {
          snapshotId: 87,
          periodId: 33,
          version: 6,
          deptId: 3,
          days: 12,
          scheduledMinutes: 100,
          workedMinutes: 92,
          leaveMinutes: 8,
          unpaidMinutes: 0,
          overtimeMinutes: 1,
        },
      ],
      grade: null,
    };
  });
  const p = page(true);
  await p.click('查看工资期对账');
  await p.click('核对构成部门合计的工资行');
  expect(http.get).toHaveBeenCalledWith(`${base}/variance-rows`, {
    params: { ...period, basis: 'FORMAL', page: 1 },
  });
  await p.click('核对试算 #42');
  expect(http.get).toHaveBeenLastCalledWith(`${base}/variance-detail`, {
    params: { ...period, basis: 'FORMAL', trialId: 42, formalRowId: 'FORMAL' },
  });
  expect(p.el.textContent).toContain('输入工资行 SOURCE');
  expect(p.el.textContent).toContain('快照 #87 v6');
  expect(p.el.textContent).toContain('无法核对此绩效版本');
  p.full.value = false;
  await tick();
  expect(p.el.textContent).not.toContain('输入工资行');
  expect(p.el.textContent).toContain('152.84 元');
  expect(p.el.querySelector('button')).toBeNull();
});
