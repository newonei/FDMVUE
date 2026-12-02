<script setup lang="ts">
import type { DayFeedback } from '#/api/fdmhrm/attendance-feedback';

import { ref, watch } from 'vue';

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

import {
  answerDayFeedback,
  attendanceFeedbackInbox,
} from '#/api/fdmhrm/attendance-feedback';

import DayFeedbackItem from './DayFeedbackItem.vue';
const props = defineProps<{ periodId: number }>();
const errorMessage = ref('');
const loading = ref(false);
const open = ref(false);
const page = ref(1);
const rows = ref<DayFeedback[]>([]);
const status = ref('PENDING');
const total = ref(0);
const busy = ref(false);
const note = ref('');
const selected = ref<DayFeedback>();
let epoch = 0;
const options = [
  { value: 'PENDING', label: '待答复' },
  { value: 'ANSWERED', label: '已答复' },
  { value: 'RECORDED', label: '员工签认' },
];
async function load(n = 1) {
  const i = ++epoch;
  loading.value = true;
  page.value = n;
  errorMessage.value = '';
  selected.value = undefined;
  rows.value = [];
  total.value = 0;
  try {
    const res = await attendanceFeedbackInbox(props.periodId, n, status.value);
    if (i === epoch) {
      rows.value = res.list;
      total.value = res.total;
    }
  } catch (error) {
    if (i === epoch)
      errorMessage.value =
        error instanceof Error ? error.message : '员工核对记录读取失败';
  } finally {
    if (i === epoch) loading.value = false;
  }
}
watch(
  () => [props.periodId, open.value],
  () => {
    if (open.value) void load();
    else {
      epoch++;
      selected.value = undefined;
      errorMessage.value = '';
    }
  },
);
function inspect(f: DayFeedback) {
  selected.value = f;
  note.value = '';
  errorMessage.value = '';
}
async function save() {
  const f = selected.value;
  if (!f || !note.value.trim() || busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    await answerDayFeedback(
      props.periodId,
      f.id,
      f.currentRevision,
      note.value.trim(),
    );
    await load(page.value);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '答复提交失败';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Button @click="open = true">员工日考勤核对</Button>
  <Modal v-model:open="open" title="员工日考勤核对" :footer="null" :width="720">
    <Space wrap class="mb-3">
      <Select
        v-model:value="status"
        :options="options"
        aria-label="核对状态"
        style="min-width: 120px"
        @change="load()"
      />
      <Button :loading="loading" @click="load(page)">刷新</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon />
    <Empty
      v-if="!loading && !errorMessage && !rows.length"
      description="当前账期没有对应的员工核对记录"
    />
    <ul class="space-y-3">
      <li v-for="f in rows" :key="f.id" class="rounded border p-3">
        <DayFeedbackItem :feedback="f" :period-id="periodId" />
        <Button
          v-if="
            f.status === 'PENDING' ||
            (f.status === 'ANSWERED' &&
              f.currentRevision !== f.answeredDayRevision)
          "
          @click="inspect(f)"
        >
          核对并答复
        </Button>
        <div v-if="selected?.id === f.id" class="mt-2 space-y-2">
          <p>
            正在核对日版
            {{
              f.currentRevision
            }}。考勤数值从日记录维护；补卡仍需原申请获批后核销。
          </p>
          <label :for="`attendance-answer-${f.id}`">核验结果及依据</label>
          <Textarea
            :id="`attendance-answer-${f.id}`"
            v-model:value="note"
            :rows="3"
            :maxlength="600"
          />
          <Button
            type="primary"
            :loading="busy"
            :disabled="!note.trim()"
            @click="save"
          >
            保存答复
          </Button>
        </div>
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
  </Modal>
</template>
