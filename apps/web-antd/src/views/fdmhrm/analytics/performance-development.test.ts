import { createApp, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { performancePeriods } from '#/api/fdmhrm/performance-development';

import PerformanceDevelopmentMetrics from './PerformanceDevelopmentMetrics.vue';
const mocks = vi.hoisted(() => ({ get: vi.fn(), allowed: new Set<string>() }));
vi.mock('#/api/request', () => ({ requestClient: { get: mocks.get } }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every((c) => mocks.allowed.has(c)),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const { defineComponent, h } = await import('vue');
  return {
    ...testComponents(),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            p.options.map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          );
      },
    }),
  };
});
const ok = { status: 'OK', numerator: 20, denominator: 25, percent: 80 };
const sample = {
  periodType: 'QUARTER',
  periodKey: '2025-Q2',
  completion: ok,
  grades: { status: 'SMALL_SAMPLE', total: null, counts: {} },
  reviews: ok,
  conversion: ok,
  practice: {
    status: 'UNVERIFIED',
    numerator: null,
    denominator: null,
    percent: null,
  },
};
let unmount: (() => void) | undefined;
beforeEach(() => {
  mocks.allowed.clear();
  [
    'fdmhrm:analytics:query',
    'fdmperformance:dashboard:query',
    'fdmperformance:assessment:query',
    'fdmhrm:growth:query',
  ].forEach((code) => mocks.allowed.add(code));
  mocks.get.mockReset().mockResolvedValue(sample);
});
afterEach(() => unmount?.());
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function mount() {
  const el = document.createElement('div');
  const scope = reactive({ companyId: 4, deptId: 12, period: '2025-04' });
  const app = createApp(PerformanceDevelopmentMetrics, { scope });
  app.mount(el);
  unmount = () => app.unmount();
  return { scope, el };
}
it('shows precise quarter, half-year and probation keys and server-suppressed metrics', async () => {
  const { el } = mount();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(performancePeriods('2025-12').map((o) => o.periodKey)).toEqual([
    '2025-12',
    '2025-Q4',
    '2025-H2',
    '2025',
    '2025-12-PROBATION',
  ]);
  const select = el.querySelector('select')!;
  select.value = 'QUARTER';
  select.dispatchEvent(new Event('change'));
  await tick();
  el.querySelector('button')!.click();
  await tick();
  expect(mocks.get).toHaveBeenCalledWith(
    '/fdmhrm/analytics/performance-development',
    {
      params: {
        companyId: 4,
        deptId: 12,
        periodType: 'QUARTER',
        periodKey: '2025-Q2',
      },
    },
  );
  expect(el.textContent).toContain('80%（20 / 25）');
  expect(el.textContent).toContain('已隐藏数量和比例');
  expect(el.textContent).toContain('签署证据不一致');
});
it('rejects stale department responses and hides gated development fields', async () => {
  mocks.allowed.delete('fdmhrm:growth:query');
  let resolve!: (r: typeof sample) => void;
  mocks.get.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const { scope, el } = mount();
  el.querySelector('button')!.click();
  scope.deptId = 15;
  await tick();
  resolve(sample);
  await tick();
  expect(el.textContent).not.toContain('20 / 25');
  el.querySelector('button')!.click();
  await tick();
  expect(el.textContent).toContain('需要人才发展查询权限');
  expect(el.textContent).not.toContain('签署证据不一致');
});
it('requires original performance dashboard plus assessment visibility before opening', () => {
  mocks.allowed.delete('fdmperformance:dashboard:query');
  const { el } = mount();
  expect(el.querySelector('button')).toBeNull();
  expect(mocks.get).not.toHaveBeenCalled();
});
