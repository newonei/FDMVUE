import type { Version } from '#/api/fdmhrm/assessment';

import { createApp, defineComponent, h, nextTick } from 'vue';

import { beforeEach, expect, it, vi } from 'vitest';

import BankEditor from './BankEditor.vue';
import TaskDetail from './TaskDetail.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    Popconfirm: shared.Space,
    InputNumber: defineComponent({
      props: ['value', 'max', 'min'],
      emits: ['update:value'],
      setup:
        (props, { emit }) =>
        () =>
          h('input', {
            type: 'number',
            value: props.value,
            min: props.min,
            max: props.max,
            onInput: (e: Event) =>
              emit(
                'update:value',
                (e.target as HTMLInputElement).valueAsNumber,
              ),
          }),
    }),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (props, { emit }) =>
        () =>
          h(
            'select',
            {
              value: props.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            props.options?.map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          ),
    }),
    message: { ...shared.message, warning: vi.fn() },
  };
});
const directory = { companies: [], departments: [], posts: [], scopes: [] };
const version: Version = {
  id: 7,
  bankId: 4,
  companyId: 1,
  deptId: 2,
  postId: 3,
  versionNo: 1,
  status: 'PUBLISHED',
  kind: 'WORK_SAMPLE',
  source: '自编',
  title: '证据核查',
  purpose: '岗位工作样本',
  questions: [
    {
      key: 'method',
      format: 'CASE',
      prompt: '核对办法',
      choices: [],
      rubric: '依证据给分',
    },
    {
      key: 'pick',
      format: 'SINGLE',
      prompt: '选来源',
      choices: ['A', 'B'],
      correctChoices: ['A'],
      maxScore: 8,
    },
  ],
};
function input(element: HTMLInputElement, value: string) {
  element.value = value;
  element.dispatchEvent(new Event('input'));
}
function button(root: HTMLElement, text: string) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  )!;
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset().mockResolvedValue(true);
});

it('从原版本打开题库，将历史岗位题改为 0–2、保留同卷其他题的满分', async () => {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/version') ? version : directory,
  );
  const host = document.createElement('div');
  const app = createApp(BankEditor, { version });
  try {
    app.mount(host);
    const fields = () => [
      ...host.querySelectorAll<HTMLInputElement>('input[type="number"]'),
    ];
    await vi.waitFor(() => expect(fields()).toHaveLength(2));
    expect(fields().map((i) => i.value)).toEqual(['5', '8']);
    input(fields()[0]!, '2');
    await nextTick();
    expect(host.textContent).toContain('0 至 2 分的人工评分标尺');
    button(host, '确认保存').click();
    await vi.waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/fdmhrm/assessment/revision', {
        bankId: 4,
        version: expect.objectContaining({
          questions: [
            expect.objectContaining({ key: 'method', maxScore: 2 }),
            expect.objectContaining({
              key: 'pick',
              maxScore: 8,
              correctChoices: ['A'],
            }),
          ],
        }),
      }),
    );
  } finally {
    app.unmount();
  }
});

it('冻结满分约束人工阅卷及独立改分，显示原总分和当前总分', async () => {
  const detail = {
    ...version,
    shareResult: 0,
    questions: [
      { ...version.questions![0]!, maxScore: 2 },
      { ...version.questions![1]!, autoScored: true },
    ],
    canEvaluate: true,
    status: 'SUBMITTED',
    objectiveScores: { pick: 8 },
  };
  api.get.mockResolvedValue(detail);
  const host = document.createElement('div');
  const app = createApp(TaskDetail, { id: 12, self: false, manage: true });
  try {
    app.mount(host);
    await vi.waitFor(() =>
      expect(host.querySelector('input[type="number"]')).toBeTruthy(),
    );
    const mark = host.querySelector<HTMLInputElement>('input[type="number"]')!;
    expect(mark.max).toBe('2');
    expect(host.textContent).toMatch(/客观题分\s*8 \/ 8/);
    input(mark, '3');
    input(
      host.querySelector<HTMLInputElement>(
        '[data-field="支持分数的作答证据"] input',
      )!,
      '有依据',
    );
    await nextTick();
    button(host, '提交独立面评').click();
    expect(api.post).not.toHaveBeenCalled();
    input(mark, '2');
    await nextTick();
    api.get.mockResolvedValue({
      ...detail,
      canEvaluate: false,
      status: 'REVIEWED',
      originalScores: { method: 1.5, pick: 8 },
      questionScores: { method: 1.5, pick: 8 },
      originalTotal: 9.5,
      scoreTotal: 9.5,
      maximumTotal: 10,
      canResolveAppeal: true,
      appeal: { questionKey: 'method', reason: '核查依据', status: 'PENDING' },
    });
    button(host, '提交独立面评').click();
    await vi.waitFor(() =>
      expect(host.textContent).toContain('当前总分 9.5 / 10'),
    );
    expect(api.post).toHaveBeenCalledWith('/fdmhrm/assessment/evaluate', {
      taskId: 12,
      marks: { method: { score: 2, evidence: '有依据' } },
    });
    const select = host.querySelector<HTMLSelectElement>(
      '[data-field="独立复核结果"] select',
    )!;
    select.value = 'AMENDED';
    select.dispatchEvent(new Event('change'));
    await nextTick();
    const revised = host.querySelector<HTMLInputElement>(
      '[data-field="复核题分（0–2）"] input',
    )!;
    expect(revised.max).toBe('2');
    input(revised, '3');
    input(
      host.querySelector<HTMLInputElement>('[data-field="复核依据"] input')!,
      '核验后改分',
    );
    await nextTick();
    button(host, '提交独立复核').click();
    expect(api.post).toHaveBeenCalledTimes(1);
    input(revised, '2');
    api.get.mockResolvedValue({
      ...detail,
      canEvaluate: false,
      status: 'REVIEWED',
      originalScores: { method: 1.5, pick: 8 },
      questionScores: { method: 2, pick: 8 },
      originalTotal: 9.5,
      scoreTotal: 10,
      maximumTotal: 10,
    });
    await nextTick();
    button(host, '提交独立复核').click();
    await vi.waitFor(() => expect(host.textContent).toContain('原总分 9.5'));
    expect(api.post).toHaveBeenLastCalledWith(
      '/fdmhrm/assessment/appeal/resolve',
      {
        taskId: 12,
        decision: 'AMENDED',
        revisedScore: 2,
        note: '核验后改分',
      },
    );
  } finally {
    app.unmount();
  }
});
