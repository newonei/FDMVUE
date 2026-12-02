<script setup lang="ts">
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type {
  InterviewDraft,
  InterviewPanel,
  RecruitingRow,
} from '#/api/fdmhrm/recruitment';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  Divider,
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

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import {
  getInterviewPanel,
  interviewOutline,
  readReserve,
  saveInterviewEvidence,
  saveReserve,
  setInterviewPanel,
  withdrawReserve,
} from '#/api/fdmhrm/recruitment';

import { interviewSkills as skills } from './interview-labels';
import JobInterviewOutline from './JobInterviewOutline.vue';
import PanelReminderActions from './PanelReminderActions.vue';
import PanelReviewControls from './PanelReviewControls.vue';
import TalentFollowUp from './TalentFollowUp.vue';
const props = defineProps<{
  directory: HrmDirectory;
  manage: boolean;
  mode: string;
  row: RecruitingRow;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const skillOptions = Object.entries(skills).map(([value, label]) => ({
  label,
  value,
}));
const me = useUserStore();
const mine = computed(() => Number(me.userInfo?.id ?? me.userInfo?.userId));
const busy = ref(false);
const draft = ref<InterviewDraft>();
const err = ref('');
const hasProfile = ref(false);
const panel = ref<InterviewPanel>();
const ready = ref(false);
const reviewers = ref<number[]>([]);
const topics = ref<string[]>([]);
const users = ref<HrmOption[]>([]);
const draftTopics = ref<string[]>([]);
const reserveVersion = ref(0);
const candidate = Number(props.row.candidate_id ?? props.row.id);
const data = reactive({
  postId: undefined as number | undefined,
  tags: '',
  notes: '',
  nextContact: '',
  consentUntil: '',
  consentRef: '',
});
const evidence = reactive({
  competency: undefined as string | undefined,
  level: undefined as number | undefined,
  observation: '',
  sourceRef: '',
});
function date(v: number | string | undefined) {
  if (!v) return '';
  if (typeof v === 'number')
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Shanghai',
      dateStyle: 'short',
    }).format(v);
  return v.slice(0, 10);
}
let userGeneration = 0;
async function search(q = '') {
  const g = ++userGeneration;
  const r = await getHrmUserOptions(props.row.company_id, props.row.dept_id, q);
  if (g === userGeneration) users.value = r;
}
function name(id: number) {
  return users.value.find((u) => u.id === id)?.name ?? `#${id}`;
}
const options = computed(() =>
  [...new Set([...reviewers.value, ...users.value.map((u) => u.id)])]
    .filter((id) => id !== panel.value?.lead)
    .map((id) => ({ value: id, label: name(id) })),
);
watch(
  mine,
  () => {
    if (props.mode === 'panel') emit('close');
  },
  { flush: 'sync' },
);
async function readPanel() {
  try {
    const result = await getInterviewPanel(props.row.id);
    panel.value = result;
    reviewers.value = [...result.reviewers];
    draft.value = undefined;
  } catch (error) {
    panel.value = undefined;
    ready.value = false;
    reviewers.value = [];
    draft.value = undefined;
    throw error;
  }
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
  } catch (error) {
    err.value = error instanceof Error ? error.message : '操作失败，请重试。';
  } finally {
    busy.value = false;
  }
}
async function load() {
  if (props.mode === 'reserve') {
    const r = await readReserve(candidate);
    hasProfile.value = !!r.id;
    Object.assign(data, {
      postId: r.post_id ? Number(r.post_id) : undefined,
      tags: String(r.tags ?? ''),
      notes: String(r.notes ?? ''),
      nextContact: date(r.next_contact),
      consentUntil: date(r.consent_until),
      consentRef: String(r.consent_ref ?? ''),
    });
  } else {
    await readPanel();
    if (props.manage) {
      try {
        await search();
      } catch {
        users.value = [];
      }
    }
  }
  ready.value = true;
}
onMounted(() => void run(load));
async function save() {
  await saveReserve(candidate, {
    ...data,
    nextContact: data.nextContact || null,
  });
  hasProfile.value = true;
  reserveVersion.value++;
  message.success('储备授权和备注已保存');
  emit('saved');
}
function withdraw() {
  Modal.confirm({
    title: '撤回人才储备同意？',
    content:
      '系统将移除此人才储备，清理简历、经历、同人关联、储备标签和跟进记录。',
    onOk: () =>
      run(async () => {
        await withdrawReserve(candidate);
        emit('saved');
        emit('close');
      }),
  });
}
const states: Record<string, string> = {
  SUCCEEDED: '岗位提问草稿',
  PENDING: '模型生成中，可稍后刷新',
  MANUAL: '转人工拟定',
  INVALID: '输出校验未通过，请人工拟定',
};
</script>
<template>
  <Modal
    open
    :title="`${mode === 'reserve' ? '人才储备与跟进' : '面试官与岗位证据'} · ${
      row.name
    }`"
    :footer="null"
    width="720px"
    @cancel="emit('close')"
  >
    <Alert v-if="err" :message="err" show-icon type="error" /><Button
      v-if="!ready && !busy"
      @click="run(load)"
    >
      重新读取
    </Button>
    <Form v-if="ready && mode === 'reserve' && manage" layout="vertical">
      <FormItem label="储备意向岗位">
        <Select
          v-model:value="data.postId"
          allow-clear
          show-search
          option-filter-prop="label"
          :options="
            directory.posts.map((p) => ({ value: p.id, label: p.name }))
          "
        />
      </FormItem>
      <FormItem label="技能与来源标签">
        <Input v-model:value="data.tags" :maxlength="200" />
</FormItem><FormItem label="储备同意凭证编号" required>
        <Input v-model:value="data.consentRef" :maxlength="120" />
      </FormItem>
      <Space wrap>
        <FormItem label="本人同意储备至" required>
          <Input v-model:value="data.consentUntil" type="date" />
</FormItem><FormItem label="下次联系">
          <Input v-model:value="data.nextContact" type="date" />
        </FormItem>
      </Space>
      <FormItem label="储备备注（含历史跟进备注）">
        <Textarea v-model:value="data.notes" :maxlength="500" />
      </FormItem>
      <Space>
        <Button type="primary" :loading="busy" @click="run(save)">
          保存储备授权
</Button><Button v-if="hasProfile" :disabled="busy" @click="withdraw">
          撤回同意并清理
        </Button>
      </Space>
    </Form>
    <p v-if="ready && mode === 'reserve' && !manage">
      储备备注（含历史跟进备注）：{{ data.notes || '未登记' }}
    </p>
    <TalentFollowUp
      v-if="ready && mode === 'reserve' && hasProfile"
      :key="reserveVersion"
      :candidate-id="candidate"
      :manage="manage"
    />
    <template v-if="ready && mode === 'panel' && panel">
      <p>
        主面试官 {{ name(panel.lead) }} · 联合面试官
        {{ panel.reviewers.map(name).join('、') || '无' }}
      </p>
      <Space
        v-if="
          manage &&
          ['INVITED', 'CONFIRMED', 'CHANGE_REQUESTED'].includes(
            String(row.status),
          )
        "
        wrap
      >
        <Select
          v-model:value="reviewers"
          mode="multiple"
          show-search
          :filter-option="false"
          @search="search"
          placeholder="搜索同部门面试官"
          style="min-width: 240px"
          :options="options"
        /><Button
          :loading="busy"
          @click="
            run(async () => {
              await setInterviewPanel(row.id, reviewers);
              await readPanel();
              message.success('已保存联合面试官');
            })
          "
        >
          保存名单
        </Button>
      </Space>
      <Divider>面试证据</Divider>
      <p v-if="!panel.evidence.length">尚未提交岗位证据。</p>
      <div v-for="f in panel.evidence" :key="`${f.author_id}-${f.competency}`">
        <strong>{{ name(f.author_id) }} · {{ skills[f.competency] }} · 证据级别
          {{ f.evidence_level }}</strong>
        <p>{{ f.observation }}（{{ f.source_ref }}）</p>
      </div>
      <Form
        v-if="
          row.status === 'ATTENDED' &&
          !panel.panelReview?.evidenceLocked &&
          [panel.lead, ...panel.reviewers].includes(mine)
        "
        layout="vertical"
      >
        <Space wrap>
          <FormItem label="岗位能力">
            <Select
              v-model:value="evidence.competency"
              :options="skillOptions"
              style="width: 180px"
            />
          </FormItem>
          <FormItem label="证据充分程度（0–5）">
            <InputNumber
              v-model:value="evidence.level"
              :min="0"
              :max="5"
              :precision="0"
            />
          </FormItem>
        </Space>
        <FormItem label="实际观察到的行为">
          <Textarea
            v-model:value="evidence.observation"
            :maxlength="800"
          />
</FormItem><FormItem label="工作样本或答题记录编号">
          <Input v-model:value="evidence.sourceRef" :maxlength="160" />
        </FormItem>
        <Button
          :loading="busy"
          @click="
            run(async () => {
              if (evidence.level == null) throw new Error('请填写证据充分程度');
              await saveInterviewEvidence(row.id, evidence);
              await readPanel();
              message.success('本人面评已保存');
            })
          "
        >
          {{
            panel.panelReview?.status === 'SINGLE'
              ? '提交本人面评'
              : '保存本人岗位证据'
          }}
        </Button>
      </Form>
      <PanelReminderActions
        v-if="manage && row.status === 'ATTENDED' && panel.reviewers.length"
        :interview-id="row.id"
      />
      <PanelReviewControls
        v-if="panel.panelReview"
        :id="row.id"
        :state="panel.panelReview"
        @refresh="
          run(async () => {
            await readPanel();
            emit('saved');
          })
        "
      />
      <JobInterviewOutline
        v-if="manage && [panel.lead, ...panel.reviewers].includes(mine)"
        :interview-id="row.id"
        :state="String(row.status)"
      />
      <template v-if="manage">
        <Divider>按能力主题拟提纲</Divider><Select
          v-model:value="topics"
          mode="multiple"
          :options="skillOptions"
          placeholder="选择岗位所需能力"
          style="width: 100%"
        /><Button
          :disabled="!topics.length"
          :loading="busy"
          @click="
            run(async () => {
              const selected = [...topics].sort();
              draft = await interviewOutline(row.id, selected);
              draftTopics = selected;
            })
          "
        >
          {{ draft?.status === 'PENDING' ? '刷新提纲' : '生成岗位提问草稿' }}
        </Button>
        <div v-if="draft">
          <strong>{{ states[draft.status] ?? draft.status }}</strong>
          <p>
            提纲引用
            {{ draftTopics.map((t, i) => `I${i + 1} ${skills[t]}`).join('、') }}
          </p>
          <p
            v-for="(t, i) in [...draft.observations, ...draft.actions]"
            :key="i"
          >
            {{ t }}
          </p>
        </div>
      </template>
    </template>
  </Modal>
</template>
