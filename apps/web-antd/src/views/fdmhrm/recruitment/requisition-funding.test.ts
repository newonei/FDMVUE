import type { RequisitionFunding } from '#/api/fdmhrm/requisition-funding';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Funding from './RequisitionFunding.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const common = testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...common,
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
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            p.options.map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          ),
    }),
  };
});
function fixture(): RequisitionFunding {
  return {
    status: 'DRAFT',
    targetDate: '2026-12-05',
    headcount: 2,
    planId: 33,
    positions: 8,
    occupied: 6,
    reserved: 1,
    available: 1,
    revision: 0,
    recordedPlanId: null,
    budgetMode: null,
    amount: null,
    currency: null,
    budgetRef: null,
    overPlanRef: null,
    approvedBy: null,
    needsRecording: true,
  };
}
let dispose = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue(fixture());
  api.post.mockResolvedValue(true);
});
afterEach(() => dispose());
async function mount() {
  const el = document.createElement('div');
  const id = ref(9);
  const saved = vi.fn();
  const app = createApp(
    defineComponent({
      setup: () => () => h(Funding, { id: id.value, onSaved: saved }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return {
    id,
    el,
    saved,
    fill: async (label: string, value: string) => {
      const ctl = el.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-field="${label}"] input,[data-field="${label}"] select`,
      )!;
      ctl.value = value;
      ctl.dispatchEvent(
        new Event(ctl.tagName === 'SELECT' ? 'change' : 'input'),
      );
      await tick();
    },
    click: async (label: string) => {
      [...el.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === label)!
        .click();
      await tick();
    },
  };
}
it('目标日在岗与在途名额分列，超编必须有依据，金额按原小数提交', async () => {
  const m = await mount();
  expect(m.el.textContent).toContain('其他用人申请占用 1 人');
  await m.fill('预算处理', 'AMOUNT');
  await m.fill('本申请批准的总预算', '32000.01');
  await m.fill('币种代码', 'cny');
  await m.fill('预算或预算豁免批准档号', 'BG-1');
  await m.click('保存用人依据');
  expect(api.post).not.toHaveBeenCalled();
  await m.fill('编外或超编批准档号', 'EX-2');
  await m.click('保存用人依据');
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/requisitions/9/funding',
    {
      expectedRevision: 0,
      planId: 33,
      budgetMode: 'AMOUNT',
      amount: '32000.01',
      currency: 'CNY',
      budgetRef: 'BG-1',
      overPlanRef: 'EX-2',
    },
  );
  expect(m.saved).toHaveBeenCalledOnce();
});
it('明确预算豁免时清除金额和币种，已发布的历史职位只读', async () => {
  api.get.mockResolvedValue({
    ...fixture(),
    budgetMode: 'AMOUNT',
    amount: '99.00',
    currency: 'CNY',
    overPlanRef: 'EX-1',
    budgetRef: 'B1',
    revision: 2,
  });
  const m = await mount();
  await m.fill('预算处理', 'EXEMPT');
  await m.fill('预算或预算豁免批准档号', 'WAIVER');
  await m.click('保存用人依据');
  expect(api.post).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      budgetMode: 'EXEMPT',
      amount: undefined,
      currency: undefined,
      expectedRevision: 2,
    }),
  );
  api.get.mockResolvedValue({ ...fixture(), status: 'OPEN' });
  m.id.value = 11;
  await tick();
  expect(m.el.textContent).toContain('历史资料待核');
  expect(m.el.textContent).not.toContain('保存用人依据');
});
it('切到其他申请时不会用旧编制版本覆盖当前申请', async () => {
  let finish!: (v: RequisitionFunding) => void;
  api.get.mockReturnValueOnce(new Promise((done) => (finish = done)));
  const m = await mount();
  m.id.value = 10;
  await tick();
  finish({ ...fixture(), positions: 7777 });
  await tick();
  expect(m.el.textContent).not.toContain('7777');
  expect(m.el.textContent).toContain('目标日编制 8');
});
it('可回看核准时的编制占用及精确到分的批准预算', async () => {
  const m = await mount();
  api.get.mockResolvedValueOnce([
    {
      revision: 2,
      recordedPlanId: 1,
      targetDate: '2026-10-10',
      headcount: 1,
      budgetMode: 'AMOUNT',
      amount: '1234567890123456.78',
      currency: 'CNY',
      budgetRef: 'B-2',
      approvedBy: 56,
      approvedPositions: 8,
      approvedOccupied: 4,
      approvedReserved: 3,
    },
  ]);
  await m.click('查看用人依据版本');
  expect(api.get).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/requisitions/9/funding/history',
  );
  expect(m.el.textContent).toContain('1234567890123456.78 CNY');
  expect(m.el.textContent).toContain('其他需求预留 3');
});
