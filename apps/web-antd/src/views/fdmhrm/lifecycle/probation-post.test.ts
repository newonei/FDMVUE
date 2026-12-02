import type { ProbationPostHandoff } from '#/api/fdmhrm/probation-post';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import CaseDetail from './CaseDetail.vue';
import Handoff from './ProbationPostHandoff.vue';
const domainRoles = ref(new Set<string>());
const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  push: vi.fn(),
  self: false,
  hasRoute: vi.fn(),
}));
vi.mock('#/api/request', () => ({
  requestClient: { get: api.get, post: api.post },
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.some((code) =>
        code === 'fdmhrm:growth:self' ? api.self : domainRoles.value.has(code),
      ),
  }),
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: api.push, hasRoute: api.hasRoute }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const c = loaded.testComponents();
  return { ...c, Pagination: c.Space };
});
const example: ProbationPostHandoff = {
  caseId: 9,
  postId: 7,
  startDate: '2025-06-03',
  dueDate: '2025-09-03',
  canOpenMyLearning: false,
  learningStatus: 'AVAILABLE',
  performanceStatus: 'AVAILABLE',
  courses: [{ courseId: 4, title: '岗位操作课' }],
  classes: [
    {
      classId: 8,
      courseId: 4,
      courseTitle: '岗位操作课',
      title: '岗位操作一班',
      startsAt: '2025-06-06 10:00:00',
      endsAt: '2025-06-06 11:00:00',
      requirement: 'REQUIRED',
      enrollmentRequirement: 'ELECTIVE',
      enrollmentStatus: 'PASSED',
    },
  ],
  assessments: [
    {
      instanceId: 45,
      batchId: 78,
      periodKey: '2025-08-PROBATION',
      batchName: '试用复核',
      status: 'RUNNING',
    },
  ],
};
let dispose: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(caseView = false) {
  const id = ref(9);
  const el = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () =>
        caseView
          ? h(CaseDetail, { id: id.value, canManage: false })
          : h(Handoff, { caseId: id.value, postName: '运营岗' }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return {
    el,
    id,
    async click(text: string) {
      const b = [...el.querySelectorAll('button')].find(
        (r) => r.textContent?.trim() === text,
      );
      expect(b).toBeTruthy();
      b!.click();
      await tick();
    },
  };
}
beforeEach(() => {
  domainRoles.value = new Set([
    'fdmhrm:growth:query',
    'fdmhrm:lifecycle:query',
    'fdmperformance:assessment:query',
  ]);
  api.self = false;
  api.get.mockReset().mockResolvedValue(example);
  api.post.mockReset();
  api.push.mockReset();
  api.hasRoute.mockReset().mockReturnValue(true);
});
afterEach(() => dispose());
it('按实际试用单取目录、班级和员工证据，只有有权的现有考核可打开', async () => {
  const { el, click } = await mount();
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/probation-handoff', {
    params: { caseId: 9 },
  });
  expect(el.textContent).toContain('岗位操作课');
  expect(el.textContent).toContain('岗位操作一班');
  expect(el.textContent).toContain('岗位必修');
  expect(el.textContent).toContain('员工记录 已通过');
  expect(el.textContent).toContain('报名时为岗位选修');
  expect(el.textContent).not.toContain('进入我的学习班');
  await click('查看原考核');
  expect(api.push).toHaveBeenCalledWith({
    name: 'FdmPerformanceInstanceDetail',
    params: { batchId: '78', instanceId: '45' },
  });
  expect(api.post).not.toHaveBeenCalled();
});
it('本人已核验且有自助权限才出现学习入口，两个分域分别隐藏未授权内容', async () => {
  api.self = true;
  api.get.mockResolvedValue({
    ...example,
    canOpenMyLearning: true,
    learningStatus: 'NO_PERMISSION',
    performanceStatus: 'NO_PERMISSION',
  });
  const { el, click } = await mount();
  expect(el.textContent).not.toContain('岗位操作课');
  expect(el.textContent).not.toContain('试用复核');
  expect(el.textContent).not.toContain('查看原考核');
  await click('进入我的学习班');
  expect(api.push).toHaveBeenCalledWith({
    name: 'FdmHrmGrowth',
    query: { tab: 'learning-self' },
  });
  dispose();
  api.self = false;
  const again = await mount();
  expect(again.el.textContent).not.toContain('进入我的学习班');
});
it('试用单切换时丢弃旧响应，未绑定时提示核验，读取失败允许重试', async () => {
  let release!: (row: ProbationPostHandoff) => void;
  api.get
    .mockReturnValueOnce(
      new Promise((r) => {
        release = r;
      }),
    )
    .mockRejectedValueOnce(new Error('读取暂时失败'))
    .mockResolvedValueOnce({
      ...example,
      caseId: 10,
      learningStatus: 'NO_SOURCE',
      performanceStatus: 'NO_VERIFIED_ACCOUNT',
      canOpenMyLearning: false,
    });
  const { el, id, click } = await mount();
  id.value = 10;
  await tick();
  release(example);
  await tick();
  expect(el.textContent).toContain('读取暂时失败');
  expect(el.textContent).not.toContain('岗位操作课');
  await click('重试');
  expect(el.textContent).toContain('员工账号尚未核验绑定');
  expect(el.textContent).not.toContain('查看原考核');
  expect(api.get.mock.calls.at(-1)?.[1].params.caseId).toBe(10);
});
it('从办理单详情只在试用单挂载，缺少菜单的账号不能打开详情链接', async () => {
  api.hasRoute.mockReturnValue(false);
  api.self = true;
  api.get.mockImplementation(
    async (url: string, data: { params: { id?: number } }) => {
      if (url.endsWith('/get')) {
        return {
          id: data.params.id,
          employeeName: '隔离员工',
          type: data.params.id === 9 ? 'ONBOARDING' : 'PROBATION',
          status: 'OPEN',
          tasks: [],
        };
      }
      if (url.endsWith('/probation-handoff')) {
        return { ...example, caseId: 10, canOpenMyLearning: true };
      }
      return { configured: false };
    },
  );
  const { el, id } = await mount(true);
  expect(
    api.get.mock.calls.some(([u]) => u.endsWith('/probation-handoff')),
  ).toBe(false);
  id.value = 10;
  await tick();
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/probation-handoff', {
    params: { caseId: 10 },
  });
  expect(el.textContent).toContain('岗位操作课');
  expect(el.textContent).not.toContain('进入我的学习班');
  expect(el.textContent).not.toContain('查看原考核');
});
it('同页撤销成长、绩效或试用查询后清除受限资料，原请求迟到不能恢复', async () => {
  const { el, click } = await mount();
  expect(el.textContent).toContain('岗位操作课');
  expect(el.textContent).toContain('试用复核');
  let first!: (row: ProbationPostHandoff) => void;
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      first = r;
    }),
  );
  domainRoles.value.delete('fdmhrm:growth:query');
  await tick();
  expect(el.textContent).not.toContain('岗位操作课');
  first(example);
  await tick();
  expect(el.textContent).not.toContain('岗位操作一班');
  expect(el.textContent).toContain('试用复核');
  let slow!: (row: ProbationPostHandoff) => void;
  api.get.mockReturnValueOnce(
    new Promise((r) => {
      slow = r;
    }),
  );
  await click('刷新交接资料');
  domainRoles.value.delete('fdmperformance:assessment:query');
  await tick();
  slow(example);
  await tick();
  expect(el.textContent).not.toContain('试用复核');
  expect(el.textContent).not.toContain('查看原考核');
  const count = api.get.mock.calls.length;
  domainRoles.value.delete('fdmhrm:lifecycle:query');
  await tick();
  expect(el.textContent).toContain('当前账号没有查阅试用单的权限');
  expect(api.get.mock.calls).toHaveLength(count);
});
