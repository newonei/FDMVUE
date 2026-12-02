<script setup lang="ts">
import type {
  CandidateChoice,
  CandidateDossier,
  Check,
  Experience,
  Source,
} from '#/api/fdmhrm/candidate-dossier';

import { onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Divider,
  FormItem,
  Input,
  message,
  Modal,
  Select,
  Space,
} from 'ant-design-vue';

import {
  getCandidateDossier,
  getDossierOptions,
  linkCandidates,
  registerResume,
  removeResume,
  unlinkCandidates,
  verifyResume,
} from '#/api/fdmhrm/candidate-dossier';

import ResumeTextEditor from './ResumeTextEditor.vue';

const props = defineProps<{
  candidate: number;
  manage: boolean;
  name?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const choices = ref<CandidateChoice[]>([]);
const counterpart = ref<CandidateDossier>();
const dossier = ref<CandidateDossier>();
const busy = ref(false);
const errorMessage = ref('');
const showNew = ref(false);
const intakeEditor = ref<'NEW' | number>();
const other = ref<number>();
const checked = ref(false);
const linkRef = ref('');
const verifyRef = ref('');
const version = ref<number>();
const decision = ref<Check>('VERIFIED');
const sources: Record<Source, string> = {
  CANDIDATE: '候选人本人提供',
  REFERRAL: '人才推荐',
  RECRUITING_EVENT: '招聘活动',
  INTERNAL_ARCHIVE: '内部受控档案',
};
const kinds: Record<Experience['kind'], string> = {
  EMPLOYMENT: '任职',
  EDUCATION: '教育',
  PROJECT: '项目',
};
const statuses = {
  PENDING: '待核验',
  VERIFIED: '已核验',
  DISPUTED: '存在异议',
};
const opts = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const makeKey = () =>
  globalThis.crypto?.randomUUID?.() ??
  `record-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const draft = reactive({
  requestKey: makeKey(),
  source: 'CANDIDATE' as Source,
  archiveRef: '',
  retainUntil: '',
  experiences: [] as Experience[],
});
async function load() {
  dossier.value = await getCandidateDossier(props.candidate);
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    await fn();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '操作未完成，请重试';
  } finally {
    busy.value = false;
  }
}
onMounted(() => run(load));
function openRegister() {
  showNew.value = true;
  if (!draft.retainUntil) draft.retainUntil = dossier.value?.consentUntil ?? '';
}
async function save() {
  if (
    !draft.archiveRef.trim() ||
    !draft.retainUntil ||
    draft.experiences.some(
      (e) => !e.role.trim() || !e.organization.trim() || !e.startDate,
    )
  ) {
    message.warning('请填完档案编号、期限及所添加经历的必填项');
    return;
  }
  await registerResume(props.candidate, {
    ...draft,
    archiveRef: draft.archiveRef.trim(),
    experiences: draft.experiences.map((e) => ({
      ...e,
      endDate: e.endDate || undefined,
    })),
  });
  showNew.value = false;
  draft.requestKey = makeKey();
  draft.archiveRef = '';
  draft.experiences = [];
  await load();
  message.success('已登记为新的简历版本');
}
async function verify(id: number) {
  if (!verifyRef.value.trim()) {
    message.warning('请填写核验凭证编号');
    return;
  }
  await verifyResume(
    props.candidate,
    id,
    decision.value,
    verifyRef.value.trim(),
  );
  version.value = undefined;
  await load();
}
let searchRound = 0;
let selectRound = 0;
async function search(q: string) {
  const n = ++searchRound;
  if (!q.trim()) {
    choices.value = [];
    return;
  }
  try {
    const rows = await getDossierOptions(props.candidate, q.trim());
    if (n === searchRound) choices.value = rows;
  } catch (error) {
    if (n === searchRound)
      errorMessage.value =
        error instanceof Error ? error.message : '无法查询候选记录';
  }
}
async function compare(value: number | undefined) {
  const n = ++selectRound;
  other.value = value;
  checked.value = false;
  linkRef.value = '';
  counterpart.value = undefined;
  if (!value) return;
  try {
    const result = await getCandidateDossier(value);
    if (n === selectRound) counterpart.value = result;
  } catch (error) {
    if (n === selectRound)
      errorMessage.value =
        error instanceof Error ? error.message : '无法读取对照档案';
  }
}
async function link() {
  if (
    !other.value ||
    !checked.value ||
    !linkRef.value.trim() ||
    !counterpart.value
  ) {
    message.warning('请核对所选候选资料，确认同人并填写凭证编号');
    return;
  }
  await linkCandidates(
    props.candidate,
    other.value,
    true,
    linkRef.value.trim(),
  );
  await compare(undefined);
  choices.value = [];
  await load();
}
function withdrawVersion(id: number, parsed: boolean) {
  Modal.confirm({
    title: parsed
      ? '撤回整份导入简历及其全部更正版本？'
      : '撤回此版本的资料和经历？',
    onOk: () =>
      run(async () => {
        await removeResume(props.candidate, id);
        await load();
      }),
  });
}
function unlink(id: number) {
  Modal.confirm({
    title: '解除两份候选记录的关联？',
    onOk: () =>
      run(async () => {
        await unlinkCandidates(props.candidate, id);
        await load();
      }),
  });
}
</script>
<template>
  <Modal
    open
    :title="`简历与同人记录 · ${name ?? candidate}`"
    width="800px"
    :footer="null"
    @cancel="emit('close')"
  >
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      show-icon
      type="error"
    /><Button v-if="!dossier && !busy" @click="run(load)"> 重新读取 </Button>
    <template v-if="dossier">
      <p>候选记录 #{{ candidate }} · 储备授权至 {{ dossier.consentUntil }}</p>
      <Divider orientation="left">简历来源与历史版本</Divider>
      <Button
        v-if="manage && !intakeEditor"
        class="mb-2"
        @click="intakeEditor = 'NEW'"
      >
        导入授权简历文本
      </Button>
      <ResumeTextEditor
        v-if="manage && intakeEditor === 'NEW'"
        :candidate="candidate"
        :until="dossier.consentUntil"
        @saved="
          intakeEditor = undefined;
          run(load);
        "
        @close="intakeEditor = undefined"
      />
      <p v-if="!dossier.versions.length">尚无有效的简历档案。</p>
      <Card
        v-for="v in dossier.versions"
        :key="v.id"
        size="small"
        class="mb-3"
        :title="`V${v.versionNo} · ${sources[v.sourceKind]} · ${
          statuses[v.verification]
        }`"
      >
        <p>内部档案 {{ v.archiveRef }} · 保留至 {{ v.retainUntil }}</p>
        <p v-for="(e, i) in v.experiences" :key="i">
          {{ kinds[e.kind] }} {{ e.organization }} · {{ e.role }}
          {{ e.startDate }} 至 {{ e.endDate || '至今' }}
        </p>
        <template v-if="v.intake">
          <ul>
            <li v-for="(item, k) in v.intake.items" :key="k">
              {{
                {
                  EDUCATION: '教育',
                  EMPLOYMENT: '工作',
                  PROJECT: '项目',
                  SKILL: '技能',
                }[item.kind]
              }}
              · {{ item.description }}（{{
                item.line ? `原文第 ${item.line} 行` : '人工补录'
              }}）
            </li>
          </ul>
          <details>
            <summary>核对保留的来源行</summary>
            <p v-for="e in v.intake.evidence" :key="e.line">
              第 {{ e.line }} 行 · {{ e.text }}
            </p>
          </details>
          <p v-if="v.intake.correctionRef">
            更正凭证 {{ v.intake.correctionRef }}
          </p>
          <Button
            v-if="manage && v.intake.latest && intakeEditor !== v.id"
            @click="intakeEditor = v.id"
          >
            校正提取字段
          </Button>
          <ResumeTextEditor
            v-if="manage && intakeEditor === v.id"
            :candidate="candidate"
            :version-id="v.id"
            :intake="v.intake"
            :until="dossier.consentUntil"
            @saved="
              intakeEditor = undefined;
              run(load);
            "
            @close="intakeEditor = undefined"
          />
        </template>
        <p v-if="v.checkRef">核验凭证 {{ v.checkRef }}</p>
        <Space v-if="manage" wrap>
          <Button
            v-if="
              v.verification === 'PENDING' && (!v.intake || v.intake.latest)
            "
            @click="
              version = v.id;
              verifyRef = '';
              decision = 'VERIFIED';
            "
          >
            人工核验
          </Button>
          <Button danger @click="withdrawVersion(v.id, !!v.intake)">
            {{ v.intake ? '撤回导入简历' : '撤回版本' }}
          </Button>
        </Space>
        <template v-if="manage && version === v.id">
          <FormItem label="核验结论">
            <Select
              v-model:value="decision"
              :options="opts({ VERIFIED: '已核验', DISPUTED: '存在异议' })"
            />
          </FormItem>
          <FormItem label="核验凭证编号">
            <Input v-model:value="verifyRef" :maxlength="80" />
          </FormItem>
          <Button :loading="busy" @click="run(() => verify(v.id))">
            保存核验
          </Button>
        </template>
      </Card>
      <Button v-if="manage && !showNew" @click="openRegister">
        登记简历版本
      </Button>
      <Card v-if="showNew && manage" size="small" title="登记新版本">
        <FormItem label="来源">
          <Select v-model:value="draft.source" :options="opts(sources)" />
        </FormItem>
        <FormItem label="内部档案编号">
          <Input
            v-model:value="draft.archiveRef"
            placeholder="例如 CV-2026-031"
            :maxlength="80"
          />
        </FormItem>
        <FormItem label="授权保留至">
          <Input
            v-model:value="draft.retainUntil"
            type="date"
            :max="dossier.consentUntil"
          />
        </FormItem>
        <Card
          v-for="(e, i) in draft.experiences"
          :key="i"
          size="small"
          :title="`待核对经历 ${i + 1}`"
        >
          <FormItem label="经历类型">
            <Select v-model:value="e.kind" :options="opts(kinds)" />
          </FormItem>
          <FormItem label="单位、学校或项目">
            <Input v-model:value="e.organization" :maxlength="100" />
          </FormItem>
          <FormItem label="岗位、专业或职责">
            <Input v-model:value="e.role" :maxlength="100" />
          </FormItem>
          <Space>
            <FormItem label="开始日期">
              <Input v-model:value="e.startDate" type="date" />
</FormItem><FormItem label="结束日期">
              <Input v-model:value="e.endDate" type="date" :min="e.startDate" />
            </FormItem>
          </Space>
          <Button @click="draft.experiences.splice(i, 1)">
            删除这段经历
          </Button>
        </Card>
        <Space wrap>
          <Button
            :disabled="draft.experiences.length >= 20"
            @click="
              draft.experiences.push({
                kind: 'EMPLOYMENT',
                organization: '',
                role: '',
                startDate: '',
              })
            "
          >
            添加经历
          </Button>
          <Button type="primary" :loading="busy" @click="run(save)">
            保存新版本
</Button><Button @click="showNew = false">收起</Button>
        </Space>
      </Card>
      <Divider orientation="left">人工核实的同人记录</Divider>
      <p v-if="!dossier.links.length">暂无可见的关联记录。</p>
      <p v-for="l in dossier.links" :key="l.id">
        {{ l.name }} #{{ l.id }} · 核验凭证 {{ l.evidenceRef }} · 至
        {{ l.retainUntil }}
        <Button v-if="manage" size="small" @click="unlink(l.id)">
          解除关联
        </Button>
      </p>
      <template v-if="manage">
        <FormItem label="对照候选记录">
          <Select
            :value="other"
            show-search
            allow-clear
            :filter-option="false"
            placeholder="输入同公司候选人姓名或编号"
            :options="
              choices.map((c) => ({ value: c.id, label: `${c.name} #${c.id}` }))
            "
            @search="search"
            @change="(v) => compare(v ? Number(v) : undefined)"
          />
        </FormItem>
        <template v-if="other && counterpart">
          <p>
            候选记录 #{{ other }} · 有效简历
            {{ counterpart.versions.length }} 份
          </p>
          <p v-for="v in counterpart.versions" :key="v.id">
            V{{ v.versionNo }} · {{ sources[v.sourceKind] }} ·
            {{ v.archiveRef }} · {{ statuses[v.verification] }}
          </p>
          <FormItem label="同人核验凭证编号">
            <Input v-model:value="linkRef" :maxlength="80" />
          </FormItem>
          <Checkbox v-model:checked="checked">
            我已核实两份候选记录属于同一人
          </Checkbox>
          <Button :disabled="!checked" :loading="busy" @click="run(link)">
            确认建立关联
          </Button>
        </template>
      </template>
      <Divider orientation="left">原始应聘与面试编号</Divider>
      <p v-if="!dossier.journeys.length">当前范围内暂无应聘记录。</p>
      <p
        v-for="j in dossier.journeys"
        :key="`${j.applicationId}-${j.interviewId || 0}`"
      >
        候选 #{{ j.candidateId }} 应聘 #{{ j.applicationId
        }}<span v-if="j.interviewId">
          面试 #{{ j.interviewId }}（第 {{ j.roundNo }} 轮）</span>
      </p>
    </template>
  </Modal>
</template>
