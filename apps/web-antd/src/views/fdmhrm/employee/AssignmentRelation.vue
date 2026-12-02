<script setup lang="ts">
import type {
  ManagerChoice,
  RelationRow,
  RelationView,
} from '#/api/fdmhrm/assignment-relation';
import type { EmploymentAssignment } from '#/api/fdmhrm/employee';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  FormItem,
  Input,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  listManagerChoices,
  readAssignmentRelation,
  saveAssignmentRelation,
} from '#/api/fdmhrm/assignment-relation';
const props = defineProps<{
  asOf: string;
  assignment: EmploymentAssignment;
  canManage: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const choiceError = ref('');
const data = ref<RelationView>();
const day = ref(props.asOf);
const errorMessage = ref('');
const saving = ref(false);
const choices = ref<ManagerChoice[]>([]);
const mode = ref<'ADD' | 'CORRECT' | 'VOID'>();
const point = ref<RelationRow>();
const form = reactive({
  date: '',
  manager: undefined as number | undefined,
  code: '',
  name: '',
  source: '',
  reason: '',
});
let anchor = '';
let choiceSeq = 0;
let requestId = '';
let seq = 0;
function managerText(r: RelationRow, at?: string) {
  if (r.managerRestricted) return '主管归属超出当前可见范围';
  if (!r.managerAssignmentId) return '无直属主管';
  const str = [r.managerName, r.managerNo, r.managerDept, r.managerPost]
    .filter(Boolean)
    .join(' · ');
  return at && r.managerEnd && r.managerEnd < at
    ? `${str}（主管任职已结束，请核对归属）`
    : str;
}
async function load() {
  const token = ++seq;
  data.value = undefined;
  errorMessage.value = '';
  mode.value = undefined;
  if (!day.value) return;
  try {
    const result = await readAssignmentRelation(props.assignment.id, day.value);
    if (token === seq) data.value = result;
  } catch (error) {
    if (token === seq)
      errorMessage.value =
        error instanceof Error ? error.message : '归属读取失败';
  }
}
watch(() => [props.assignment.id, day.value], load, { immediate: true });
onBeforeUnmount(() => {
  seq++;
  choiceSeq++;
});
const latest = computed(() => {
  const v = new Map<string, number>();
  for (const r of data.value?.history ?? [])
    if (!v.has(r.pointKey)) v.set(r.pointKey, r.revision);
  return v;
});
const options = computed(() => [
  { value: 0, label: '无直属主管' },
  ...choices.value.map((m) => ({
    value: m.id,
    label: [m.name, m.employeeNo, m.deptName, m.postName].join(' · '),
  })),
]);
async function search(keyword?: string) {
  const token = ++choiceSeq;
  choiceError.value = '';
  if (!form.date || !mode.value || mode.value === 'VOID') return;
  try {
    const result = await listManagerChoices(
      props.assignment.id,
      form.date,
      keyword || undefined,
    );
    if (token === choiceSeq) {
      const selected = choices.value.find((item) => item.id === form.manager);
      choices.value =
        selected && !result.some((item) => item.id === selected.id)
          ? [selected, ...result]
          : result;
    }
  } catch (error) {
    if (token === choiceSeq) {
      choices.value = [];
      choiceError.value =
        error instanceof Error ? error.message : '主管候选读取失败';
    }
  }
}
function begin(next: 'ADD' | 'CORRECT' | 'VOID', row?: RelationRow) {
  mode.value = next;
  point.value = row;
  choices.value = [];
  errorMessage.value = '';
  const { startDate, endDate } = props.assignment;
  let effectiveDay = day.value;
  if (effectiveDay < startDate) effectiveDay = startDate;
  else if (endDate && effectiveDay > endDate) effectiveDay = endDate;
  Object.assign(form, {
    date: row?.effectiveDate ?? effectiveDay,
    manager: row ? (row.managerAssignmentId ?? 0) : undefined,
    code: row?.costCenterCode ?? '',
    name: row?.costCenterName ?? '',
    source: '',
    reason: '',
  });
  if (row?.managerAssignmentId)
    choices.value = [
      {
        id: row.managerAssignmentId,
        name: row.managerName ?? '',
        employeeNo: row.managerNo ?? '',
        deptName: row.managerDept ?? '',
        postName: row.managerPost ?? '',
      },
    ];
  void search();
}
function dateChanged() {
  form.manager = undefined;
  choices.value = [];
  void search();
}
const valid = computed(
  () =>
    !!data.value &&
    !!form.date &&
    form.manager !== undefined &&
    !!form.code.trim() &&
    !!form.name.trim() &&
    !!form.source.trim() &&
    (mode.value === 'ADD' || !!form.reason.trim()),
);
async function save() {
  if (
    !valid.value ||
    !mode.value ||
    saving.value ||
    !props.canManage ||
    !data.value
  )
    return;
  const payload = {
    assignmentId: props.assignment.id,
    expectedRevision: data.value.revision,
    pointKey: point.value?.pointKey,
    voided: mode.value === 'VOID',
    effectiveDate: form.date,
    managerAssignmentId: form.manager || undefined,
    costCenterCode: form.code.trim(),
    costCenterName: form.name.trim(),
    sourceRef: form.source.trim(),
    correctionReason: form.reason.trim() || undefined,
  };
  const content = JSON.stringify(payload);
  if (anchor !== content) {
    anchor = content;
    requestId = buildUUID();
  }
  saving.value = true;
  errorMessage.value = '';
  try {
    await saveAssignmentRelation({ ...payload, requestId });
    await load();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '归属提交失败';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Drawer
    :open="true"
    title="任职主管与成本中心"
    width="660"
    @close="emit('close')"
  >
    <p>
      {{ assignment.companyName }} · {{ assignment.deptName }} ·
      {{ assignment.postName }}（{{ assignment.startDate }} 至
      {{ assignment.endDate || '未定' }}）
    </p>
    <FormItem label="查询归属日期">
      <DatePicker
        v-model:value="day"
        :allow-clear="false"
        value-format="YYYY-MM-DD"
      />
    </FormItem>
    <Alert
      v-if="errorMessage"
      type="error"
      :message="errorMessage"
      show-icon
    /><Button v-if="errorMessage" size="small" @click="load"> 刷新记录 </Button>
    <template v-if="data">
      <p v-if="data.effective">
        当日直属主管 {{ managerText(data.effective, day) }}。成本中心
        {{ data.effective.costCenterCode }} ·
        {{ data.effective.costCenterName }}。
      </p>
      <p v-else>该日无有效归属登记。</p>
      <Button v-if="canManage" @click="begin('ADD')">登记生效归属</Button>
      <h4 class="mt-4">变更与更正记录</h4>
      <ol>
        <li v-for="r in data.history" :key="r.revision" class="mb-3">
          <strong>版本 {{ r.revision }} · {{ r.effectiveDate }}
            {{ r.voided ? '撤回' : '' }}</strong>
          <div>
            {{ managerText(r) }} · {{ r.costCenterCode }} {{ r.costCenterName }}
          </div>
          <div>
            依据 {{ r.sourceRef
            }}<span v-if="r.correctionReason"> · {{ r.correctionReason }}</span>
            · 经办 #{{ r.actorId }} · {{ r.createTime }}
          </div>
          <Space
            v-if="
              canManage &&
              !r.voided &&
              !r.managerRestricted &&
              latest.get(r.pointKey) === r.revision
            "
          >
            <Button size="small" @click="begin('CORRECT', r)">更正</Button><Button size="small" @click="begin('VOID', r)">撤回生效点</Button>
          </Space>
        </li>
      </ol>
    </template>
    <section v-if="mode && canManage && data" class="mt-3">
      <h4>
        {{
          mode === 'ADD'
            ? '新增生效点'
            : mode === 'CORRECT'
              ? '更正原生效点'
              : '撤回原生效点'
        }}
      </h4>
      <FormItem label="归属生效日">
        <DatePicker
          v-model:value="form.date"
          :disabled="mode === 'VOID'"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
          @change="dateChanged"
        />
      </FormItem>
      <FormItem label="直属主管任职">
        <Select
          v-model:value="form.manager"
          :options="options"
          :disabled="mode === 'VOID'"
          show-search
          :filter-option="false"
          placeholder="按姓名或工号搜索，也可明确选无主管"
          @search="search"
        />
      </FormItem>
      <Alert
        v-if="choiceError"
        type="warning"
        :message="choiceError"
        show-icon
      />
      <FormItem label="成本中心编码">
        <Input
          v-model:value="form.code"
          :disabled="mode === 'VOID'"
          :maxlength="64"
          placeholder="批准文件中的编码"
        />
      </FormItem>
      <FormItem label="成本中心名称">
        <Input
          v-model:value="form.name"
          :disabled="mode === 'VOID'"
          :maxlength="100"
        />
      </FormItem>
      <FormItem label="批准或更正依据编号">
        <Input v-model:value="form.source" :maxlength="160" />
      </FormItem>
      <FormItem v-if="mode !== 'ADD'" label="更正或撤回原因">
        <Textarea v-model:value="form.reason" :maxlength="300" />
      </FormItem>
      <Space>
        <Button
          type="primary"
          :disabled="!valid"
          :loading="saving"
          @click="save"
        >
          保存归属记录
</Button><Button :disabled="saving" @click="mode = undefined"> 取消 </Button>
      </Space>
    </section>
  </Drawer>
</template>
