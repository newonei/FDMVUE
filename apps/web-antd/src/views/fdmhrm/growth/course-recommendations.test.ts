import type {
  CourseInbox,
  PersonalCourseRecommendation,
} from '#/api/fdmhrm/learning-recommendation';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import CourseRecommendationNotice from './CourseRecommendationNotice.vue';
import CourseRecommendations from './CourseRecommendations.vue';
import Plans from './Plans.vue';

const net = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const router = vi.hoisted(() => ({ hasRoute: vi.fn(), push: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: net }));
vi.mock('vue-router', () => ({ useRouter: () => router }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return {
    ...loaded.testComponents(),
    Modal: defineComponent({
      props: ['open'],
      emits: ['ok'],
      setup:
        (p, { slots, emit }) =>
        () =>
          p.open
            ? h('section', [
                slots.default?.(),
                h('button', { onClick: () => emit('ok') }, '确认计划'),
              ])
            : null,
    }),
  };
});
const base = '/fdmhrm/growth/self/recommendations';
const row: PersonalCourseRecommendation = {
  courseId: 23,
  publicationVersion: 7,
  matchKey: 'a'.repeat(64),
  postId: 8,
  postName: '实习岗',
  standardId: 5,
  skill: '分析',
  targetLevel: 2,
  title: '归因实践',
  minutes: 40,
  currentPost: true,
  targetPost: false,
  interestMatch: true,
  reviewId: 51,
  outcome: 'NEW',
};
const key = { courseId: 23, publicationVersion: 7, matchKey: row.matchKey };
const courses = [
  { id: 23, postId: 8, title: '归因实践' },
  { id: 28, postId: 8, title: '实践检核' },
].map((c) => ({
  ...c,
  postName: '实习岗',
  skill: '分析',
  minutes: 40,
  standardId: 5,
  targetLevel: 2,
}));
let dismissed = false;
let enabled = true;
let revision = 1;
let stale = false;
let dispose = () => {};
async function wait() {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await nextTick();
  }
}
async function render(comp: 'inbox' | 'notice' | 'plans') {
  const el = document.createElement('div');
  const app = (() => {
    if (comp === 'inbox') {
      return createApp(CourseRecommendations, {
        revision: 0,
        canReadPerformance: true,
      });
    }
    if (comp === 'plans') {
      return createApp(Plans, { self: true, canReadPerformance: true });
    }
    return createApp(CourseRecommendationNotice);
  })();
  app.mount(el);
  dispose = () => app.unmount();
  await wait();
  return el;
}
async function click(el: Element, text: string) {
  const button = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(button).toBeDefined();
  button!.click();
  await wait();
}
beforeEach(() => {
  vi.clearAllMocks();
  enabled = true;
  revision = 1;
  dismissed = false;
  stale = false;
  router.hasRoute.mockReturnValue(true);
  net.get.mockImplementation(
    async (
      url: string,
      options?: { params?: { pageNo?: number; status?: string } },
    ) => {
      if (url === base) {
        const status = options?.params?.status;
        const active = enabled && !dismissed;
        const result: CourseInbox = {
          identityStatus: 'READY',
          enabled,
          subscriptionRevision: revision,
          pendingCount: active ? 12 : 0,
          total: (() => {
            if (active && status === 'NEW') {
              return 12;
            }
            if (status === 'DISMISSED' && dismissed) {
              return 1;
            }
            return 0;
          })(),
          items: [],
        };
        if (active && status === 'NEW')
          result.items = [
            options?.params?.pageNo === 2
              ? { ...row, courseId: 26, title: '第二页课程' }
              : row,
          ];
        if (dismissed && status === 'DISMISSED')
          result.items = [{ ...row, outcome: 'DISMISSED' }];
        return result;
      }
      if (url === `${base}/item`) {
        if (stale) throw new Error('课程已停用，请刷新');
        return row;
      }
      if (url.endsWith('/self/context'))
        return {
          postId: 8,
          courses,
          reviews: [],
          developmentIntent: {
            hasTarget: false,
            targetPostId: null,
            interest: '分析',
            minutesPerWeek: null,
          },
        };
      if (url.endsWith('/self/suggestion'))
        return {
          status: 'SUCCEEDED',
          observations: [],
          actions: [],
          courseIds: [28],
        };
      return { list: [], total: 0 };
    },
  );
  net.post.mockImplementation(
    async (url: string, payload: { enabled?: boolean }) => {
      if (url === `${base}/subscription`) {
        enabled = !!payload.enabled;
        return ++revision;
      }
      if (url === `${base}/dismiss`) dismissed = true;
      return 90;
    },
  );
});
afterEach(() => dispose());
it('订阅须本人选择，显示依据、跨页课程和处理状态，撤订清空收件箱', async () => {
  enabled = false;
  revision = 0;
  const el = await render('inbox');
  expect(el.textContent).not.toContain('归因实践');
  expect(net.post).not.toHaveBeenCalled();
  await click(el, '订阅岗位课程建议');
  expect(net.post).toHaveBeenCalledWith(`${base}/subscription`, {
    enabled: true,
    expectedRevision: 0,
  });
  expect(el.textContent).toContain('当前有效主岗');
  expect(el.textContent).toContain('本人已确认复盘 #51');
  expect(el.textContent).toContain('本人学习兴趣提及该能力');
  await click(el, '下一页');
  expect(el.textContent).toContain('第二页课程');
  await click(el, '上一页');
  await click(el, '本版暂不考虑');
  expect(net.post).toHaveBeenCalledWith(`${base}/dismiss`, key);
  await click(el, '暂不考虑');
  expect(el.textContent).toContain('归因实践');
  await click(el, '取消订阅');
  expect(net.post).toHaveBeenCalledWith(`${base}/subscription`, {
    enabled: false,
    expectedRevision: 1,
  });
  expect(el.textContent).not.toContain('归因实践');
});
it('本人主动取模型建议后仍保留带入的真实课程和岗位，确认计划才采纳', async () => {
  const el = await render('plans');
  await click(el, '带入成长计划');
  expect(net.get).toHaveBeenCalledWith(`${base}/item`, { params: key });
  expect(net.post).not.toHaveBeenCalled();
  expect(
    el.querySelector<HTMLInputElement>('[data-field="本人学习兴趣"] input')
      ?.value,
  ).toBe('');
  await click(el, '带入本次学习兴趣');
  const field = el.querySelector<HTMLInputElement>(
    '[data-field="希望达成的能力或实践目标"] input',
  )!;
  field.value = '完成实践';
  field.dispatchEvent(new Event('input'));
  await wait();
  await click(el, '获取课程建议');
  expect(net.post).toHaveBeenCalledWith('/fdmhrm/growth/self/suggest', {
    targetPostId: 8,
    reviewId: undefined,
    interest: '分析',
    requestId: expect.any(String),
  });
  await click(el, '采用建议课程');
  await click(el, '确认计划');
  expect(net.post).toHaveBeenCalledWith(`${base}/adopt`, {
    recommendation: key,
    plan: expect.objectContaining({
      targetPostId: 8,
      courseIds: [23, 28],
      interest: '分析',
      goal: '完成实践',
      reviewId: undefined,
      requestId: expect.any(String),
    }),
  });
  expect(net.post.mock.calls.map((c) => c[0])).toEqual([
    '/fdmhrm/growth/self/suggest',
    `${base}/adopt`,
  ]);
});
it('选取前版本重验失败不会打开编辑器或创建计划', async () => {
  stale = true;
  const el = await render('plans');
  await click(el, '带入成长计划');
  expect(el.textContent).toContain('课程已停用，请刷新');
  expect(el.textContent).not.toContain('确认计划');
  expect(net.post).not.toHaveBeenCalled();
});
it('工作台只展示本人待查看门数，通过已有成长自助入口进入', async () => {
  const el = await render('notice');
  expect(net.get).toHaveBeenCalledWith(base, {
    params: { status: 'NEW', pageNo: 1, pageSize: 1 },
  });
  expect(el.textContent).not.toContain('归因实践');
  await click(el, '有 12 门岗位课程建议待查看');
  expect(router.push).toHaveBeenCalledWith({
    name: 'FdmHrmGrowth',
    query: { tab: 'self' },
  });
  expect(net.post).not.toHaveBeenCalled();
});
it('同页撤销绩效查询后清除依据，迟到的课程清单不能恢复旧复盘号', async () => {
  const granted = ref(true);
  const el = document.createElement('div');
  const app = createApp(
    defineComponent(
      () => () =>
        h(CourseRecommendations, {
          revision: 0,
          canReadPerformance: granted.value,
        }),
    ),
  );
  app.mount(el);
  dispose = () => app.unmount();
  await wait();
  expect(el.textContent).toContain('复盘 #51');
  let finish!: (r: CourseInbox) => void;
  net.get.mockImplementationOnce(
    () =>
      new Promise<CourseInbox>((resolve) => {
        finish = resolve;
      }),
  );
  await click(el, '刷新课程建议');
  granted.value = false;
  await wait();
  expect(el.textContent).not.toContain('复盘 #51');
  finish({
    identityStatus: 'READY',
    enabled: true,
    subscriptionRevision: 1,
    pendingCount: 9,
    total: 9,
    items: [row],
  });
  await wait();
  expect(el.textContent).not.toContain('复盘 #51');
  expect(el.textContent).toContain('待查看 12 门');
});
it('未订阅员工在工作台无课程提示', async () => {
  enabled = false;
  const el = await render('notice');
  expect(el.textContent).toBe('');
});
