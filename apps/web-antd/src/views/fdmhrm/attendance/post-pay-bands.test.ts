import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import EmployeePayPlans from './EmployeePayPlans.vue';
import PostPayBands from './PostPayBands.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...shared,
    Pagination: shared.Empty,
    InputNumber: shared.Input,
    Form: defineComponent({
      emits: ['finish'],
      setup:
        (_, { emit, slots }) =>
        () =>
          h(
            'form',
            {
              onSubmit: (event: Event) => {
                event.preventDefault();
                emit('finish');
              },
            },
            slots.default?.(),
          ),
    }),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) => {
                const selected = p.options.find(
                  (o: { value: number | string }) =>
                    String(o.value) === (e.target as HTMLSelectElement).value,
                );
                emit('update:value', selected?.value);
              },
            },
            [
              h('option', { value: '' }, '请选择'),
              ...(p.options ?? []).map(
                (o: { label: string; value: number | string }) =>
                  h('option', { value: o.value }, o.label),
              ),
            ],
          ),
    }),
  };
});
const base = '/fdmhrm/attendance/pay/post-bands';
let dispose = () => {};
async function tick() {
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function mount(mode: 'catalog' | 'employee', organization = false) {
  const el = document.createElement('div');
  document.body.append(el);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        mode === 'catalog'
          ? h(
              PostPayBands,
              organization
                ? { companyId: 2, deptId: 3, asOf: '2026-12-01' }
                : { periodId: 4, month: '2026-12' },
            )
          : h(EmployeePayPlans, {
              period: { id: 4, period: '2026-12' },
              employeeId: 9,
              name: '样例',
            }),
    }),
  );
  app.mount(el);
  dispose = () => {
    app.unmount();
    el.remove();
  };
  await tick();
  return {
    el,
    button: (name: string) =>
      [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === name,
      )!,
    fill: async (label: string, value: string) => {
      const input = el.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-field^="${label}"] input,[data-field^="${label}"] select`,
      )!;
      input.value = value;
      input.dispatchEvent(
        new Event(input.tagName === 'SELECT' ? 'change' : 'input'),
      );
      await tick();
    },
  };
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.post.mockResolvedValue(1);
  api.get.mockImplementation(async (url: string) => {
    if (url === `${base}/posts`)
      return [{ id: 6, post_name: '运营', grade: 'P2' }];
    if (url === `${base}/career-grades`)
      return [{ versionId: 23, code: 'O2', label: '资深运营', rankOrder: 2 }];
    if (url === `${base}/coefficient-rules`)
      return [
        {
          id: 8,
          label: '运营月度系数',
          start_period: '2026-11',
          coefficients: { A: 1.1 },
        },
      ];
    if (url === `${base}/employee-options`)
      return [
        {
          id: 3,
          grade: 'P2',
          label: '运营一档',
          min_cents: 10_000,
          max_cents: 20_000,
          approval_ref: '人薪字 1',
          post_plan_id: 6,
        },
      ];
    return { list: [], total: 0 };
  });
});
afterEach(() => dispose());
it('requires an explicit personal grade version only for a grade-specific salary band', async () => {
  const form = await mount('catalog', true);
  form.button('提报岗位薪档').click();
  await tick();
  await form.fill('生效日已核准', '6');
  await form.fill('薪档编码', 'OPS');
  await form.fill('薪档名称', '运营薪档');
  await form.fill('月标准下限', '100');
  await form.fill('月标准上限', '200');
  await form.fill('批准文件编号', '人事批件');
  const include = form.el.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  )!;
  expect(form.button('提报复核').disabled).toBe(false);
  include.click();
  await tick();
  expect(api.get).toHaveBeenCalledWith(`${base}/career-grades`, {
    params: {
      companyId: 2,
      deptId: 3,
      postPlanId: 6,
      date: '2026-12-01',
    },
  });
  expect(form.button('提报复核').disabled).toBe(true);
  await form.fill('适用的个人职级', '23');
  expect(form.button('提报复核').disabled).toBe(false);
  include.click();
  await tick();
  include.click();
  await tick();
  expect(form.button('提报复核').disabled).toBe(true);
  await form.fill('适用的个人职级', '23');
  form.el.querySelector('form')!.dispatchEvent(new Event('submit'));
  await tick();
  expect(api.post).toHaveBeenCalledWith(
    base,
    expect.objectContaining({ postPlanId: 6, careerGradeVersionId: 23 }),
  );
});
it.each([true, false])(
  'shows the independent reviewer the exact coefficient table, available=%s',
  async (available) => {
    const record = {
      id: 13,
      label: '岗位绩效档',
      band_code: 'OPS',
      item_code: 'performanceBase',
      coefficient_rule_id: 8,
      post_id: 4,
      post_plan_id: 6,
      grade: 'P2',
      min_cents: 100,
      max_cents: 200,
      status: 'PENDING',
      coefficient_rule_name: available ? 'P2 月度系数' : undefined,
      band_coefficients: available ? { A: 1.1, B: 1 } : undefined,
    };
    api.get.mockResolvedValue({ list: [record], total: 1 });
    const page = await mount('catalog');
    page.button('复核').click();
    await tick();
    await page.fill('复核 岗位绩效档', '已核批准档号');
    expect(page.button('核准').disabled).toBe(!available);
    expect(page.button('退回').disabled).toBe(false);
    expect(page.el.textContent).toContain(available ? 'A × 1.1' : '不可核验');
  },
);
it.each([false, true])(
  'uses the selected approved standard and coefficient version in the requested context, organization=%s',
  async (organization) => {
    const form = await mount('catalog', organization);
    form.button('提报岗位薪档').click();
    await tick();
    await form.fill('生效日已核准', '6');
    await form.fill('薪档编码', 'OPS_P');
    await form.fill('薪档名称', '绩效档');
    await form.fill('工资项', 'performanceBase');
    await form.fill('此岗位职级', '8');
    await form.fill('月标准下限', '100');
    await form.fill('月标准上限', '200');
    await form.fill('批准文件编号', '批准 1');
    const context = organization
      ? { companyId: 2, deptId: 3 }
      : { periodId: 4 };
    expect(api.get).toHaveBeenCalledWith(`${base}/coefficient-rules`, {
      params: { ...context, date: '2026-12-01' },
    });
    expect(form.button('提报复核').disabled).toBe(false);
    form.el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await tick();
    expect(api.post).toHaveBeenCalledWith(
      base,
      expect.objectContaining({
        ...context,
        postPlanId: 6,
        coefficientRuleId: 8,
        minCents: 10_000,
        maxCents: 20_000,
      }),
    );
  },
);
it('requires a chosen employee amount to be in the selected band and saves its stable ID', async () => {
  const form = await mount('employee');
  form.button('提报工资项标准').click();
  await tick();
  await form.fill('变更类型', 'HIRE');
  await form.fill('原工资表项目', 'base');
  await form.fill('生效日期', '2026-12-01');
  await form.fill('按实际主岗', '3');
  await form.fill('批准的月标准', '205');
  await form.fill('审批文件', '合同');
  const submit = [...form.el.querySelectorAll('button')].find(
    (b) =>
      b.textContent?.includes('提交') || b.textContent?.includes('提报复核'),
  )!;
  expect(submit.disabled).toBe(true);
  await form.fill('批准的月标准', '175');
  expect(submit.disabled).toBe(false);
  submit.click();
  await tick();
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/attendance/pay/employee-plans',
    expect.objectContaining({ bandId: 3, monthlyCents: 17_500, employeeId: 9 }),
  );
});
