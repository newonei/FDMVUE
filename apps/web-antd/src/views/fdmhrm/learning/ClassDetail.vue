<script setup lang="ts">
import type { Detail, View } from '#/api/fdmhrm/learning';
import type { WeekState } from '#/api/fdmhrm/weekly-budget';

import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Divider,
  Empty,
  FormItem,
  InputNumber,
  message,
  Modal,
  Select,
  Textarea,
} from 'ant-design-vue';

import {
  attend,
  enroll,
  exam,
  feedback,
  getLearning,
  mentorNote,
  stateLabel,
  withdraw,
} from '#/api/fdmhrm/learning';

import WeekBudget from '../growth/WeekBudget.vue';
import ClassLink from './ClassLink.vue';
const props = defineProps<{ id: number; manage?: boolean; view: View }>();
const emit = defineEmits<{ changed: []; close: [] }>();
const weekState = ref<WeekState>({ ready: false });
const answers = ref<(number | undefined)[]>([]);
const busy = ref(false);
const comment = ref('');
const detail = ref<Detail>();
const err = ref('');
const plan = ref<number>();
const rating = ref(5);
const clock = ref(Date.now());
const notes = reactive<Record<number, string>>({});
let timer: ReturnType<typeof setInterval> | undefined;
const mine = computed(() =>
  props.view === 'self' ? detail.value?.enrollments[0] : undefined,
);
const millis = (t: string) =>
  Date.parse(`${t.slice(0, 19).replace(' ', 'T')}+08:00`);
