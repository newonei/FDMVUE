import { createApp, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Analytics from './index.vue';
const mock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), manage: true }));
vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: () => false, push: vi.fn() }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 12 } }),
}));
vi.mock('#/api/request', () => ({ requestClient: mock }));
const retentionAccess = ref(true);
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes[0] === 'fdmhrm:analytics:retention'
        ? retentionAccess.value
        : codes[0]?.endsWith(':query') || mock.manage,
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Page: defineComponent(
      (_, { slots }) =>
        () =>
          h('main', slots.default?.()),
    ),
  };
});
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
vi.mock('./TeamTrend.vue', () => ({ default: { render: () => null } }));
let closed = false;
let suppressed = false;
const scope = {
  companies: [{ id: 1, name: '甲公司' }],
  departments: [{ id: 3, name: '销售部' }],
  posts: [],
  scopes: [{ companyId: 1, deptId: 3 }],
};
const definitions = [
  {
    key: 'headcount',
    label: '月末主岗人数',
    unit: '人',
    definition: '月末主岗去重。',
    source: '有效任职',
  },
];
let cleanup = () => {};
beforeEach(() => {
  mock.get.mockReset();
  mock.post.mockReset();
  mock.manage = true;
  retentionAccess.value = true;
  suppressed = false;
  closed = false;
  mock.get.mockImplementation(
    async (url: string, args: { params: { period: string } }) => {
      if (url.endsWith('/options')) return scope;
      if (url.endsWith('/dashboard'))
        return {
          metrics: definitions,
          months: [
            {
              period: args.params.period,
              values: {
                headcount: {
                  value: suppressed ? null : 20,
                  status: suppressed ? 'SMALL_SAMPLE' : 'OK',
                },
              },
            },
          ],
          minimumGroup: 10,
          queriedAt: '2026-12-01T12:30:00',
        };
      if (url.endsWith('/actions'))
        return {
          list: [
            {
              id: 44,
              companyId: 1,
              deptId: 3,
              period: '2025-02',
              topic: 'STAFFING',
              action: '复核排班',
              ownerUserId: 8,
              followupDate: '2027-01-06',
              status: closed ? 'CLOSED' : 'OPEN',
              revision: closed ? 2 : 1,
            },
          ],
          total: 1,
        };
      if (url.endsWith('/reviews'))
        return closed
          ? [
              {
                revision: 2,
                actorId: 8,
                result: '已核对排班',
                createdAt: '2027-01-05',
              },
            ]
          : [];
      if (url.endsWith('/insight'))
        return {
          status: 'SUCCEEDED',
          observations: ['对照月末在岗趋势'],
          actions: ['复核编制'],
          evidence: [{ ref: 'M1', key: 'headcount', value: 20 }],
        };
      throw new Error(url);
    },
  );
  mock.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/follow-up')) closed = true;
    return url.endsWith('/insight') ? 55 : true;
  });
});
afterEach(() => cleanup());
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const el = document.createElement('div');
  const app = createApp(Analytics);
  app.mount(el);
  cleanup = () => app.unmount();
  await tick();
  return el;
}
function find(el: Element, name: string) {
  return [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === name,
  );
}
async function click(el: Element, name: string) {
  const b = find(el, name);
  expect(b).toBeDefined();
  b!.click();
  await tick();
}
it('按直属部门读取并抑制小样本数字、AI 调用和操作入口', async () => {
  suppressed = true;
  const el = await mount();
  await click(el, '查看六个月趋势');
  expect(mock.get).toHaveBeenCalledWith('/fdmhrm/analytics/dashboard', {
    params: { companyId: 1, deptId: 3, period: expect.any(String) },
  });
  expect(el.querySelector('.metrics-table')?.textContent).toContain('样本不足');
  expect(find(el, '登记改善行动')?.disabled).toBe(true);
  expect(
    [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.trim().startsWith('分析 '),
    )?.disabled,
  ).toBe(true);
  expect(el.textContent).not.toContain('试算应发');
});
it('仅显示引用已返回指标的模型解读，修改期间会清除旧证据', async () => {
  const el = await mount();
  await click(el, '查看六个月趋势');
  const analyze = [...el.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().startsWith('分析 '),
  )!;
  analyze.click();
  await tick();
  expect(el.textContent).toContain('M1 月末主岗人数 20');
  const date = el.querySelector<HTMLInputElement>('label input')!;
  date.value = '2025-02';
  date.dispatchEvent(new Event('input'));
  await tick();
  expect(el.textContent).not.toContain('对照月末在岗趋势');
  expect(el.querySelector('.metrics-table')).toBeNull();
});
it('登记复访结论后重新查询，保留行动版本并关闭', async () => {
  const el = await mount();
  await click(el, '查看六个月趋势');
  await click(el, '复访记录');
  const result = el.querySelector<HTMLInputElement>(
    '[data-field="本次复访结果"] input',
  )!;
  result.value = '已核对排班';
  result.dispatchEvent(new Event('input'));
  const box = el.querySelector<HTMLInputElement>(
    'article input[type=checkbox]',
  )!;
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  await click(el, '记录复访');
  expect(mock.post).toHaveBeenCalledWith('/fdmhrm/analytics/follow-up', {
    id: 44,
    revision: 1,
    result: '已核对排班',
    close: true,
    nextDate: undefined,
  });
  expect(el.textContent).toContain('已关闭');
  expect(el.textContent).toContain('已核对排班');
});
it('只读用户不能发起模型调用、创建行动或提交复访', async () => {
  mock.manage = false;
  const el = await mount();
  await click(el, '查看六个月趋势');
  await click(el, '复访记录');
  expect(el.textContent).not.toContain('登记改善行动');
  expect(el.textContent).not.toContain('记录复访');
  expect(mock.post).not.toHaveBeenCalled();
});
it('授权范围发生变化时立即清除已加载的部门趋势与模型解读', async () => {
  const el = await mount();
  await click(el, '查看六个月趋势');
  expect(el.querySelector('.metrics-table')).not.toBeNull();
  retentionAccess.value = false;
  await tick();
  expect(el.querySelector('.metrics-table')).toBeNull();
});
