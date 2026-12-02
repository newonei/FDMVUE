<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { CaseDetail, CaseTask } from '#/api/fdmhrm/lifecycle';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Space,
  Spin,
  Tag,
  Textarea,
} from 'ant-design-vue';

import {
  cancelLifecycleCase,
  finishLifecycleCase,
  getLifecycleCase,
  updateCaseTask,
} from '#/api/fdmhrm/lifecycle';

import RehireReview from '../employee/RehireReview.vue';
import InternalTodo from '../workbench/InternalTodo.vue';
import ExitBpmShared from './ExitBpmShared.vue';
import ExitClassification from './ExitClassification.vue';
import ExitPerformanceHandoff from './ExitPerformanceHandoff.vue';
import ExternalCaseLedger from './ExternalCaseLedger.vue';
import FrozenCaseForm from './FrozenCaseForm.vue';
import { caseStatuses, caseTypes } from './labels';
import ProbationAssessmentLaunch from './ProbationAssessmentLaunch.vue';
import ProbationGoalSource from './ProbationGoalSource.vue';
import ProbationPostHandoff from './ProbationPostHandoff.vue';
import TransferDateCorrection from './TransferDateCorrection.vue';
import TransferGradeEntry from './TransferGradeEntry.vue';

const props = defineProps<{
  canManage: boolean;
  directory?: HrmDirectory;
  id: number;
}>();
const emit = defineEmits<{ changed: []; close: [] }>();
const detail = ref<CaseDetail>();
const loading = ref(false);
const saving = ref(false);
const todoOpen = ref(false);
const externalOpen = ref(false);
const probationRefresh = ref(0);
const loadError = ref('');
const note = ref('');
const workflow = ref({ configured: false, complete: true });
const allowFinish = computed(
  () =>
    workflow.value.complete &&
    !!detail.value?.tasks.every((task) => task.status === 'DONE'),
);
function stepAllowed(task: CaseTask) {
  if (!workflow.value.configured || !detail.value) return true;
  const tasks = detail.value.tasks;
  const i = tasks.findIndex((t) => t.id === task.id);
  return task.status === 'DONE'
    ? tasks.slice(i + 1).every((t) => t.status !== 'DONE')
    : tasks.slice(0, i).every((t) => t.status === 'DONE');
}
let version = 0;
async function load() {
  const token = ++version;
  loading.value = true;
  loadError.value = '';
  try {
    const result = await getLifecycleCase(props.id);
    if (token === version) detail.value = result;
  } catch (error) {
    if (token === version) {
      detail.value = undefined;
      loadError.value =
        error instanceof Error ? error.message : '事项读取失败。';
    }
  } finally {
    if (token === version) loading.value = false;
  }
}
watch(
  () => props.id,
  () => {
    detail.value = undefined;
    externalOpen.value = false;
    workflow.value = { configured: false, complete: true };
    note.value = '';
    void load();
  },
  { immediate: true },
);
async function act(fn: () => Promise<unknown>) {
  if (saving.value || !props.canManage || detail.value?.status !== 'OPEN')
    return;
  saving.value = true;
  loadError.value = '';
  try {
    await fn();
    await load();
    emit('changed');
  } catch (error) {
    loadError.value =
      error instanceof Error ? error.message : '操作未成功，请重试。';
  } finally {
    saving.value = false;
  }
}
function toggle(task: CaseTask) {
  void act(() => updateCaseTask(props.id, task.id, task.status !== 'DONE'));
}
function finish(cancel: boolean) {
  if (!note.value.trim()) {
    loadError.value = cancel ? '请填写取消原因。' : '请填写办理结论。';
    return;
  }
  void act(() =>
    cancel
      ? cancelLifecycleCase(props.id, note.value.trim())
      : finishLifecycleCase(props.id, note.value.trim()),
  );
}
const destination = computed(() =>
  [
    props.directory?.companies.find(
      (r) => r.id === detail.value?.targetCompanyId,
    )?.name,
    props.directory?.departments.find(
      (r) => r.id === detail.value?.targetDeptId,
    )?.name,
    props.directory?.posts.find((r) => r.id === detail.value?.targetPostId)
      ?.name,
  ]
    .filter(Boolean)
    .join(' / '),
);
</script>
<template>
  <Drawer open title="办理事项" :width="580" @close="emit('close')">
    <Spin v-if="loading && !detail" />
    <Alert
      v-if="loadError"
      type="error"
      show-icon
      :message="loadError"
      class="mb-3"
    >
      <template v-if="!detail" #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <template v-if="detail">
      <h2 class="mb-1 text-lg font-semibold">
        {{ detail.employeeName }} · {{ caseTypes[detail.type] }}
      </h2>
      <p>
        <Tag>{{ caseStatuses[detail.status] }}</Tag>事项 #{{ detail.id }}&#12288;员工档案 #{{ detail.employeeId }}
      </p>
      <dl class="case-facts">
        <dt>
          {{
            detail.type === 'TRANSFER' && detail.status === 'COMPLETED'
              ? '原办理单生效日期'
              : '生效日期'
          }}
        </dt>
        <dd>{{ detail.effectiveDate }}</dd>
        <dt>办理截止</dt>
        <dd>{{ detail.dueDate }}</dd>
        <template v-if="detail.type === 'TRANSFER'">
          <dt>调入任职</dt>
          <dd>{{ destination || '组织目录不可用' }}</dd>
        </template>
        <dt>{{ detail.type === 'PROBATION' ? '试用目标' : '办理要求' }}</dt>
        <dd>{{ detail.goal }}</dd>
      </dl>
      <ProbationGoalSource
        v-if="detail.type === 'PROBATION'"
        :case-id="detail.id"
      />
      <ProbationPostHandoff
        v-if="detail.type === 'PROBATION'"
        :key="`${detail.id}-${probationRefresh}`"
        :case-id="detail.id"
        :post-name="directory?.posts.find((p) => p.id === detail?.postId)?.name"
      />
      <ProbationAssessmentLaunch
        v-if="
          detail.type === 'PROBATION' && detail.status === 'OPEN' && canManage
        "
        :case-id="detail.id"
        @launched="probationRefresh++"
      />
      <ExitPerformanceHandoff
        v-if="detail.type === 'EXIT'"
        :case-id="detail.id"
        :case-status="detail.status"
        :can-manage="canManage"
      />
      <ExitBpmShared v-if="detail.type === 'EXIT'" :case-id="detail.id" />
      <TransferGradeEntry v-if="detail.type === 'TRANSFER'" :record="detail" />
      <TransferDateCorrection
        v-if="detail.type === 'TRANSFER' && detail.status === 'COMPLETED'"
        :case-id="detail.id"
        @applied="
          load();
          emit('changed');
        "
      />
      <FrozenCaseForm
        :case-id="id"
        :can-edit="canManage && detail.status === 'OPEN'"
        @ready="workflow = $event"
      />
      <h3 class="mb-3 mt-5 font-semibold">办理清单</h3>
      <Button class="mb-3 mr-2" @click="externalOpen = !externalOpen">
        外部执行对账
      </Button>
      <ExternalCaseLedger
        v-if="externalOpen"
        :detail="detail"
        :can-manage="canManage"
      />
      <Button v-if="canManage" class="mb-3" @click="todoOpen = true">
        钉钉内部待办
      </Button>
      <InternalTodo
        v-if="todoOpen && canManage"
        kind="CASE"
        :id="id"
        @close="todoOpen = false"
      />
      <ul class="m-0 list-none p-0">
        <li v-for="task in detail.tasks" :key="task.id" class="mb-3">
          <Checkbox
            :checked="task.status === 'DONE'"
            :disabled="
              !canManage ||
              saving ||
              loading ||
              detail.status !== 'OPEN' ||
              !stepAllowed(task)
            "
            @change="toggle(task)"
          >
            {{ task.title }}
          </Checkbox>
          <small v-if="task.status === 'DONE'" class="ml-2">{{ task.completedAt
            }}<template v-if="task.completedBy">
              · 经办人 #{{ task.completedBy }}</template></small>
        </li>
      </ul>
      <template v-if="detail.status === 'OPEN' && canManage">
        <label class="mt-5 block">办理结论或取消原因<Textarea
            v-model:value="note"
            :maxlength="500"
            :rows="3"
        /></label>
        <p
          v-if="detail.type === 'EXIT' || detail.type === 'TRANSFER'"
          class="my-2 text-sm"
        >
          清单完成并办结后，系统会按生效日期更新任职记录。
        </p>
        <Space class="mt-2">
          <Button
            type="primary"
            :disabled="!allowFinish || saving || loading"
            @click="finish(false)"
          >
            办结事项
          </Button>
          <Button
            v-if="detail.type === 'EXIT' || detail.type === 'TRANSFER'"
            :disabled="saving || loading"
            @click="finish(true)"
          >
            取消事项
          </Button>
        </Space>
      </template>
      <p v-else-if="detail.conclusion" class="mt-5">
        <strong>办理结论</strong>&#12288;{{ detail.conclusion }}
      </p>
      <RehireReview
        v-if="
          detail.type === 'EXIT' && detail.status === 'COMPLETED' && canManage
        "
        :exit-case-id="detail.id"
      />
      <ExitClassification
        v-if="detail.type === 'EXIT' && detail.status === 'COMPLETED'"
        :case-id="detail.id"
        :can-manage="canManage"
      />
    </template>
  </Drawer>
</template>
<style scoped>
.case-facts {
  display: grid;
  grid-template-columns: 5.5em 1fr;
  gap: 8px;
}

.case-facts dd {
  margin: 0;
}

.case-facts dt {
  color: var(--ant-color-text-secondary, #64748b);
}
</style>
