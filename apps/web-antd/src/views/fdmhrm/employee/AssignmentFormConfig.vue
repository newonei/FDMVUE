<script setup lang="ts">
import type {
  AssignmentField,
  FormVersion,
} from '#/api/fdmhrm/assignment-forms';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import {
  draftAssignmentForm,
  formVersions,
  publishAssignmentForm,
  retireAssignmentForm,
  trialAssignmentForm,
} from '#/api/fdmhrm/assignment-forms';

import AssignmentFormInputs from './AssignmentFormInputs.vue';

const props = defineProps<{
  companyId?: number;
  directory: HrmDirectory;
  postId?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const companies = computed(() =>
  props.directory.companies.filter((c) =>
    props.directory.scopes.some(
      (s) => s.companyId === c.id && s.deptId === null,
    ),
  ),
);
const company = ref(companies.value.find((c) => c.id === props.companyId)?.id);
const post = ref(props.postId ?? 0);
const fields = ref<AssignmentField[]>([]);
const sample = ref<Record<string, string>>({});
const selected = ref<number>();
const versions = ref<FormVersion[]>([]);
const busy = ref(false);
const loading = ref(false);
const errorMessage = ref('');
const ready = ref(false);
const current = computed(() =>
  versions.value.find((v) => v.version === selected.value),
);
const kinds: Record<AssignmentField['kind'], string> = {
  TEXT: '短文本',
  NUMBER: '数值',
  DATE: '日期',
  YES_NO: '是或否',
  CHOICE: '单选',
};
const states: Record<FormVersion['status'], string> = {
  DRAFT: '草稿',
  TRIED: '试填通过',
  PUBLISHED: '已发布',
  RETIRED: '已停用',
  REPLACED: '未发布已替换',
};
let request = 0;
function pick(version?: FormVersion) {
  selected.value = version?.version;
  sample.value = {};
  fields.value = (version?.fields ?? []).map((f) => ({
    ...f,
    choices: [...f.choices],
  }));
}
async function load() {
  const ticket = ++request;
  versions.value = [];
  pick();
  ready.value = false;
  errorMessage.value = '';
  if (!company.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const data = await formVersions(company.value, post.value);
    if (ticket === request) {
      versions.value = data;
      pick(data[0]);
      ready.value = true;
    }
  } catch {
    if (ticket === request) errorMessage.value = '无法读取已配置的表单';
  } finally {
    if (ticket === request) loading.value = false;
  }
}
watch([company, post], load, { immediate: true });
function newField() {
  fields.value.push({
    code: '',
    label: '',
    kind: 'TEXT',
    choices: [],
    required: false,
  });
}
const modified = computed(
  () =>
    JSON.stringify(fields.value) !==
    JSON.stringify(current.value?.fields ?? []),
);
async function act(mode: 'draft' | 'publish' | 'retire' | 'trial') {
  if (!company.value || busy.value || !ready.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    const target = {
      companyId: company.value,
      postKey: post.value,
      version: selected.value ?? 0,
    };
    if (mode === 'draft')
      await draftAssignmentForm({
        ...target,
        expectedVersion: versions.value[0]?.version ?? 0,
        fields: fields.value.map((f) => ({
          ...f,
          choices: f.kind === 'CHOICE' ? f.choices : [],
        })),
      });
    if (mode === 'trial') await trialAssignmentForm(target, sample.value);
    if (mode === 'publish') await publishAssignmentForm(target);
    if (mode === 'retire') await retireAssignmentForm(target);
    await load();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '操作失败，请核对资料和表单版本';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    title="任职资料表单配置"
    width="min(840px,100vw)"
    :closable="!busy"
    :mask-closable="!busy"
    @close="emit('close')"
  >
    <Space wrap class="mb-3">
      <Select
        v-model:value="company"
        class="w-52"
        placeholder="选择有整公司权限的公司"
        :disabled="busy"
        :options="companies"
        :field-names="{ label: 'name', value: 'id' }"
      />
      <Select
        v-model:value="post"
        class="w-56"
        :disabled="busy"
        :options="[
          { value: 0, label: '公司通用表单' },
          ...directory.posts.map((p) => ({ value: p.id, label: p.name })),
        ]"
      />
      <Button :loading="loading" :disabled="busy || !company" @click="load">
        重新读取
      </Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon />
    <template v-if="ready">
      <p>
        用于本公司或所选岗位的任职业务资料。身份证件、工资与医疗材料按各自的专项档案权限办理。
      </p>
      <Select
        v-if="versions.length"
        :value="selected"
        class="mb-3 w-72"
        :disabled="busy"
        :options="
          versions.map((v) => ({
            value: v.version,
            label: `版本 ${v.version} · ${states[v.status]}`,
          }))
        "
        @change="pick(versions.find((v) => v.version === $event))"
      />
      <div
        v-for="(f, i) in fields"
        :key="i"
        class="mb-3 grid gap-2 rounded border p-3"
      >
        <Space wrap>
          <Input
            v-model:value="f.code"
            :disabled="busy"
            placeholder="字段编码，如 work_area"
            :maxlength="32"
          />
          <Input
            v-model:value="f.label"
            :disabled="busy"
            placeholder="字段名称，如 作业区域"
            :maxlength="48"
          />
          <Select
            v-model:value="f.kind"
            :disabled="busy"
            class="w-24"
            :options="
              Object.entries(kinds).map(([value, label]) => ({ value, label }))
            "
          />
          <Checkbox v-model:checked="f.required" :disabled="busy">
            必填
          </Checkbox>
          <Button :disabled="busy" @click="fields.splice(i, 1)">
            移除字段
          </Button>
        </Space>
        <label v-if="f.kind === 'CHOICE'">可选项（每行一个）<textarea
            class="block w-full rounded border p-2"
            :disabled="busy"
            :value="f.choices.join('\n')"
            @input="
              f.choices = ($event.target as HTMLTextAreaElement).value.split(
                /\r?\n/,
              )
            "
          ></textarea>
        </label>
      </div>
      <Space wrap class="mb-4">
        <Button :disabled="busy || fields.length >= 24" @click="newField">
          增加字段
        </Button>
        <Button
          :disabled="busy || !fields.length || !modified"
          @click="act('draft')"
        >
          另存为新版草稿
        </Button>
      </Space>
      <template v-if="current">
        <p>
          创建人 #{{ current.createdBy }} · {{ current.createdAt }}
          <span v-if="current.triedBy">
            · 试填人 #{{ current.triedBy }}（{{ current.triedAt }}）</span>
          <span v-if="current.publishedBy">
            · 发布人 #{{ current.publishedBy }}（{{
              current.publishedAt
            }}）</span>
          <span v-if="current.closedBy">
            · 关闭人 #{{ current.closedBy }}（{{ current.closedAt }}）</span>
        </p>
        <template
          v-if="['DRAFT', 'TRIED'].includes(current.status) && !modified"
        >
          <h3>用虚构样例试填</h3>
          <AssignmentFormInputs
            v-model:values="sample"
            :fields="current.fields"
            :disabled="busy"
          />
          <Button class="my-3" :disabled="busy" @click="act('trial')">
            校验试填
          </Button>
        </template>
        <Space wrap>
          <Button
            v-if="current.status === 'TRIED'"
            type="primary"
            :disabled="busy || modified"
            @click="act('publish')"
          >
            发布此版本
          </Button>
          <Button
            v-if="['PUBLISHED', 'DRAFT', 'TRIED'].includes(current.status)"
            :disabled="busy || modified"
            @click="act('retire')"
          >
            停用此版本
          </Button>
        </Space>
      </template>
    </template>
  </Drawer>
</template>
