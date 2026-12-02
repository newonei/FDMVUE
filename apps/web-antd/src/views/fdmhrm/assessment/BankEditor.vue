<script setup lang="ts">
import type {
  AssessmentKind,
  Question,
  Revision,
  Version,
} from '#/api/fdmhrm/assessment';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import {
  Button,
  Card,
  DatePicker,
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

import { createBank, getVersion, reviseBank } from '#/api/fdmhrm/assessment';
import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';

import QuestionProfileFields from './QuestionProfileFields.vue';

const props = defineProps<{ version?: Version }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const directory = ref<HrmDirectory>();
const form = reactive({
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  postId: undefined as number | undefined,
  kind: 'WORK_SAMPLE' as AssessmentKind,
  title: '',
  purpose: '',
  source: '',
  rights: '',
  licenseRef: '',
  licenseUntil: '',
  questions: [] as Question[],
});
const busy = ref(false);
const names = { label: 'name', value: 'id' };
const depts = computed(
  () =>
    directory.value?.departments.filter((d) =>
      directory.value?.scopes.some(
        (s) =>
          s.companyId === form.companyId &&
          (s.deptId === null || s.deptId === d.id),
      ),
    ) ?? [],
);
const kinds = [
  { label: '岗位工作样本', value: 'WORK_SAMPLE' },
  { label: '自愿发展偏好问卷', value: 'PREFERENCE' },
  { label: '授权 MBTI® 登记', value: 'LICENSED_MBTI' },
];
const choice = (format: string) => format === 'SINGLE' || format === 'MULTI';
const formats = [
  { label: '文本作答', value: 'TEXT' },
  { label: '情景判断（开放作答）', value: 'SCENARIO' },
  { label: '案例分析（开放作答）', value: 'CASE' },
  { label: '案例 / 实操作品（受控档案引用）', value: 'ARCHIVE_REF' },
  { label: '单选', value: 'SINGLE' },
  { label: '多选', value: 'MULTI' },
];
function seed(kind: AssessmentKind) {
  if (kind === 'LICENSED_MBTI') return [];
  if (kind === 'PREFERENCE')
    return [
      {
        key: 'practice',
        prompt: '学习一项新工具时，你愿意先尝试哪些方式？',
        format: 'MULTI',
        choices: ['观看演示', '阅读说明', '独立练习', '与同伴讨论'],
        rubric: '',
      } satisfies Question,
    ];
  return [
    {
      key: 'sample',
      prompt: '依据所提供的脱敏周报，提出一个可验证的原因及下一步验证办法。',
      format: 'TEXT',
      choices: [],
      maxScore: 5,
      rubric:
        '零分：缺少回答。中间档：给出一个有依据的解释。满分：提出可核实的依据、对照及验证步骤。',
    } satisfies Question,
  ];
}
watch(
  () => form.kind,
  (k) => {
    if (!props.version) form.questions = seed(k);
  },
);
onMounted(async () => {
  directory.value = await getHrmDirectoryOptions();
  if (props.version) {
    const v = await getVersion(props.version.id);
    Object.assign(form, v, {
      questions: (v.questions ?? []).map((q) => ({
        ...q,
        maxScore: v.kind === 'WORK_SAMPLE' ? (q.maxScore ?? 5) : undefined,
        choices: [...q.choices],
      })),
    });
  } else {
    form.companyId = directory.value.companies[0]?.id;
    form.deptId = depts.value[0]?.id;
    form.questions = seed(form.kind);
  }
});
async function save() {
  if (
    !form.companyId ||
    !form.deptId ||
    !form.title.trim() ||
    !form.source.trim() ||
    !form.purpose.trim() ||
    (form.kind === 'WORK_SAMPLE' && !form.postId)
  ) {
    message.warning('请填写主体、名称、来源、使用目的及适用岗位');
    return;
  }
  if (
    form.kind === 'LICENSED_MBTI' &&
    (!form.licenseUntil || !form.licenseRef.trim() || !form.rights.trim())
  ) {
    message.warning('请登记供应商授权凭据、范围及有效期');
    return;
  }
  const revision: Revision = {
    purpose: form.purpose,
    source: form.source,
    questions:
      form.kind === 'LICENSED_MBTI'
        ? []
        : form.questions.map((q) => ({
            ...q,
            maxScore: form.kind === 'WORK_SAMPLE' ? q.maxScore : undefined,
            materialRef:
              q.format === 'ARCHIVE_REF' ? q.materialRef?.trim() : undefined,
            choices: choice(q.format)
              ? q.choices.map((v) => v.trim()).filter(Boolean)
              : [],
            rubric:
              form.kind === 'WORK_SAMPLE' && !choice(q.format) ? q.rubric : '',
            correctChoices:
              form.kind === 'WORK_SAMPLE' && choice(q.format)
                ? q.correctChoices?.map((v) => v.trim())
                : undefined,
          })),
    rights: form.kind === 'LICENSED_MBTI' ? form.rights : undefined,
    licenseRef: form.kind === 'LICENSED_MBTI' ? form.licenseRef : undefined,
    licenseUntil: form.kind === 'LICENSED_MBTI' ? form.licenseUntil : undefined,
  };
  for (const q of revision.questions) {
    if (
      form.kind === 'WORK_SAMPLE' &&
      (typeof q.maxScore !== 'number' ||
        !Number.isInteger(q.maxScore) ||
        q.maxScore < 1 ||
        q.maxScore > 100)
    ) {
      message.warning('每道岗位题须填写 1 至 100 之间的整数满分');
      return;
    }
    if (
      q.format === 'ARCHIVE_REF' &&
      !/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u.test(q.materialRef ?? '')
    ) {
      message.warning(
        '请填写受控案例材料编号，仅限文字、数字、点、下划线和横线',
      );
      return;
    }

    if (
      form.kind === 'WORK_SAMPLE' &&
      choice(q.format) &&
      (!q.correctChoices?.length ||
        q.correctChoices.some((v) => !q.choices.includes(v)) ||
        (q.format === 'SINGLE' && q.correctChoices.length !== 1))
    ) {
      message.warning(`请为“${q.prompt}”选择当前选项中的标准答案`);
      return;
    }
  }
  busy.value = true;
  try {
    await (props.version
      ? reviseBank(props.version.bankId, revision)
      : createBank(
          form.companyId,
          form.deptId,
          form.postId,
          form.kind,
          form.title.trim(),
          revision,
        ));
    message.success('已保存草稿版本');
    emit('saved');
  } finally {
    busy.value = false;
  }
}
function add() {
  let i = form.questions.length + 1;
  while (form.questions.some((q) => q.key === `q${i}`)) i++;
  form.questions.push({
    key: `q${i}`,
    prompt: '',
    format: 'TEXT',
    choices: [],
    maxScore: form.kind === 'WORK_SAMPLE' ? 5 : undefined,
    rubric: '',
  });
}
</script>
<template>
  <Modal
    open
    :width="760"
    :title="version ? '创建题库新版本' : '新建测评题库'"
    :confirm-loading="busy"
    ok-text="保存草稿"
    @ok="save"
    @cancel="emit('close')"
  >
    <Form layout="vertical">
      <FormItem label="题库类别">
        <Select
          v-model:value="form.kind"
          :disabled="!!version"
          :options="kinds"
        />
      </FormItem>
      <Space wrap>
        <FormItem label="公司" required>
          <Select
            v-model:value="form.companyId"
            :disabled="!!version"
            style="width: 185px"
            :options="directory?.companies"
            :field-names="names"
            @change="form.deptId = depts[0]?.id"
          />
        </FormItem>
        <FormItem label="部门" required>
          <Select
            v-model:value="form.deptId"
            :disabled="!!version"
            style="width: 155px"
            :options="depts"
            :field-names="names"
          />
        </FormItem>
        <FormItem label="适用岗位" :required="form.kind === 'WORK_SAMPLE'">
          <Select
            v-model:value="form.postId"
            allow-clear
            :disabled="!!version"
            style="width: 160px"
            :options="directory?.posts"
            :field-names="names"
          />
        </FormItem>
      </Space>
      <FormItem label="题库名称" required>
        <Input
          v-model:value="form.title"
          :disabled="!!version"
          :maxlength="160"
        />
      </FormItem>
      <FormItem label="向参与者说明的使用目的与接收方" required>
        <Textarea v-model:value="form.purpose" :maxlength="500" />
      </FormItem>
      <FormItem label="命题来源或测评供应商" required>
        <Input v-model:value="form.source" :maxlength="240" />
      </FormItem>
      <template v-if="form.kind === 'LICENSED_MBTI'">
        <FormItem label="授权合同或许可编号" required>
          <Input v-model:value="form.licenseRef" :maxlength="200" />
        </FormItem>
        <FormItem label="许可使用范围和报告分享约定" required>
          <Textarea v-model:value="form.rights" :maxlength="500" />
        </FormItem>
        <FormItem label="授权有效至" required>
          <DatePicker
            v-model:value="form.licenseUntil"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
      </template>
      <template v-else>
        <Card
          v-for="(q, i) in form.questions"
          :key="q.key"
          :title="`第 ${i + 1} 题`"
          class="mb-3"
          size="small"
        >
          <template #extra>
            <Button type="link" @click="form.questions.splice(i, 1)">
              移除
            </Button>
          </template>
          <FormItem label="题型">
            <Select
              v-model:value="q.format"
              :options="
                formats.filter(
                  (f) =>
                    form.kind === 'WORK_SAMPLE' ||
                    ['TEXT', 'SINGLE', 'MULTI'].includes(f.value),
                )
              "
            />
          </FormItem>
          <template v-if="form.kind === 'WORK_SAMPLE'">
            <FormItem label="本题满分（1–100 的整数）" required>
              <InputNumber
                :value="q.maxScore ?? undefined"
                :min="1"
                :max="100"
                :precision="0"
                @update:value="
                  (value) =>
                    (q.maxScore = value == null ? undefined : Number(value))
                "
              />
            </FormItem>
            <QuestionProfileFields v-model="q.profile" />
            <FormItem label="本题命题来源（留空沿用题库来源）">
              <Input v-model:value="q.itemSource" :maxlength="240" />
            </FormItem>
            <FormItem label="本题使用授权或自编依据编号">
              <Input v-model:value="q.itemLicenseRef" :maxlength="200" />
            </FormItem>
          </template>
          <FormItem label="题目" required>
            <Textarea v-model:value="q.prompt" :maxlength="480" />
          </FormItem>
          <FormItem
            v-if="q.format === 'ARCHIVE_REF'"
            label="受控案例材料编号"
            required
          >
            <Input
              v-model:value="q.materialRef"
              :maxlength="80"
              placeholder="例如 CASE-OPS-013"
            />
          </FormItem>
          <FormItem v-if="choice(q.format)" label="选项（每行一个）" required>
            <Textarea
              :value="q.choices.join('\n')"
              @update:value="(v) => (q.choices = v.split('\n'))"
            />
          </FormItem>
          <FormItem
            v-if="form.kind === 'WORK_SAMPLE' && choice(q.format)"
            label="标准答案（全部选对得本题满分，其余得零分）"
            required
          >
            <Select
              v-if="q.format === 'SINGLE'"
              :value="q.correctChoices?.[0]"
              :options="
                q.choices.filter(Boolean).map((v) => ({ value: v, label: v }))
              "
              @update:value="(v) => (q.correctChoices = [String(v)])"
            />
            <Select
              v-else
              v-model:value="q.correctChoices"
              mode="multiple"
              :options="
                q.choices.filter(Boolean).map((v) => ({ value: v, label: v }))
              "
            />
          </FormItem>
          <FormItem
            v-if="form.kind === 'WORK_SAMPLE' && !choice(q.format)"
            :label="`0 至 ${q.maxScore ?? '…'} 分的人工评分标尺与依据`"
            required
          >
            <Textarea v-model:value="q.rubric" :maxlength="500" />
          </FormItem>
        </Card>
        <Button :disabled="form.questions.length >= 40" @click="add">
          添加题目
        </Button>
      </template>
    </Form>
  </Modal>
</template>
