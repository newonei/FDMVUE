<script setup lang="ts">
import type {
  RecheckStatus,
  RecheckTask,
} from '#/api/fdmhrm/recruitment-recheck';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Button, Select } from 'ant-design-vue';

import { getRecheckInbox } from '#/api/fdmhrm/recruitment-recheck';

import RecheckHistory from './RecheckHistory.vue';
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const detail = ref<number>();
const errorMessage = ref('');
const page = ref(1);
const rows = ref<RecheckTask[]>([]);
const status = ref<RecheckStatus>('RETURNED');
const total = ref(0);
let seq = 0;
async function load(n = 1) {
  const v = ++seq;
  page.value = n;
  detail.value = undefined;
  errorMessage.value = '';
  rows.value = [];
  total.value = 0;
  busy.value = true;
  try {
    const r = await getRecheckInbox({
      status: status.value,
      pageNo: n,
      pageSize: 20,
    });
    if (v === seq) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (v === seq)
      errorMessage.value =
        error instanceof Error ? error.message : '补核待办读取失败';
  } finally {
    if (v === seq) busy.value = false;
  }
}
watch(status, () => load(), { immediate: true, flush: 'sync' });
onBeforeUnmount(() => {
  seq++;
});
</script>
<template>
  <section class="my-4 rounded border p-3">
    <h3>我的面试补核</h3>
    <label>办理状态<Select
        v-model:value="status"
        aria-label="补核办理状态"
        :options="[
          { value: 'RETURNED', label: '待补核' },
          { value: 'VERIFIED', label: '已核验' },
        ]"
        class="mx-2 min-w-24"
    /></label>
    <Button @click="load(page)">刷新待办</Button><Button @click="emit('close')">收起待办</Button>
    <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
    <ul class="my-2">
      <li v-for="t in rows" :key="t.id" class="my-1">
        {{ t.period }} · 岗位 #{{ t.postId }} · 第 {{ t.roundNo }} 轮 · 面试 #{{
          t.interviewId
        }}
        · {{ t.kind === 'RESCHEDULE' ? '改期' : '未到' }} · {{ t.note }}
        <Button @click="detail = t.id">
          {{ t.status === 'RETURNED' ? '办理补核' : '查看核验记录' }}
        </Button>
      </li>
    </ul>
    <p v-if="!busy && !rows.length && !errorMessage">
      当前状态没有分派给我的场次。
    </p>
    <div v-if="total > 20">
      <Button :disabled="page === 1" @click="load(page - 1)">上一页</Button> 第
      {{ page }} 页
      <Button :disabled="page * 20 >= total" @click="load(page + 1)">
        下一页
      </Button>
    </div>
    <RecheckHistory v-if="detail" :id="detail" @verified="load(page)" />
  </section>
</template>
