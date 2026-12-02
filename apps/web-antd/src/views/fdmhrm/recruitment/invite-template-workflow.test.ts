import type { InviteTemplateDetail } from '#/api/fdmhrm/invitation-templates';

import { createApp, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Recruitment from './index.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => crypto.randomUUID() }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every((c) =>
        ['fdmhrm:recruitment:manage', 'fdmhrm:recruitment:query'].includes(c),
      ),
  }),
}));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/admin-api' }),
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
  return { ...real, ...controls, Tabs: real.Tabs, TabPane: real.TabPane };
});

const base = '/fdmhrm/recruitment';
const templates = `${base}/invite-templates`;
const directory = {
  companies: [{ id: 3, name: '样例公司' }],
  departments: [{ id: 5, parentId: 0, name: '样例部门' }],
  posts: [{ id: 7, name: '样例岗位' }],
  scopes: [{ companyId: 3, deptId: 5 }],
};
const template = {
  id: 71,
  seriesId: 7,
  revision: 1,
  version: 1,
  companyId: 3,
  deptId: 5,
  postId: 7,
  name: '岗位邀约',
  status: 'DRAFT',
  body: '请在 {{start}} 到 {{venue}}',
  sourceRef: '演练依据',
} satisfies InviteTemplateDetail;
let dispose: (() => void) | undefined;
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function page() {
  const root = document.createElement('div');
  const app = createApp(Recruitment);
  const router = createRouter({ history: createMemoryHistory(), routes: [] });
  app.use(router);
  app.mount(root);
  dispose = () => app.unmount();
  await flush();
  return root;
}
async function click(root: HTMLElement, text: string) {
  const el = [
    ...root.querySelectorAll<HTMLElement>('button,[role="tab"]'),
  ].find((b) => b.textContent?.trim() === text);
  expect(el).toBeTruthy();
  el!.click();
  await flush();
}
function field(root: HTMLElement, label: string, value: string) {
  const input = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] select`,
  )!;
  input.value = value;
  input.dispatchEvent(
    new Event(input.tagName === 'SELECT' ? 'change' : 'input', {
      bubbles: true,
    }),
  );
}
async function openTemplates(root: HTMLElement) {
  for (const [placeholder, value] of [
    ['全部公司', '3'],
    ['全部部门', '5'],
  ] as const) {
    const input = root.querySelector<HTMLSelectElement>(
      `select[placeholder="${placeholder}"]`,
    )!;
    input.value = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
  }
  await click(root, '面试邀约模板');
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

it('从招聘管理新建岗位草稿，显示原编辑者被退回的原因，并从另一经办会话发布同一修订', async () => {
  let stored: InviteTemplateDetail | undefined;
  let reviewer = false;
  http.get.mockImplementation(async (url: string) => {
    if (url === '/fdmhrm/directory/options') return directory;
    if (url === `${base}/page`) return { list: [], total: 0 };
    if (url === `${templates}/page`)
      return { list: stored ? [stored] : [], total: stored ? 1 : 0 };
    if (url === `${templates}/get`) return stored;
    throw new Error(url);
  });
  http.post.mockImplementation(async (url: string) => {
    if (url === `${templates}/draft`) {
      stored = { ...template };
      return template.id;
    }
    if (url === `${templates}/decision` && !reviewer)
      throw new Error('请由未参与本版编辑的另一位授权经办人核验并发布');
    if (url === `${templates}/decision`) {
      stored = {
        ...template,
        status: 'PUBLISHED',
        revision: 2,
        decisionRef: '复核单77',
      };
      return true;
    }
    throw new Error(url);
  });
  const authorPage = await page();
  await openTemplates(authorPage);
  await click(authorPage, '新建邀约模板');
  field(authorPage, '模板名称', template.name);
  field(authorPage, '适用岗位', '7');
  field(authorPage, '候选人可见文案', template.body);
  field(authorPage, '草稿依据', template.sourceRef);
  await click(authorPage, '保存草稿');
  expect(http.post).toHaveBeenCalledWith(
    `${templates}/draft`,
    expect.objectContaining({
      companyId: 3,
      deptId: 5,
      postId: 7,
      name: template.name,
      body: template.body,
      sourceRef: template.sourceRef,
      requestId: expect.any(String),
    }),
  );
  field(authorPage, '发布或停用依据', '本人核验');
  await click(authorPage, '复核并发布');
  expect(authorPage.textContent).toContain(
    '请由未参与本版编辑的另一位授权经办人核验并发布',
  );
  dispose!();
  reviewer = true;
  const reviewerPage = await page();
  await openTemplates(reviewerPage);
  await click(reviewerPage, '岗位邀约 · 第 1 版');
  field(reviewerPage, '发布或停用依据', '复核单77');
  await click(reviewerPage, '复核并发布');
  expect(http.post).toHaveBeenLastCalledWith(`${templates}/decision`, {
    versionId: 71,
    expectedRevision: 1,
    action: 'PUBLISH',
    sourceRef: '复核单77',
    requestId: expect.any(String),
  });
  expect(reviewerPage.querySelector('h3')?.textContent).toContain('已发布');
  expect(reviewerPage.textContent).toContain('最近决定依据 复核单77');
});

it.each([
  { tab: '应聘流程', action: '安排面试', previousId: undefined },
  { tab: '应聘流程', action: '电话邀约拟稿', previousId: undefined },
  { tab: '面试邀约', action: '改期', previousId: 83 },
])(
  '$tab中的$action必须预览所选模板并将其版本号随本场提交',
  async ({ tab, action, previousId }) => {
    const drafts = `${base}/applications/42/interview-drafts`;
    http.get.mockImplementation(
      async (url: string, config?: { params: { section?: string } }) => {
        if (url === '/fdmhrm/directory/options') return directory;
        if (url === drafts)
          return [
            {
              draftKey: 'phone',
              revision: 2,
              status: 'DRAFT',
              contactNote: '已电话沟通',
              possibleTimes: '下周',
              retainUntil: '2031-05-10',
              interviewId: null,
            },
          ];
        if (url === '/fdmhrm/directory/users')
          return [{ id: 19, name: '样例面试官' }];
        if (url === `${templates}/options`)
          return [
            {
              ...template,
              id: 64,
              name: '通用文案',
              postId: null,
              status: 'PUBLISHED',
            },
            { ...template, status: 'PUBLISHED' },
          ];
        if (url === `${base}/page`) {
          const section = config?.params.section;
          const sections = {
            APPLICATIONS: [{ id: 42, status: 'APPLIED' }],
            INTERVIEWS: [
              { id: 83, application_id: 42, status: 'CHANGE_REQUESTED' },
            ],
          };
          const rows =
            section === 'APPLICATIONS' || section === 'INTERVIEWS'
              ? sections[section]
              : [];
          return {
            list: rows.map((r) => ({ ...r, company_id: 3, dept_id: 5 })),
            total: rows.length,
          };
        }
        throw new Error(url);
      },
    );
    http.post.mockImplementation(async (url: string) => {
      if (url === `${templates}/preview`)
        return {
          templateVersionId: 71,
          templateVersion: 1,
          templateText: '请到三号室',
        };
      if (url === `${base}/interviews` || url === `${drafts}/phone/schedule`)
        return 86;
      throw new Error(url);
    });
    const root = await page();
    await click(root, tab);
    await click(root, action);
    const isPhoneDraft = action === '电话邀约拟稿';
    expect(!isPhoneDraft || root.textContent?.includes('已电话沟通')).toBe(
      true,
    );
    if (isPhoneDraft) await click(root, '确认安排场次');
    expect(http.get).toHaveBeenCalledWith(`${templates}/options`, {
      params: { applicationId: 42 },
    });
    field(root, '面试官', '19');
    field(root, '开始时间（北京时间）', '2031-05-05T21:00');
    field(root, '结束时间（北京时间）', '2031-05-05T22:00');
    field(root, '地点或会议链接', '三号室');
    if (previousId) field(root, '改期原因', '原场时间冲突');
    field(root, '面试邀约文案', '71');
    await click(root, '确认保存');
    expect(root.textContent).toContain('请选择模板并预览本场最终邀约文案');
    expect(http.post).not.toHaveBeenCalledWith(
      `${base}/interviews`,
      expect.anything(),
    );
    await click(root, '预览候选人将看到的文案');
    expect(root.textContent).toContain('请到三号室');
    const session = {
      applicationId: 42,
      previousId,
      templateVersionId: 71,
      startAt: '2031-05-05T21:00',
      endAt: '2031-05-05T22:00',
      venue: '三号室',
    };
    expect(http.post).toHaveBeenCalledWith(`${templates}/preview`, session);
    await click(root, '确认保存');
    const meeting = {
      ...session,
      interviewerId: 19,
      reason: previousId ? '原场时间冲突' : '',
    };
    const url = isPhoneDraft
      ? `${drafts}/phone/schedule`
      : `${base}/interviews`;
    const payload = isPhoneDraft ? { revision: 2, meeting } : meeting;
    expect(http.post).toHaveBeenLastCalledWith(url, payload);
    const directCalls = isPhoneDraft
      ? http.post.mock.calls.filter(
          ([path, body]) =>
            path === `${base}/interviews` &&
            body !== null &&
            body !== undefined,
        )
      : [];
    expect(directCalls).toHaveLength(0);
  },
);
