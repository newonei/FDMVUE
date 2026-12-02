import { createApp, h, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import SecondaryAllowanceEvidence from './SecondaryAllowanceEvidence.vue';
import SecondaryAllowances from './SecondaryAllowances.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'test-allowance-uuid' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
const url = '/fdmhrm/attendance/pay/secondary-allowances';
const job = {
  assignment_id: 5,
  dept_id: 3,
  dept_name: '市场组',
  post_id: 7,
  post_name: '讲师兼岗',
  start_date: '2025-01-15',
  end_date: '2025-01-28',
};
const policy = {
  id: 9,
  first_month: '2025-01',
  last_month: '2025-01',
  mode: 'CAP' as const,
  base_cents: 500,
  cap_cents: 900,
  approval_ref: '人字8',
  basis: '确认每月兼岗封顶',
  status: 'PENDING',
  submitted_by: 7,
  reviewed_by: 8,
  review_note: null,
  prior_id: null,
  lines: [
    {
      ...job,
      monthly_cents: 1500,
      first_partial_cents: 1200,
      last_partial_cents: null,
    },
  ],
};
let dispose = () => {};
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const props = reactive({
    periodId: 2,
    employeeId: 1,
    month: '2025-01',
    name: '样本',
  });
  const el = document.createElement('div');
  const app = createApp({ render: () => h(SecondaryAllowances, props) });
  app.mount(el);
  dispose = () => app.unmount();
  await flush();
  return { props, el };
}
async function click(el: Element, label: string) {
  const btn = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(btn).toBeTruthy();
  btn!.click();
  await flush();
}
function field(el: Element, label: string, value: string) {
  const e = el.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] select`,
  )!;
  e.value = value;
  e.dispatchEvent(
    new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
  );
}
beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => dispose());
it('按真实兼岗填写月中总额和封顶，不代填零，两次提交沿用提报号', async () => {
  http.get.mockResolvedValue({ assignments: [job], policies: [] });
  http.post
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce(9);
  const { el } = await mount();
  await click(el, '提报兼岗津贴方案');
  field(el, '有效兼岗任职', '5');
  await click(el, '加入任职');
  expect(el.textContent).toContain('讲师兼岗');
  expect(el.textContent).not.toContain('结束部分月批准总额');
  field(el, '兼岗合计方式', 'CAP');
  await flush();
  field(el, '每月兼岗合计上限（元）', '9');
  field(el, '原其他津贴中每月非兼岗部分（元）', '5');
  field(el, '完整月批准金额（元）', '15.00');
  field(el, '企业批准档号', '人字8');
  field(el, '工资项组成、叠加封顶或更正依据', '复核来源');
  await click(el, '提交独立复核');
  expect(http.post).not.toHaveBeenCalled();
  field(el, '起始部分月批准总额（元）', '12');
  await click(el, '提交独立复核');
  await click(el, '提交独立复核');
  expect(http.post.mock.calls[0]).toEqual(http.post.mock.calls[1]);
  expect(http.post).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      baseCents: 500,
      capCents: 900,
      mode: 'CAP',
      lines: [
        {
          assignmentId: 5,
          monthlyCents: 1500,
          firstPartialCents: 1200,
          lastPartialCents: null,
        },
      ],
    }),
  );
});
it('版本复核保留账期及员工边界；切换员工后清除上一人的记录', async () => {
  http.get.mockResolvedValue({ assignments: [job], policies: [policy] });
  const { props, el } = await mount();
  await click(el, '复核本版');
  field(el, '独立复核依据', '已核验兼岗任职');
  await click(el, '核准此版');
  expect(http.post).toHaveBeenCalledWith(`${url}/9/review`, {
    periodId: 2,
    employeeId: 1,
    approve: true,
    note: '已核验兼岗任职',
  });
  http.get.mockResolvedValue({ assignments: [], policies: [] });
  props.employeeId = 11;
  await flush();
  expect(el.textContent).not.toContain('人字8');
  expect(el.textContent).toContain('没有可核实的兼岗');
});
it('冻结明细区分已核准总额、冲突及原工资来源', () => {
  const el = document.createElement('div');
  const app = createApp({
    render: () =>
      h(SecondaryAllowanceEvidence, {
        evidence: {
          ...policy,
          assignments: [
            {
              ...policy.lines[0]!,
              status: 'APPROVED_PARTIAL',
              monthCents: 1200,
            },
          ],
          status: 'PLAN_CONFLICT',
          sumCents: 1200,
          sourceCents: 700,
          afterCapCents: 900,
          expectedCents: 1400,
          employeePlanId: 77,
          employeePlanCents: 1500,
        },
      }),
  });
  app.mount(el);
  dispose = () => app.unmount();
  expect(el.textContent).toContain('原工资项 7.00 元');
  expect(el.textContent).toContain('核准其他津贴总额 14.00 元');
  expect(el.textContent).toContain('须更正方案或个人定薪');
  expect(el.textContent).toContain('任职 #5');
});
