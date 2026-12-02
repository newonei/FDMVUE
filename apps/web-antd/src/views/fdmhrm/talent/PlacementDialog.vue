<script setup lang="ts">
import type { TalentApplication } from '#/api/fdmhrm/talent';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  placementAssignments,
  placementMentors,
  recordPlacement,
} from '#/api/fdmhrm/talent';

const props = defineProps<{ entry: TalentApplication }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const mentoring = computed(() => props.entry.type === 'MENTOR');
const dates = ref<Awaited<ReturnType<typeof placementAssignments>>>([]);
const mentors = ref<Awaited<ReturnType<typeof placementMentors>>>([]);
const assignmentId = ref<number>();
const mentorId = ref<number>();
const start = ref(dayjs().format('YYYY-MM-DD'));
const refNo = ref('');
const loading = ref(false);
const error = ref('');
const selected = computed(() =>
  dates.value.find((row) => row.id === assignmentId.value),
);
let seq = 0;
function assignmentOptions() {
  return dates.value.map((date) => {
    const kind = date.kind === 'PRIMARY' ? '主岗' : '兼岗';
    return {
      value: date.id,
      label: `${kind} · ${date.startDate} · #${date.id}`,
    };
  });
}
async function findMentors(term = '') {
  const ticket = ++seq;
  if (!start.value) {
    mentors.value = [];
    return;
  }
  error.value = '';
  try {
    const found = await placementMentors(props.entry.id, start.value, term);
    if (ticket === seq) mentors.value = found;
  } catch {
    if (ticket === seq) error.value = '导师任职查询失败';
  }
}
onMounted(async () => {
  if (mentoring.value) await findMentors();
  else {
    try {
      dates.value = await placementAssignments(props.entry.id);
    } catch {
      error.value = '实际任职加载失败，请重新打开';
    }
  }
});
watch(start, () => {
  if (mentoring.value) {
    mentorId.value = undefined;
    mentors.value = [];
    void findMentors();
  }
});
async function save() {
  const day = mentoring.value ? start.value : selected.value?.startDate;
  if (
    !day ||
    !refNo.value.trim() ||
    (mentoring.value && !mentorId.value) ||
    loading.value
  ) {
    message.warning('请核对实际任职或导师、日期及凭证');
    return;
  }
  loading.value = true;
  try {
    await recordPlacement({
      applicationId: props.entry.id,
      startedOn: day,
      assignmentId: mentoring.value ? undefined : assignmentId.value,
      mentorEmployeeId: mentoring.value ? mentorId.value : undefined,
      sourceRef: refNo.value.trim(),
    });
    message.success('已登记实际结果');
    emit('saved');
  } finally {
    loading.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="mentoring ? '核验实际带教' : '核验实际到岗'"
    :confirm-loading="loading"
    @ok="save"
    @cancel="emit('close')"
  >
    <p>{{ entry.employeeName }} · {{ entry.title }}</p>
    <Form layout="vertical">
      <template v-if="mentoring">
        <FormItem label="带教开始日">
          <DatePicker v-model:value="start" value-format="YYYY-MM-DD" />
        </FormItem>
        <FormItem label="实际导师">
          <Select
            v-model:value="mentorId"
            show-search
            :filter-option="false"
            placeholder="查找开始日在该岗位任职的导师"
            :options="
              mentors.map((m) => ({
                value: m.id,
                label: `${m.name} · ${m.employeeNo}`,
              }))
            "
            @search="findMentors"
          />
        </FormItem>
      </template>
      <FormItem v-else label="实际任职">
        <Select
          v-model:value="assignmentId"
          placeholder="请选择报名后已生效的目标岗位任职"
          :options="assignmentOptions()"
        />
      </FormItem>
      <FormItem label="办理或交付凭证编号">
        <Input v-model:value="refNo" :maxlength="120" />
      </FormItem>
    </Form>
    <Alert v-if="error" type="warning" :message="error" />
  </Modal>
</template>
