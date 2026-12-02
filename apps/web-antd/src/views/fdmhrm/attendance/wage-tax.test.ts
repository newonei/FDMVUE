import type {
  TaxCalculation,
  TaxContext,
  TaxRule,
} from '#/api/fdmhrm/wage-tax';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { monthBefore, taxCents } from './wage-tax-format';
import WageTaxPanel from './WageTaxPanel.vue';
import WageTaxSnapshot from './WageTaxSnapshot.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 8 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const c = testComponents();
  return {
    ...c,
    Pagination: c.Empty,
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value ?? '',
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            [
              h('option', { value: '' }, ''),
              ...(p.options ?? []).map((o: { label: string; value: string }) =>
                h('option', { value: o.value }, o.label),
              ),
            ],
          );
      },
    }),
  };
});
const base = '/fdmhrm/attendance/pay/tax';
const rule: TaxRule = {
  id: 4,
  payerRef: '隔离扣缴主体',
  mode: 'NONRESIDENT_MONTHLY',
  startMonth: '2025-01',
  approvalRef: '规则文件',
  incomeCodes: ['base'],
  brackets: [{ upperCents: null, quickCents: 0, ratePercent: 1.6 }],
  status: 'APPROVED',
  submittedBy: 7,
};
const context: TaxContext = {
  companyId: 2,
  deptId: 3,
  wageMonth: '2025-11',
  employeeId: 19,
  filings: [],
  source: {
    sourceHash: 'b'.repeat(64),
    payrollRowId: '工资源行',
    payrollVersion: 3,
    sourceTaxCents: 300,
    wageItems: { base: 20_000 },
    verifiedPersonalItems: {},
  },
};
const calc: TaxCalculation = {
  currentIncomeCents: 20_000,
  personalDeductionCents: 0,
  currentDeductionsCents: 0,
  cumulativeIncomeCents: 20_000,
  cumulativeDeductionsCents: 0,
  taxableCents: 20_000,
  bracketNo: 1,
  bracket: rule.brackets[0]!,
  taxBeforeReliefCents: 320,
  reliefCents: 0,
  previousWithheldCents: 0,
  signedBalanceCents: 320,
  taxCents: 320,
};
const ledger = {
  incomeBasis: 'PAYROLL_ITEMS' as const,
  incomeRef: '范围凭据',
  personalItems: [],
  socialBasis: 'NONE' as const,
  socialRef: '适用凭据',
  exemptCents: 0,
  basicCents: 0,
  additionalCents: 0,
  otherCents: 0,
  reliefCents: 0,
};
let dispose: (() => void) | undefined;
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
  await nextTick();
};
function button(el: HTMLElement, text: string) {
  return [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
}
async function click(el: HTMLElement, t: string) {
  const b = button(el, t);
  expect(b).toBeDefined();
  b!.click();
  await tick();
}
async function fill(el: HTMLElement, selector: string, value: string) {
  const field = el.querySelector<HTMLInputElement>(selector);
  expect(field).not.toBeNull();
  field!.value = value;
  field!.dispatchEvent(new Event('input'));
  await tick();
}
function defaults(c: TaxContext = context, wide = true) {
  http.get.mockImplementation(async (u: string) =>
    u.endsWith('/context')
      ? c
      : {
          canManageCompany: wide,
          eligibleIncomeCodes: ['base'],
          page: {
            list: [rule, { ...rule, id: 5, status: 'PENDING', submittedBy: 8 }],
            total: 2,
          },
        },
  );
}
async function mountPanel(trialId?: number) {
  const dept = ref(3);
  const el = document.createElement('main');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(WageTaxPanel, {
          companyId: 2,
          deptId: dept.value,
          scopeLabel: '试点范围',
          trialId,
        }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return { el, dept };
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
});
it('目录按现有公司部门读取；部门核薪员看规则，不能编公司规则或在无试算时填写员工申报', async () => {
  defaults(context, false);
  const { el } = await mountPanel();
  expect(http.get).toHaveBeenCalledOnce();
  expect(http.get).toHaveBeenCalledWith(`${base}/rules`, {
    params: { companyId: 2, deptId: 3, pageNo: 1, pageSize: 10 },
  });
  expect(el.textContent).toContain('隔离扣缴主体');
  expect(button(el, '登记扣缴规则版本')).toBeUndefined();
  expect(button(el, '按此规则登记员工扣缴')).toBeUndefined();
  expect(button(el, '复核规则')).toBeUndefined();
});
it('规则税档参数须显式登记，零额与漏填可区分', async () => {
  expect(() => taxCents('', '速算扣除数')).toThrow('请明确填写');
  expect(taxCents('0', '速算扣除数')).toBe(0);
  expect(taxCents('0.01', '金额')).toBe(1);
  expect(monthBefore('2026-01-02')).toBe('');
  expect(monthBefore('2026-03-02')).toBe('2026-02');
  defaults();
  const { el } = await mountPanel();
  await click(el, '登记扣缴规则版本');
  const labels = [...el.querySelectorAll('label')];
  async function labeled(text: string, value: string) {
    const input = labels
      .find((l) => l.textContent?.includes(text))
      ?.querySelector('input');
    expect(input).toBeDefined();
    input!.value = value;
    input!.dispatchEvent(new Event('input'));
    await tick();
  }
  await labeled('扣缴主体', '主体档号');
  const mode = el.querySelector('select')!;
  mode.value = 'NONRESIDENT_MONTHLY';
  mode.dispatchEvent(new Event('change'));
  await labeled('生效扣缴月', '2025-10');
  await labeled('批准文件', '依据');
  await fill(el, '[aria-label="税率"]', '1.6');
  await click(el, '提交规则复核');
  expect(el.textContent).toContain('速算扣除数');
  expect(http.post).not.toHaveBeenCalled();
  await fill(el, '[aria-label="速算扣除数"]', '0');
  await click(el, '提交规则复核');
  expect(http.post).toHaveBeenCalledWith(
    `${base}/rules`,
    expect.objectContaining({
      payerRef: '主体档号',
      brackets: [{ upperCents: null, ratePercent: 1.6, quickCents: 0 }],
    }),
  );
});
it('工资行发起申报，预览后才能签送；网络失败可用同一请求重交，改动依据后重作预览', async () => {
  defaults();
  const { el } = await mountPanel(41);
  await click(el, '按此规则登记员工扣缴');
  expect(el.textContent).toContain('工资源行');
  expect(button(el, '确认并提交独立复核')).toBeUndefined();
  await fill(el, '[aria-label="实际支付日期"]', '2025-12-03');
  await fill(el, '[aria-label="收入依据"]', '实际付薪核验');
  await fill(el, '[aria-label="缴费适用依据"]', '本月适用口径');
  await fill(el, '[aria-label="本期减除费用"]', '0');
  await fill(el, '[aria-label="申报依据"]', '扣缴清单');
  http.post.mockResolvedValueOnce(calc);
  await click(el, '按当前工资来源预览');
  expect(el.textContent).toContain('本期核验应扣 3.20 元');
  await fill(el, '[aria-label="申报依据"]', '更正清单');
  expect(button(el, '确认并提交独立复核')).toBeUndefined();
  http.post.mockResolvedValueOnce(calc);
  await click(el, '按当前工资来源预览');
  http.post.mockRejectedValueOnce(new Error('暂时断线'));
  await click(el, '确认并提交独立复核');
  expect(el.textContent).toContain('暂时断线');
  http.post.mockResolvedValueOnce(21);
  await click(el, '确认并提交独立复核');
  const filings = http.post.mock.calls.filter(
    ([url]) => url === `${base}/filings`,
  );
  expect(filings).toHaveLength(2);
  expect(filings[0]?.[1]).toEqual(filings[1]?.[1]);
  expect(filings[0]?.[1]).toMatchObject({
    trialId: 41,
    ruleId: 4,
    paidOn: '2025-12-03',
    sourceHash: context.source.sourceHash,
    filingRef: '更正清单',
    ledger: { basicCents: 0, incomeBasis: 'PAYROLL_ITEMS' },
  });
});
it('他人申报复核重算原试算来源，过期时只允许退回，切换组织清除原明细', async () => {
  const f = {
    id: 23,
    ruleId: 4,
    payerRef: '隔离扣缴主体',
    wageMonth: '2025-11',
    paidOn: '2025-12-03',
    taxMonth: '2025-12',
    sourceTrialId: 41,
    sourceHash: context.source.sourceHash,
    payrollRowId: '工资源行',
    payrollVersion: 3,
    ledger,
    filingRef: '旧核准档号',
    status: 'PENDING' as const,
    submittedBy: 7,
  };
  defaults({ ...context, filings: [f] });
  const { el, dept } = await mountPanel(41);
  http.post.mockRejectedValueOnce(new Error('上游来源已变化'));
  await click(el, '核对员工申报');
  expect(el.textContent).toContain('上游来源已变化');
  expect(button(el, '批准')?.disabled).toBe(true);
  expect(button(el, '退回')?.disabled).toBe(false);
  let finish!: (c: TaxContext) => void;
  http.get.mockImplementation((url: string) =>
    url.endsWith('/context')
      ? new Promise<TaxContext>((r) => {
          finish = r;
        })
      : Promise.resolve({
          canManageCompany: false,
          eligibleIncomeCodes: [],
          page: { list: [], total: 0 },
        }),
  );
  dept.value = 6;
  await tick();
  expect(el.textContent).not.toContain('旧核准档号');
  finish(context);
  await tick();
  expect(el.textContent).toContain('所选试算与当前组织不符');
  expect(el.textContent).not.toContain('旧核准档号');
});
it('冻结工资快照能区分原表沿用与已失效的核准个税，保留原申报档号', () => {
  const el = document.createElement('main');
  let app = createApp(WageTaxSnapshot);
  app.mount(el);
  expect(el.textContent).toContain('尚无独立扣缴复算凭据');
  app.unmount();
  app = createApp(WageTaxSnapshot, {
    evidence: {
      filingId: 3,
      ruleId: 4,
      sourceTrialId: 41,
      wageMonth: '2025-11',
      paidOn: '2025-12-03',
      taxMonth: '2025-12',
      payerRef: '试点',
      mode: 'NONRESIDENT_MONTHLY',
      status: 'SOURCE_CHANGED',
      ruleRef: '规则文件',
      filingRef: '申报文件',
      sourceHash: 'b'.repeat(64),
      ledger,
    },
  });
  app.mount(el);
  expect(el.textContent).toContain('按新试算重新登记');
  expect(el.textContent).toContain('申报文件');
  expect(el.textContent).not.toContain('本期核验应扣');
  app.unmount();
});
