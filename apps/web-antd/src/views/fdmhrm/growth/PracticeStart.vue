<script setup lang="ts">
import type { GrowthContext } from '#/api/fdmhrm/growth';
import type {
  PracticeOptions,
  PracticeStartInput,
} from '#/api/fdmhrm/growth-practice';
import type { WeekState } from '#/api/fdmhrm/weekly-budget';

import { computed, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Form,
  FormItem,
  Input,
  Modal,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  practiceOptions,
  practiceReviewers,
  startPractice,
} from '#/api/fdmhrm/growth-practice';

import DevelopmentIntent from './DevelopmentIntent.vue';
import WeekBudget from './WeekBudget.vue';
const props = defineProps<{ reviews?: GrowthContext['reviews'] }>();
const emit = defineEmits<{ saved: [id: number] }>();
const fail = ref('');
const loading = ref(false);
const saving = ref(false);
const visible = ref(false);
const data = ref<PracticeOptions>();
const term = ref('');
const people = ref<{ id: number; name: string }[]>([]);
const week = ref<WeekState>({ ready: false });
const initial = () => ({
  mode: 'OBSERVATION' as PracticeStartInput['mode'],
  post: undefined as number | undefined,
  standard: undefined as number | undefined,
  opportunity: undefined as number | undefined,
  reviewer: undefined as number | undefined,
  review: undefined as number | undefined,
  goal: '',
  interest: '',
  practice: '',
  criterion: '',
  intent: '',
  date: dayjs().add(30, 'day').format('YYYY-MM-DD'),
  consent: false,
});
const form = reactive(initial());
let key = buildUUID();
let searchSeq = 0;
let sequence = 0;
const opportunities = computed(() =>
  (data.value?.opportunities ?? []).filter((o) => o.postId === form.post),
);
const selected = computed(() =>
  opportunities.value.find((o) => o.id === form.opportunity),
);
const standards = computed(() =>
  (data.value?.standards ?? []).filter(
    (s) =>
      s.postId === form.post &&
      (form.mode === 'OBSERVATION' ||
        !selected.value ||
        s.skill.toLowerCase() === selected.value.skill.toLowerCase()),
  ),
);
const jobs = computed(() => {
  const ids = new Map<number, string>();
  if (form.mode === 'OBSERVATION') {
    for (const j of data.value?.jobs ?? []) ids.set(j.id, j.name);
    for (const s of data.value?.standards ?? []) ids.set(s.postId, s.postName);
  } else
    for (const o of data.value?.opportunities ?? [])
      ids.set(o.postId, o.postName);
  return [...ids].map(([value, label]) => ({ value, label }));
});
const chosenStandard = computed(() =>
  standards.value.find((s) => s.id === form.standard),
);
const observation = computed(() => form.mode === 'OBSERVATION');
const needsStandard = computed(
  () => observation.value && !data.value?.jobs.some((j) => j.id === form.post),
);
const ready = computed(
  () =>
    !!data.value &&
    !loading.value &&
    !saving.value &&
    form.interest.length <= 200 &&
    !!(
      form.post &&
      form.goal.trim() &&
      form.practice.trim() &&
      form.criterion.trim() &&
      form.date &&
      form.consent
    ) &&
    (observation.value
      ? !!form.reviewer && (!needsStandard.value || !!form.standard)
      : !!selected.value && week.value.ready && !!form.intent.trim()),
);
watch(
  () => form.mode,
  () => {
    form.post = jobs.value[0]?.value;
    form.opportunity = undefined;
    form.reviewer = undefined;
    form.standard = undefined;
    term.value = '';
    people.value = [];
    searchSeq++;
    week.value = { ready: false };
  },
);
watch(
  () => form.post,
  () => {
    form.opportunity = undefined;
    form.standard = undefined;
    week.value = { ready: false };
  },
);
watch(
  () => form.opportunity,
  () => {
    form.standard = undefined;
    week.value = { ready: false };
  },
);
watch(form, () => {
  key = buildUUID();
});
watch(
  () => [form.mode, form.post, form.standard, form.opportunity, form.reviewer],
  () => {
    form.consent = false;
  },
  { flush: 'sync' },
);
watch(term, () => {
  searchSeq++;
  people.value = [];
  form.reviewer = undefined;
});
function close() {
  if (saving.value) return;
  visible.value = false;
  sequence++;
  searchSeq++;
}
async function open() {
  const seq = ++sequence;
  visible.value = true;
  loading.value = true;
  data.value = undefined;
  fail.value = '';
  term.value = '';
  people.value = [];
  week.value = { ready: false };
  Object.assign(form, initial());
  key = buildUUID();
  try {
    const r = await practiceOptions();
    if (seq === sequence) {
      data.value = r;
      form.post = jobs.value[0]?.value;
    }
  } catch {
    if (seq === sequence) fail.value = '岗位资料读取失败，请重新打开。';
  } finally {
    if (seq === sequence) loading.value = false;
  }
}
async function find() {
  const query = term.value.trim();
  const seq = ++searchSeq;
  people.value = [];
  form.reviewer = undefined;
  if (!query) return;
  try {
    const r = await practiceReviewers(query);
    if (seq === searchSeq) {
      people.value = r;
      fail.value = r.length > 0 ? '' : '没有匹配且具备本部门复评权限的负责人。';
    }
  } catch {
    if (seq === searchSeq) fail.value = '负责人暂时无法查询，请重试。';
  }
}
async function save() {
  if (!ready.value || !form.post) return;
  saving.value = true;
  fail.value = '';
  try {
    const id = await startPractice({
      mode: form.mode,
      requestId: key,
      targetPostId: form.post,
      standardId: form.standard,
      goal: form.goal.trim(),
      interest: form.interest.trim() || undefined,
      reviewId: form.review,
      dueDate: form.date,
      practice: form.practice.trim(),
      criterion: form.criterion.trim(),
      consent: form.consent,
      ...(observation.value
        ? { reviewerId: form.reviewer }
        : {
            opportunityId: form.opportunity,
            expectedRevision: selected.value?.revision,
            intent: form.intent.trim(),
            scheduleConfirmation: week.value.confirmation,
          }),
    });
    visible.value = false;
    emit('saved', id);
  } catch {
    fail.value =
      '计划未确认。可重试原单，若岗位、名额、周投入或负责人权限有变化，请重新选择。';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Button @click="open">制定实践或观察计划</Button>
  <Modal
    :open="visible"
    title="制定岗位实践或观察计划"
    :width="650"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: !ready }"
    ok-text="确认计划"
    @ok="save"
    @cancel="close"
  >
    <Form layout="vertical" class="mt-3">
      <Alert v-if="fail" :message="fail" type="warning" class="mb-3" />
      <FormItem label="培养方式">
        <Select
          v-model:value="form.mode"
          :options="[
            { value: 'OBSERVATION', label: '岗位能力观察' },
            { value: 'OPPORTUNITY', label: '导师带教或实践轮岗' },
          ]"
        />
      </FormItem>
      <FormItem label="目标岗位" required>
        <Select v-model:value="form.post" :loading="loading" :options="jobs" />
      </FormItem>
      <DevelopmentIntent
        v-if="visible"
        :intent="data?.developmentIntent"
        :posts="jobs"
        :resource="observation ? '岗位观察' : '导师与轮岗'"
        @post="form.post = $event"
        @interest="form.interest = $event"
      />
      <template v-if="!observation">
        <p v-if="data && !jobs.length">
          当前没有已配置名额且可报名的岗位机会。
        </p>
        <FormItem label="已发布的岗位机会" required>
          <Select
            v-model:value="form.opportunity"
            :options="
              opportunities.map((o) => ({
                value: o.id,
                label: `${o.title} · ${o.skill} · 剩余 ${o.remaining} 名`,
              }))
            "
          />
        </FormItem>
        <template v-if="selected">
          <p>
            机会 #{{ selected.id }} · 报名截止 {{ selected.deadline }} · 每周
            {{ selected.weeklyMinutes }} 分钟
          </p>
          <WeekBudget
            :source-id="selected.id"
            type="OPPORTUNITY"
            @state="week = $event"
          />
          <FormItem label="本人报名意向" required>
            <Textarea v-model:value="form.intent" :maxlength="500" />
          </FormItem>
        </template>
      </template>
      <FormItem label="关联岗位能力标准" :required="needsStandard">
        <Select
          v-model:value="form.standard"
          allow-clear
          :options="
            standards.map((s) => ({
              value: s.id,
              label: `${s.skill} L${s.targetLevel}`,
            }))
          "
        />
        <p v-if="chosenStandard">{{ chosenStandard.criterion }}</p>
      </FormItem>
      <FormItem label="发展目标" required>
        <Input v-model:value="form.goal" :maxlength="500" />
      </FormItem>
      <FormItem label="计划完成的实践或观察任务" required>
        <Textarea v-model:value="form.practice" :maxlength="500" />
      </FormItem>
      <FormItem label="验收标准及可核对的材料" required>
        <Textarea v-model:value="form.criterion" :maxlength="500" />
      </FormItem>
      <template v-if="observation">
        <FormItem label="选择复评负责人" required>
          <Space>
            <Input
              v-model:value="term"
              placeholder="输入完整姓名或账号编号"
              @press-enter="find"
            /><Button @click="find">查询负责人</Button>
          </Space>
          <Select
            v-model:value="form.reviewer"
            class="mt-2"
            :options="
              people.map((p) => ({ value: p.id, label: `${p.name} #${p.id}` }))
            "
          />
        </FormItem>
      </template>
      <FormItem label="复评日" required>
        <DatePicker v-model:value="form.date" value-format="YYYY-MM-DD" />
      </FormItem>
      <FormItem label="本人学习兴趣">
        <Input v-model:value="form.interest" :maxlength="200" />
        <p v-if="form.interest.length > 200" role="status">
          本次计划可使用 200 字，请先精简带入的兴趣。个人档案保留全文。
        </p>
      </FormItem>
      <FormItem v-if="props.reviews?.length" label="本人确认的绩效改进项">
        <Select
          v-model:value="form.review"
          allow-clear
          :options="
            props.reviews.map((r) => ({
              value: r.id,
              label: r.improvementPlan,
            }))
          "
        />
      </FormItem>
      <Checkbox v-model:checked="form.consent">
        {{
          observation
            ? '本人确认任务、验收标准和指定负责人'
            : '本人确认提交上述机会报名，并将报名凭证关联此计划'
        }}
      </Checkbox>
    </Form>
  </Modal>
</template>
