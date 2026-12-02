import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import FrozenCaseForm from './FrozenCaseForm.vue';
import WorkflowTemplates from './WorkflowTemplates.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => 'cmd-one' }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
let cleanup = () => {};
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(view: any, props: Record<string, unknown>) {
  const host = document.createElement('div');
  const app = createApp(view, props);
  app.mount(host);
  cleanup = () => app.unmount();
  await flush();
  return host;
}
async function click(el: Element, text: string) {
  const b = [...el.querySelectorAll('button')].find(
    (i) => i.textContent?.trim() === text,
  );
  expect(b).toBeTruthy();
  b!.click();
  await flush();
}
function write(el: Element, label: string, value: string) {
  const input = el.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => cleanup());
it('预览必办和补充步骤且只读经办不能发布', async () => {
  const row = {
    id: 31,
    revision: 1,
    companyId: 2,
    deptId: 8,
    postId: 0,
    name: '退出依据',
    caseType: 'EXIT',
    effectiveDate: '2025-04-01',
    status: 'DRAFT',
    createdBy: 10,
    editedBy: 10,
  };
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('/page')
      ? { list: [row], total: 1 }
      : {
          ...row,
          sourceRef: 'HR-1',
          allSteps: ['核对最后工作日', '区域归档'],
          extraSteps: ['区域归档'],
          fields: [],
          events: [],
        },
  );
  const el = await mount(WorkflowTemplates, { canManage: false });
  await click(el, '预览模板');
  expect(el.textContent).toContain('核对最后工作日');
  expect(el.textContent).toContain('区域归档');
  expect(el.textContent).not.toContain('复核并发布');
  expect(http.post).not.toHaveBeenCalled();
});
it('冻结表单采用发布字段、来源、版本和稳定重试号办理', async () => {
  http.get.mockResolvedValue({
    configured: true,
    name: '归档表单',
    sourceRef: 'APP-31',
    templateRevision: 3,
    fields: [
      { key: 'archive', label: '交接档案', kind: 'TEXT', required: true },
    ],
    steps: ['归档'],
    history: [],
  });
  http.post.mockRejectedValueOnce(new Error('断线')).mockResolvedValue(1);
  const el = await mount(FrozenCaseForm, { caseId: 21, canEdit: true });
  expect(el.textContent).toContain('冻结版本 3');
  write(el, '交接档案（必填）', 'F-87');
  write(el, '填写或更正依据', '证明42');
  await flush();
  await click(el, '保存补充字段');
  await click(el, '保存补充字段');
  expect(http.post).toHaveBeenCalledWith('/fdmhrm/lifecycle/workflow/answers', {
    caseId: 21,
    expectedRevision: 0,
    values: { archive: 'F-87' },
    sourceRef: '证明42',
    requestId: 'cmd-one',
  });
  expect(http.post.mock.calls[0]).toEqual(http.post.mock.calls[1]);
});
it('无配置的历史办理单沿用原有清单', async () => {
  http.get.mockResolvedValue({ configured: false });
  const el = await mount(FrozenCaseForm, { caseId: 8, canEdit: true });
  expect(el.querySelectorAll('button')).toHaveLength(0);
  expect(el.textContent).toBe('');
});
it('已批准岗位试用目标可复制为新版草稿，默认目标可以独立配置', async () => {
  const template = {
    id: 31,
    revision: 3,
    name: '运营试用',
    companyId: 2,
    deptId: 8,
    postId: 15,
    caseType: 'PROBATION',
    effectiveDate: '2026-01-01',
    status: 'PUBLISHED',
    sourceRef: 'HR-51',
    defaultProbationGoal: '独立复核一份店铺周报',
    allSteps: ['主管确认试用目标'],
    fields: [],
    extraSteps: [],
    events: [],
  };
  http.get.mockImplementation(async (url: string) =>
    url.endsWith('/page') ? { list: [template], total: 1 } : template,
  );
  http.post.mockResolvedValue(32);
  const host = await mount(WorkflowTemplates, { canManage: true });
  await click(host, '预览模板');
  expect(host.textContent).toContain('独立复核一份店铺周报');
  await click(host, '复制为新版本');
  expect(
    host.querySelector<HTMLInputElement>('[data-field="默认试用目标"] input')
      ?.value,
  ).toBe(template.defaultProbationGoal);
  write(host, '默认试用目标', '独立复核两份店铺周报');
  await flush();
  await click(host, '保存并预览草稿');
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/lifecycle/workflow/draft',
    expect.objectContaining({
      expectedRevision: 0,
      caseType: 'PROBATION',
      steps: [],
      fields: [],
      defaultProbationGoal: '独立复核两份店铺周报',
    }),
  );
});
