import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import PayrollFinanceMetrics from './PayrollFinanceMetrics.vue';
const mock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: mock }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 2 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  return { ...shared, InputNumber: shared.Input };
});
it('只读工资行有投递回执时仍分别显示银行实付缺失和已核准零预算', async () => {
  mock.get.mockResolvedValue({
    matchedRows: 1,
    formalGross: 9100,
    formalNet: 8100,
    employerCosts: 1100,
    deliveries: { DELIVERED: 1 },
    items: { employerFund: 300 },
    baseTrialDifference: 0,
    budget: { amountCents: 0, expectedRows: 1 },
    budgetDifference: 9100,
    bank: null,
    bankDifference: null,
  });
  const root = document.createElement('div');
  const app = createApp(PayrollFinanceMetrics, {
    scope: { companyId: 2, deptId: 4, period: '2024-11' },
    manage: false,
    formal: true,
  });
  try {
    app.mount(root);
    root.querySelector('button')!.click();
    await new Promise((done) => setTimeout(done, 0));
    await nextTick();
    const value = (label: string) =>
      [...root.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === label,
      )?.nextElementSibling?.textContent;
    expect(value('核准应发预算')).toBe('0.00 元');
    expect(value('银行回执汇总实付')).toBe('缺少可核对数据');
    expect(value('工资表实发')).toBe('81.00 元');
    expect(root.textContent).toContain('已送达 1 行');
    expect(root.textContent).not.toContain('登记财务依据');
    expect(mock.get).toHaveBeenCalledTimes(1);
  } finally {
    app.unmount();
  }
});
