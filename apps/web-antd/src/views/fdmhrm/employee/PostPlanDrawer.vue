<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { PostKey, PostPlan } from '#/api/fdmhrm/post-plan';

import { computed, reactive, ref, watch } from 'vue';

import { useAccess } from '@vben/access';
import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  Drawer,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Table,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  getPostPlans,
  proposePostPlan,
  reviewPostPlan,
} from '#/api/fdmhrm/post-plan';

import PostPayBands from '../attendance/PostPayBands.vue';
import CareerGradeCatalog from './CareerGradeCatalog.vue';
import { departmentOptions } from './employment';
import PostCapacity from './PostCapacity.vue';
const props = defineProps<{
  asOf: string;
  canManage: boolean;
  companyId?: number;
  deptId?: number;
  directory: HrmDirectory;
  postId?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const userStore = useUserStore();
const { hasAccessByCodes } = useAccess();
const canViewBands = computed(
  () =>
    hasAccessByCodes(['fdmhrm:attendance:payroll']) &&
    hasAccessByCodes(['fdmplatform:payroll:query']),
);
const bandsOpen = ref(false);
const gradeCatalogOpen = ref(false);
const actorId = computed(() =>
  Number(userStore.userInfo?.id ?? userStore.userInfo?.userId),
);
const form = reactive({
  companyId: props.companyId,
  deptId: props.deptId,
  postId: props.postId,
  asOf: props.asOf,
});
const key = computed<PostKey | undefined>(() =>
  form.companyId && form.deptId && form.postId
    ? { companyId: form.companyId, deptId: form.deptId, postId: form.postId }
    : undefined,
);
const statuses = { APPROVED: '已核准', PENDING: '待复核', RETURNED: '已退回' };
const approve = ref(true);
const busy = ref(false);
const checking = ref<number>();
const creating = ref(false);
const error = ref('');
const history = ref<PostPlan[]>([]);
const note = ref('');
const revision = ref(0);
const empty = () => ({
  effectiveDate: form.asOf || dayjs().format('YYYY-MM-DD'),
  positions: undefined as number | undefined,
  grade: '',
  familyCode: '',
  familyName: '',
  duties: '',
  qualifications: '',
  sourceRef: '',
  requestKey: '',
});
const draft = reactive(empty());
let epoch = 0;
async function load() {
  const seq = ++epoch;
  history.value = [];
  error.value = '';
  if (!key.value) return;
  try {
    const rows = await getPostPlans(key.value);
    if (seq === epoch) history.value = rows;
  } catch {
    if (seq === epoch) error.value = '岗位编制历史载入失败';
  }
}
watch(key, load, { immediate: true });
watch(
  [key, () => form.asOf, canViewBands],
  () => {
    bandsOpen.value = false;
    gradeCatalogOpen.value = false;
  },
  { flush: 'sync' },
);
function start() {
  const current = history.value
    .filter(
      (v) =>
        v.status === 'APPROVED' &&
        dayjs(v.effectiveDate).format('YYYY-MM-DD') <= form.asOf,
    )
    .toSorted(
      (a, b) =>
        dayjs(b.effectiveDate).valueOf() - dayjs(a.effectiveDate).valueOf() ||
        b.id - a.id,
    )[0];
  Object.assign(draft, empty(), {
    familyCode: current?.familyCode ?? '',
    familyName: current?.familyName ?? '',
    requestKey:
      globalThis.crypto?.randomUUID?.() ??
      `post-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  });
  creating.value = true;
}
async function save() {
  if (!key.value || busy.value) return;
  if (
    !!draft.familyCode.trim() !== !!draft.familyName.trim() ||
    (draft.familyCode && !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(draft.familyCode))
  ) {
    message.warning('岗位族请同时填写大写编码与名称，也可留空。');
    return;
  }
  if (
    draft.positions === null ||
    draft.positions === undefined ||
    !draft.effectiveDate ||
    !draft.grade.trim() ||
    !draft.duties.trim() ||
    !draft.qualifications.trim() ||
    !draft.sourceRef.trim()
  ) {
    message.warning('请填写生效日、编制人数、职级、职责、要求和依据');
    return;
  }
  busy.value = true;
  try {
    await proposePostPlan({
      ...key.value,
      ...draft,
      positions: draft.positions,
    });
    creating.value = false;
    message.success('已提交编制版本');
    await load();
  } finally {
    busy.value = false;
  }
}
function openReview(id: number, pass: boolean) {
  checking.value = id;
  approve.value = pass;
  note.value = '';
}
async function decide() {
  if (!checking.value || busy.value || !note.value.trim()) return;
  busy.value = true;
  try {
    await reviewPostPlan(checking.value, approve.value, note.value.trim());
    checking.value = undefined;
    revision.value++;
    message.success('复核已保存');
    await load();
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Drawer open :width="840" title="岗位说明与人员编制" @close="emit('close')">
    <Form layout="inline">
      <FormItem label="公司">
        <Select
          v-model:value="form.companyId"
          class="min-w-32"
          :options="directory.companies"
          :field-names="{ label: 'name', value: 'id' }"
          @change="form.deptId = undefined"
        />
      </FormItem>
      <FormItem label="部门">
        <Select
          v-model:value="form.deptId"
          class="min-w-32"
          :options="departmentOptions(directory, form.companyId)"
          :field-names="{ label: 'name', value: 'id' }"
        />
      </FormItem>
      <FormItem label="岗位">
        <Select
          v-model:value="form.postId"
          class="min-w-32"
          :options="directory.posts"
          :field-names="{ label: 'name', value: 'id' }"
        />
      </FormItem>
      <FormItem label="查询日">
        <Input v-model:value="form.asOf" type="date" />
      </FormItem>
    </Form>
    <PostCapacity v-bind="form" :revision="revision" />
    <template v-if="key">
      <Button class="mb-2" @click="gradeCatalogOpen = true">
        本岗职级目录
      </Button>
      <CareerGradeCatalog
        v-if="gradeCatalogOpen"
        v-bind="key"
        :as-of="form.asOf"
        :posts="directory.posts"
        :can-manage="canManage"
        @close="gradeCatalogOpen = false"
      />
      <Button v-if="canManage" class="mb-2" @click="start">提报编制版本</Button>
      <Button v-if="canViewBands" class="mb-2" @click="bandsOpen = true">
        本岗薪档
      </Button>
      <PostPayBands
        v-if="canViewBands && bandsOpen"
        v-bind="key"
        :as-of="form.asOf"
        :scope-label="
          [
            directory.companies.find((c) => c.id === key?.companyId)?.name,
            directory.departments.find((d) => d.id === key?.deptId)?.name,
            directory.posts.find((p) => p.id === key?.postId)?.name,
          ]
            .filter(Boolean)
            .join(' · ')
        "
        @close="bandsOpen = false"
      />
      <Alert v-if="error" :message="error" type="warning">
        <template #action><Button @click="load">重试</Button></template>
      </Alert>
      <Table
        v-else
        row-key="id"
        size="small"
        :data-source="history"
        :pagination="{ pageSize: 8 }"
        :columns="[
          { title: '生效日', dataIndex: 'effectiveDate' },
          { title: '编制', dataIndex: 'positions' },
          { title: '依据', dataIndex: 'sourceRef' },
          { title: '状态', key: 'status' },
          { title: '办理', key: 'action' },
        ]"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'status'">
            {{ statuses[record.status as PostPlan['status']] }}
</template><Space
            v-if="
              column.key === 'action' &&
              canManage &&
              actorId > 0 &&
              record.authorId !== actorId &&
              record.status === 'PENDING'
            "
          >
            <Button size="small" @click="openReview(record.id, true)">
              核准
</Button><Button size="small" @click="openReview(record.id, false)">
              退回
            </Button>
</Space><span
            v-if="
              column.key === 'action' &&
              record.status === 'PENDING' &&
              record.authorId === actorId
            "
            >待他人复核</span>
        </template>
        <template #expandedRowRender="{ record }">
          <div>职级 {{ record.grade }} · {{ record.duties }}</div>
          <div>任职要求 {{ record.qualifications }}</div>
          <div>
            岗位族
            {{
              record.familyCode
                ? `${record.familyName}（${record.familyCode}）`
                : '未登记'
            }}
          </div>
          <div v-if="record.reviewNote">复核意见 {{ record.reviewNote }}</div>
        </template>
      </Table>
    </template>
    <Modal
      v-model:open="creating"
      title="提报岗位说明和编制"
      :confirm-loading="busy"
      @ok="save"
    >
      <Form layout="vertical">
        <FormItem label="生效日">
          <Input v-model:value="draft.effectiveDate" type="date" />
        </FormItem>
        <FormItem label="编制人数">
          <InputNumber
            v-model:value="draft.positions"
            :precision="0"
            :min="0"
            :max="100000"
          />
        </FormItem>
        <FormItem label="岗位职级">
          <Input v-model:value="draft.grade" :maxlength="80" />
        </FormItem>
        <FormItem label="岗位职责">
          <Textarea v-model:value="draft.duties" :maxlength="1200" />
        </FormItem>
        <FormItem label="岗位族编码（可空）">
          <Input
            v-model:value="draft.familyCode"
            :maxlength="40"
            placeholder="企业已有的稳定编码"
          />
        </FormItem>
        <FormItem label="岗位族名称">
          <Input v-model:value="draft.familyName" :maxlength="80" />
        </FormItem>
        <FormItem label="任职要求">
          <Textarea v-model:value="draft.qualifications" :maxlength="1000" />
        </FormItem>
        <FormItem label="编制依据或批准文件编号">
          <Input v-model:value="draft.sourceRef" :maxlength="160" />
        </FormItem>
      </Form>
    </Modal>
    <Modal
      :open="!!checking"
      :title="approve ? '核准岗位编制' : '退回岗位编制'"
      :ok-button-props="{ disabled: !note.trim() }"
      :confirm-loading="busy"
      @cancel="checking = undefined"
      @ok="decide"
    >
      <Textarea v-model:value="note" placeholder="复核意见" :maxlength="200" />
    </Modal>
  </Drawer>
</template>
