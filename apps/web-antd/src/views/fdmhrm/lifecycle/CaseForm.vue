<script setup lang="ts">
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type { LifecycleEmployee, PendingArrival } from '#/api/fdmhrm/lifecycle';

import { computed, onScopeDispose, reactive, ref, toRef, watch } from 'vue';

import { useAccess } from '@vben/access';
import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Form,
  FormItem,
  Input,
  Modal,
  RadioButton,
  RadioGroup,
  Select,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import {
  arriveEmployee,
  checkArrivalIdentity,
  openLifecycleCase,
} from '#/api/fdmhrm/lifecycle';

import GroupMatch from '../attendance/GroupMatch.vue';
import { departmentOptions } from '../employee/employment';
import {
  accountInvalidationMessage,
  identityNeedsRefresh,
  useIdentityReview,
} from '../employee/identity-review';
import RehireReview from '../employee/RehireReview.vue';
import { useArrivalGoal } from './arrival-goal';
import EmployeePicker from './EmployeePicker.vue';

const props = defineProps<{
  directory: HrmDirectory;
  kind: 'ARRIVE' | 'EXIT' | 'TRANSFER';
  pending?: PendingArrival;
}>();
const emit = defineEmits<{ close: []; saved: [caseId?: number] }>();
const { hasAccessByCodes } = useAccess();
const canViewAttendanceGroup = computed(() =>
  hasAccessByCodes(['fdmhrm:attendance:query']),
);
const now = dayjs().format('YYYY-MM-DD');
const form = reactive({
  arrivalMode: 'NEW',
  employee: undefined as LifecycleEmployee | undefined,
  employeeNo: '',
  userId: undefined as number | undefined,
  userChecked: false,
  effectiveDate: props.pending?.expectedStartDate || now,
  dueDate: '',
  goal: '',
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  postId: undefined as number | undefined,
});
const depts = computed(() =>
  departmentOptions(props.directory, form.companyId),
);
const users = ref<HrmOption[]>([]);
const usersLoading = ref(false);
const accountError = ref(false);
const invalidatedAccount = ref(false);
let userVersion = 0;
let lastUserKeyword = '';
let disposed = false;
onScopeDispose(() => {
  disposed = true;
  ++userVersion;
});
async function searchUsers(keyword = '') {
  if (
    disposed ||
    !props.pending ||
    props.kind !== 'ARRIVE' ||
    form.arrivalMode !== 'NEW'
  )
    return;
  lastUserKeyword = keyword.trim();
  const token = ++userVersion;
  usersLoading.value = true;
  accountError.value = false;
  try {
    const options = await getHrmUserOptions(
      props.pending.companyId,
      props.pending.deptId,
      keyword.trim(),
    );
    if (token === userVersion) users.value = options;
  } catch {
    if (token === userVersion) {
      users.value = [];
      accountError.value = true;
    }
  } finally {
    if (token === userVersion) usersLoading.value = false;
  }
}
watch(
  () => form.companyId,
  () => {
    form.deptId = undefined;
  },
);
watch(
  () => form.userId,
  () => {
    form.userChecked = false;
  },
);
const {
  review,
  checked: distinct,
  verify,
  proof,
  clear,
} = useIdentityReview(
  () => ({
    taskId: props.pending?.id as number,
    employeeNo: form.employeeNo.trim(),
    startDate: form.effectiveDate,
  }),
  checkArrivalIdentity,
);
watch(
  () => form.arrivalMode,
  () => {
    clear();
    ++userVersion;
    users.value = [];
    form.userId = undefined;
    form.userChecked = false;
    accountError.value = false;
    usersLoading.value = false;
    lastUserKeyword = '';
  },
  { flush: 'sync' },
);
const rehireDecisionId = ref<number>();
watch(
  () => [form.employee?.id, form.arrivalMode],
  () => {
    rehireDecisionId.value = undefined;
  },
  { flush: 'sync' },
);
const saving = ref(false);
const loadError = ref('');
const {
  preview: goalPreview,
  loading: goalLoading,
  error: goalError,
  selection: goalSelection,
  edit: editGoal,
  adopt: adoptGoal,
  reload: reloadGoal,
} = useArrivalGoal(
  () => (props.kind === 'ARRIVE' ? props.pending?.id : undefined),
  () => form.effectiveDate,
  toRef(form, 'goal'),
);
let attempt = { fingerprint: '', id: '' };
function requestId(payload: object) {
  const fingerprint = JSON.stringify(payload);
  if (attempt.fingerprint !== fingerprint)
    attempt = { fingerprint, id: buildUUID() };
  return attempt.id;
}
async function recheck() {
  if (saving.value) return;
  saving.value = true;
  loadError.value = '';
  try {
    await verify(true);
  } catch (error) {
    loadError.value =
      error instanceof Error ? error.message : '同名工号核验失败，请重试。';
  } finally {
    saving.value = false;
  }
}
async function save() {
  if (saving.value) return;
  loadError.value = '';
  const arriving = props.kind === 'ARRIVE';
  const newHire = arriving && form.arrivalMode === 'NEW';
  const existingId = form.employee?.id;
  if (arriving && !goalSelection.value)
    loadError.value = goalLoading.value
      ? '正在读取适用的试用目标。'
      : '请先按当前报到日重新读取本岗位的试用目标。';
  else if (!form.effectiveDate || !form.dueDate || !form.goal.trim())
    loadError.value = '请填写日期和办理要求。';
  else if (arriving && form.dueDate < form.effectiveDate)
    loadError.value = '试用到期日须在报到日当天或之后。';
  else if (newHire && !form.employeeNo.trim())
    loadError.value = '请填写新员工工号。';
  else if (!newHire && !existingId)
    loadError.value = '请选择现有员工并核对工号。';
  else if (arriving && !newHire && !rehireDecisionId.value)
    loadError.value = '请核对上次离职并采用可返聘的人工核定版本。';
  else if (newHire && invalidatedAccount.value && !form.userId)
    loadError.value = '请重新选择账号，或明确选择报到后补绑。';
  else if (newHire && form.userId && !form.userChecked)
    loadError.value = '请核对系统账号编号。';
  else if (
    props.kind === 'TRANSFER' &&
    (!form.companyId || !form.deptId || !form.postId)
  )
    loadError.value = '请选择调入公司、部门和岗位。';
  if (loadError.value) return;
  saving.value = true;
  try {
    if (props.kind === 'ARRIVE' && props.pending) {
      if (newHire && !(await verify())) {
        loadError.value = '请核对同名工号，选择原员工返聘或明确确为不同人员。';
        return;
      }
      const data = {
        taskId: props.pending.id,
        startDate: form.effectiveDate,
        probationDueDate: form.dueDate,
        goal: form.goal.trim(),
        goalSelection: goalSelection.value,
        ...(newHire
          ? { employeeNo: form.employeeNo.trim(), userId: form.userId }
          : {
              rehireEmployeeId: existingId,
              rehireDecisionId: rehireDecisionId.value,
            }),
      };
      await arriveEmployee({
        ...data,
        ...(newHire ? proof() : {}),
        requestId: requestId(data),
      });
      emit('saved');
    } else if (props.kind !== 'ARRIVE' && existingId) {
      const data = {
        employeeId: existingId,
        type: props.kind,
        effectiveDate: form.effectiveDate,
        dueDate: form.dueDate,
        goal: form.goal.trim(),
        ...(props.kind === 'TRANSFER'
          ? {
              targetCompanyId: form.companyId,
              targetDeptId: form.deptId,
              targetPostId: form.postId,
            }
          : {}),
      };
      const id = await openLifecycleCase({
        ...data,
        requestId: requestId(data),
      });
      emit('saved', id);
    }
  } catch (error) {
    if (disposed) return;
    const reason = accountInvalidationMessage(error);
    if (newHire && form.userId && reason) {
      invalidatedAccount.value = true;
      form.userId = undefined;
      form.userChecked = false;
      users.value = [];
      loadError.value = reason;
      void searchUsers(lastUserKeyword);
      return;
    }
    if (identityNeedsRefresh(error)) clear();
    loadError.value =
      error instanceof Error ? error.message : '办理未成功，请重试。';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="
      kind === 'ARRIVE'
        ? '登记报到'
        : kind === 'TRANSFER'
          ? '发起调岗交接'
          : '发起离职交接'
    "
    ok-text="保存"
    :confirm-loading="saving"
    :closable="!saving"
    :mask-closable="!saving"
    :keyboard="!saving"
    :cancel-button-props="{ disabled: saving }"
    @ok="save"
    @cancel="emit('close')"
  >
    <Form layout="vertical" :disabled="saving">
      <template v-if="pending">
        <p>
          <strong>{{ pending.name }}</strong>&#12288;Offer #{{ pending.offerId }}
        </p>
        <GroupMatch
          v-if="canViewAttendanceGroup"
          :company-id="pending.companyId"
          :dept-id="pending.deptId"
          :post-id="pending.postId"
          :date="form.effectiveDate"
        />
        <FormItem label="报到方式">
          <RadioGroup v-model:value="form.arrivalMode">
            <RadioButton value="NEW">新员工入职</RadioButton><RadioButton value="REHIRE">原员工返聘</RadioButton>
          </RadioGroup>
        </FormItem>
      </template>
      <template v-if="kind === 'ARRIVE' && form.arrivalMode === 'NEW'">
        <FormItem label="新员工工号" required>
          <Input v-model:value="form.employeeNo" :maxlength="64" />
        </FormItem>
        <div v-if="review?.employeeNos.length" class="mb-3">
          <p>
            与 {{ pending?.name }} 同名的已登记工号：{{
              review.employeeNos.join('、')
            }}
          </p>
          <Checkbox v-model:checked="distinct">
            已核对工号，确为不同人员
          </Checkbox>
          <Button type="link" @click="form.arrivalMode = 'REHIRE'">
            改办原员工返聘
          </Button>
          <Button type="link" size="small" @click="recheck">
            重新核验同名工号
          </Button>
        </div>
        <FormItem
          label="待绑定系统账号"
          extra="已有账号可在此核验，也可报到后补绑。"
        >
          <Select
            v-model:value="form.userId"
            allow-clear
            show-search
            :filter-option="false"
            :loading="usersLoading"
            :options="
              users.map((u) => ({ value: u.id, label: `${u.name} · #${u.id}` }))
            "
            placeholder="搜索报到部门的账号"
            @search="searchUsers"
            @dropdown-visible-change="(open: boolean) => open && searchUsers()"
          />
          <p v-if="accountError" role="alert">账号目录加载失败，请重新搜索。</p>
          <template v-if="invalidatedAccount && !form.userId">
            <p role="status">原账号的核对已清除，请按当前报到部门重新选择。</p>
            <Button
              size="small"
              type="link"
              @click="
                invalidatedAccount = false;
                loadError = '';
              "
            >
              报到后补绑账号
            </Button>
          </template>
          <Button
            v-if="accountError || (invalidatedAccount && !form.userId)"
            size="small"
            type="link"
            :disabled="saving || usersLoading"
            @click="searchUsers(lastUserKeyword)"
          >
            重新查询账号
          </Button>
          <Checkbox v-if="form.userId" v-model:checked="form.userChecked">
            已核对系统账号 #{{ form.userId }}
          </Checkbox>
        </FormItem>
      </template>
      <FormItem
        v-else
        label="员工档案"
        required
        :extra="
          kind === 'ARRIVE' ? '返聘将沿用选择的员工工号及历史档案。' : undefined
        "
      >
        <EmployeePicker
          v-model:value="form.employee"
          :as-of="form.effectiveDate"
        />
      </FormItem>
      <RehireReview
        v-if="
          kind === 'ARRIVE' && form.arrivalMode === 'REHIRE' && form.employee
        "
        :employee-id="form.employee.id"
        :disabled="saving"
        @approved="rehireDecisionId = $event"
      />
      <div class="grid grid-cols-2 gap-x-3">
        <FormItem :label="kind === 'ARRIVE' ? '报到日' : '生效日期'" required>
          <DatePicker
            v-model:value="form.effectiveDate"
            class="w-full"
            :allow-clear="false"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
        <FormItem
          :label="kind === 'ARRIVE' ? '试用到期日' : '办理截止日'"
          required
        >
          <DatePicker
            v-model:value="form.dueDate"
            class="w-full"
            :allow-clear="false"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
      </div>
      <template v-if="kind === 'TRANSFER'">
        <GroupMatch
          v-if="
            canViewAttendanceGroup &&
            form.companyId &&
            form.deptId &&
            form.postId
          "
          :company-id="form.companyId"
          :dept-id="form.deptId"
          :post-id="form.postId"
          :date="form.effectiveDate"
        />
        <FormItem label="调入公司" required>
          <Select
            v-model:value="form.companyId"
            :options="directory.companies"
            :field-names="{ label: 'name', value: 'id' }"
          />
        </FormItem>
        <FormItem label="调入部门" required>
          <Select
            v-model:value="form.deptId"
            :disabled="!form.companyId"
            show-search
            option-filter-prop="name"
            :options="depts"
            :field-names="{ label: 'name', value: 'id' }"
          />
        </FormItem>
        <FormItem label="调入岗位" required>
          <Select
            v-model:value="form.postId"
            show-search
            option-filter-prop="name"
            :options="directory.posts"
            :field-names="{ label: 'name', value: 'id' }"
          />
        </FormItem>
      </template>
      <FormItem v-if="kind === 'ARRIVE'" label="试用目标" required>
        <p v-if="goalLoading">正在读取该岗位在报到日适用的模板…</p>
        <Alert v-if="goalError" type="warning" show-icon :message="goalError" />
        <p v-if="goalPreview?.defaultProbationGoal">
          {{ goalPreview.templateName }} · 版本
          {{ goalPreview.templateRevision }} · 依据 {{ goalPreview.sourceRef }}
        </p>
        <p v-else-if="goalPreview">
          该岗位在报到日没有已配置的默认目标，请填写实际约定的试用目标。
        </p>
        <Textarea
          :value="form.goal"
          :rows="3"
          :maxlength="500"
          @update:value="editGoal"
        />
        <Button
          v-if="goalSelection?.mode === 'OVERRIDE'"
          size="small"
          @click="adoptGoal"
        >
          恢复模板目标
        </Button>
        <Button
          type="link"
          size="small"
          :disabled="goalLoading || saving"
          @click="reloadGoal"
        >
          重新读取目标模板
        </Button>
      </FormItem>
      <FormItem v-else label="办理要求" required>
        <Textarea v-model:value="form.goal" :rows="3" :maxlength="500" />
      </FormItem>
      <Alert v-if="loadError" :message="loadError" type="warning" show-icon />
    </Form>
  </Modal>
</template>
