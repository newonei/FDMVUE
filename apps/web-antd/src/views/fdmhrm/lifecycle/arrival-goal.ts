import type { Ref } from 'vue';

import type {
  ArrivalGoalPreview,
  ArrivalGoalSelection,
} from '#/api/fdmhrm/lifecycle';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { getArrivalGoal } from '#/api/fdmhrm/lifecycle';

export function useArrivalGoal(
  task: () => number | undefined,
  date: () => string,
  goal: Ref<string>,
) {
  const preview = ref<ArrivalGoalPreview>();
  const loadError = ref('');
  const loading = ref(false);
  let edited = false;
  let previousTask: number | undefined;
  let request = 0;
  function edit(value: string) {
    edited = true;
    goal.value = value;
  }
  function adopt() {
    if (preview.value?.defaultProbationGoal) {
      goal.value = preview.value.defaultProbationGoal;
      edited = false;
    }
  }
  async function reload() {
    const startDate = date();
    const taskId = task();
    const version = ++request;
    if (taskId !== previousTask) {
      edited = false;
      previousTask = taskId;
    }
    if (!edited && taskId) goal.value = '';
    preview.value = undefined;
    loadError.value = '';
    loading.value = false;
    if (!taskId || !startDate) return;
    loading.value = true;
    try {
      const data = await getArrivalGoal(taskId, startDate);
      if (version !== request) return;
      if (
        data.taskId !== taskId ||
        data.startDate !== startDate ||
        (!!data.defaultProbationGoal &&
          (!data.templateId || !data.templateRevision))
      )
        throw new Error('返回的模板与当前报到任务或日期不符，请重新读取。');
      preview.value = data;
      if (!edited) adopt();
    } catch (error) {
      if (version === request)
        loadError.value =
          error instanceof Error
            ? error.message
            : '读取试用目标失败，请重新读取。';
    } finally {
      if (version === request) loading.value = false;
    }
  }
  watch([task, date], reload, { immediate: true, flush: 'sync' });
  onScopeDispose(() => {
    request++;
  });
  const selection = computed<ArrivalGoalSelection | undefined>(() => {
    const matched = preview.value;
    if (!matched) return;
    if (!matched.defaultProbationGoal) return { mode: 'MANUAL' };
    if (!matched.templateId || !matched.templateRevision) return;
    return {
      mode:
        goal.value.trim() === matched.defaultProbationGoal.trim()
          ? 'TEMPLATE'
          : 'OVERRIDE',
      templateId: matched.templateId,
      templateRevision: matched.templateRevision,
    };
  });
  return { preview, loading, error: loadError, selection, edit, adopt, reload };
}
