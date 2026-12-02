import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import PayrollHandoffPicker from './PayrollHandoffPicker.vue';
const api = vi.hoisted(() => ({
  payrollHandoffs: vi.fn(),
  payrollHandoffItems: vi.fn(),
}));
vi.mock('#/api/fdmplatform/payroll', () => api);
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
it('在原导入弹窗中按月选取待交接，已入账版本只可查看，追补显示分项差额', async () => {
  api.payrollHandoffs.mockResolvedValue({
    total: 2,
    list: [
      {
        id: 1,
        trialId: 4,
        name: '员工甲',
        kind: 'ADJUSTMENT',
        period: '2025-01',
        bookingPeriod: '2025-02',
        grossCents: -2000,
        netCents: -2000,
        status: 'READY',
      },
      {
        id: 2,
        trialId: 5,
        name: '员工乙',
        kind: 'BASE',
        period: '2025-02',
        bookingPeriod: '2025-02',
        grossCents: 10_000,
        netCents: 10_000,
        status: 'APPLIED',
        appliedVersion: 2,
      },
    ],
  });
  api.payrollHandoffItems.mockResolvedValue({ performance: -2000, net: -2000 });
  const change = vi.fn();
  const el = document.createElement('div');
  const app = createApp(PayrollHandoffPicker, {
    month: '2025-02',
    disabled: false,
    ids: [],
    'onUpdate:ids': change,
  });
  document.body.append(el);
  app.mount(el);
  try {
    expect(api.payrollHandoffs).not.toHaveBeenCalled();
    el.querySelector('button')!.click();
    await tick();
    expect(api.payrollHandoffs).toHaveBeenCalledWith('2025-02', 1);
    const inputs = el.querySelectorAll<HTMLInputElement>('input');
    expect(inputs[1]?.disabled).toBe(true);
    inputs[0]!.click();
    expect(change).toHaveBeenCalledWith([1]);
    const detail = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '查看分项',
    )!;
    detail.click();
    await tick();
    expect(el.textContent).toContain('后期差额');
    expect(el.textContent).toContain('绩效工资');
    expect(el.textContent).toContain('-20.00');
  } finally {
    app.unmount();
    el.remove();
  }
});
