import { createApp, nextTick } from 'vue';

import { beforeEach, expect, it, vi } from 'vitest';

import ClassDetail from './ClassDetail.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    Modal: Object.assign(shared.Modal, {
      confirm: (config: { onOk: () => Promise<unknown> }) => config.onOk(),
    }),
    Divider: shared.Space,
    InputNumber: shared.Input,
    message: { ...shared.message, warning: vi.fn() },
  };
});
const tick = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
};
const row = {
  id: 10,
  title: '研修班',
  postId: 8,
  courseTitle: '核验课程',
  requirement: 'REQUIRED',
  startsAt: '2021-01-01 09:00:00',
  endsAt: '2021-01-01 10:00:00',
  examUntil: '2090-01-01 18:00:00',
  passPercent: 60,
  certificateDays: 90,
  quiz: [{ prompt: '核对哪份材料', choices: ['甲', '乙'] }],
  plans: [],
};
function press(root: Element, text: string) {
  [...root.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === text)!
    .click();
}
beforeEach(() => vi.resetAllMocks());
it('已签到本人需要完成试卷才能提交，随后回看成绩和证书', async () => {
  let passed = false;
  api.get.mockImplementation(async () => ({
    ...row,
    enrollments: [
      {
        id: 2,
        employeeName: '学员',
        status: passed ? 'PASSED' : 'ATTENDED',
        checkedAt: '2021-01-01 09:00:00',
        ...(passed
          ? {
              submittedAt: '2021-01-01 11:00:00',
              score: 100,
              answers: [1],
              certificateNo: 'LC-200',
              issuedOn: '2021-01-01',
              validUntil: '2021-03-31',
              certificateStatus: 'EXPIRED',
            }
          : {}),
      },
    ],
  }));
  api.post.mockImplementation(async () => {
    passed = true;
    return 100;
  });
  const app = createApp(ClassDetail, { id: 10, view: 'self' });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    press(root, '提交测验');
    await tick();
    expect(api.post).not.toHaveBeenCalled();
    const select = root.querySelector('select')!;
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    await tick();
    press(root, '提交测验');
    await tick();
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/learning/self/exam', {
      classId: 10,
      choices: [1],
    });
    expect(root.textContent).toContain('LC-200');
    expect(root.textContent).toContain('已到期');
    expect(root.textContent).toContain('100 / 100');
    expect(root.textContent).not.toContain('标准答案');
  } finally {
    app.unmount();
  }
});
it('指定授课人查看学员结果并填写评语，查询经理没有授课人的编辑按钮', async () => {
  const result = {
    ...row,
    enrollments: [
      {
        id: 52,
        employeeName: '学员',
        status: 'PASSED',
        score: 100,
        checkedAt: '2021-01-01',
        answers: [1],
      },
    ],
  };
  api.get.mockResolvedValue(result);
  const admin = createApp(ClassDetail, { id: 10, view: 'admin' });
  const adminRoot = document.createElement('div');
  try {
    admin.mount(adminRoot);
    await tick();
    expect(adminRoot.textContent).not.toContain('保存辅导评语');
  } finally {
    admin.unmount();
  }
  const app = createApp(ClassDetail, { id: 10, view: 'teacher' });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await tick();
    const note = root.querySelector<HTMLInputElement>(
      '[data-field="讲师或导师评语"] input',
    )!;
    note.value = '独立完成核验';
    note.dispatchEvent(new Event('input'));
    await nextTick();
    press(root, '保存辅导评语');
    await tick();
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/learning/teacher/note', {
      classId: 10,
      enrollmentId: 52,
      note: '独立完成核验',
    });
  } finally {
    app.unmount();
  }
});
