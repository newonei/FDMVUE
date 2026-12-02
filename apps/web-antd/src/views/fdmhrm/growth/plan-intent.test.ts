import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Plans from './Plans.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('./PreferenceCourses.vue', () => ({
  default: defineComponent({
    emits: ['choose'],
    setup:
      (_, { emit }) =>
      () =>
        h(
          'div',
          courses.map((course) =>
            h(
              'button',
              { onClick: () => emit('choose', course.id) },
              `选入${course.title}`,
            ),
          ),
        ),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return {
    ...loaded.testComponents(),
    Modal: defineComponent({
      props: ['open', 'title'],
      emits: ['ok', 'cancel'],
      setup:
        (p, { slots, emit }) =>
        () =>
          p.open
            ? h('section', { 'aria-label': p.title }, [
                slots.default?.(),
                h('button', { onClick: () => emit('ok') }, '确认计划'),
                h('button', { onClick: () => emit('cancel') }, '关闭计划'),
              ])
            : null,
    }),
  };
});
let clean = () => {};
const longInterest = '业务复盘'.repeat(60);
let intent: {
  hasTarget: boolean;
  interest: null | string;
  minutesPerWeek: null | number;
  targetPostId: null | number;
};
const courses = [1, 2].map((id) => ({
  id,
  postId: id,
  postName: `岗位${id}`,
  title: `课程${id}`,
  skill: '运营分析',
  targetLevel: 2,
  minutes: 30,
}));
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function click(el: Element, text: string) {
  const b = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(b).toBeTruthy();
  b!.click();
  await tick();
}
function interest(el: Element) {
  return el.querySelector<HTMLInputElement>(
    '[data-field="本人学习兴趣"] input',
  )!;
}
async function changeInterest(el: Element, value: string) {
  const field = interest(el);
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await tick();
}
async function open() {
  const root = document.createElement('div');
  const app = createApp(Plans, { self: true });
  app.mount(root);
  clean = () => app.unmount();
  await tick();
  await click(root, '制定成长计划');
  return root;
}
beforeEach(() => {
  intent = {
    hasTarget: true,
    targetPostId: 2,
    interest: longInterest,
    minutesPerWeek: 0,
  };
  api.get.mockReset();
  api.post.mockReset();
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/self/context')
      ? { postId: 1, courses, reviews: [], developmentIntent: intent }
      : { list: [], total: 0 },
  );
});
afterEach(() => clean());
it('员工可分别带入本人意向岗与完整兴趣，精简后才使用本次课程建议', async () => {
  const root = await open();
  expect(root.textContent).toContain('每周可投入 0 分钟');
  expect(interest(root).value).toBe('');
  await click(root, '使用这个岗位');
  await click(root, '带入本次学习兴趣');
  expect(interest(root).value).toBe(longInterest);
  expect(
    root.querySelector<HTMLSelectElement>('[data-field="目标岗位"] select')
      ?.value,
  ).toBe('2');
  await click(root, '获取课程建议');
  await click(root, '确认计划');
  expect(api.post).not.toHaveBeenCalled();
  await changeInterest(root, '利润归因');
  api.post.mockResolvedValue(17);
  await click(root, '获取课程建议');
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/growth/self/suggest', {
    targetPostId: 2,
    interest: '利润归因',
    reviewId: undefined,
    requestId: expect.any(String),
  });
  expect(intent.interest).toBe(longInterest);
});
it('资源范围外的意向岗不可采用，编辑兴趣后旧岗位的异步建议不显示', async () => {
  intent = {
    hasTarget: true,
    targetPostId: null,
    interest: '归因',
    minutesPerWeek: null,
  };
  const root = await open();
  expect(root.textContent).toContain('意向岗位暂无可选的课程资源');
  expect(root.textContent).not.toContain('使用这个岗位');
  let done!: (id: number) => void;
  api.post.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  await click(root, '获取课程建议');
  await click(root, '带入本次学习兴趣');
  done(54);
  await tick();
  expect(api.get).not.toHaveBeenCalledWith('/fdmhrm/growth/self/suggestion', {
    params: { id: 54 },
  });
  expect(interest(root).value).toBe('归因');
});
it('员工采用新岗位后可保留原岗课程，补选目标岗位课程再提交', async () => {
  const root = await open();
  const goal = root.querySelector<HTMLInputElement>(
    '[data-field="希望达成的能力或实践目标"] input',
  )!;
  goal.value = '完成两岗交接实践';
  goal.dispatchEvent(new Event('input'));
  await tick();
  await click(root, '选入课程1');
  await click(root, '使用这个岗位');
  expect(root.textContent).toContain('请至少选择一门目标岗位的课程');
  await click(root, '确认计划');
  expect(api.post).not.toHaveBeenCalled();
  await click(root, '选入课程2');
  expect(root.textContent).not.toContain('请至少选择一门目标岗位的课程');
  await click(root, '确认计划');
  expect(api.post).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ targetPostId: 2, courseIds: [1, 2] }),
  );
});
