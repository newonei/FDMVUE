import type { PreferenceView } from '#/api/fdmhrm/preference';

import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PreferenceCourses from '../growth/PreferenceCourses.vue';
import MentorShares from '../learning/MentorShares.vue';
import PersonalInterpretation from './PersonalInterpretation.vue';
const io = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: io }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
let stop = () => {};
function mount(
  component: Parameters<typeof createApp>[0],
  props: Record<string, unknown> = {},
) {
  const el = document.createElement('div');
  const app = createApp(component, props);
  app.mount(el);
  stop = () => app.unmount();
  return el;
}
async function click(el: Element, label: string) {
  const button = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  expect(button).toBeTruthy();
  button!.click();
  await tick();
}
const state: PreferenceView = {
  state: { revision: 0, consentRevision: 0, courseEnabled: 0 },
  versions: [],
  growthAllowed: true,
  mentors: [
    {
      enrollmentId: 7,
      classId: 9,
      title: '实操班',
      mentorName: '甲导师',
      mentorUser: 22,
    },
  ],
};
beforeEach(() => {
  io.get.mockReset();
  io.post.mockReset();
});
afterEach(() => stop());
it('初次仅确认本人解释，两种用途保持关闭；选课授权和向具体导师分享分别办理', async () => {
  let data = structuredClone(state);
  io.get.mockImplementation(async () => structuredClone(data));
  io.post.mockImplementation(async (url, req) => {
    if (url.endsWith('/confirm'))
      data = {
        ...data,
        state: { revision: 1, consentRevision: 1, courseEnabled: 0 },
        versions: [
          {
            revision: 1,
            methods: ['READING'],
            explanation: '',
            confirmedAt: '2026-12-02',
          },
        ],
      };
    else if (req.purpose === 'COURSE')
      data.state = { ...data.state, consentRevision: 2, courseEnabled: 1 };
    return 1;
  });
  const el = mount(PersonalInterpretation, { taskId: 4, seed: ['READING'] });
  await tick();
  expect(io.post).not.toHaveBeenCalled();
  await click(el, '确认我的解释');
  expect(io.post).toHaveBeenCalledWith('/fdmhrm/preference/confirm', {
    taskId: 4,
    expectedRevision: 0,
    methods: ['READING'],
    explanation: '',
    confirmed: true,
  });
  expect(el.textContent).toContain('导师分享未启用');
  await click(el, '允许用于本人选课');
  expect(io.post).toHaveBeenCalledWith(
    '/fdmhrm/preference/use',
    expect.objectContaining({
      purpose: 'COURSE',
      enable: true,
      expectedConsent: 1,
      enrollmentId: undefined,
      mentorUserId: undefined,
    }),
  );
  const pick = el.querySelector(
    '[data-field="选定目前带教我的班级导师"] select',
  ) as HTMLSelectElement;
  pick.value = '7';
  pick.dispatchEvent(new Event('change'));
  await tick();
  await click(el, '只向所选导师分享当前解释');
  expect(io.post).toHaveBeenCalledWith(
    '/fdmhrm/preference/use',
    expect.objectContaining({
      purpose: 'MENTOR',
      enable: true,
      expectedConsent: 2,
      enrollmentId: 7,
      mentorUserId: 22,
    }),
  );
});
it('匹配显示岗位课程实际方式和来源；授权撤回后重新点击原项不会加入计划', async () => {
  const match = {
    courseId: 5,
    title: '实操综合课',
    methods: ['READING'],
    skill: '复核',
    minutes: 40,
    sourceId: 8,
    revision: 3,
    courseVersion: 2,
  };
  io.get
    .mockResolvedValueOnce([match])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([match])
    .mockResolvedValueOnce([match]);
  const selected = vi.fn();
  const el = mount(PreferenceCourses, { postId: 11, onChoose: selected });
  await click(el, '按我已确认的学习方式选课');
  expect(el.textContent).toContain('阅读说明');
  expect(el.textContent).toContain('V3');
  await click(el, '加入计划选课');
  expect(selected).not.toHaveBeenCalled();
  expect(el.textContent).toContain('已有变化');
  await click(el, '按我已确认的学习方式选课');
  await click(el, '加入计划选课');
  expect(selected).toHaveBeenCalledWith(5);
});
it('导师页仅展示本人解释，不渲染原作答、报告编号或旧的已撤回分享', async () => {
  io.get
    .mockResolvedValueOnce([
      {
        classId: 9,
        classTitle: '带教班',
        employeeName: '学员',
        methods: ['PRACTICE'],
        explanation: '先尝试再讨论',
        confirmedAt: '2026-12-02',
        answers: 'RAW-SECRET',
        reportRef: 'MBTI-PRIVATE',
      },
    ])
    .mockResolvedValueOnce([]);
  const el = mount(MentorShares);
  await click(el, '核对当前分享');
  expect(el.textContent).toContain('先尝试再讨论');
  expect(el.textContent).not.toMatch(/RAW-SECRET|MBTI-PRIVATE/);
  await click(el, '核对当前分享');
  expect(el.textContent).not.toContain('先尝试再讨论');
  expect(el.textContent).toContain('没有有效分享');
});
