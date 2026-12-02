import type { WeekReport, WeekState } from '#/api/fdmhrm/weekly-budget';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import WeekBudget from './WeekBudget.vue';
const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
const standard: WeekReport = {
  weeklyBudget: 90,
  weeks: [
    {
      fromWeek: '2030-01-07',
      toWeek: '2030-01-07',
      existingMinutes: 60,
      addedMinutes: 30,
      totalMinutes: 90,
    },
  ],
  unknownExisting: 0,
  candidateUndated: false,
  impreciseTime: false,
  timeConflict: false,
  exceedsBudget: false,
  past: false,
};
let close = () => {};
async function after() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
afterEach(() => {
  close();
  http.get.mockReset();
});
it('已有地点或活动细节无需披露，按周显示合计并阻止精确冲突', async () => {
  const report = ref<WeekReport>(standard);
  let state: WeekState = { ready: false };
  const host = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(WeekBudget, {
          sourceId: 1,
          type: 'CLASS',
          report: report.value,
          onState: (s: WeekState) => (state = s),
        }),
    }),
  );
  app.mount(host);
  close = () => app.unmount();
  await after();
  expect(state.ready).toBe(true);
  expect(host.textContent).toContain('合计 90 分钟');
  report.value = { ...standard, timeConflict: true };
  await after();
  expect(state.ready).toBe(false);
  expect(host.textContent).toContain('时段重叠');
});
it('原报名补认验证本人活动、显式接受未知事项；刷新后旧确认作废', async () => {
  let state: WeekState = { ready: false };
  const host = document.createElement('div');
  http.get.mockResolvedValue({
    ...standard,
    startsOn: '2030-01-08',
    endsOn: '2030-01-12',
    sourceWeeklyMinutes: 30,
    unknownExisting: 1,
    impreciseTime: true,
    confirmationKey: 'first',
  });
  const app = createApp(WeekBudget, {
    sourceId: 12,
    type: 'OPPORTUNITY',
    existing: true,
    onState: (s: WeekState) => (state = s),
  });
  app.mount(host);
  close = () => app.unmount();
  await after();
  expect(http.get).toHaveBeenCalledWith('/fdmhrm/talent/mine/week', {
    params: { opportunityId: 12, existing: true },
  });
  expect(state.ready).toBe(false);
  expect(host.textContent).toContain('2030-01-08 至 2030-01-12');
  expect(host.textContent).toContain('另有 1 项');
  const checkbox = host.querySelector('input')!;
  checkbox.checked = true;
  checkbox.dispatchEvent(new Event('change', { bubbles: true }));
  await after();
  expect(state).toEqual({ ready: true, confirmation: 'first' });
  http.get.mockResolvedValue({
    ...standard,
    candidateUndated: true,
    confirmationKey: 'second',
  });
  host.querySelector('button')!.click();
  await after();
  expect(state.ready).toBe(false);
  expect(host.querySelector('input')).toBeNull();
  expect(host.textContent).toContain('报名截止日不能用于推算');
});
