import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import Config from './AssignmentFormConfig.vue';
import Sheet from './AssignmentFormSheet.vue';
const api = vi.hoisted(() => ({
  formVersions: vi.fn(),
  draftAssignmentForm: vi.fn(),
  trialAssignmentForm: vi.fn(),
  publishAssignmentForm: vi.fn(),
  retireAssignmentForm: vi.fn(),
  getAssignmentFormSheet: vi.fn(),
  saveAssignmentForm: vi.fn(),
}));
vi.mock('#/api/fdmhrm/assignment-forms', () => api);
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  return testComponents();
});
const field = {
  code: 'zone',
  label: '早班区域',
  kind: 'TEXT',
  required: true,
  choices: [],
};
const current = {
  version: 2,
  status: 'DRAFT',
  fields: [field],
  createdAt: '2026-12-01',
  createdBy: 7,
};
const dir = {
  companies: [
    { id: 2, name: '公司' },
    { id: 8, name: '无全公司授权' },
  ],
  departments: [],
  posts: [{ id: 5, name: '项目经理' }],
  scopes: [
    { companyId: 2, deptId: null },
    { companyId: 8, deptId: 1 },
  ],
};
const tick = async () => {
  await Promise.resolve();
  await nextTick();
  await nextTick();
};
function btn(host: Element, label: string) {
  return [...host.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
}
function fill(el: HTMLInputElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
it('requires a saved and trialed company/post dictionary before exposing publish', async () => {
  const host = document.createElement('div');
  api.formVersions
    .mockResolvedValueOnce([current])
    .mockResolvedValueOnce([{ ...current, status: 'TRIED' }])
    .mockResolvedValueOnce([{ ...current, status: 'PUBLISHED' }]);
  api.trialAssignmentForm.mockResolvedValue({ zone: '试填' });
  api.publishAssignmentForm.mockResolvedValue(true);
  const app = createApp(Config, { directory: dir, companyId: 2, postId: 5 });
  app.mount(host);
  try {
    await tick();
    expect(api.formVersions).toHaveBeenCalledWith(2, 5);
    expect(host.textContent).not.toContain('无全公司授权');
    expect(btn(host, '发布此版本')).toBeUndefined();
    fill(host.querySelector('label input:not([type="checkbox"])')!, '试填');
    await tick();
    btn(host, '校验试填')!.click();
    await tick();
    const target = { companyId: 2, postKey: 5, version: 2 };
    expect(api.trialAssignmentForm).toHaveBeenCalledWith(target, {
      zone: '试填',
    });
    btn(host, '发布此版本')!.click();
    await tick();
    expect(api.publishAssignmentForm).toHaveBeenCalledWith(target);
    expect(host.textContent).toContain('已发布');
  } finally {
    app.unmount();
  }
});
const assignment = {
  id: 42,
  employeeId: 1,
  companyId: 2,
  deptId: 3,
  postId: 5,
  companyName: '公司',
  deptName: '部门',
  postName: '项目经理',
  kind: 'PRIMARY',
  startDate: '2026-01-01',
} as const;
it('shows the original labels for historical answers and sends only the chosen version for the real assignment', async () => {
  const data = {
    editable: true,
    panels: [
      {
        postKey: 5,
        published: { ...current, status: 'PUBLISHED' },
        history: [
          {
            revision: 1,
            version: 1,
            fields: [{ ...field, label: '原作业区' }],
            values: { zone: '原记录' },
            savedBy: 8,
            savedAt: '2026-01-02',
          },
        ],
      },
      {
        postKey: 0,
        published: { ...current, status: 'PUBLISHED' },
        history: [],
      },
    ],
  };
  api.getAssignmentFormSheet.mockResolvedValue(data);
  api.saveAssignmentForm.mockResolvedValue(2);
  const app = createApp(Sheet, { assignment });
  const host = document.createElement('div');
  app.mount(host);
  try {
    await tick();
    expect(api.getAssignmentFormSheet).toHaveBeenCalledWith(42);
    expect(host.querySelector('details')?.textContent).toContain('原作业区');
    const input = host.querySelector('label input') as HTMLInputElement;
    expect(input.value).toBe('');
    fill(input, '新区域');
    fill(
      host.querySelectorAll<HTMLInputElement>('label input')[1]!,
      '通用资料待保存',
    );
    await tick();
    btn(host, '保存任职资料')!.click();
    await tick();
    expect(api.saveAssignmentForm).toHaveBeenCalledWith({
      assignmentId: 42,
      postKey: 5,
      version: 2,
      expectedRevision: 1,
      values: { zone: '新区域' },
    });
    expect(
      host.querySelectorAll<HTMLInputElement>('label input')[1]?.value,
    ).toBe('通用资料待保存');
  } finally {
    app.unmount();
  }
});
