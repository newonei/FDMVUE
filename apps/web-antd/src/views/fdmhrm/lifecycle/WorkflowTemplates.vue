<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { CaseType } from '#/api/fdmhrm/lifecycle';
import type {
  WorkflowDraft,
  WorkflowField,
  WorkflowPreview,
  WorkflowTemplate,
} from '#/api/fdmhrm/lifecycle-workflow';

import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  FormItem,
  Input,
  Pagination,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  decideWorkflow,
  draftWorkflow,
  previewWorkflow,
  workflowPage,
} from '#/api/fdmhrm/lifecycle-workflow';

import { departmentOptions } from '../employee/employment';
import { caseTypes } from './labels';
const props = defineProps<{ canManage: boolean; directory?: HrmDirectory }>();
const edit = ref(false);
const error = ref('');
const page = ref(1);
const preview = ref<WorkflowPreview>();
const rows = ref<WorkflowTemplate[]>([]);
const saving = ref(false);
const source = ref('');
const total = ref(0);
const statusNames = { DRAFT: '草稿', PUBLISHED: '已发布', STOPPED: '已停用' };
const kinds = [
  { value: 'TEXT', label: '文本' },
  { value: 'NUMBER', label: '数字' },
  { value: 'DATE', label: '日期' },
  { value: 'YES_NO', label: '是否' },
];
const types = Object.entries(caseTypes).map(([value, label]) => ({
  value,
  label,
}));
const form = reactive({
  id: undefined as number | undefined,
  revision: 0,
  name: '',
  company: undefined as number | undefined,
  dept: undefined as number | undefined,
  post: undefined as number | undefined,
  type: 'ONBOARDING' as CaseType,
  defaultGoal: '',
  date: '',
  source: '',
  steps: '',
  fields: [] as WorkflowField[],
});
const depts = computed(() => departmentOptions(props.directory, form.company));
let anchor = '';
let readSeq = 0;
let requestId = '';
let seq = 0;
function key(data: unknown) {
  const signature = JSON.stringify(data);
  if (anchor !== signature) {
    anchor = signature;
    requestId = buildUUID();
  }
  return requestId;
}
function message(e: unknown) {
  error.value = e instanceof Error ? e.message : '操作失败，请刷新后重试';
}
async function list(p = 1) {
  const token = ++seq;
  page.value = p;
  try {
    const r = await workflowPage(p);
    if (token === seq) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (token === seq) message(error);
  }
}
onMounted(() => void list());
onBeforeUnmount(() => {
  seq++;
  readSeq++;
});
async function open(id: number) {
  const token = ++readSeq;
  source.value = '';
  error.value = '';
  preview.value = undefined;
  try {
    const r = await previewWorkflow(id);
    if (token === readSeq) preview.value = r;
  } catch (error) {
    if (token === readSeq) message(error);
  }
}
function start(row?: WorkflowPreview, copy = false) {
  if (!props.canManage) return;
  error.value = '';
  Object.assign(form, {
    id: copy ? undefined : row?.id,
    revision: copy ? 0 : (row?.revision ?? 0),
    company: row?.companyId,
    dept: row?.deptId,
    post: row?.postId || undefined,
    type: row?.caseType ?? 'ONBOARDING',
    date: row?.effectiveDate ?? '',
    name: row?.name ?? '',
    source: row?.sourceRef ?? '',
    steps: row?.extraSteps.join('\n') ?? '',
    defaultGoal: row?.defaultProbationGoal ?? '',
    fields: row?.fields.map((f) => ({ ...f })) ?? [],
  });
  preview.value = undefined;
  edit.value = true;
}
async function save() {
  if (
    !props.canManage ||
    !form.company ||
    !form.dept ||
    !form.name.trim() ||
    !form.source.trim() ||
    !form.date ||
    saving.value
  )
    return;
  const steps = form.steps
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    steps.length > 12 ||
    form.fields.some(
      (f) => !f.label.trim() || !/^[a-z][a-z0-9_]{0,31}$/.test(f.key),
    ) ||
    (steps.length === 0 &&
      form.fields.length === 0 &&
      !(form.type === 'PROBATION' && form.defaultGoal.trim()))
  ) {
    error.value =
      '请填写有效的补充步骤、字段或试用目标。字段编码用小写字母起始，可含数字和下划线，最多 12 个步骤。';
    return;
  }
  const data: Omit<WorkflowDraft, 'requestId'> = {
    id: form.id,
    expectedRevision: form.revision,
    companyId: form.company,
    deptId: form.dept,
    postId: form.post,
    caseType: form.type,
    name: form.name.trim(),
    effectiveDate: form.date,
    sourceRef: form.source.trim(),
    steps,
    ...(form.type === 'PROBATION'
      ? { defaultProbationGoal: form.defaultGoal.trim() }
      : {}),
    fields: form.fields.map((f) => ({ ...f, label: f.label.trim() })),
  };
  saving.value = true;
  error.value = '';
  try {
    const id = await draftWorkflow({ ...data, requestId: key(data) });
    edit.value = false;
    await list();
    await open(id);
  } catch (error) {
    message(error);
  } finally {
    saving.value = false;
  }
}
async function decide(action: 'PUBLISH' | 'STOP') {
  if (
    !props.canManage ||
    !preview.value ||
    !source.value.trim() ||
    saving.value
  )
    return;
  const data = {
    id: preview.value.id,
    action,
    expectedRevision: preview.value.revision,
    sourceRef: source.value.trim(),
  };
  saving.value = true;
  error.value = '';
  try {
    await decideWorkflow({ ...data, requestId: key(data) });
    await list();
    await open(data.id);
  } catch (error) {
    message(error);
  } finally {
    saving.value = false;
  }
}
function nameFor(list: undefined | { id: number; name: string }[], id: number) {
  return list?.find((i) => i.id === id)?.name ?? `编号 ${id}`;
}
</script>
<template>
  <Alert
    v-if="error && !edit && !preview"
    type="warning"
    :message="error"
    show-icon
  />
  <Space class="mb-3">
    <Button v-if="canManage" type="primary" @click="start()">
      新建流程草稿
