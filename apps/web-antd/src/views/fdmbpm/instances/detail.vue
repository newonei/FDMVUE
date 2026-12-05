<script setup lang="ts">
import type { Component } from 'vue';

import type { BpmProcessInstanceApi } from '#/api/bpm/processInstance';

import { defineAsyncComponent, ref, watch } from 'vue';

import { BpmProcessInstanceStatus } from '@vben/constants';
import { useUserStore } from '@vben/stores';

import { requestClient } from '#/api/request';
import ApprovalReminderButton from '#/components/approval-reminder/ApprovalReminderButton.vue';

defineOptions({ name: 'BpmProcessInstanceDetail' });

const props = defineProps<{
  activityId?: string;
  id: string;
  taskId?: string;
}>();

const officialDetail = import.meta.glob<Component>(
  '../../bpm/processInstance/detail/index.vue',
  { import: 'default' },
);
const ProcessInstanceDetail = defineAsyncComponent(
  officialDetail['../../bpm/processInstance/detail/index.vue']!,
);

const user = useUserStore();
const canRemind = ref(false);

watch(
  () => props.id,
  async (id, _previous, onCleanup) => {
    canRemind.value = false;
    if (!id || !user.userInfo?.id) return;
    let active = true;
    onCleanup(() => (active = false));
    try {
      const instance =
        await requestClient.get<BpmProcessInstanceApi.ProcessInstance | null>(
          '/bpm/process-instance/get',
          { params: { id }, silent: true },
        );
      if (active && instance?.status === BpmProcessInstanceStatus.RUNNING) {
        canRemind.value = instance.startUser?.id === user.userInfo?.id;
      }
    } catch {
      // The original detail page handles its own read errors.
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div v-if="canRemind" class="flex justify-end px-4 pt-3">
      <ApprovalReminderButton
        :approval-id="id"
        button-type="default"
        source="BPM"
      />
    </div>
    <ProcessInstanceDetail
      :id="id"
      :task-id="taskId"
      :activity-id="activityId"
    />
  </div>
</template>
