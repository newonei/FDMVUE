import type { ArrivalGoalPreview } from '#/api/fdmhrm/lifecycle';

import { effectScope, ref } from 'vue';

import { expect, it, vi } from 'vitest';

import { useArrivalGoal } from './arrival-goal';
const http = vi.hoisted(() => ({ getArrivalGoal: vi.fn() }));
vi.mock('#/api/fdmhrm/lifecycle', () => http);

function result(day: string, id = 7): ArrivalGoalPreview {
  return {
    taskId: id,
    startDate: day,
    defaultProbationGoal: `任务-${id}-${day}`,
    templateId: 3,
    templateRevision: 2,
    templateName: '客服试用',
    sourceRef: 'HR-1',
  };
}
it('只采纳当前报到日的模板，读取期间保留手写目标，切换人员清除前一人资料', async () => {
  const date = ref('2026-01-01');
  const task = ref(7);
  const goal = ref('');
  const fetches: ((v: ArrivalGoalPreview) => void)[] = [];
  http.getArrivalGoal.mockImplementation(
    () =>
      new Promise<ArrivalGoalPreview>((resolve) => {
        fetches.push(resolve);
      }),
  );
  const scope = effectScope();
  try {
    const form = scope.run(() =>
      useArrivalGoal(
        () => task.value,
        () => date.value,
        goal,
      ),
    )!;
    date.value = '2026-02-01';
    form.edit('按本人当前安排调整');
    fetches[0]!(result('2026-01-01'));
    await Promise.resolve();
    expect(form.selection.value).toBeUndefined();
    fetches[1]!(result('2026-02-01'));
    await Promise.resolve();
    expect(form.selection.value?.mode).toBe('OVERRIDE');
    expect(goal.value).toBe('按本人当前安排调整');
    form.adopt();
    expect(form.selection.value?.mode).toBe('TEMPLATE');
    task.value = 9;
    expect(goal.value).toBe('');
    expect(form.selection.value).toBeUndefined();
    fetches[2]!(result('2026-02-01', 9));
    await Promise.resolve();
    expect(form.preview.value?.taskId).toBe(9);
  } finally {
    scope.stop();
  }
});
it('读取失败不会被作为没有目标模板，手填和刷新后可继续', async () => {
  http.getArrivalGoal
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce({
      ...result('2026-01-01'),
      defaultProbationGoal: null,
      templateId: null,
      templateRevision: null,
    });
  const goal = ref('');
  const scope = effectScope();
  try {
    const form = scope.run(() =>
      useArrivalGoal(
        () => 7,
        () => '2026-01-01',
        goal,
      ),
    )!;
    await Promise.resolve();
    expect(form.error.value).toContain('连接中断');
    form.edit('入职辅导计划');
    expect(form.selection.value).toBeUndefined();
    await form.reload();
    expect(form.selection.value).toEqual({ mode: 'MANUAL' });
    expect(goal.value).toBe('入职辅导计划');
  } finally {
    scope.stop();
  }
});