async function load() {
  const d = await getLearning(props.view, props.id);
  detail.value = d;
  clock.value = Date.now();
  answers.value = d.quiz.map((_, i) => mine.value?.answers?.[i]);
  rating.value = mine.value?.rating ?? 5;
  comment.value = mine.value?.feedback ?? '';
  for (const p of d.enrollments) notes[p.id] = p.mentorNote || '';
}
async function run(fn: () => Promise<unknown>, refresh = true) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
    if (refresh) {
      await load();
      emit('changed');
    }
  } catch (error) {
    err.value = error instanceof Error ? error.message : '操作未完成';
  } finally {
    busy.value = false;
  }
}
onMounted(() => {
  void run(load, false);
  timer = setInterval(() => (clock.value = Date.now()), 30_000);
});
onUnmounted(() => clearInterval(timer));
function submit() {
  if (
    !detail.value ||
    answers.value.length !== detail.value.quiz.length ||
    answers.value.some((v) => v === undefined)
  ) {
    message.warning('请完成全部题目');
    return;
  }
  Modal.confirm({
    title: '提交正式测验？',
    content: '提交后将保留此份答卷及成绩。',
    onOk: () => run(() => exam(props.id, answers.value as number[])),
  });
}
function leave() {
  Modal.confirm({
    title: '撤销本次报名并释放名额？',
    onOk: () => run(() => withdraw(props.id)),
  });
}
function sendFeedback() {
  if (!comment.value.trim()) {
    message.warning('请填写学习反馈');
    return;
  }
  void run(() => feedback(props.id, rating.value, comment.value.trim()));
}
function sendNote(id: number) {
  const note = notes[id]?.trim();
  if (!note) {
    message.warning('请填写辅导评语');
    return;
  }
  void run(() => mentorNote(props.id, id, note));
}
</script>
<template>
  <Modal
    open
    :title="detail?.title ?? '学习班详情'"
    :footer="null"
    width="780px"
    @cancel="emit('close')"
  >
    <Alert v-if="err" type="error" :message="err" /><Button
      v-if="err"
      @click="run(load, false)"
    >
      重新读取
    </Button>
    <template v-if="detail">
      <p>
        {{ detail.courseTitle }} · 目标岗位 #{{ detail.postId }} ·
        {{ detail.requirement === 'REQUIRED' ? '岗位必修' : '岗位选修' }}
      </p>
      <p>
        讲师 {{ detail.instructorName
        }}<span v-if="detail.mentorName"> · 导师 {{ detail.mentorName }}</span>
        · {{ detail.venue }}
      </p>
      <p>
        开课 {{ detail.startsAt }} 至 {{ detail.endsAt }} · 测验截止
        {{ detail.examUntil }}（北京时间）
      </p>
      <p>
        通过要求 {{ detail.passPercent }} 分 · 证书有效
        {{ detail.certificateDays }} 天
      </p>
      <ClassLink
        v-if="detail.deliveryLinkKind && (view !== 'admin' || manage)"
        :id="id"
        :view="view"
        :kind="detail.deliveryLinkKind"
        :manage="manage"
        @changed="run(load, false)"
      />
      <template v-if="view === 'self'">
        <p v-if="mine">
          我的记录&#12288;{{ stateLabel[mine.status] ?? mine.status
          }}<span v-if="mine.checkedAt"> · 签到 {{ mine.checkedAt }}</span><span v-if="mine.planId">
            · 成长计划 #{{ mine.planId }} / 步骤 #{{ mine.stepId }}</span>
        </p>
        <template
          v-if="
            (!mine || mine.status === 'WITHDRAWN') &&
            clock < millis(detail.startsAt)
          "
        >
          <WeekBudget
            :source-id="id"
            type="CLASS"
            @state="weekState = $event"
          />
          <FormItem v-if="detail.plans?.length" label="关联本人的成长任务">
            <Select
              v-model:value="plan"
              allow-clear
              :options="
                detail.plans.map((p) => ({
                  value: p.id,
                  label: `${p.goal} · 计划 #${p.id}`,
                }))
              "
            />
          </FormItem>
          <Button
            type="primary"
            :loading="busy"
            :disabled="!weekState.ready"
            @click="run(() => enroll(id, plan, weekState.confirmation))"
          >
            报名本班
          </Button>
        </template>
        <Button
          v-if="mine?.status === 'BOOKED' && clock < millis(detail.startsAt)"
          :loading="busy"
          @click="leave"
        >
          撤销报名
        </Button>
        <Button
          v-if="
            mine?.status === 'BOOKED' &&
            clock >= millis(detail.startsAt) &&
            clock <= millis(detail.endsAt)
          "
          type="primary"
          :loading="busy"
          @click="run(() => attend(id))"
        >
          本人签到
        </Button>
      </template>
      <Button
        v-if="
          view === 'self' &&
          mine?.status === 'ATTENDED' &&
          !detail.quiz.length &&
          clock >= millis(detail.endsAt)
        "
        @click="run(load, false)"
      >
        读取结课测验
      </Button>
      <Divider v-if="detail.quiz.length" orientation="left">结课测验</Divider>
      <Card
        v-for="(q, i) in detail.quiz"
        :key="i"
        size="small"
        class="mb-2"
        :title="`${i + 1}. ${q.prompt}`"
      >
        <template
          v-if="
            view === 'self' &&
            mine?.status === 'ATTENDED' &&
            clock >= millis(detail.endsAt) &&
            clock <= millis(detail.examUntil)
          "
        >
          <Select
            v-model:value="answers[i]"
            style="width: 100%"
            placeholder="选择一项"
            :options="q.choices.map((c, k) => ({ value: k, label: c }))"
          />
        </template>
        <ol v-else>
          <li v-for="(choice, k) in q.choices" :key="k">
            {{ choice }}<span v-if="q.correctIndex === k">（标准答案）</span><span v-if="view === 'self' && mine?.answers?.[i] === k">（本人作答）</span>
          </li>
        </ol>
      </Card>
      <Button
        v-if="
          view === 'self' &&
          mine?.status === 'ATTENDED' &&
          clock >= millis(detail.endsAt) &&
          clock <= millis(detail.examUntil)
        "
        :loading="busy"
        type="primary"
        @click="submit"
      >
        提交测验
      </Button>
      <Divider v-if="detail.enrollments.length" orientation="left">
        {{ view === 'self' ? '学习成果' : '学员记录' }}
      </Divider>
      <Empty
        v-if="view !== 'self' && !detail.enrollments.length"
        description="暂无报名学员"
      />
      <Card
        v-for="p in detail.enrollments"
        :key="p.id"
        size="small"
        :title="`${p.employeeName} · ${stateLabel[p.status] ?? p.status}`"
        class="mb-2"
      >
        <p v-if="p.score !== undefined && p.score !== null">
          正式测验 {{ p.score }} / 100 · {{ p.submittedAt }}
        </p>
        <template v-if="view !== 'self' && p.answers">
          <p v-for="(choice, i) in p.answers" :key="i">
            第 {{ i + 1 }} 题作答&#12288;{{ detail.quiz[i]?.choices[choice] }}
          </p>
        </template>
        <p v-if="p.certificateNo">
          结业证书 {{ p.certificateNo }} · {{ p.issuedOn }} 至
          {{ p.validUntil }} ·
          {{ p.certificateStatus === 'EXPIRED' ? '已到期' : '有效' }}
        </p>
        <p v-if="p.feedback">学员反馈 {{ p.rating }} / 5 · {{ p.feedback }}</p>
        <p v-if="p.mentorNote">辅导评语&#12288;{{ p.mentorNote }}</p>
        <template v-if="view === 'self' && p.checkedAt">
          <FormItem label="课程评价（1至5）">
            <InputNumber
              v-model:value="rating"
              :min="1"
              :max="5"
              :precision="0"
            />
</FormItem><FormItem label="学习反馈">
            <Textarea v-model:value="comment" :maxlength="500" />
</FormItem><Button :loading="busy" @click="sendFeedback"> 保存学习反馈 </Button>
        </template>
        <template v-if="view === 'teacher' && p.checkedAt">
          <FormItem label="讲师或导师评语">
            <Textarea v-model:value="notes[p.id]" :maxlength="500" />
</FormItem><Button :loading="busy" @click="sendNote(p.id)">
            保存辅导评语
          </Button>
        </template>
      </Card>
    </template>
  </Modal>
</template>
