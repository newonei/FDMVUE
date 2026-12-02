<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { Alert, Button, Input, InputNumber, Modal } from 'ant-design-vue';

import {
  getOpportunityLimit,
  saveOpportunityLimit,
} from '#/api/fdmhrm/growth-resources';
const props = defineProps<{ id: number }>();
const emit = defineEmits<{ close: [] }>();
const capacity = ref<number>();
const minutes = ref<number>();
const skill = ref('');
const endsOn = ref('');
const startsOn = ref('');
const validWindow = computed(
  () =>
    (!startsOn.value && !endsOn.value) ||
    (!!startsOn.value && !!endsOn.value && startsOn.value <= endsOn.value),
);
const revision = ref(0);
const busy = ref(false);
const ready = ref(false);
const error = ref('');
async function load() {
  busy.value = true;
  ready.value = false;
  error.value = '';
  try {
    const r = await getOpportunityLimit(props.id);
    capacity.value = r.capacity;
    minutes.value = r.weeklyMinutes;
    startsOn.value = r.startsOn ?? '';
    endsOn.value = r.endsOn ?? '';
    skill.value = r.skill ?? '';
    revision.value = r.revision ?? 0;
    ready.value = true;
  } catch {
    error.value = '未能读取机会名额。';
  } finally {
    busy.value = false;
  }
}
onMounted(load);
async function save() {
  if (
    !validWindow.value ||
    !ready.value ||
    busy.value ||
    capacity.value === null ||
    capacity.value === undefined ||
    !minutes.value ||
    !skill.value.trim()
  )
    return;
  busy.value = true;
  error.value = '';
  try {
    await saveOpportunityLimit({
      opportunityId: props.id,
      capacity: capacity.value,
      weeklyMinutes: minutes.value,
      skill: skill.value.trim(),
      expectedRevision: revision.value,
      ...(startsOn.value
        ? { startsOn: startsOn.value, endsOn: endsOn.value }
        : {}),
    });
    emit('close');
  } catch {
    error.value = '保存未确认，请核对已占名额或重新载入当前版本。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    :open="true"
    title="成长机会名额"
    :confirm-loading="busy"
    :ok-button-props="{
      disabled:
        !validWindow || !ready || capacity == null || !minutes || !skill.trim(),
    }"
    @ok="save"
    @cancel="emit('close')"
  >
    <p>待甄选、已入选及已开始的报名占用名额。撤回或未入选后释放名额。</p>
    <div class="my-2">
      <label>总名额<InputNumber
          v-model:value="capacity"
          :min="0"
          :max="10000"
          :precision="0"
      /></label>
    </div>
    <div class="my-2">
      <label>预计每周投入（分钟）<InputNumber
          v-model:value="minutes"
          :min="1"
          :max="10080"
          :precision="0"
      /></label>
    </div>
    <label>实践能力项<Input
        v-model:value="skill"
        :maxlength="120"
        placeholder="例如利润归因"
    /></label>
    <div class="my-2">
      <label>核实活动开始日 <input type="date" v-model="startsOn" /></label>
      <label>结束日 <input type="date" v-model="endsOn" /></label>
    </div>
    <p>
      起止日可一并留空。期间内每周按登记用时核对，已有报名须由本人确认调整后的安排。
    </p>
    <p v-if="!validWindow">请同时填写起止日，并确保结束日不早于开始日。</p>
    <Alert v-if="error" type="warning" :message="error" /><Button
      v-if="error"
      @click="load"
    >
      重新载入
    </Button>
  </Modal>
</template>
