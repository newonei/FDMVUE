import type { PayReviewLine, PayTrialDetail } from '#/api/fdmhrm/attendance';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PayrollDetail from './PayrollDetail.vue';

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  actor: 90,
  permitted: true,
}));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      http.permitted &&
      codes.every((p) =>
        ['fdmhrm:attendance:payroll', 'fdmplatform:payroll:query'].includes(p),
      ),
  }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: http.actor } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  return {
    ...shared,
    Divider: shared.Card,
    Descriptions: shared.Card,
    DescriptionsItem: shared.FormItem,
  };
});
const base = '/fdmhrm/attendance/pay/trials';
const fp = 'a'.repeat(64);
const first: PayReviewLine = {
  item: 'grade',
  sourceCents: 200_000,
  trialCents: 200_500,
  differenceCents: 500,
  note: null,
  evidenceRef: null,
  reviewedBy: null,
  reviewedAt: null,
};
const second: PayReviewLine = {
  ...first,
  item: 'bonus',
  sourceCents: 120_000,
  trialCents: 119_500,
  differenceCents: -500,
};
function draft(id = 31): PayTrialDetail {
  return {
    id,
    status: 'DRAFT',
    kind: 'ADJUSTMENT',
    period: '2028-06',
    booking_period: '2028-07',
    trial_gross_cents: 500_000,
    trial_net_cents: 450_000,
    delta_cents: 0,
    payroll_row_id: 'row-A',
    payroll_version: 4,
    prior_trial_id: 24,
    prepared_by: 38,
    lines_json: JSON.stringify([
      {
        item: 'grade',
        sourceCents: 190_000,
        trialCents: 200_500,
        differenceCents: 10_500,
        method: 'IMPORTED',
      },
    ]),
    source_json: JSON.stringify({
      rule: '核准版本',
      coefficient: 1,
      result: { id: 81, grade: 'A' },
      attendance: [],
      costByDepartment: [],
    }),
    itemReview: {
      state: 'PENDING',
      mode: null,
      fingerprint: fp,
      items: [{ ...first }, { ...second }],
    },
  };
}
let data: PayTrialDetail;
let cleanup: (() => void) | undefined;
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(id = 31) {
  const root = document.createElement('div');
  const trial = ref(id);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(PayrollDetail, {
          id: trial.value,
          directory: { companies: [], departments: [], posts: [], scopes: [] },
        }),
    }),
  );
  app.mount(root);
  cleanup = () => app.unmount();
  await flush();
  return { root, trial };
}
const panel = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('section[aria-label="工资项差异复核"]')!;
function button(container: HTMLElement, label: string) {
  return [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
}
async function fill(container: HTMLElement, label: string, value: string) {
  const el = container.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  el.value = value;
  el.dispatchEvent(new Event('input'));
  await flush();
}
beforeEach(() => {
  data = draft();
  http.actor = 90;
  http.permitted = true;
  http.get.mockReset();
  http.post.mockReset();
  http.get.mockImplementation(async (path: string) => {
    if (path === `${base}/${data.id}`) return structuredClone(data);
    if (path.endsWith('/payslip')) return { status: 'PENDING' };
    if (path.endsWith('/handoff')) return {};
    throw new Error(path);
  });
});
afterEach(() => cleanup?.());
it('正负差额抵消仍逐项填写；核准仅提交本次依据，并回查服务端签名记录', async () => {
  const { root } = await mount();
  const review = panel(root);
  expect(review.textContent).toContain('上一笔已确认试算 #24');
  expect(review.textContent).toContain('正向和负向差异');
  const grade = review.querySelector<HTMLElement>(
    'article[aria-label="职级工资"]',
  )!;
  const bonus = review.querySelector<HTMLElement>(
    'article[aria-label="奖金"]',
  )!;
  expect(grade.textContent).toContain('基准 2,000.00 元');
  expect(grade.textContent).toContain('+5.00 元');
  expect(bonus.textContent).toContain('-5.00 元');
  await fill(review, '整单复核依据', '各项凭据已核对');
  await fill(grade, '本项差额处置说明', '按岗位核准资料更正');
  await fill(grade, '本项核对依据编号', '档-A');
  await fill(bonus, '本项差额处置说明', '差异已查明');
  expect(button(review, '复核确认')?.disabled).toBe(true);
  await fill(bonus, '本项核对依据编号', '档-B');
  http.post
    .mockRejectedValueOnce(new Error('本次暂未受理'))
    .mockImplementationOnce(async () => {
      data = {
        ...data,
        status: 'CONFIRMED',
        confirmed_by: 90,
        confirmed_at: '2028-07-07 11:15:21',
        disposition: '各项凭据已核对',
        itemReview: {
          state: 'SIGNED',
          mode: 'ITEMIZED',
          fingerprint: fp,
          items: [
            {
              ...first,
              note: '库内签署原文',
              evidenceRef: '档-A',
              reviewedBy: 90,
              reviewedAt: '2028-07-07T11:15:21',
            },
            {
              ...second,
              note: '归档复核结果',
              evidenceRef: '档-B',
              reviewedBy: 90,
              reviewedAt: '2028-07-07T11:15:21',
            },
          ],
        },
      };
      return true;
    });
  button(review, '复核确认')!.click();
  await flush();
  expect(root.textContent).toContain('本次暂未受理');
  expect(grade.querySelector<HTMLInputElement>('input')?.value).toBe(
    '按岗位核准资料更正',
  );
  button(review, '复核确认')!.click();
  await flush();
  expect(http.post).toHaveBeenLastCalledWith(`${base}/31/confirm`, {
    reason: '各项凭据已核对',
    fingerprint: fp,
    items: [
      { item: 'grade', note: '按岗位核准资料更正', evidenceRef: '档-A' },
      { item: 'bonus', note: '差异已查明', evidenceRef: '档-B' },
    ],
  });
  expect(panel(root).textContent).toContain('库内签署原文');
  expect(panel(root).textContent).toContain('复核人 #90');
  expect(panel(root).textContent).toContain('2028-07-07 11:15:21');
  expect(button(panel(root), '复核确认')).toBeUndefined();
});
it('历史已确认只回显原整单签署与来源，不能按冻结金额补写逐项凭据', async () => {
  data = {
    ...data,
    status: 'CONFIRMED',
    kind: 'BASE',
    prior_trial_id: null,
    disposition: '旧归档核算单',
    confirmed_by: 77,
    confirmed_at: '2028-06-30 15:22:00',
    itemReview: {
      state: 'HISTORICAL_SUMMARY',
      mode: null,
      fingerprint: fp,
      items: [],
    },
  };
  const { root } = await mount();
  const review = panel(root);
  expect(review.textContent).toContain('原工资行 row-A，工资表版本 4');
  expect(review.textContent).toContain('旧归档核算单');
  expect(review.textContent).toContain('整单复核人 #77');
  expect(review.textContent).toContain('未记录逐工资项处置');
  expect(review.querySelectorAll('article,input,button')).toHaveLength(0);
  expect(http.post).not.toHaveBeenCalled();
});
it('兼容单项结论保留其整单理由和真实复核人，不虚构依据编号', async () => {
  data.status = 'CONFIRMED';
  data.disposition = '旧版三方核验';
  data.itemReview = {
    state: 'SIGNED',
    mode: 'SINGLE_REASON',
    fingerprint: fp,
    items: [
      {
        ...first,
        note: '旧版三方核验',
        reviewedBy: 71,
        reviewedAt: '2028-07-01T10:11:12',
      },
    ],
  };
  const { root } = await mount();
  const review = panel(root);
  expect(review.textContent).toContain('未单独登记该项依据编号');
  expect(review.querySelector('article')?.textContent).toContain('复核人 #71');
  expect(review.querySelector('article')?.textContent).not.toContain(
    '核对依据',
  );
});
it('服务端确认没有非零工资项时使用冻结指纹和空项目清单', async () => {
  data.itemReview!.items = [];
  const { root } = await mount();
  const review = panel(root);
  expect(review.textContent).toContain('没有非零差异');
  expect(button(review, '复核确认')?.disabled).toBe(true);
  await fill(review, '整单复核依据', '核对过原表版本');
  button(review, '复核确认')!.click();
  await flush();
  expect(http.post).toHaveBeenCalledWith(`${base}/31/confirm`, {
    reason: '核对过原表版本',
    fingerprint: fp,
    items: [],
  });
});
it('制单本人或缺少逐项数据均不能提交；替换试算时丢弃旧读数', async () => {
  http.actor = 38;
  const { root, trial } = await mount();
  expect(panel(root).textContent).toContain('另一名');
  expect(button(panel(root), '复核确认')).toBeUndefined();
  let finish!: (row: PayTrialDetail) => void;
  http.get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  trial.value = 32;
  await flush();
  data = draft(33);
  delete data.itemReview;
  trial.value = 33;
  await flush();
  finish({ ...draft(32), disposition: '旧单限制资料' });
  await flush();
  expect(panel(root).textContent).not.toContain('旧单限制资料');
  expect(panel(root).textContent).toContain('本次试算 #33');
  expect(panel(root).textContent).toContain('未返回逐项复核凭据');
  expect(button(panel(root), '复核确认')).toBeUndefined();
});
it('由调整明细直接回看上一笔已确认试算，关掉历史窗保留本版尚未提交的处置', async () => {
  const { root } = await mount();
  const current = panel(root);
  await fill(current, '整单复核依据', '逐项核对进行中');
  const past: PayTrialDetail = {
    ...draft(24),
    kind: 'BASE',
    status: 'CONFIRMED',
    prior_trial_id: null,
    confirmed_by: 74,
    disposition: '上一版整单凭据',
    itemReview: {
      state: 'HISTORICAL_SUMMARY',
      fingerprint: 'b'.repeat(64),
      mode: null,
      items: [],
    },
  };
  http.get.mockImplementationOnce(async () => past);
  button(root, '查看上一笔已确认试算 #24')!.click();
  await flush();
  expect(http.get).toHaveBeenCalledWith(`${base}/24`);
  const dialogs = root.querySelectorAll<HTMLElement>('[role="dialog"]');
  expect(dialogs).toHaveLength(2);
  expect(dialogs[1]!.textContent).toContain('上一版整单凭据');
  expect(dialogs[1]!.textContent).not.toContain('提交至薪酬管理');
  button(dialogs[1]!, '取消')!.click();
  await flush();
  expect(root.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  expect(
    current.querySelector<HTMLInputElement>(
      '[data-field="整单复核依据"] input',
    )!.value,
  ).toBe('逐项核对进行中');
  expect(http.post).not.toHaveBeenCalled();
});
it('无核薪和原工资查询双权限时不读取试算或逐项回执', async () => {
  http.permitted = false;
  const { root } = await mount();
  expect(panel(root)).toBeNull();
  expect(http.get).not.toHaveBeenCalled();
  expect(http.post).not.toHaveBeenCalled();
});
