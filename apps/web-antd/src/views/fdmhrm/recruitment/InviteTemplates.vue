<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type {
  InviteTemplate,
  InviteTemplateDetail,
} from '#/api/fdmhrm/invitation-templates';

import { computed, onScopeDispose, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Input,
  Pagination,
  Select,
  Space,
  Textarea,
} from 'ant-design-vue';

import {
  decideInviteTemplate,
  getInviteTemplate,
  listInviteTemplates,
  saveInviteDraft,
} from '#/api/fdmhrm/invitation-templates';

const props = defineProps<{
  company?: number;
  department?: number;
  directory: HrmDirectory;
  manage: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const company = ref(props.company);
const dept = ref(props.department);
const departments = computed(() =>
  props.directory.departments.filter((d) =>
    props.directory.scopes.some(
      (s) =>
        s.companyId === company.value &&
        (s.deptId === null || s.deptId === d.id),
    ),
  ),
);
const loading = ref(false);
const page = ref(1);
const rows = ref<InviteTemplate[]>([]);
const total = ref(0);
const busy = ref(false);
const decision = ref('');
const detail = ref<InviteTemplateDetail>();
const editing = ref(false);
const errorMessage = ref('');
const empty = () => ({
  versionId: undefined as number | undefined,
  fromVersionId: undefined as number | undefined,
  expectedRevision: undefined as number | undefined,
  postId: undefined as number | undefined,
  name: '',
  body: '',
  sourceRef: '',
});
const form = reactive(empty());
const status = { DRAFT: '草稿', PUBLISHED: '已发布', STOPPED: '已停用' };
const tokens = '{{position}}、{{round}}、{{start}}、{{end}}、{{venue}}';
const reason = (e: unknown) =>
  e instanceof Error ? e.message : '操作失败，请重试。';
let attempt = '';
let detailsGeneration = 0;
let generation = 0;
let requestId = '';
function key(command: object) {
  const stamp = JSON.stringify(command);
  if (stamp !== attempt) {
    attempt = stamp;
    requestId = buildUUID();
  }
  return requestId;
}
function closeDetail() {
  ++detailsGeneration;
  detail.value = undefined;
  editing.value = false;
  decision.value = '';
}
async function load() {
  const seq = ++generation;
  closeDetail();
  rows.value = [];
  total.value = 0;
  errorMessage.value = '';
  loading.value = false;
  if (!company.value || !dept.value) return;
  loading.value = true;
  try {
    const r = await listInviteTemplates({
      companyId: company.value,
      deptId: dept.value,
      pageNo: page.value,
      pageSize: 10,
    });
    if (seq === generation) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (seq === generation) errorMessage.value = reason(error);
  } finally {
    if (seq === generation) loading.value = false;
  }
}
watch(
  [company, dept],
  () => {
    if (page.value === 1) {
      void load();
    } else {
      page.value = 1;
    }
  },
  { immediate: true },
);
watch(page, load);
onScopeDispose(() => {
  ++generation;
  ++detailsGeneration;
});
async function open(id: number) {
  closeDetail();
  const seq = detailsGeneration;
  errorMessage.value = '';
  try {
    const r = await getInviteTemplate(id);
    if (seq === detailsGeneration && r.id === id) detail.value = r;
  } catch (error) {
    if (seq === detailsGeneration) errorMessage.value = reason(error);
  }
}
function edit(base?: InviteTemplateDetail) {
  if (!props.manage) return;
  const old = base?.status === 'DRAFT';
  Object.assign(
    form,
    empty(),
    base
      ? {
          versionId: old ? base.id : undefined,
          fromVersionId: old ? undefined : base.id,
          expectedRevision: base.revision,
          postId: base.postId ?? undefined,
          name: base.name,
          body: base.body,
          sourceRef: old ? base.sourceRef : '',
        }
      : {},
  );
  ++detailsGeneration;
  detail.value = undefined;
  editing.value = true;
  errorMessage.value = '';
}
async function save() {
  if (busy.value || !props.manage || !company.value || !dept.value) return;
  if (!form.name.trim() || !form.body.trim() || !form.sourceRef.trim()) {
    errorMessage.value = '请填写名称、文案和依据。';
    return;
  }
  const input = {
    ...form,
    companyId: company.value,
    deptId: dept.value,
    name: form.name.trim(),
    body: form.body.trim(),
    sourceRef: form.sourceRef.trim(),
  };
  const seq = generation;
  busy.value = true;
  errorMessage.value = '';
  try {
    const id = await saveInviteDraft({ ...input, requestId: key(input) });
    if (seq === generation) {
      await load();
      await open(id);
    }
  } catch (error) {
    if (seq === generation) errorMessage.value = reason(error);
  } finally {
    busy.value = false;
  }
}
async function decide(action: 'PUBLISH' | 'STOP') {
  const row = detail.value;
  if (!props.manage || !row || busy.value) return;
  if (!decision.value.trim()) {
    errorMessage.value = '请填写本次操作的批准依据。';
    return;
  }
  const input = {
    versionId: row.id,
    expectedRevision: row.revision,
    action,
    sourceRef: decision.value.trim(),
  };
  const seq = generation;
  busy.value = true;
  errorMessage.value = '';
  try {
    await decideInviteTemplate({ ...input, requestId: key(input) });
    if (seq === generation) {
      await load();
      await open(row.id);
    }
  } catch (error) {
    if (seq === generation) errorMessage.value = reason(error);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    title="面试邀约模板"
    :width="630"
    :mask-closable="!busy"
    :closable="!busy"
    @close="emit('close')"
  >
    <Space wrap>
      <Select
        v-model:value="company"
        :disabled="busy"
        placeholder="选择公司"
        style="min-width: 140px"
        :options="
          directory.companies.map((d) => ({ value: d.id, label: d.name }))
        "
        @change="dept = undefined"
      />
      <Select
        v-model:value="dept"
        :disabled="busy"
        placeholder="选择部门"
        style="min-width: 140px"
        :options="departments.map((d) => ({ value: d.id, label: d.name }))"
      />
      <Button v-if="manage && company && dept" :disabled="busy" @click="edit()">
        新建邀约模板
      </Button>
    </Space>
    <Alert
      v-if="errorMessage"
      class="my-2"
      type="warning"
      :message="errorMessage"
    />
    <p v-if="!company || !dept" class="mt-3">选择公司、部门以查看适用模板。</p>
    <template v-else>
      <p v-if="loading">正在读取模板…</p>
      <p v-else-if="!rows.length" class="my-3">该部门尚无邀约模板。</p>
      <p v-for="r in rows" :key="r.id" class="my-2">
        <Button type="link" :disabled="busy" @click="open(r.id)">
          {{ r.name }} · 第 {{ r.version }} 版
        </Button>
        {{ status[r.status] }} ·
        {{
          r.postId
            ? directory.posts.find((p) => p.id === r.postId)?.name ||
              `#${r.postId}`
            : '部门通用'
        }}
      </p>
      <Pagination
        v-if="total > 10"
        v-model:current="page"
        :total="total"
        :page-size="10"
        :show-size-changer="false"
      />
      <section v-if="editing && manage" class="mt-4">
        <FormItem label="模板名称">
          <Input v-model:value="form.name" :maxlength="100" />
        </FormItem>
        <FormItem label="适用岗位">
          <Select
            v-model:value="form.postId"
            allow-clear
            show-search
            option-filter-prop="label"
            :disabled="!!form.fromVersionId || !!form.versionId"
            placeholder="部门通用"
            :options="
              directory.posts.map((p) => ({ value: p.id, label: p.name }))
            "
          />
        </FormItem>
        <FormItem
          label="候选人可见文案"
          :extra="`可引用职位、轮次、北京时间和地点，变量依次为 ${tokens}`"
        >
          <Textarea v-model:value="form.body" :rows="5" :maxlength="2000" />
        </FormItem>
        <FormItem label="草稿依据">
          <Input v-model:value="form.sourceRef" :maxlength="160" />
        </FormItem>
        <Button type="primary" :loading="busy" @click="save">保存草稿</Button>
      </section>
      <section v-if="detail" class="mt-4">
        <h3>
          {{ detail.name }} · 第 {{ detail.version }} 版 ·
          {{ status[detail.status] }}
        </h3>
        <p class="my-2 whitespace-pre-wrap">{{ detail.body }}</p>
        <p>草稿依据 {{ detail.sourceRef }}</p>
        <p v-if="detail.decisionRef">最近决定依据 {{ detail.decisionRef }}</p>
        <template v-if="manage">
          <Button :disabled="busy" @click="edit(detail)">
            {{ detail.status === 'DRAFT' ? '编辑草稿' : '以此版本建立新草稿' }}
          </Button>
          <FormItem v-if="detail.status !== 'STOPPED'" label="发布或停用依据">
            <Input v-model:value="decision" :maxlength="160" />
          </FormItem>
          <Button
            v-if="detail.status !== 'STOPPED'"
            :loading="busy"
            @click="decide(detail.status === 'DRAFT' ? 'PUBLISH' : 'STOP')"
          >
            {{ detail.status === 'DRAFT' ? '复核并发布' : '停用此版本' }}
          </Button>
        </template>
      </section>
    </template>
  </Drawer>
</template>
