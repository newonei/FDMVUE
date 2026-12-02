import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ContributionEvidence from './ContributionEvidence.vue';
import PayContributions from './PayContributions.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 8 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const c = testComponents();
  const numeric = defineComponent({
    props: ['value'],
    emits: ['update:value'],
    setup(p, { emit }) {
      return () =>
        h(
          'input',
          {
            value: p.value ?? '',
            onInput: (e: Event) =>
              emit(
                'update:value',
                (e.target as HTMLInputElement).valueAsNumber,
              ),
          },
          [],
        );
    },
  });
  return { ...c, InputNumber: numeric, Pagination: c.Empty };
});
const rate = {
  code: 'F',
  label: '测试公积金',
  employerPercent: 7,
  personalPercent: 3,
  minCents: 10_000,
  maxCents: 20_000,
};
const rule = {
  id: 11,
  family: 'FUND',
  region: '区域样例',
  start_month: '2025-03',
  rates: [rate],
  approval_ref: '区规-1',
  status: 'APPROVED',
  submitted_by: 7,
};
const base = '/fdmhrm/attendance/pay/contributions';
let unmount: (() => void) | undefined;
async function tick() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function button(el: HTMLElement, text: string) {
  return [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
}
async function mount(canManage = false) {
  http.get.mockImplementation(async (url: string) => {
    if (url === `${base}/rules`)
      return {
        canMaintainRules: canManage,
        page: {
          list: [rule, { ...rule, id: 12, status: 'PENDING', submitted_by: 8 }],
          total: 2,
        },
      };
    if (url === `${base}/employees`)
      return [{ id: 21, name: '测试员工', employee_no: 'E-21' }];
    if (url === `${base}/filings`) return { list: [], total: 0 };
    if (url === `${base}/plan-options`) return [];
    throw new Error(url);
  });
  const dept = ref(3);
  const el = document.createElement('main');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(PayContributions, {
          companyId: 2,
          deptId: dept.value,
          scopeLabel: '试点公司 / 部门',
          initialMonth: '2025-03',
        }),
    }),
  );
  app.mount(el);
  unmount = () => app.unmount();
  await tick();
  return { el, dept };
}
beforeEach(() => vi.clearAllMocks());
afterEach(() => unmount?.());
it('全公司授权才能提报地区规则，禁止复核自己的版本', async () => {
  const { el } = await mount(true);
  expect(button(el, '提报规则版本')).toBeDefined();
  expect(button(el, '复核规则')).toBeUndefined();
  button(el, '提报规则版本')!.click();
  await tick();
  button(el, '提交规则待复核')!.click();
  await tick();
  expect(el.textContent).toContain('请填写地区');
  expect(http.post).not.toHaveBeenCalled();
});
it('员工申报只使用当月可见员工和已选险种，缺失基数无法提交，切换组织后资料清空', async () => {
  const { el, dept } = await mount();
  expect(button(el, '提报规则版本')).toBeUndefined();
  const select = el.querySelector('select')!;
  select.value = '21';
  select.dispatchEvent(new Event('change'));
  await tick();
  expect(http.get).toHaveBeenCalledWith(`${base}/filings`, {
    params: {
      companyId: 2,
      deptId: 3,
      employeeId: 21,
      month: '2025-03',
      pageNo: 1,
      pageSize: 10,
    },
  });
  button(el, '按此规则申报员工基数')!.click();
  await tick();
  const approval = el.querySelector<HTMLInputElement>(
    '[data-field="本月申报档号或依据"] input',
  )!;
  approval.value = '实缴申报清单';
  approval.dispatchEvent(new Event('input'));
  await tick();
  button(el, '提交申报待复核')!.click();
  await tick();
  expect(el.textContent).toContain('不能把缺项当零');
  const input = el.querySelector<HTMLInputElement>(
    '[data-field="测试公积金实际申报基数（元）"] input',
  )!;
  input.type = 'number';
  input.value = '150.24';
  input.dispatchEvent(new Event('input'));
  await tick();
  button(el, '提交申报待复核')!.click();
  await tick();
  expect(http.post).toHaveBeenCalledWith(
    `${base}/filings`,
    expect.objectContaining({
      companyId: 2,
      deptId: 3,
      employeeId: 21,
      ruleId: 11,
      month: '2025-03',
      bases: { F: 15_024 },
      approvalRef: '实缴申报清单',
    }),
  );
  dept.value = 9;
  await tick();
  expect(el.textContent).not.toContain('实缴申报清单');
  expect(button(el, '按此规则申报员工基数')).toBeUndefined();
});
it('冻结的旧工资缺少缴费来源时标明未复算，两个工资项目分别显示', () => {
  const el = document.createElement('main');
  const app = createApp(ContributionEvidence, {
    sources: [
      {
        family: 'FUND',
        filingId: 20,
        ruleId: 11,
        region: '样例地区',
        ruleRef: '版A',
        filingRef: '申报B',
        status: 'RULE_CHANGED',
        rates: [],
        items: [],
      },
    ],
  });
  app.mount(el);
  unmount = () => app.unmount();
  expect(el.textContent).toContain('此版未记录已批准的当月缴费申报');
  expect(el.textContent).toContain('申报引用的规则已到期或已换版');
  expect(el.textContent).toContain('规则 #11');
});
