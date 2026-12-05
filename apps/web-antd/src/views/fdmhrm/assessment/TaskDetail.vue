<script setup lang="ts">
import type { Detail, Mark } from '#/api/fdmhrm/assessment';
import type { Method } from '#/api/fdmhrm/preference';

import { computed, onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Drawer,
  Empty,
  FormItem,
  Input,
  InputNumber,
  message,
  Popconfirm,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  answerAssessment,
  evaluateAssessment,
  getAssessmentDetail,
  resolveAppeal,
  shareAssessment,
  withdrawAssessment,
} from '#/api/fdmhrm/assessment';
import { options as methodOptions } from '#/api/fdmhrm/preference';
import ApprovalReminderButton from '#/components/approval-reminder/ApprovalReminderButton.vue';

import PersonalInterpretation from './PersonalInterpretation.vue';
const props = defineProps<{ id: number; manage: boolean; self: boolean }>();
const emit = defineEmits<{ changed: []; close: [] }>();
const detail = ref<Detail>();
const busy = ref(false);
const consent = ref(false);
const shared = ref(false);
const report = ref('');
const decision = ref<'AMENDED' | 'UPHELD'>('UPHELD');
const decisionNote = ref('');
const revisedScore = ref(0);
const values = reactive<Record<string, string[]>>({});
const marks = reactive<Record<string, Mark>>({});
const appealQuestion = computed(() =>
  detail.value?.questions.find(
    (q) => q.key === detail.value?.appeal?.questionKey,
  ),
);
function initialMethods(d: Detail): Method[] {
  const q = d.questions.find(
    (q) =>
      q.key === 'practice' &&
      q.format === 'MULTI' &&
      q.prompt === '学习一项新工具时，你愿意先尝试哪些方式？' &&
      q.choices.length === 4 &&
      methodOptions.every((m) => q.choices.includes(m.label)),
  );
  const answers = q ? d.answers?.[q.key] : undefined;
  return Array.isArray(answers)
    ? methodOptions
        .filter((m) => answers.includes(m.label))
        .map((m) => m.value as Method)
    : [];
}
async function load() {
  detail.value = await getAssessmentDetail(props.id, props.self);
  shared.value = !!detail.value.shareResult;
  for (const q of detail.value.questions) {
    values[q.key] = [];
    if (!q.autoScored) marks[q.key] = { score: 0, evidence: '' };
  }
}
onMounted(load);
async function save() {
  if (!detail.value) return;
  if (
    !props.self &&
    detail.value.questions.some((q) => {
      if (q.autoScored) return false;
      const score = marks[q.key]?.score;
      return (
        typeof score !== 'number' ||
        !Number.isInteger(score) ||
        score < 0 ||
        score > (q.maxScore ?? 5)
      );
    })
  ) {
    message.warning('请按各题满分填写整数题分');
    return;
  }
  if (props.self && !consent.value) {
    message.warning('请先确认本次填写和分享设置');
    return;
  }
  busy.value = true;
  try {
    await (props.self
      ? answerAssessment(
          props.id,
          { ...values },
          consent.value,
          shared.value,
          report.value || undefined,
        )
      : evaluateAssessment(props.id, { ...marks }));
    await load();
    emit('changed');
    message.success('已提交');
  } finally {
    busy.value = false;
  }
}
async function sharing() {
  busy.value = true;
  try {
    await shareAssessment(props.id, shared.value);
    await load();
    emit('changed');
  } finally {
    busy.value = false;
  }
}
async function resolve() {
  if (
    decision.value === 'AMENDED' &&
    (!appealQuestion.value ||
      !Number.isInteger(revisedScore.value) ||
      revisedScore.value < 0 ||
      revisedScore.value > (appealQuestion.value.maxScore ?? 5))
  ) {
    message.warning('更正题分须在该题冻结的评分范围内');
    return;
  }
  if (!decisionNote.value.trim()) {
    message.warning('请记录独立复核依据');
    return;
  }
  busy.value = true;
  try {
    await resolveAppeal(
      props.id,
      decision.value,
      decisionNote.value.trim(),
      decision.value === 'AMENDED' ? revisedScore.value : undefined,
    );
    await load();
    emit('changed');
  } finally {
    busy.value = false;
  }
}
async function revoke() {
  busy.value = true;
  try {
    await withdrawAssessment(props.id, props.self);
    await load();
    emit('changed');
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    :width="650"
    :title="detail?.title || '测评详情'"
    @close="emit('close')"
  >
    <template #extra>
      <ApprovalReminderButton
        v-if="detail?.canRemind"
        :approval-id="detail.id"
        button-type="default"
        source="HR_ASSESSMENT"
      />
    </template>
    <template v-if="detail">
      <div class="mb-3">
        {{ detail.subjectName }} · V{{ detail.versionNo }} · 有效至
        {{ detail.expiresAt }}
      </div>
      <Alert
        v-if="detail.purpose"
        class="mb-3"
        type="info"
        :message="detail.purpose"
        :description="`来源：${detail.source}`"
      />
      <p v-if="detail.rights">
        {{ detail.rights }} · 授权有效至 {{ detail.licenseUntil }}
      </p>
      <p v-if="detail.kind === 'WORK_SAMPLE' && !self && detail.sourceBankId">
        题库 #{{ detail.sourceBankId }} · V{{ detail.versionNo }} ·
        {{ detail.drawn ? '冻结抽题' : '完整题本' }} ·
        {{ detail.questions.length }} 题
      </p>
      <p v-if="detail.receipt">提交回执&#12288;{{ detail.receipt }}</p>
      <p v-if="detail.scoreTotal != null && detail.maximumTotal != null">
        当前总分 {{ detail.scoreTotal }} / {{ detail.maximumTotal }}
        <span
          v-if="
            detail.originalTotal != null &&
            detail.originalTotal !== detail.scoreTotal
          "
        >
          （原总分 {{ detail.originalTotal }}）
        </span>
        · 按本场各题得分相加，双人评分取平均
      </p>
      <p
        v-else-if="
          detail.kind === 'WORK_SAMPLE' && detail.status === 'REVIEWED'
        "
      >
        总分待核
      </p>
      <Alert
        v-if="detail.status === 'WITHDRAWN'"
        type="info"
        message="本次测评已撤回，作答与面评已清除。"
      />
      <Card
        v-for="q in detail.questions"
        :key="q.key"
        :title="q.prompt"
        size="small"
        class="mb-3"
      >
        <template v-if="self && detail.status === 'ISSUED' && !detail.expired">
          <Textarea
            v-if="['TEXT', 'SCENARIO', 'CASE'].includes(q.format)"
            :value="values[q.key]?.[0]"
            :maxlength="4000"
            @update:value="(v) => (values[q.key] = [v])"
          />
          <Select
            v-else-if="q.format === 'SINGLE'"
            :value="values[q.key]?.[0]"
            :options="q.choices.map((v) => ({ value: v, label: v }))"
            style="width: 100%"
            @update:value="(v) => (values[q.key] = [String(v)])"
          />
          <Select
            v-else
            v-model:value="values[q.key]"
            mode="multiple"
            :options="q.choices.map((v) => ({ value: v, label: v }))"
            style="width: 100%"
          />
        </template>
        <p v-else-if="detail.answers?.[q.key]">
          {{ [detail.answers[q.key]].flat().join('、') }}
        </p>
        <p v-if="detail.kind === 'WORK_SAMPLE' && !self">
          来源题号 {{ q.key }} · 满分 {{ q.maxScore ?? 5 }}
          <span v-if="q.itemSource"> · {{ q.itemSource }}</span>
          <span v-if="q.itemLicenseRef"> · 依据 {{ q.itemLicenseRef }}</span>
          <span v-if="q.profile?.skill"> · {{ q.profile.skill }}</span>
        </p>
        <p v-if="q.format === 'ARCHIVE_REF'">
          受控案例材料 {{ q.materialRef }} · 按归档权限查验所提交作品编号
        </p>
        <div v-if="q.rubric">评分标尺&#12288;{{ q.rubric }}</div>
        <p v-if="detail.originalScores?.[q.key] !== undefined">
          原始题分&#12288;{{ detail.originalScores[q.key] }} /
          {{ q.maxScore ?? 5 }}&#12288;当前题分&#12288;{{
            detail.questionScores?.[q.key]
          }}
          / {{ q.maxScore ?? 5 }}
        </p>
        <p v-else-if="detail.objectiveScores?.[q.key] !== undefined">
          客观题分&#12288;{{ detail.objectiveScores[q.key] }} /
          {{ q.maxScore ?? 5 }}
        </p>
        <template v-if="detail.canEvaluate && marks[q.key]">
          <FormItem :label="`本题评分（0–${q.maxScore ?? 5}）`">
            <InputNumber
              v-model:value="marks[q.key]!.score"
              :min="0"
              :max="q.maxScore ?? 5"
              :precision="0"
            />
          </FormItem>
          <FormItem label="支持分数的作答证据">
            <Textarea v-model:value="marks[q.key]!.evidence" :maxlength="500" />
          </FormItem>
        </template>
      </Card>
      <template v-if="self && detail.status === 'ISSUED' && !detail.expired">
        <FormItem
          v-if="detail.kind === 'LICENSED_MBTI'"
          label="已授权供应商提供的报告编号或内部档案引用"
        >
          <Input v-model:value="report" :maxlength="160" />
        </FormItem>
        <Space direction="vertical">
          <Checkbox v-model:checked="consent">
            我自愿参加并同意此次发展用途
          </Checkbox>
          <Checkbox v-model:checked="shared">
            将本次发展测评结果分享给本范围获授权的人才发展人员
          </Checkbox>
          <Button type="primary" :loading="busy" @click="save">
            提交并获取回执
          </Button>
        </Space>
      </template>
      <div v-if="detail.answers?.reportRef">
        授权报告引用&#12288;{{ detail.answers.reportRef }}
      </div>
      <div
        v-for="evaluation in detail.evaluations"
        :key="evaluation.reviewerId"
        class="my-3"
      >
        <strong>面评意见 · {{ evaluation.reviewedAt }}</strong>
        <p
          v-for="q in detail.questions.filter((q) => !q.autoScored)"
          :key="q.key"
        >
          {{ q.prompt }}&#12288;{{ evaluation.marks[q.key]?.score ?? '待核' }} /
          {{ q.maxScore ?? 5 }}&#12288;{{ evaluation.marks[q.key]?.evidence }}
        </p>
      </div>
      <Button
        v-if="detail.canEvaluate"
        :loading="busy"
        type="primary"
        @click="save"
      >
        提交独立面评
      </Button>
      <Card v-if="detail.appeal" class="my-3" title="候选人异议">
        <p>
          {{ appealQuestion?.prompt }}
          · {{ detail.appeal.reason }}
        </p>
        <p v-if="detail.appeal.status !== 'PENDING'">
          {{
            detail.appeal.status === 'AMENDED' ? '已更正评分' : '维持原评分'
          }}&#12288;{{ detail.appeal.decisionNote }}
        </p>
        <template v-if="detail.canResolveAppeal && manage">
          <FormItem label="独立复核结果">
            <Select
              v-model:value="decision"
              :options="[
                { value: 'UPHELD', label: '维持原分' },
                { value: 'AMENDED', label: '更正题分' },
              ]"
            />
          </FormItem>
          <FormItem
            v-if="decision === 'AMENDED' && appealQuestion"
            :label="`复核题分（0–${appealQuestion.maxScore ?? 5}）`"
          >
            <InputNumber
              v-model:value="revisedScore"
              :min="0"
              :max="appealQuestion.maxScore ?? 5"
              :precision="0"
            />
          </FormItem>
          <FormItem label="复核依据">
            <Textarea v-model:value="decisionNote" :maxlength="500" />
          </FormItem>
          <Button :loading="busy" @click="resolve">提交独立复核</Button>
        </template>
        <p v-else-if="detail.appeal.status === 'PENDING'">待独立人员复核</p>
      </Card>
      <PersonalInterpretation
        v-if="
          self && detail.status === 'SUBMITTED' && detail.kind === 'PREFERENCE'
        "
        :task-id="detail.id"
        :seed="initialMethods(detail)"
      />
      <Space v-if="self && detail.status === 'SUBMITTED'" wrap>
        <Checkbox v-model:checked="shared">分享给人才发展人员</Checkbox><Button :loading="busy" @click="sharing">更新分享设置</Button>
      </Space>
      <div
        v-if="
          (self || (manage && detail.applicationId)) &&
          detail.status !== 'WITHDRAWN'
        "
        class="mt-4"
      >
        <Popconfirm
          title="撤回后将清除本次作答及面评，确定继续？"
          @confirm="revoke"
        >
          <Button danger :disabled="busy">撤回本次测评</Button>
        </Popconfirm>
      </div>
    </template>
    <Empty v-else description="正在读取测评" />
  </Drawer>
</template>
