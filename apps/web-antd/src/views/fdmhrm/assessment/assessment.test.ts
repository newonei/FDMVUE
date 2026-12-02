import type { Question, QuestionProfile } from '#/api/fdmhrm/assessment';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { expect, it, vi } from 'vitest';

import QuestionProfileFields from './QuestionProfileFields.vue';
import TaskDetail from './TaskDetail.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    InputNumber: shared.Input,
    Popconfirm: shared.Space,
    message: { ...shared.message, warning: vi.fn() },
  };
});

it('岗位题的职级随标签保存，发卷筛选仅展示该版本实际有的标签', async () => {
  const model = ref<QuestionProfile>();
  const pool = ref<Question[]>();
  const host = document.createElement('div');
  const app = createApp(
    defineComponent(
      () => () =>
        h(QuestionProfileFields, {
          modelValue: model.value,
          'onUpdate:modelValue': (value) => {
            model.value = value;
          },
          pool: pool.value,
        }),
    ),
  );
  try {
    app.mount(host);
    const input = host.querySelector<HTMLInputElement>(
      '[data-field="职级"] input',
    )!;
    input.value = 'P2';
    input.dispatchEvent(new Event('input'));
    await nextTick();
    expect(model.value?.grade).toBe('P2');
    const question = {
      key: 'profit',
      choices: [],
      format: 'CASE',
      prompt: '利润归因',
      profile: {
        grade: 'P2',
        skill: '毛利分析',
        difficulty: 'INTERMEDIATE',
        language: 'zh-CN',
      },
    } satisfies Question;
    pool.value = [question, { ...question, key: 'old', profile: undefined }];
    await nextTick();
    expect(host.querySelector('[data-field="技能"]')?.textContent).toContain(
      '毛利分析',
    );
    const difficulties = host.querySelector('[data-field="难度"]')?.textContent;
    expect(difficulties).toContain('进阶');
    expect(difficulties).not.toContain('高级');
  } finally {
    app.unmount();
  }
});

it('授权量表仅接收报告引用，需确认参加，分享初始关闭，提交后可查看回执', async () => {
  const row = {
    id: 7,
    title: '供应商发展测评',
    kind: 'LICENSED_MBTI',
    status: 'ISSUED',
    shareResult: 0,
    source: '授权服务商',
    purpose: '员工自愿发展',
    questions: [],
    versionNo: 3,
  };
  api.get.mockImplementation(async () => ({
    ...row,
    receipt: row.status === 'SUBMITTED' ? 'R-01' : undefined,
  }));
  api.post.mockImplementation(async () => {
    row.status = 'SUBMITTED';
    return 'R-01';
  });
  const root = document.createElement('div');
  const app = createApp(TaskDetail, { id: 7, self: true, manage: false });
  const tick = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };
  try {
    app.mount(root);
    await tick();
    const submit = [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '提交并获取回执',
    )!;
    submit.click();
    await tick();
    expect(api.post).not.toHaveBeenCalled();
    const report = root.querySelector('input:not([type=checkbox])')!;
    (report as HTMLInputElement).value = 'Report-33';
    report.dispatchEvent(new Event('input'));
    const [consent, share] = root.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    );
    expect(share!.checked).toBe(false);
    consent!.checked = true;
    consent!.dispatchEvent(new Event('change'));
    await nextTick();
    submit.click();
    await tick();
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/assessment/self/answer', {
      taskId: 7,
      response: {
        answers: {},
        consent: true,
        shareResult: false,
        reportRef: 'Report-33',
      },
    });
    expect(root.textContent).toContain('R-01');
  } finally {
    app.unmount();
  }
});

