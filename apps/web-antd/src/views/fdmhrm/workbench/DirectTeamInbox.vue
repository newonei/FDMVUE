<script setup lang="ts">
import type { TeamRequest } from '#/api/fdmhrm/team-inbox';

import { onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Empty,
  Modal,
  Pagination,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import { decideTeamRequest, getTeamRequests } from '#/api/fdmhrm/team-inbox';

const props = defineProps<{ focusId?: number }>();
const emit = defineEmits<{ clearFocus: []; handled: [] }>();
const page = ref(1);
const rows = ref<TeamRequest[]>([]);
const status = ref('PENDING');
const total = ref(0);
const decisionError = ref('');
const loadError = ref('');
const loading = ref(false);
const saving = ref(false);
const approve = ref(true);
const note = ref('');
const selected = ref<TeamRequest>();
const statuses = [
  { value: 'PENDING', label: '待办理' },
  { value: 'APPROVED', label: '我已批准' },
  { value: 'DECLINED', label: '我已退回' },
];
const categories: Record<string, string> = {
  LEAVE: '请假',
  OVERTIME: '加班',
  TIME_OFF: '调休',
  CLOCK_CORRECTION: '补卡',
};
let ticket = 0;
async function load(number = 1) {
  const revision = ++ticket;
  page.value = number;
  loadError.value = '';
  loading.value = true;
  rows.value = [];
  total.value = 0;
  try {
    const data = await getTeamRequests(number, status.value, props.focusId);
    if (revision === ticket) {
      rows.value = data.list;
      total.value = data.total;
    }
  } catch (error) {
    if (revision === ticket)
      loadError.value =
        error instanceof Error ? error.message : '直属团队待办读取失败';
  } finally {
    if (revision === ticket) loading.value = false;
  }
}
function open(item: TeamRequest, agree: boolean) {
  selected.value = item;
  approve.value = agree;
  note.value = '';
  decisionError.value = '';
}
async function save() {
  const item = selected.value;
  const resolution = note.value.trim();
  if (!item?.reviewKey || !resolution || saving.value) return;
  saving.value = true;
  try {
    await decideTeamRequest(item.id, item.reviewKey, approve.value, resolution);
    selected.value = undefined;
    await load();
    emit('handled');
  } catch (error) {
    decisionError.value =
      error instanceof Error ? error.message : '办理失败，请刷新待办后重新核对';
  } finally {
    saving.value = false;
  }
}
watch(
  () => props.focusId,
  (value) => {
    if (value !== undefined) status.value = 'PENDING';
    void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  ticket++;
});
</script>
<template>
  <Space wrap class="mb-3">
    <Button v-if="focusId" @click="emit('clearFocus')">
      事项 #{{ focusId }} · 查看全部待办
    </Button>
    <Select
      v-model:value="status"
      :options="statuses"
      aria-label="直属团队办理状态"
      style="min-width: 125px"
      @change="load()"
    />
    <Button :loading="loading" @click="load()">刷新待办</Button>
  </Space>
  <Alert v-if="loadError" type="error" :message="loadError" show-icon />
  <Empty
    v-else-if="!loading && !rows.length"
    description="当前范围内没有直属员工的对应申请"
  />
  <ul v-else class="grid gap-3 md:grid-cols-2">
    <li v-for="row in rows" :key="row.id" class="rounded border p-3">
      <strong>{{ row.employeeName }} · {{ categories[row.category] }}</strong>
      <p>{{ row.deptName }} / {{ row.postName }}</p>
      <p>
        {{ row.dateFrom }} 至 {{ row.dateTo
        }}<span v-if="row.minutes">&#12288;{{ row.minutes }} 分钟</span>
      </p>
      <p class="whitespace-pre-wrap break-words">{{ row.detail }}</p>
      <p v-if="row.resolution" class="whitespace-pre-wrap break-words">
        办理意见&#12288;{{ row.resolution }}
      </p>
      <Space v-if="row.status === 'PENDING' && row.reviewKey">
        <Button type="primary" @click="open(row, true)">批准</Button>
        <Button @click="open(row, false)">退回</Button>
      </Space>
    </li>
  </ul>
  <Pagination
    v-if="total > 15"
    :current="page"
    :total="total"
    :page-size="15"
    :show-size-changer="false"
    @change="load"
  />
  <Modal
    :open="!!selected"
    :title="approve ? '批准直属员工申请' : '退回直属员工申请'"
    ok-text="确认办理"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: !note.trim() }"
    @cancel="selected = undefined"
    @ok="save"
  >
    <p v-if="selected">
      {{ selected.employeeName }} · {{ categories[selected.category] }} ·
      {{ selected.dateFrom }} 至 {{ selected.dateTo }}
    </p>
    <label for="team-request-resolution">办理意见</label>
    <Textarea
      id="team-request-resolution"
      v-model:value="note"
      :maxlength="1000"
      :rows="3"
    />
    <Alert
      v-if="decisionError"
      type="error"
      :message="decisionError"
      show-icon
    />
  </Modal>
</template>
