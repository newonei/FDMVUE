<script setup lang="ts">
import type {
  ExitBpmCase,
  ExitBpmMine,
  ExitBpmSource,
  ExitBpmTodo,
} from '#/api/fdmhrm/exit-bpm';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import { Alert, Button, Pagination, Select } from 'ant-design-vue';

import {
  bpmHandoffLabels,
  myBpmExitCases,
  myExitBpm,
  previewExitBpm,
  publishExitBpm,
  shareExitBpm,
} from '#/api/fdmhrm/exit-bpm';
const { hasAccessByCodes } = useAccess();
const canRead = computed(
  () =>
    hasAccessByCodes(['fdmhrm:workbench:self']) &&
    hasAccessByCodes(['bpm:task:query']),
);
const router = useRouter();
const cases = ref<ExitBpmCase[]>([]);
const selected = ref<number>();
const page = ref(1);
const data = ref<ExitBpmMine>();
const busy = ref(false);
const saving = ref(false);
const loadError = ref('');
const draft = ref<{ source: ExitBpmSource; task: string }>();
const active = computed(() =>
  cases.value.some((c) => c.caseId === selected.value && c.status === 'OPEN'),
);
const shared = computed(
  () => new Set(data.value?.history.map((p) => p.taskId)),
);
const latest = computed(() => {
  const seen = new Set<string>();
  return (data.value?.history ?? []).filter((r) => {
    if (seen.has(r.taskId)) return false;
    seen.add(r.taskId);
    return true;
  });
});
const names: Record<ExitBpmCase['status'], string> = {
  OPEN: '办理中',
  COMPLETED: '已办结',
  CANCELLED: '已撤销',
};
let catalog = 0;
let generation = 0;
function exitCaseOptions() {
  return cases.value.map((item) => {
    const status = names[item.status];
    return {
      value: item.caseId,
      label: `离职单 #${item.caseId} · ${item.effectiveDate} · ${status}`,
    };
  });
}
function fail(e: unknown) {
  return e instanceof Error ? e.message : '读取或登记失败，请刷新核对';
}
async function loadCases() {
  const token = ++catalog;
  ++generation;
  selected.value = undefined;
  data.value = undefined;
  cases.value = [];
  draft.value = undefined;
  loadError.value = '';
  saving.value = false;
  busy.value = false;
  if (!canRead.value) return;
  busy.value = true;
  try {
    const result = await myBpmExitCases();
    if (token === catalog) {
      cases.value = result;
      selected.value = result[0]?.caseId;
    }
  } catch (error) {
    if (token === catalog) loadError.value = fail(error);
  } finally {
    if (token === catalog && !selected.value) busy.value = false;
  }
}
async function load() {
  const token = ++generation;
  draft.value = undefined;
  data.value = undefined;
  loadError.value = '';
  saving.value = false;
  busy.value = false;
  const id = selected.value;
  if (!canRead.value || !id) return;
  busy.value = true;
  try {
    const result = await myExitBpm(id, page.value, 20);
    if (token === generation) data.value = result;
  } catch (error) {
    if (token === generation) loadError.value = fail(error);
  } finally {
    if (token === generation) busy.value = false;
  }
}
watch(canRead, loadCases, { immediate: true, flush: 'sync' });
watch(
  selected,
  () => {
    if (page.value === 1) {
      void load();
    } else {
      page.value = 1;
    }
  },
  { flush: 'sync' },
);
watch(page, load, { flush: 'sync' });
onBeforeUnmount(() => {
  ++generation;
  ++catalog;
});
function go(t: ExitBpmTodo) {
  if (canRead.value && router?.hasRoute?.('BpmProcessInstanceDetail'))
    void router.push({
      name: 'BpmProcessInstanceDetail',
      query: { id: t.processInstanceId, taskId: t.taskId },
    });
}
async function action(kind: 'preview' | 'publish' | 'share', task: string) {
  const id = selected.value;
  const token = generation;
  if (!id || saving.value || !active.value || !canRead.value) return;
  saving.value = true;
  loadError.value = '';
  try {
    if (kind === 'share') {
      await shareExitBpm(id, task);
    } else if (kind === 'preview') {
      draft.value = undefined;
      const source = await previewExitBpm(id, task);
      if (token === generation) draft.value = { task, source };
      return;
    } else {
      const d = draft.value;
      if (
        d?.task !== task ||
        !d.source.evidenceRef ||
        d.source.status === 'UNVERIFIED'
      )
        return;
      await publishExitBpm(id, task, d.source.status, d.source.evidenceRef);
    }
    if (token === generation) await load();
  } catch (error) {
    if (token === generation) loadError.value = fail(error);
  } finally {
    if (token === generation) saving.value = false;
  }
}
</script>
<template>
  <section aria-label="我的离职审批交接" class="space-y-3">
    <div class="flex items-center gap-3">
      <h3 class="font-semibold">我的离职审批交接</h3>
      <Button
        v-if="canRead"
        size="small"
        :loading="busy"
        :disabled="saving"
        @click="loadCases"
      >
        刷新离职单
      </Button>
    </div>
    <Alert v-if="loadError" type="error" :message="loadError" show-icon />
    <p v-if="!canRead">需要员工自助和 BPM 待办查询权限。</p>
    <p v-else-if="!cases.length && !busy && !loadError">
      暂无可办理或已分享记录的本人离职单。
    </p>
    <template v-else-if="cases.length">
      <Select
        v-model:value="selected"
        aria-label="选择本人离职单"
        style="min-width: 20rem"
        :options="exitCaseOptions()"
      />
      <template v-if="data">
        <template v-if="active">
          <p>
            选择分享后，离职经办人可查看任务编号和你确认的状态。审批标题、表单、意见及接替人不会出现在离职单。
          </p>
          <h4 class="font-semibold">本人普通审批待办</h4>
          <p v-if="!data.tasks.length">暂无普通审批待办。</p>
          <ul class="divide-y">
            <li
              v-for="t in data.tasks"
              :key="t.taskId"
              class="flex flex-wrap items-center gap-3 py-2"
            >
              <span>{{ t.taskName }} · {{ t.taskId }}</span>
              <Button
                v-if="!shared.has(t.taskId)"
                size="small"
                :disabled="saving"
                @click="action('share', t.taskId)"
              >
                向本单分享待办编号和状态
              </Button>
              <Button
                v-if="router?.hasRoute?.('BpmProcessInstanceDetail')"
                size="small"
                type="link"
                @click="go(t)"
              >
                到原审批办理
              </Button>
            </li>
          </ul>
          <Pagination
            v-if="data.total > 20"
            v-model:current="page"
            :page-size="20"
            :total="data.total"
            :show-size-changer="false"
          />
        </template>
        <h4 class="font-semibold">已向本单分享</h4>
        <p v-if="!latest.length">尚未分享审批记录。</p>
        <ul class="divide-y">
          <li
            v-for="r in latest"
            :key="r.taskId"
            class="flex flex-wrap items-center gap-3 py-2"
          >
            <span>{{ r.taskId }} · {{ bpmHandoffLabels[r.status] }} ·
              {{ r.sharedAt }}</span>
            <Button
              v-if="active"
              size="small"
              :disabled="saving"
              @click="action('preview', r.taskId)"
            >
              核对最新状态
            </Button>
          </li>
        </ul>
        <div v-if="draft" class="rounded border p-3">
          <p>
            分享预览 · {{ draft.task }} ·
            {{ bpmHandoffLabels[draft.source.status] }}
            <span v-if="draft.source.evidenceRef">· 依据 {{ draft.source.evidenceRef }}</span>
          </p>
          <Button
            v-if="
              draft.source.evidenceRef && draft.source.status !== 'UNVERIFIED'
            "
            :disabled="saving"
            @click="action('publish', draft.task)"
          >
            确认向本单分享核验结果
          </Button>
          <Button :disabled="saving" @click="draft = undefined">
            关闭预览
          </Button>
        </div>
      </template>
    </template>
  </section>
</template>
