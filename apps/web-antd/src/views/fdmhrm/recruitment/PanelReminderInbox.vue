<script setup lang="ts">
import type { PanelTodo } from '#/api/fdmhrm/panel-reminder';
import type { RecruitingRow } from '#/api/fdmhrm/recruitment';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import { Button, Pagination } from 'ant-design-vue';

import {
  myPanelReminders,
  openPanelReminder,
} from '#/api/fdmhrm/panel-reminder';

import TalentPanel from './TalentPanel.vue';
const me = useUserStore();
const actor = computed(() => me.userInfo?.id ?? me.userInfo?.userId);
const completed = ref(false);
const page = ref(1);
const total = ref(0);
const rows = ref<PanelTodo[]>([]);
const selected = ref<RecruitingRow>();
const busy = ref(false);
const err = ref('');
let opening = 0;
let version = 0;
const emptyDirectory = {
  companies: [],
  departments: [],
  posts: [],
  scopes: [],
};
function reset() {
  version++;
  opening++;
  rows.value = [];
  selected.value = undefined;
  total.value = 0;
  err.value = '';
  busy.value = false;
}
async function load() {
  const seq = ++version;
  opening++;
  busy.value = true;
  err.value = '';
  try {
    const result = await myPanelReminders(completed.value, page.value);
    if (seq !== version) return;
    rows.value = result.list;
    total.value = result.total;
    if (
      selected.value &&
      !rows.value.some((r) => r.interviewId === selected.value?.id)
    )
      selected.value = undefined;
  } catch (error) {
    if (seq === version) {
      rows.value = [];
      selected.value = undefined;
      total.value = 0;
      err.value = error instanceof Error ? error.message : '读取失败';
    }
  } finally {
    if (seq === version) busy.value = false;
  }
}
watch(
  [actor, completed],
  () => {
    reset();
    if (page.value === 1) void load();
    else page.value = 1;
  },
  { immediate: true, flush: 'sync' },
);
watch(
  page,
  () => {
    reset();
    void load();
  },
  { flush: 'sync' },
);
onBeforeUnmount(reset);
async function open(id: number) {
  const seq = ++opening;
  err.value = '';
  selected.value = undefined;
  try {
    const r = await openPanelReminder(id);
    if (seq !== opening) return;
    selected.value = {
      id: r.interviewId,
      company_id: r.companyId,
      dept_id: r.deptId,
      status: r.interviewStatus,
      title: `第 ${r.roundNo} 轮`,
    };
  } catch (error) {
    if (seq === opening) {
      const before = version;
      await load();
      if (version === before + 1)
        err.value =
          error instanceof Error ? error.message : '原面评已变化，请刷新待办';
    }
  }
}
</script>
<template>
  <section aria-label="我的面评催办" class="my-3">
    <h3>我的面评催办</h3>
    <Button :disabled="!completed" @click="completed = false">待提交</Button>
    <Button :disabled="completed" @click="completed = true">已提交</Button>
    <Button :disabled="busy" @click="load">刷新待办</Button>
    <p v-if="err" role="alert">{{ err }}</p>
    <p v-if="busy">正在读取面评待办…</p>
    <p v-else-if="!err && !rows.length">当前没有此状态的面评催办。</p>
    <ul>
      <li v-for="r in rows" :key="r.id" class="mt-2">
        <strong>面试 #{{ r.interviewId }} · 第 {{ r.roundNo }} 轮</strong>
        <p>
          原场开始于 {{ r.startAt }}（北京时间） · 催办于 {{ r.requestedAt }}
        </p>
        <p v-if="r.completedAt">本人面评已于 {{ r.completedAt }} 封存</p>
        <Button v-else @click="open(r.interviewId)">办理本场独立面评</Button>
      </li>
    </ul>
    <Pagination
      v-if="total > 20"
      v-model:current="page"
      :total="total"
      :page-size="20"
      :show-size-changer="false"
    />
    <TalentPanel
      v-if="selected"
      :key="selected.id"
      mode="panel"
      :row="selected"
      :manage="false"
      :directory="emptyDirectory"
      @close="
        selected = undefined;
        load();
      "
      @saved="load"
    />
  </section>
</template>
