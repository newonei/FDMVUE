<script setup lang="ts">
import type { ExitBpmProof } from '#/api/fdmhrm/exit-bpm';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button } from 'ant-design-vue';

import { bpmHandoffLabels, sharedExitBpm } from '#/api/fdmhrm/exit-bpm';

const props = defineProps<{ caseId: number }>();
const { hasAccessByCodes } = useAccess();
const visible = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:query']));
const busy = ref(false);
const loadError = ref('');
const rows = ref<ExitBpmProof[]>([]);
let version = 0;
async function load() {
  const token = ++version;
  rows.value = [];
  loadError.value = '';
  busy.value = false;
  if (!visible.value) return;
  busy.value = true;
  try {
    const r = await sharedExitBpm(props.caseId);
    if (token === version) rows.value = r;
  } catch (error) {
    if (token === version)
      loadError.value =
        error instanceof Error ? error.message : '共享回执读取失败';
  } finally {
    if (token === version) busy.value = false;
  }
}
watch([() => props.caseId, visible], load, { immediate: true, flush: 'sync' });
onBeforeUnmount(() => version++);
</script>
<template>
  <section v-if="visible" class="my-5" aria-label="员工共享审批回执">
    <div class="mb-2 flex items-center gap-3">
      <h3 class="font-semibold">员工共享的普通审批交接</h3>
      <Button size="small" :loading="busy" @click="load">刷新已共享记录</Button>
    </div>
    <Alert v-if="loadError" type="error" :message="loadError" show-icon />
    <p v-else-if="!busy && !rows.length">
      员工尚未向本单分享审批记录。可由本人在「人事工作台 → 离职审批交接」核对。
    </p>
    <ul v-else class="divide-y">
      <li v-for="r in rows" :key="`${r.taskId}-${r.revision}`" class="py-2">
        {{ r.sharedAt }} · 普通审批任务 {{ r.taskId }} ·
        {{ bpmHandoffLabels[r.status] }} · 依据 {{ r.evidenceRef }} · 第
        {{ r.revision }} 版
      </li>
    </ul>
  </section>
</template>
