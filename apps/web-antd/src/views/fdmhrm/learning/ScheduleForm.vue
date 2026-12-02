<script setup lang="ts">
import type {
  Course,
  DeliveryLinkKind,
  QuizItem,
  Rule,
  Staff,
} from '#/api/fdmhrm/learning';

import { onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import { options, schedule } from '#/api/fdmhrm/learning';
const emit = defineEmits<{ close: []; saved: [] }>();
const busy = ref(false);
const courses = ref<Course[]>([]);
const loadError = ref('');
const staff = ref<Staff[]>([]);
const fields = reactive({
  courseId: undefined as number | undefined,
  title: '',
  instructorId: undefined as number | undefined,
  mentorId: undefined as number | undefined,
  requirement: 'ELECTIVE' as Rule,
  startsAt: '',
  endsAt: '',
  examUntil: '',
  venue: '',
  capacity: 20,
  passPercent: 80,
  certificateDays: 365,
});
const delivery = reactive({
  kind: undefined as DeliveryLinkKind | undefined,
  url: '',
  approvalRef: '',
});
const quiz = ref<QuizItem[]>([
  { prompt: '', choices: ['', ''], correctIndex: undefined },
]);
const key =
  globalThis.crypto?.randomUUID?.() ??
  `class-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let seq = 0;
async function staffOptions(q = '') {
  const course = fields.courseId;
  const n = ++seq;
  if (!course) {
    staff.value = [];
    return;
  }
  try {
    const found = await options(course, q);
    if (n === seq)
      staff.value = [
        ...new Map(
          [
            ...staff.value.filter(
              (p) => p.id === fields.instructorId || p.id === fields.mentorId,
            ),
            ...found.staff,
          ].map((p) => [p.id, p]),
        ).values(),
      ];
  } catch (error) {
    if (n === seq)
      loadError.value =
        error instanceof Error ? error.message : '无法获取授课人员';
  }
}
function selectCourse(v: number) {
  fields.courseId = v;
  fields.instructorId = undefined;
  fields.mentorId = undefined;
  staff.value = [];
  void staffOptions();
}
onMounted(async () => {
  try {
    const loaded = await options();
    courses.value = loaded.courses;
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '无法获取课程';
  }
});
const stamp = (s: string) =>
  s.replace('T', ' ') + (s.length === 16 ? ':00' : '');
async function save() {
  if (busy.value) return;
  const f = fields;
  if (
    !f.courseId ||
    !f.instructorId ||
    !f.title.trim() ||
    !f.venue.trim() ||
    !f.startsAt ||
    !f.endsAt ||
    !f.examUntil ||
    f.endsAt <= f.startsAt ||
    f.examUntil <= f.endsAt
  ) {
    message.warning('请核对课程、授课人、场地，以及开课、结课和测验截止时间');
    return;
  }
  if (
    quiz.value.length === 0 ||
    quiz.value.some(
      (q) =>
        !q.prompt.trim() ||
        q.choices.length < 2 ||
        q.choices.length > 6 ||
        q.choices.some((x) => !x.trim()) ||
        new Set(q.choices.map((x) => x.trim())).size !== q.choices.length ||
        q.correctIndex === null ||
        q.correctIndex === undefined ||
        q.correctIndex >= q.choices.length,
    )
  ) {
    message.warning('请为每题填写题干、2 至 6 个不同选项及标准答案');
    return;
  }
  let link;
  if (delivery.kind) {
    try {
      const url = new URL(delivery.url.trim());
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !delivery.approvalRef.trim()
      )
        throw new Error('缺少课程链接');
      link = {
        kind: delivery.kind,
        url: delivery.url.trim(),
        approvalRef: delivery.approvalRef.trim(),
      };
    } catch {
      loadError.value = '请填写企业批准的 HTTPS 地址和依据，地址不可含账号密码';
      return;
    }
  }
  busy.value = true;
  loadError.value = '';
  try {
    await schedule({
      ...f,
      ...(link ? { deliveryLink: link } : {}),
      courseId: f.courseId,
      instructorId: f.instructorId,
      requestKey: key,
      startsAt: stamp(f.startsAt),
      endsAt: stamp(f.endsAt),
      examUntil: stamp(f.examUntil),
      quiz: quiz.value.map((q) => ({
        prompt: q.prompt.trim(),
        choices: q.choices.map((c) => c.trim()),
        correctIndex: q.correctIndex,
      })),
    });
    message.success('学习班已发布');
    emit('saved');
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '开班未完成';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    title="开设学习班"
    :confirm-loading="busy"
    width="740px"
    ok-text="发布班级"
    @ok="save"
    @cancel="emit('close')"
  >
    <Alert v-if="loadError" type="error" :message="loadError" /><Form
      layout="vertical"
    >
      <FormItem label="已发布课程" required>
        <Select
          :value="fields.courseId"
          show-search
          option-filter-prop="label"
          :options="
            courses.map((c) => ({
              value: c.id,
              label: `${c.title} · 岗位 #${c.postId}`,
            }))
          "
          @change="(v) => selectCourse(Number(v))"
        />
      </FormItem>
      <FormItem label="班级名称" required>
        <Input v-model:value="fields.title" :maxlength="160" />
      </FormItem>
      <Space wrap>
        <FormItem label="授课讲师" required>
          <Select
            v-model:value="fields.instructorId"
            style="width: 210px"
            show-search
            :filter-option="false"
            :options="
              staff.map((p) => ({ value: p.id, label: `${p.name} #${p.id}` }))
            "
            @search="staffOptions"
          />
        </FormItem>
        <FormItem label="辅导导师">
          <Select
            v-model:value="fields.mentorId"
            style="width: 210px"
            allow-clear
            show-search
            :filter-option="false"
            :options="
              staff
                .filter((p) => p.id !== fields.instructorId)
                .map((p) => ({ value: p.id, label: `${p.name} #${p.id}` }))
            "
            @search="staffOptions"
          />
        </FormItem>
        <FormItem label="适用岗位">
          <Select
            v-model:value="fields.requirement"
            style="width: 150px"
            :options="[
              { value: 'REQUIRED', label: '岗位必修' },
              { value: 'ELECTIVE', label: '岗位选修' },
            ]"
          />
        </FormItem>
      </Space>
      <Space wrap>
        <FormItem label="开课时间（北京时间）" required>
          <Input
            type="datetime-local"
            v-model:value="fields.startsAt"
          />
