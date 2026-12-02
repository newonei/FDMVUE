import { createApp, defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Recruitment from './index.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), manage: true }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/admin-api' }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every(
        (p) =>
          p === 'fdmhrm:recruitment:query' ||
          (p === 'fdmhrm:recruitment:manage' && http.manage),
      ),
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { testComponents } = await import('../employee/test-components');
  return {
    Page: testComponents().Card,
  };
});
vi.mock('ant-design-vue', async () => {
  const real =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  const { testComponents } = await import('../employee/test-components');
  const controls = testComponents();
  const select = defineComponent({
    props: ['value', 'options'],
    emits: ['update:value', 'change'],
    setup(p, { emit }) {
      return () =>
        h(
          'select',
          {
            value: p.value || '',
            onChange: (e: Event) => {
              const value = (e.target as HTMLSelectElement).value;
              emit('update:value', value);
              emit('change', value);
            },
          },
          [
            h('option', { value: '' }, '请选择'),
            ...(p.options || []).map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          ],
        );
    },
  });
  const modal = defineComponent({
    props: ['open', 'title'],
    emits: ['ok', 'cancel', 'update:open'],
    setup(p, { emit, slots }) {
      return () =>
        p.open
          ? h('section', { role: 'dialog' }, [
              h('h2', p.title),
              slots.default?.(),
              h('button', { onClick: () => emit('ok') }, '确认保存'),
              h(
                'button',
                {
                  onClick: () => {
                    emit('update:open', false);
                    emit('cancel');
                  },
                },
                '关闭',
              ),
            ])
          : null;
    },
  });
  return {
    ...real,
    ...controls,
    Modal: modal,
    Select: select,
    Tabs: real.Tabs,
    TabPane: real.TabPane,
    Descriptions: controls.Card,
    DescriptionsItem: controls.FormItem,
  };
});
const base = '/fdmhrm/recruitment';
const offers = [
  {
    id: 42,
    version: 2,
    status: 'DRAFT',
    terms: '第二版岗位录用条件',
    pay_range_status: 'AGREED',
    pay_currency: 'CNY',
    pay_period: 'MONTH',
    pay_minimum: '12345.00',
    pay_maximum: '13579.00',
  },
  {
    id: 41,
    version: 1,
    status: 'EXPIRED',
    terms: '第一版历史条件',
    pay_range_status: null,
    pay_currency: null,
    pay_period: null,
    pay_minimum: null,
    pay_maximum: null,
  },
  {
    id: 43,
    version: 3,
    status: 'DRAFT',
    terms: '第三版岗位录用条件',
    pay_range_status: 'UNSPECIFIED',
    pay_currency: null,
    pay_period: null,
    pay_minimum: null,
    pay_maximum: null,
  },
];
let cleanup: (() => void) | undefined;
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const app = createApp(Recruitment);
  const root = document.createElement('div');
  app.use(createRouter({ history: createMemoryHistory(), routes: [] }));
  app.mount(root);
  cleanup = () => app.unmount();
  await flush();
  return root;
}
async function click(root: ParentNode, label: string) {
  const el = [
    ...root.querySelectorAll<HTMLElement>('button,[role="tab"]'),
  ].find((b) => b.textContent?.trim() === label);
  expect(el).toBeTruthy();
  el!.click();
  await flush();
}
async function input(root: HTMLElement, label: string, value: string) {
  const field = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] select,[data-field="${label}"] input`,
  )!;
  field.value = value;
  field.dispatchEvent(
    new Event(field.tagName === 'SELECT' ? 'change' : 'input'),
  );
  await flush();
}
const submit = () =>
  http.post.mock.calls.filter(([path]) => path === `${base}/offers`);
beforeEach(() => {
  http.manage = true;
  http.get.mockReset();
  http.post.mockReset();
  http.post.mockResolvedValue(92);
  http.get.mockImplementation(
    async (path: string, config?: { params: { section: string } }) => {
      if (path === '/fdmhrm/directory/options')
        return { companies: [], departments: [], posts: [], scopes: [] };
      if (path === `${base}/page`) {
        const section = config?.params.section;
        const sections = {
          APPLICATIONS: [
            { id: 31, status: 'QUALIFIED', terms: '面试资料', name: '样例' },
          ],
          OFFERS: offers,
        };
        const rows =
          section === 'APPLICATIONS' || section === 'OFFERS'
            ? sections[section]
            : [];
        return {
          list: rows.map((r) => ({ ...r, company_id: 4, dept_id: 7 })),
          total: rows.length,
        };
      }
      throw new Error(path);
    },
  );
});
afterEach(() => cleanup?.());
async function issue() {
  const root = await mount();
  await click(root, '应聘流程');
  await click(root, '起草 Offer');
  await input(root, '有效期至', '2030-02-10');
  await input(root, '预计报到日', '2030-03-01');
  await input(root, '录用条件', '本版业务条件');
  return root;
}
it('新 Offer 明确无约定时提交选择标记，并清除先前输入的金额', async () => {
  const root = await issue();
  await click(root, '确认保存');
  expect(submit()).toHaveLength(0);
  expect(root.textContent).toContain('请选择登记定薪区间');
  await input(root, '本版定薪约定', 'AGREED');
  await input(root, '定薪币种', 'USD');
  await input(root, '金额下限（原币）', '12500');
  await input(root, '本版定薪约定', 'UNSPECIFIED');
  await click(root, '确认保存');
  expect(submit()).toEqual([
    [
      `${base}/offers`,
      {
        applicationId: 31,
        expectedStartDate: '2030-03-01',
        validUntil: '2030-02-10',
        terms: '本版业务条件',
        payRangeUnspecified: true,
      },
    ],
  ]);
});
it('比较14位整数及4位小数的原币区间，固定金额以原精度字符串进入发起请求', async () => {
  const root = await issue();
  await input(root, '本版定薪约定', 'AGREED');
  await input(root, '定薪币种', 'clf');
  await input(root, '计薪周期', 'MONTH');
  await input(root, '金额下限（原币）', '99999999999999.9998');
  await click(root, '确认保存');
  expect(submit()).toHaveLength(0);
  await input(root, '金额上限（原币）', '99999999999999.9997');
  await click(root, '确认保存');
  expect(submit()).toHaveLength(0);
  expect(root.textContent).toContain('定薪下限不能超过上限');
  await input(root, '金额上限（原币）', '99999999999999.9998');
  await click(root, '确认保存');
  expect(submit()[0]?.[1]).toEqual({
    applicationId: 31,
    expectedStartDate: '2030-03-01',
    validUntil: '2030-02-10',
    terms: '本版业务条件',
    payRange: {
      currency: 'CLF',
      period: 'MONTH',
      minimum: '99999999999999.9998',
      maximum: '99999999999999.9998',
    },
  });
});
it.each([false, true])(
  '详情按权限查看逐版定薪和历史未登记，manage=%s',
  async (manage) => {
    http.manage = manage;
    const root = await mount();
    await click(root, '录用与 Offer');
    for (const [index, row] of offers.entries()) {
      const item = [...root.querySelectorAll('table tbody tr,table > tr')][
        index
      ]!;
      await click(item, '详情');
      const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog.textContent).toContain(row.terms);
      const sibling = dialog.querySelector(
        '[data-field="录用条件"]',
      )?.nextElementSibling;
      const payField =
        sibling instanceof HTMLElement ? sibling.dataset.field : undefined;
      const payText = [
        'CNY 12345.00 至 13579.00 / 月',
        '历史版本未登记定薪区间',
        '本版明确未约定定薪区间',
      ][index]!;
      const visibleText = dialog.textContent ?? '';
      expect(payField === '本版定薪区间').toBe(manage);
      expect(visibleText.includes(payText)).toBe(manage);
      const restrictedText = manage ? '' : visibleText;
      expect(restrictedText).not.toMatch(
        /定薪|12345|pay_currency|pay_range_status|UNSPECIFIED|AGREED/,
      );
      await click(dialog, '关闭');
      expect(root.querySelector('[role="dialog"]')).toBeNull();
    }
  },
);
it.each([
  {
    index: 0,
    id: 42,
    version: 2,
    terms: '第二版岗位录用条件',
    pay: 'CNY 12345.00 至 13579.00 / 月',
  },
  {
    index: 2,
    id: 43,
    version: 3,
    terms: '第三版岗位录用条件',
    pay: '本版明确未约定定薪区间',
  },
])(
  '核准弹窗展示第 $version 版的选择，核准使用该版本原动作接口',
  async ({ index, id, version, terms, pay }) => {
    const root = await mount();
    await click(root, '录用与 Offer');
    const selected = [...root.querySelectorAll('table tbody tr,table > tr')][
      index
    ]!;
    await click(selected, '核准');
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain(`核准发出 Offer 第 ${version} 版`);
    expect(
      dialog.querySelector('[data-field="录用条件"]')?.textContent,
    ).toContain(terms);
    expect(
      dialog.querySelector('[data-field="本版定薪区间"]')?.textContent,
    ).toContain(pay);
    expect(dialog.textContent).not.toContain('第一版历史条件');
    await click(dialog, '确认保存');
    expect(http.post).toHaveBeenLastCalledWith(`${base}/offers/${id}/action`, {
      action: 'APPROVE',
      reason: '',
    });
  },
);
