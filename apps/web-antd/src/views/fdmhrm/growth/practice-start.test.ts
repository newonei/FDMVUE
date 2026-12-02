import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PracticeStart from './PracticeStart.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/utils', () => ({ buildUUID: () => crypto.randomUUID() }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const base = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...base,
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value ?? '',
              onChange: (e: Event) => {
                const v = (e.target as HTMLSelectElement).value;
                emit(
                  'update:value',
                  p.options?.find(
                    (o: { value: unknown }) => String(o.value) === v,
                  )?.value,
                );
              },
            },
            [
              h('option', { value: '' }, ''),
              ...(p.options ?? []).map(
                (o: { label: string; value: number | string }) =>
                  h('option', { value: o.value }, o.label),
              ),
            ],
          ),
    }),
  };
});
const options = {
  jobs: [{ id: 7, name: '主岗' }],
  standards: [],
  opportunities: [
    {
      id: 9,
      title: '导师实践',
      type: 'MENTOR',
      postId: 7,
      postName: '主岗',
      skill: '归因',
      remaining: 1,
      deadline: '2028-01-01',
      weeklyMinutes: 40,
      revision: 1,
    },
  ],
};
let unmount = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function click(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (x) => x.textContent?.trim() === label,
  )!;
  expect(b).toBeTruthy();
  b.click();
  await tick();
}
async function mount() {
  const el = document.createElement('div');
  const app = createApp(PracticeStart);
  app.mount(el);
  unmount = () => app.unmount();
  await click(el, '制定实践或观察计划');
  return el;
}
async function field(
  el: Element,
  label: string,
  value: string,
  selector = 'input',
) {
  const node = el.querySelector(`[data-field="${label}"] ${selector}`) as
    | HTMLInputElement
    | HTMLSelectElement;
  expect(node).toBeTruthy();
  node.value = value;
  node.dispatchEvent(new Event(selector === 'select' ? 'change' : 'input'));
  await tick();
}
async function consent(el: Element) {
  const c = el.querySelector('input[type=checkbox]') as HTMLInputElement;
  c.checked = true;
  c.dispatchEvent(new Event('change'));
  await tick();
}
async function fill(el: Element) {
  await field(el, '发展目标', '学会核对');
  await field(el, '计划完成的实践或观察任务', '演练并提交');
  await field(el, '验收标准及可核对的材料', '按样本重算');
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/options')) {
      return options;
    }
    if (url.endsWith('/reviewers')) {
      return [{ id: 21, name: '李老师' }];
    }
    return {
      weeks: [],
      unknownExisting: 0,
      candidateUndated: false,
      timeConflict: false,
      exceedsBudget: false,
      past: false,
    };
  });
});
afterEach(() => unmount());
it('观察计划只采用当期可选意向岗，带入的长兴趣需本人精简且报名仍需确认', async () => {
  const longText = '学习'.repeat(120);
  const entry = {
    ...options,
    standards: [
      { id: 12, postId: 8, postName: '班组长', skill: '复盘', targetLevel: 2 },
    ],
    developmentIntent: {
      hasTarget: true,
      targetPostId: 8,
      interest: longText,
      minutesPerWeek: 45,
    },
  };
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/options') ? entry : [],
  );
  const el = await mount();
  expect(el.textContent).toContain('每周可投入 45 分钟');
  await consent(el);
  await click(el, '使用这个岗位');
  expect(
    el.querySelector<HTMLSelectElement>('[data-field="目标岗位"] select')
      ?.value,
  ).toBe('8');
  expect(
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
  ).toBe(false);
  await click(el, '带入本次学习兴趣');
  expect(
    el.querySelector<HTMLInputElement>('[data-field="本人学习兴趣"] input')
      ?.value,
  ).toBe(longText);
  expect(el.textContent).toContain('请先精简');
  await consent(el);
  await field(el, '培养方式', 'OPPORTUNITY', 'select');
  expect(
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
  ).toBe(false);
  expect(el.textContent).toContain('暂无可选的导师与轮岗资源');
  expect(el.textContent).not.toContain('使用这个岗位');
  expect(api.post).not.toHaveBeenCalled();
});
it('无课程、无名额也可登记岗位观察，核验负责人并获得本人确认才可提交，重试沿用请求号', async () => {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/options')
      ? { ...options, opportunities: [] }
      : [{ id: 21, name: '李老师' }],
  );
  const el = await mount();
  await fill(el);
  await field(el, '选择复评负责人', '李老师');
  await click(el, '查询负责人');
  expect(api.get).toHaveBeenCalledWith(
    '/fdmhrm/growth/self/practice/reviewers',
    {
      params: { term: '李老师' },
    },
  );
  await field(el, '选择复评负责人', '21', 'select');
  await click(el, '确认保存');
  expect(api.post).not.toHaveBeenCalled();
  await consent(el);
  api.post.mockRejectedValueOnce(new Error('网络中断')).mockResolvedValue(17);
  await click(el, '确认保存');
  await click(el, '确认保存');
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post.mock.calls[0]?.[1]).toMatchObject({
    mode: 'OBSERVATION',
    targetPostId: 7,
    reviewerId: 21,
    criterion: '按样本重算',
    consent: true,
  });
  expect(api.post.mock.calls[0]?.[1]).not.toHaveProperty('courseIds');
});
it('本人通过导师入口复用周计划，选择真实机会并填写意向后关联报名', async () => {
  const el = await mount();
  await field(el, '培养方式', 'OPPORTUNITY', 'select');
  await field(el, '已发布的岗位机会', '9', 'select');
  await fill(el);
  await consent(el);
  await click(el, '确认保存');
  expect(api.post).not.toHaveBeenCalled();
  await field(el, '本人报名意向', '本人愿参加');
  await click(el, '确认保存');
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/growth/self/practice/start',
    expect.objectContaining({
      mode: 'OPPORTUNITY',
      targetPostId: 7,
      opportunityId: 9,
      intent: '本人愿参加',
    }),
  );
});
it('已超本人周投入的导师机会不会递交报名或创建计划', async () => {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/options')
      ? options
      : {
          weeks: [],
          weeklyBudget: 20,
          exceedsBudget: true,
          past: false,
          timeConflict: false,
        },
  );
  const el = await mount();
  await field(el, '培养方式', 'OPPORTUNITY', 'select');
  await field(el, '已发布的岗位机会', '9', 'select');
  await fill(el);
  await field(el, '本人报名意向', '本人愿参加');
  await consent(el);
  await click(el, '确认保存');
  expect(el.textContent).toContain('超过本人每周可投入时间');
  expect(api.post).not.toHaveBeenCalled();
});