</Button><Button @click="list(page)">刷新模板</Button>
  </Space>
  <div class="overflow-auto">
    <table class="w-full text-left">
      <thead>
        <tr>
          <th>模板</th>
          <th>适用组织与岗位</th>
          <th>业务 / 生效日期</th>
          <th>状态</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rows" :key="r.id">
          <td>{{ r.name }}</td>
          <td>
            {{ nameFor(directory?.companies, r.companyId) }} /
            {{ nameFor(directory?.departments, r.deptId) }} /
            {{ r.postId ? nameFor(directory?.posts, r.postId) : '全岗位' }}
          </td>
          <td>{{ caseTypes[r.caseType] }} · {{ r.effectiveDate }}</td>
          <td>{{ statusNames[r.status] }} · v{{ r.revision }}</td>
          <td><Button size="small" @click="open(r.id)">预览模板</Button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-if="!rows.length">暂无可见模板，新事项使用系统基础清单。</p>
  <Pagination
    v-if="total > 20"
    :current="page"
    :total="total"
    :page-size="20"
    :show-size-changer="false"
    @change="list"
  />
  <Drawer
    v-if="preview"
    open
    :width="620"
    title="流程模板预览"
    @close="preview = undefined"
  >
    <Alert v-if="error" type="warning" :message="error" show-icon />
    <h3>
      {{ preview.name }} · {{ statusNames[preview.status] }} v{{
        preview.revision
      }}
    </h3>
    <p>
      {{ caseTypes[preview.caseType] }} · {{ preview.effectiveDate }} 生效 ·
      依据 {{ preview.sourceRef }}
    </p>
    <p>
      建单优先使用该日岗位专用版本，其次使用部门全岗位版本。同一生效日取最新登记的适用版本。已建单沿用冻结内容。
    </p>
    <h4>办理顺序</h4>
    <ol>
      <li v-for="s in preview.allSteps" :key="s">{{ s }}</li>
    </ol>
    <h4>补充字段</h4>
    <ul>
      <li v-for="f in preview.fields" :key="f.key">
        {{ f.label }} · {{ kinds.find((k) => k.value === f.kind)?.label }} ·
        {{ f.required ? '必填' : '选填' }}
      </li>
    </ul>
    <details>
      <summary>版本办理历史</summary>
      <ul>
        <li v-for="e in preview.events" :key="e.revision">
          v{{ e.revision }} · {{ e.action }} · {{ e.sourceRef }} · 经办 #{{
            e.actorId
          }}
          · {{ e.createTime }}
        </li>
      </ul>
    </details>
    <template
      v-if="preview.caseType === 'PROBATION' && preview.defaultProbationGoal"
    >
      <h4>报到时带出的试用目标</h4>
      <p class="whitespace-pre-wrap">{{ preview.defaultProbationGoal }}</p>
    </template>
    <template v-if="canManage">
      <Space wrap class="my-3">
        <Button v-if="preview.status === 'DRAFT'" @click="start(preview)">
          编辑草稿
