import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import TimeOffQuotaDetail from './TimeOffQuotaDetail.vue';
import TimeOffQuotaPolicy from './TimeOffQuotaPolicy.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'quota-case-uuid' }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const parts = testComponents();
  return {
    ...parts,
    InputNumber: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h('input', {
            type: 'number',
            value: p.value,
            onInput: (e: Event) => {
              const v = (e.target as HTMLInputElement).value;
              emit('update:value', v === '' ? undefined : Number(v));
            },
          });
      },
    }),
    Select: defineComponent({
      props: ['options', 'value'],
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
            (p.options ?? []).map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          );
      },
    }),
  };
});
const base = '/fdmhrm/attendance/time-off/quota';
let dispose = () => {};
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mountPolicy() {
  const el = document.createElement('div');
  const props = reactive({ periodId: 7 });
  const app = createApp({ render: () => h(TimeOffQuotaPolicy, props) });
  app.mount(el);
  dispose = () => app.unmount();
  await flush();
  return { el, props };
}
async function mountDetail(manager: boolean) {
  const el = document.createElement('div');
  const props = reactive({
    companyId: 2,
    periodId: manager ? 7 : undefined,
    employeeId: manager ? 1 : undefined,
  });
  const app = createApp({ render: () => h(TimeOffQuotaDetail, props) });
  app.mount(el);
  dispose = () => app.unmount();
  await flush();
  return { el, props };
}
async function click(el: Element, text: string) {
  const button = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(button).toBeTruthy();
  button!.click();
  await flush();
}
function field(el: Element, label: string, value: string) {
  const input = el.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] select`,
  )!;
  input.value = value;
  input.dispatchEvent(
    new Event(input.tagName === 'SELECT' ? 'change' : 'input', {
      bubbles: true,
    }),
  );
}
beforeEach(() => vi.resetAllMocks());
afterEach(() => dispose());
it('制度未启用的部门可读，无公司范围不显示提报入口', async () => {
  http.get.mockResolvedValue({ canSet: false, versions: [] });
  const { el } = await mountPolicy();
  expect(http.get).not.toHaveBeenCalled();
  await click(el, '额度有效期与跨年结转');
  expect(http.get).toHaveBeenCalledWith(`${base}/policies`, {
    params: { periodId: 7 },
  });
  expect(el.textContent).toContain('继续沿用原台账');
  expect(el.textContent).not.toContain('提报额度制度');
  expect(http.post).not.toHaveBeenCalled();
});
it('提报先明确各项和可为零的年度上限，网络重试沿用同一办理号', async () => {
  http.get.mockResolvedValue({ canSet: true, versions: [] });
  http.post
    .mockRejectedValueOnce(new Error('稍后重试'))
    .mockResolvedValueOnce(9);
  const { el } = await mountPolicy();
  await click(el, '额度有效期与跨年结转');
  await click(el, '提报额度制度');
  field(el, '制度生效日', '2027-01-01');
  field(el, '新增换休额度', 'ENABLE');
  await flush();
  field(el, '有效期单位', 'MONTHS');
  field(el, '有效期数量', '3');
  field(el, '核销顺序', 'FIRST_EXPIRY');
  field(el, '年度结转月', '2');
  field(el, '年度结转日', '29');
  field(el, '结转后可用天数', '30');
  field(el, '批准制度或审批档号', '年度核准');
  await click(el, '提交第二人复核');
  expect(http.post).not.toHaveBeenCalled();
  expect(el.textContent).toContain('上限为零也须明确填写');
  expect(el.textContent).toContain('2 月 28 日');
  field(el, '每人年度结转上限（分钟）', '0');
  await click(el, '提交第二人复核');
  await click(el, '提交第二人复核');
  expect(http.post.mock.calls[0]).toEqual(http.post.mock.calls[1]);
  expect(http.post).toHaveBeenCalledWith(
    `${base}/policy`,
    expect.objectContaining({
      periodId: 7,
      enabled: true,
      useOrder: 'FIRST_EXPIRY',
      carryCapMinutes: 0,
      requestKey: 'quota-case-uuid',
    }),
  );
});
it('只有服务授权的第二人可复核，退回必须给出依据', async () => {
  http.get.mockResolvedValue({
    canSet: true,
    versions: [
      {
        id: 45,
        effectiveDay: '2027-01-01',
        enabled: false,
        approvalRef: '制度',
        status: 'PENDING',
        canReview: true,
      },
    ],
  });
  const { el } = await mountPolicy();
  await click(el, '额度有效期与跨年结转');
  await click(el, '退回版本');
  expect(http.post).not.toHaveBeenCalled();
  const inp = el.querySelector<HTMLInputElement>(
    'input[placeholder="复核依据"]',
  )!;
  inp.value = '调整日期';
  inp.dispatchEvent(new Event('input'));
  await click(el, '退回版本');
  expect(http.post).toHaveBeenCalledWith(`${base}/policy/45/review`, {
    periodId: 7,
    approve: false,
    note: '调整日期',
  });
});
const detail = {
  asOf: '2027-01-01',
  availableMinutes: 15,
  managed: true,
  lots: [
    {
      sourceId: 55,
      quotaPolicyId: 5,
      earnedOn: '2026-12-01',
      validThrough: '2027-02-01',
      earnedMinutes: 30,
      remainingMinutes: 15,
    },
  ],
  events: [
    {
      sourceId: 55,
      targetId: 0,
      policyId: 5,
      kind: 'CARRY',
      effectiveDay: '2027-01-01',
      minutes: 15,
    },
  ],
  audit: [],
};
it('本人按公司看批次和指定日预演，不能登记，切换时丢弃在途旧范围', async () => {
  http.get.mockResolvedValueOnce(detail);
  const { el, props } = await mountDetail(false);
  await click(el, '批次与到期明细');
  expect(el.textContent).toContain('来源流水 #55');
  expect(el.textContent).not.toContain('登记截至今日');
  const date = el.querySelector('input')!;
  date.value = '2027-03-15';
  date.dispatchEvent(new Event('input'));
  await flush();
  let finish: (d: typeof detail) => void = () => {};
  http.get.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  date.dispatchEvent(new Event('change'));
  await flush();
  expect(http.get).toHaveBeenLastCalledWith(`${base}/mine`, {
    params: { companyId: 2, asOf: '2027-03-15' },
  });
  props.companyId = 3;
  await flush();
  finish(detail);
  await flush();
  expect(el.textContent).not.toContain('来源流水 #55');
  expect(http.post).not.toHaveBeenCalled();
});
it('授权经办从当前员工进入，读取不入账，主动登记只按今天', async () => {
  http.get.mockResolvedValue(detail);
  const { el } = await mountDetail(true);
  await click(el, '批次与到期明细');
  expect(http.get).toHaveBeenLastCalledWith(`${base}/details`, {
    params: { periodId: 7, employeeId: 1, asOf: undefined },
  });
  expect(http.post).not.toHaveBeenCalled();
  await click(el, '登记截至今日的到期与结转');
  expect(http.post).toHaveBeenCalledWith(`${base}/execute`, {
    periodId: 7,
    employeeId: 1,
  });
});