</FormItem><FormItem label="结课时间" required>
          <Input
            type="datetime-local"
            v-model:value="fields.endsAt"
          />
</FormItem><FormItem label="测验截止" required>
          <Input type="datetime-local" v-model:value="fields.examUntil" />
        </FormItem>
      </Space>
      <FormItem label="本场线上入口（可选）">
        <Select
          v-model:value="delivery.kind"
          allow-clear
          placeholder="无，或选择已批准的入口"
          :options="[
            { value: 'LIVE', label: '直播' },
            { value: 'COURSE', label: '外部课程' },
          ]"
        />
      </FormItem>
      <template v-if="delivery.kind">
        <FormItem label="本场 HTTPS 地址" required>
          <Input
            v-model:value="delivery.url"
            type="url"
            autocomplete="off"
            :maxlength="2048"
          />
        </FormItem>
        <FormItem label="企业批准使用该地址的依据" required>
          <Input v-model:value="delivery.approvalRef" :maxlength="160" />
        </FormItem>
        <p>
          仅登记企业批准的固定入口。账号、密码、令牌及临时签名请留在供应商的登录流程中。
        </p>
      </template>
      <FormItem label="培训场地或会议号" required>
        <Input v-model:value="fields.venue" :maxlength="160" />
      </FormItem>
      <Space wrap>
        <FormItem label="名额">
          <InputNumber
            v-model:value="fields.capacity"
            :min="1"
            :max="1000"
            :precision="0"
          />
        </FormItem>
        <FormItem label="通过分数（百分制）">
          <InputNumber
            v-model:value="fields.passPercent"
            :min="1"
            :max="100"
            :precision="0"
          />
        </FormItem>
        <FormItem label="证书有效天数">
          <InputNumber
            v-model:value="fields.certificateDays"
            :min="1"
            :max="3650"
            :precision="0"
          />
        </FormItem>
      </Space>
      <Card
        v-for="(q, i) in quiz"
        :key="i"
        :title="`第 ${i + 1} 道单选题`"
        size="small"
        class="mb-2"
      >
        <FormItem label="题目">
          <Input v-model:value="q.prompt" :maxlength="360" />
        </FormItem>
        <FormItem label="选项（每行一个）">
          <Textarea
            :value="q.choices.join('\n')"
            @update:value="
              (v) => {
                q.choices = v.split('\n');
                q.correctIndex = undefined;
              }
            "
          />
        </FormItem>
        <FormItem label="标准答案">
          <Select
            v-model:value="q.correctIndex"
            :options="
              q.choices.map((c, k) => ({ value: k, label: c || '待填写选项' }))
            "
          />
        </FormItem>
        <Button v-if="quiz.length > 1" @click="quiz.splice(i, 1)">
          移除此题
        </Button>
      </Card>
      <Button
        :disabled="quiz.length >= 20"
        @click="quiz.push({ prompt: '', choices: ['', ''] })"
      >
        添加单选题
      </Button>
    </Form>
  </Modal>
</template>
