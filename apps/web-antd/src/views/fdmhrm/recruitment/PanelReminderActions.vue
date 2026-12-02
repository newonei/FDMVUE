<script setup lang="ts">
import type { MissingReviewer } from '#/api/fdmhrm/panel-reminder';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { missingReviewers, remindReviewer } from '#/api/fdmhrm/panel-reminder';
const props = defineProps<{ interviewId: number }>();
const busy = ref(false);
const message = ref('');
const rows = ref<MissingReviewer[]>([]);
const show = ref(false);
let generation = 0;
function reset() {
  generation++;
  rows.value = [];
  message.value = '';
  show.value = false;
  busy.value = false;
}
watch(() => props.interviewId, reset, { flush: 'sync' });
onBeforeUnmount(reset);
async function read() {
  const seq = ++generation;
  busy.value = true;
  show.value = true;
  rows.value = [];
  message.value = '';
  try {
    const items = await missingReviewers(props.interviewId);
    if (seq === generation) rows.value = items;
  } catch (error) {
    if (seq === generation)
      message.value =
        error instanceof Error ? error.message : '未能读取缺评名单。';
  } finally {
    if (seq === generation) busy.value = false;
  }
}
async function remind(id: number) {
  if (busy.value) return;
  const seq = generation;
  busy.value = true;
  message.value = '';
  try {
    await remindReviewer(props.interviewId, id);
    if (seq !== generation) return;
    await read();
  } catch (error) {
    if (seq === generation)
      message.value =
        error instanceof Error
          ? error.message
          : '待办未确认，请刷新名单后重试。';
  } finally {
    if (seq === generation) busy.value = false;
  }
}
</script>
<template>
  <section class="my-3">
    <Button :disabled="busy" @click="read">
      {{ show ? '刷新缺评名单' : '会后缺评催办' }}
    </Button>
    <p v-if="message" role="alert">{{ message }}</p>
    <template v-if="show">
      <p>按已到场和排定结束时间核对，列出仍可提交本场独立面评的面试官。</p>
      <p v-if="!busy && !rows.length && !message">
        当前没有可催办的缺评面试官。
      </p>
      <ul>
        <li v-for="member in rows" :key="member.id">
          {{ member.name }}（#{{ member.id }}）
          <span v-if="member.alreadyReminded">已列入本人待办</span>
          <Button v-else :disabled="busy" @click="remind(member.id)">
            登记站内催办
          </Button>
        </li>
      </ul>
    </template>
  </section>
</template>