</Button><Button @click="start(preview, true)">复制为新版本</Button>
      </Space>
      <template v-if="preview.status !== 'STOPPED'">
        <FormItem label="发布或停用依据">
          <Input v-model:value="source" :maxlength="160" />
        </FormItem>
        <Button
          :loading="saving"
          :disabled="!source.trim()"
          @click="decide(preview.status === 'DRAFT' ? 'PUBLISH' : 'STOP')"
        >
          {{ preview.status === 'DRAFT' ? '复核并发布' : '停用模板' }}
        </Button>
      </template>
    </template>
  </Drawer>
  <Drawer
    v-if="edit"
    open
    :width="680"
    title="办理流程草稿"
    @close="edit = false"
  >
    <Alert v-if="error" type="warning" :message="error" show-icon />
    <FormItem label="模板名称">
      <Input v-model:value="form.name" :maxlength="100" />
    </FormItem>
    <FormItem label="公司">
      <Select
        v-model:value="form.company"
        :disabled="!!form.id"
        :options="directory?.companies"
        :field-names="{ label: 'name', value: 'id' }"
        @change="form.dept = undefined"
      />
    </FormItem>
    <FormItem label="部门">
      <Select
        v-model:value="form.dept"
        :disabled="!!form.id"
        :options="depts"
        :field-names="{ label: 'name', value: 'id' }"
      />
    </FormItem>
    <FormItem label="适用岗位">
      <Select
        v-model:value="form.post"
        allow-clear
        placeholder="部门全岗位"
        :options="directory?.posts"
        :field-names="{ label: 'name', value: 'id' }"
      />
    </FormItem>
    <FormItem label="事项类型">
      <Select v-model:value="form.type" :options="types" />
    </FormItem>
    <FormItem label="生效日期">
      <DatePicker
        v-model:value="form.date"
        value-format="YYYY-MM-DD"
        :allow-clear="false"
      />
    </FormItem>
    <FormItem label="制度依据">
      <Input v-model:value="form.source" :maxlength="160" />
    </FormItem>
    <FormItem
      v-if="form.type === 'PROBATION'"
      label="默认试用目标"
      extra="发布后，匹配该模板的报到单会带出目标，经办人可以按实际约定修改。"
    >
      <Textarea v-model:value="form.defaultGoal" :maxlength="500" :rows="3" />
    </FormItem>
    <FormItem label="补充步骤（每行一步）">
      <Textarea
        v-model:value="form.steps"
        :rows="3"
        placeholder="基础清单后依次办理"
      />
    </FormItem>
    <h4>补充字段</h4>
    <div v-for="(f, i) in form.fields" :key="i" class="mb-2 grid gap-2">
      <Input
        v-model:value="f.key"
        placeholder="字段编码，如 archive_ref"
        :maxlength="32"
      /><Input v-model:value="f.label" placeholder="字段名称" :maxlength="60" />
      <Space>
        <Select
          v-model:value="f.kind"
          :options="kinds"
          style="width: 110px"
        /><Checkbox v-model:checked="f.required">必填</Checkbox><Button @click="form.fields.splice(i, 1)">移除字段</Button>
      </Space>
    </div>
    <Space>
      <Button
        :disabled="form.fields.length >= 12"
        @click="
          form.fields.push({
            key: '',
            label: '',
            kind: 'TEXT',
            required: false,
          })
        "
      >
        添加字段
      </Button>
      <Button type="primary" :loading="saving" @click="save">
        保存并预览草稿
      </Button>
    </Space>
  </Drawer>
</template>
