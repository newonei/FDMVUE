<script setup lang="ts">
import type {
  AssignedMeeting,
  AssignedReview,
  OwnEvidence,
  OwnOpinion,
} from '#/api/fdmhrm/my-interviews';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import {
  Alert,
  Button,
  FormItem,
  Input,
  InputNumber,
  Pagination,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  getMyInterview,
  getMyInterviews,
  saveMyEvidence,
  submitMyOpinion,
} from '#/api/fdmhrm/my-interviews';

import { interviewSkills } from './interview-labels';

const props = defineProps<{ focusId?: number }>();
const statuses = {
  INVITED: '待确认',
  CONFIRMED: '已确认',
  CHANGE_REQUESTED: '候选人申请改期',
  ATTENDED: '已到场',
};
const conclusions = {
  ADVANCE: '建议推进',
  DO_NOT_ADVANCE: '建议不推进',
  REQUEST_REVIEW: '建议复核',
};
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const listError = ref('');
const loading = ref(false);
const page = ref(1);
const rows = ref<AssignedMeeting[]>([]);
const total = ref(0);
const detail = ref<AssignedReview>();
const err = ref('');
const pending = ref(false);
const saving = ref(false);
const selected = ref<number>();
const evidenceRef = ref('');
const level = ref<number>();
const observation = ref('');
const skill = ref<string>();
const opinionRef = ref('');
const rationale = ref('');
const recommendation = ref<OwnOpinion['recommendation']>();
let detailEpoch = 0;
let listEpoch = 0;
function resetForm() {
  skill.value = undefined;
  level.value = undefined;
  observation.value = '';
  evidenceRef.value = '';
  recommendation.value = undefined;
  rationale.value = '';
  opinionRef.value = '';
}
function close() {
  detailEpoch++;
  selected.value = undefined;
  detail.value = undefined;
  err.value = '';
  pending.value = false;
  saving.value = false;
  resetForm();
}
async function load() {
  const token = ++listEpoch;
  rows.value = [];
  total.value = 0;
  listError.value = '';
  loading.value = true;
  try {
    const result = await getMyInterviews(page.value);
    if (token === listEpoch) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error) {
    if (token === listEpoch) {
      listError.value = error instanceof Error ? error.message : '读取场次失败';
      close();
    }
  } finally {
    if (token === listEpoch) loading.value = false;
  }
}
async function open(id: number) {
  const token = ++detailEpoch;
  selected.value = id;
  detail.value = undefined;
  err.value = '';
  saving.value = false;
  pending.value = true;
  resetForm();
  try {
    const result = await getMyInterview(id);
    if (token === detailEpoch) detail.value = result;
  } catch (error) {
    if (token === detailEpoch) {
      err.value = error instanceof Error ? error.message : '该场次当前不可办理';
      removeFromList(id);
    }
  } finally {
    if (token === detailEpoch) pending.value = false;
  }
}
function removeFromList(id: number) {
  listEpoch++;
  loading.value = false;
  if (rows.value.some((r) => r.id === id))
    total.value = Math.max(0, total.value - 1);
  rows.value = rows.value.filter((r) => r.id !== id);
}
async function verifyFocus() {
  const id = selected.value;
  if (document.hidden || saving.value || pending.value || !id) return;
  const token = ++detailEpoch;
  try {
    const current = await getMyInterview(id);
    if (token === detailEpoch) {
      detail.value = current;
      if (!current.canEdit) resetForm();
    }
  } catch (error) {
    if (token === detailEpoch) {
      detail.value = undefined;
      resetForm();
      err.value = error instanceof Error ? error.message : '该场次当前不可办理';
      removeFromList(id);
    }
  }
}
function edit(e: OwnEvidence) {
  skill.value = e.competency;
  level.value = e.evidenceLevel;
  observation.value = e.observation;
  evidenceRef.value = e.sourceRef;
}
async function submit(kind: 'evidence' | 'opinion') {
  const id = selected.value;
  if (!id || saving.value || !detail.value?.canEdit) return;
  const token = detailEpoch;
  if (
    kind === 'evidence' &&
    (!skill.value ||
      level.value === null ||
      level.value === undefined ||
      !observation.value.trim() ||
      !evidenceRef.value.trim())
  )
    return;
  if (
    kind === 'opinion' &&
    (!recommendation.value ||
      !rationale.value.trim() ||
      !opinionRef.value.trim() ||
      detail.value.evidence.length === 0)
  )
    return;
  saving.value = true;
  err.value = '';
  try {
    await (kind === 'evidence'
      ? saveMyEvidence(id, {
          competency: skill.value!,
          level: level.value!,
          observation: observation.value.trim(),
          sourceRef: evidenceRef.value.trim(),
        })
      : submitMyOpinion(id, {
          recommendation: recommendation.value!,
          rationale: rationale.value.trim(),
          sourceRef: opinionRef.value.trim(),
        }));
    if (token === detailEpoch) {
      await open(id);
      void load();
    }
  } catch (error) {
    if (token !== detailEpoch) return;
    const message = error instanceof Error ? error.message : '保存失败';
    await open(id);
    if (selected.value === id) err.value = err.value || message;
  } finally {
    if (token === detailEpoch) saving.value = false;
  }
}
async function refresh() {
  const id = selected.value;
  await Promise.all([load(), id ? open(id) : undefined]);
}
watch(page, () => {
  close();
  void load();
});
watch(
  () => props.focusId,
  (id) => {
    if (id) void open(id);
    else close();
  },
  { immediate: true },
);
onMounted(() => {
  void load();
  window.addEventListener('focus', verifyFocus);
});
onBeforeUnmount(() => {
  listEpoch++;
  detailEpoch++;
  window.removeEventListener('focus', verifyFocus);
});
</script>
<template>
  <section>
    <Button :loading="loading" @click="refresh">刷新我的面试</Button>
    <Alert v-if="listError" type="warning" :message="listError" show-icon />
    <p v-if="!loading && !listError && !rows.length" class="my-3">
      目前没有指派给你的有效场次。
    </p>
    <ul class="my-3 space-y-2">
      <li v-for="r in rows" :key="r.id">
        <strong>{{ r.positionTitle }} · {{ r.candidateName }}</strong>
        <p>
          第 {{ r.roundNo }} 轮 ·
          {{ r.role === 'LEAD' ? '主面试官' : '联合面试官' }} ·
          {{ statuses[r.status] }}{{ r.reminded ? ' · 待补交本人面评' : '' }} ·
          北京时间 {{ r.startAt }} 至 {{ r.endAt }}
        </p>
        <Button size="small" @click="open(r.id)">查看场次 #{{ r.id }}</Button>
      </li>
    </ul>
    <Pagination
      v-if="total > 20"
      v-model:current="page"
      :page-size="20"
      :total="total"
      :show-size-changer="false"
    />
    <section v-if="selected" class="mt-4 border-t pt-3">
      <Space>
        <h3>本人面评 · 场次 #{{ selected }}</h3>
        <Button size="small" @click="close">关闭面评</Button>
      </Space>
      <p v-if="pending">正在读取本人面评…</p>
      <Alert v-if="err" type="warning" :message="err" show-icon />
      <template v-if="detail">
        <p>
          {{ detail.meeting.positionTitle }} ·
          {{ detail.meeting.candidateName }} ·
          {{ statuses[detail.meeting.status] }} · {{ detail.meeting.venue }}
        </p>
        <p>
          第 {{ detail.meeting.roundNo }} 轮 · 北京时间
          {{ detail.meeting.startAt }} 至 {{ detail.meeting.endAt }}
        </p>
        <p v-if="!detail.evidence.length">尚未登记本人岗位观察。</p>
        <ul>
          <li v-for="e in detail.evidence" :key="e.competency">
            {{ interviewSkills[e.competency] }} · {{ e.evidenceLevel }} 分 ·
            {{ e.observation }}（依据 {{ e.sourceRef }}）
            <Button v-if="detail.canEdit" size="small" @click="edit(e)">
              修改观察
            </Button>
          </li>
        </ul>
        <p v-if="detail.opinion">
          本人意见已封存 · {{ conclusions[detail.opinion.recommendation] }} ·
          {{ detail.opinion.rationale }}（依据 {{ detail.opinion.sourceRef }}）
          · {{ detail.opinion.createTime }}
        </p>
        <p v-else-if="!detail.canEdit">
          场次登记到场后可填写岗位观察和本人意见。
        </p>
        <template v-else>
          <h4 class="mt-4">岗位观察</h4>
          <FormItem label="岗位能力">
            <Select v-model:value="skill" :options="options(interviewSkills)" />
          </FormItem>
          <FormItem label="观察评分（0–5）">
            <InputNumber
              v-model:value="level"
              :min="0"
              :max="5"
              :precision="0"
            />
          </FormItem>
          <FormItem label="观察记录">
            <Textarea v-model:value="observation" :maxlength="800" />
          </FormItem>
          <FormItem label="观察依据">
            <Input v-model:value="evidenceRef" :maxlength="160" />
          </FormItem>
          <Button
            :disabled="
              saving ||
              !skill ||
              level === null ||
              level === undefined ||
              !observation.trim() ||
              !evidenceRef.trim()
            "
            @click="submit('evidence')"
          >
            保存本人观察
          </Button>
          <h4 class="mt-4">最终意见</h4>
          <p>
            至少保存一项岗位观察后可以封存意见，封存后由招聘经办人办理后续决定。
          </p>
          <FormItem label="本人建议">
            <Select
              v-model:value="recommendation"
              :options="options(conclusions)"
            />
          </FormItem>
          <FormItem label="判断理由">
            <Textarea v-model:value="rationale" :maxlength="500" />
          </FormItem>
          <FormItem label="判断依据">
            <Input v-model:value="opinionRef" :maxlength="160" />
          </FormItem>
          <Button
            type="primary"
            :disabled="
              saving ||
              !detail.evidence.length ||
              !recommendation ||
              !rationale.trim() ||
              !opinionRef.trim()
            "
            @click="submit('opinion')"
          >
            封存本人意见
          </Button>
        </template>
      </template>
    </section>
  </section>
</template>