it('岗位混合题分别显示机器评分和人工评价栏，独立面评仅提交主观题', async () => {
  api.get.mockResolvedValue({
    id: 8,
    title: '工作样本',
    status: 'SUBMITTED',
    kind: 'WORK_SAMPLE',
    shareResult: 0,
    versionNo: 2,
    canEvaluate: true,
    objectiveScores: { pick: 5 },
    questions: [
      {
        key: 'pick',
        prompt: '材料选择',
        format: 'SINGLE',
        choices: ['A', 'B'],
        autoScored: true,
      },
      {
        key: 'reason',
        prompt: '工作说明',
        format: 'TEXT',
        choices: [],
        autoScored: false,
        rubric: '核对依据',
      },
    ],
  });
  api.post.mockReset().mockResolvedValue(true);
  const app = createApp(TaskDetail, { id: 8, self: false, manage: false });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await new Promise((r) => setTimeout(r, 0));
    expect(root.textContent).toContain('客观题分');
    const fields = root.querySelectorAll<HTMLInputElement>(
      '[data-field="支持分数的作答证据"] input',
    );
    expect(fields.length).toBe(1);
    fields[0]!.value = '逐一核对';
    fields[0]!.dispatchEvent(new Event('input'));
    await nextTick();
    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === '提交独立面评')!
      .click();
    await new Promise((r) => setTimeout(r, 0));
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/assessment/evaluate', {
      taskId: 8,
      marks: { reason: { evidence: '逐一核对', score: 0 } },
    });
  } finally {
    app.unmount();
  }
});

it('独立复核需填写依据，保留原题分', async () => {
  api.get.mockResolvedValue({
    id: 9,
    title: '工作样本',
    status: 'REVIEWED',
    kind: 'WORK_SAMPLE',
    shareResult: 0,
    versionNo: 1,
    questions: [
      {
        key: 'reason',
        prompt: '工作说明',
        format: 'TEXT',
        choices: [],
        autoScored: false,
      },
    ],
    originalScores: { reason: 3 },
    questionScores: { reason: 3 },
    canResolveAppeal: true,
    appeal: { status: 'PENDING', reason: '请核对材料', questionKey: 'reason' },
  });
  api.post.mockReset().mockResolvedValue(true);
  const app = createApp(TaskDetail, { id: 9, self: false, manage: true });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await new Promise((r) => setTimeout(r, 0));
    const submit = [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '提交独立复核',
    )!;
    submit.click();
    await nextTick();
    expect(api.post).not.toHaveBeenCalled();
    expect(root.textContent).toContain('原始题分');
    const input = root.querySelector<HTMLInputElement>(
      '[data-field="复核依据"] input',
    )!;
    input.value = '核对原工作样本后维持';
    input.dispatchEvent(new Event('input'));
    await nextTick();
    submit.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/assessment/appeal/resolve', {
      taskId: 9,
      decision: 'UPHELD',
      note: '核对原工作样本后维持',
      revisedScore: undefined,
    });
  } finally {
    app.unmount();
  }
});

it('查看冻结的实操题本时显示来源版本、题号、案例材料和候选人作品编号', async () => {
  api.get.mockResolvedValue({
    id: 21,
    kind: 'WORK_SAMPLE',
    status: 'SUBMITTED',
    title: '岗位实操',
    versionNo: 4,
    sourceBankId: 15,
    drawn: true,
    questions: [
      {
        key: 'case7',
        format: 'ARCHIVE_REF',
        prompt: '复核样件',
        choices: [],
        materialRef: 'CASE-007',
      },
    ],
    answers: { case7: ['WORK-102'] },
    shareResult: 0,
  });
  const app = createApp(TaskDetail, { id: 21, self: false, manage: true });
  const root = document.createElement('div');
  try {
    app.mount(root);
    await new Promise((r) => setTimeout(r, 0));
    for (const value of [
      '题库 #15',
      '冻结抽题',
      'case7',
      'CASE-007',
      'WORK-102',
    ])
      expect(root.textContent).toContain(value);
    expect(root.querySelector('a')).toBeNull();
  } finally {
    app.unmount();
  }
});
