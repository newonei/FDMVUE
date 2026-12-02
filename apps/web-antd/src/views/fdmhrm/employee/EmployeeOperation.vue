<script setup lang="ts">
import type { EmployeeAction, EmployeeDirectory } from './employment';

import type { EmployeeDetail } from '#/api/fdmhrm/employee';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import {
  bindEmployeeUser,
  changeEmployment,
  checkEmployeeIdentity,
  createEmployee,
} from '#/api/fdmhrm/employee';

import {
  assignmentLabel,
  bindablePrimary,
  changeLabels,
  closableSecondary,
  departmentOptions,
} from './employment';
import {
  accountInvalidationMessage,
  identityNeedsRefresh,
  useIdentityReview,
} from './identity-review';
import RehireReview from './RehireReview.vue';

const props = defineProps<{
  action: EmployeeAction;
  directory: EmployeeDirectory;
  employee?: EmployeeDetail;
}>();
const emit = defineEmits<{ close: []; saved: [employeeId: number] }>();
const today = dayjs().format('YYYY-MM-DD');
const primary = props.employee && bindablePrimary(props.employee, today);
const company =
  props.directory.companies.find((c) => c.id === primary?.companyId) ??
  (props.directory.companies.length === 1
    ? props.directory.companies[0]
    : undefined);
const initialDept = departmentOptions(props.directory, company?.id).find(
  (d) => d.id === primary?.deptId,
);
const form = reactive({
  companyId: company?.id,
  deptId: initialDept?.id,
  postId: undefined as number | undefined,
  effectiveDate: today,
  name: '',
  employeeNo: '',
  userId: undefined as number | undefined,
  assignmentId: undefined as number | undefined,
  note: '',
  accountChecked: false,
});
const title = computed(() => {
  if (props.action === 'CREATE') return '新建员工档案';
  if (props.action === 'BIND') return '绑定系统账号';
  return changeLabels[props.action];
});
const needsDestination = computed(() =>
  ['ADD_SECONDARY', 'CREATE', 'REHIRE', 'TRANSFER'].includes(props.action),
);
const needsAccountChoice = computed(
  () => props.action === 'CREATE' || props.action === 'BIND',
);
const depts = computed(() =>
  departmentOptions(props.directory, form.companyId),
);
const secondary = computed(() =>
  closableSecondary(props.employee?.history ?? [], form.effectiveDate),
);
const userOptions = ref<Array<{ id: number; name: string }>>([]);
const userLoading = ref(false);
const userError = ref(false);
const invalidatedAccount = ref(false);
let lastAccountKeyword = '';
const {
  review,
  checked: checkedMatches,
  verify,
  proof,
  clear,
} = useIdentityReview(
  () => ({
    name: form.name.trim(),
    employeeNo: form.employeeNo.trim(),
    companyId: form.companyId!,
    deptId: form.deptId!,
    effectiveDate: form.effectiveDate,
  }),
  checkEmployeeIdentity,
);
const rehireDecisionId = ref<number>();
const saving = ref(false);
const validation = ref('');
let accountQuery = 0;
let disposed = false;
let debounce: ReturnType<typeof setTimeout> | undefined;
let submitted: undefined | { fingerprint: string; id: string };

function requestId(payload: object) {
  const fingerprint = JSON.stringify(payload);
  if (submitted?.fingerprint !== fingerprint)
    submitted = { fingerprint, id: buildUUID() };
  return submitted.id;
}

watch(
  () => form.companyId,
  () => {
    form.deptId = undefined;
  },
);
watch(
  () => [form.companyId, form.deptId],
  () => {
    ++accountQuery;
    clearTimeout(debounce);
    form.userId = undefined;
    form.accountChecked = false;
    lastAccountKeyword = '';
    userOptions.value = [];
    userLoading.value = false;
    userError.value = false;
  },
);
watch(
  () => form.userId,
  () => {
    form.accountChecked = false;
  },
);
watch(
  () => [form.name, form.effectiveDate],
  () => {
    form.assignmentId = undefined;
  },
);
onBeforeUnmount(() => {
  disposed = true;
  ++accountQuery;
  clearTimeout(debounce);
});

function searchAccounts(keyword = '') {
  if (disposed) return;
  lastAccountKeyword = keyword.trim();
  const ticket = ++accountQuery;
  clearTimeout(debounce);
  const { companyId, deptId } = form;
  if (!companyId || !deptId) return;
  userLoading.value = true;
  userError.value = false;
  debounce = setTimeout(
    async () => {
      try {
        const options = await getHrmUserOptions(
          companyId,
          deptId,
          keyword.trim(),
        );
        if (ticket === accountQuery) userOptions.value = options;
      } catch {
        if (ticket === accountQuery) {
          userOptions.value = [];
          userError.value = true;
        }
      } finally {
        if (ticket === accountQuery) userLoading.value = false;
      }
    },
    keyword ? 220 : 0,
  );
}

function recoverAccountSelection(error: unknown) {
  const reason = accountInvalidationMessage(error);
  if (!needsAccountChoice.value || !form.userId || !reason) return false;
  form.userId = undefined;
  form.accountChecked = false;
  userOptions.value = [];
  invalidatedAccount.value = true;
  searchAccounts(lastAccountKeyword);
  validation.value = reason;
  return true;
}

function continueWithoutAccount() {
  invalidatedAccount.value = false;
  validation.value = '';
}

function validate() {
  if (
    props.action === 'CREATE' &&
    (!form.name.trim() || !form.employeeNo.trim())
  )
    return '请填写员工姓名和工号。';
  if (props.action !== 'BIND' && !form.effectiveDate) return '请选择生效日期。';
  if (
    needsDestination.value &&
    (!form.companyId || !form.deptId || !form.postId)
  )
    return '请选择任职公司、部门和岗位。';
  if (props.action === 'REHIRE' && !rehireDecisionId.value)
    return '请核对上次离职并采用可返聘的人工核定版本。';
  if (props.action === 'CREATE' && invalidatedAccount.value && !form.userId) {
    return '请重新选择账号，或明确选择本次先不绑定。';
  }
  if (props.action === 'BIND' && !form.userId)
    return '请选择要绑定的系统账号。';
  if (form.userId && !form.accountChecked)
    return '请核对员工工号、姓名及账号编号后勾选确认。';
  if (
    props.action === 'END_SECONDARY' &&
    !secondary.value.some((row) => row.id === form.assignmentId)
  )
    return '请选择在该生效日可以结束的兼岗。';
  return '';
}

async function recheck() {
  if (saving.value) return;
  saving.value = true;
  validation.value = '';
  try {
    await verify(true);
  } catch (error) {
    validation.value =
      error instanceof Error ? error.message : '同名工号核验失败，请重试。';
  } finally {
    saving.value = false;
  }
}
async function submit() {
  if (saving.value) return;
  validation.value = validate();
  if (validation.value) return;
  saving.value = true;
  try {
    let id = props.employee?.id;
    if (props.action === 'CREATE') {
      const identity = {
        name: form.name.trim(),
        employeeNo: form.employeeNo.trim(),
      };
      if (!(await verify())) {
        validation.value = '请核对同名员工工号并明确确为不同人员。';
        return;
      }
      const data = {
        ...identity,
        companyId: form.companyId!,
        deptId: form.deptId!,
        postId: form.postId!,
        effectiveDate: form.effectiveDate,
        userId: form.userId,
      };
      id = await createEmployee({
        ...data,
        ...proof(),
        requestId: requestId(data),
      });
    } else if (id && props.action === 'BIND') {
      const data = { employeeId: id, userId: form.userId! };
      await bindEmployeeUser({ ...data, requestId: requestId(data) });
    } else if (id && props.action !== 'BIND') {
      const data = {
        employeeId: id,
        type: props.action,
        ...(props.action === 'REHIRE'
          ? { rehireDecisionId: rehireDecisionId.value }
          : {}),
        effectiveDate: form.effectiveDate,
        note: form.note.trim() || undefined,
        ...(needsDestination.value
          ? {
              companyId: form.companyId,
              deptId: form.deptId,
              postId: form.postId,
            }
          : {}),
        ...(props.action === 'END_SECONDARY'
          ? { assignmentId: form.assignmentId }
          : {}),
      };
      await changeEmployment({ ...data, requestId: requestId(data) });
    }
    if (id) {
      message.success('已保存');
      emit('saved', id);
    }
  } catch (error) {
    if (disposed || recoverAccountSelection(error)) return;
    if (identityNeedsRefresh(error)) clear();
    validation.value =
      error instanceof Error ? error.message : '未能完成办理，请核对后重试。';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Modal
    open
    :title="title"
    :confirm-loading="saving"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving"
    :cancel-button-props="{ disabled: saving }"
    ok-text="确认保存"
    @cancel="emit('close')"
    @ok="submit"
  >
    <p v-if="employee">
      <strong>{{ employee.name }}</strong>&emsp;工号 {{ employee.employeeNo }}
    </p>
    <Form layout="vertical" :disabled="saving">
      <div v-if="action === 'CREATE'" class="grid grid-cols-2 gap-x-4">
        <FormItem label="员工姓名" required>
          <Input v-model:value="form.name" :maxlength="128" />
        </FormItem>
        <FormItem label="员工工号" required>
          <Input v-model:value="form.employeeNo" :maxlength="64" />
        </FormItem>
      </div>
      <FormItem
        v-if="action !== 'BIND'"
        label="生效日期"
        required
        :extra="
          action === 'LEAVE' ||
          action === 'TRANSFER' ||
          action === 'END_SECONDARY'
            ? '原任职段截至生效日前一天。'
            : undefined
        "
      >
        <DatePicker
          v-model:value="form.effectiveDate"
          class="w-full"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
        />
      </FormItem>
      <RehireReview
        v-if="action === 'REHIRE' && employee"
        :employee-id="employee.id"
        :disabled="saving"
        @approved="rehireDecisionId = $event"
      />
      <template v-if="needsDestination || action === 'BIND'">
        <FormItem label="公司" required>
          <Select
            v-model:value="form.companyId"
            :disabled="action === 'BIND'"
            :options="directory.companies"
            :field-names="{ label: 'name', value: 'id' }"
          />
        </FormItem>
        <FormItem :label="action === 'BIND' ? '账号所在部门' : '部门'" required>
          <Select
            v-model:value="form.deptId"
            show-search
            option-filter-prop="name"
            :disabled="!form.companyId"
            :options="depts"
            :field-names="{ label: 'name', value: 'id' }"
          />
        </FormItem>
      </template>
      <FormItem v-if="needsDestination" label="岗位" required>
        <Select
          v-model:value="form.postId"
          show-search
          option-filter-prop="name"
          :options="directory.posts"
          :field-names="{ label: 'name', value: 'id' }"
        />
      </FormItem>
      <FormItem v-if="action === 'END_SECONDARY'" label="拟结束的兼岗" required>
        <Select
          v-model:value="form.assignmentId"
          :options="
            secondary.map((row) => ({
              value: row.id,
              label: `${assignmentLabel(row)}（${row.startDate} 起）`,
            }))
          "
          placeholder="请选择兼岗"
        />
      </FormItem>
      <FormItem
        v-if="needsAccountChoice"
        label="系统账号"
        :required="action === 'BIND'"
        :extra="
          action === 'CREATE'
            ? '没有系统账号的员工可以先建档，核实账号后再绑定。'
            : undefined
        "
      >
        <Select
          v-model:value="form.userId"
          show-search
          allow-clear
          :filter-option="false"
          :loading="userLoading"
          :disabled="!form.deptId"
          :options="
            userOptions.map((user) => ({
              value: user.id,
              label: `${user.name} · #${user.id}`,
            }))
          "
          placeholder="按部门搜索账号"
          @search="searchAccounts"
          @dropdown-visible-change="(open: boolean) => open && searchAccounts()"
        />
        <p v-if="userError" role="alert">账号目录加载失败，可以重新搜索。</p>
        <template v-if="invalidatedAccount && !form.userId">
          <p role="status">原账号的核对已清除，请按当前授权部门重新选择。</p>
          <Button
            v-if="action === 'CREATE'"
            size="small"
            type="link"
            @click="continueWithoutAccount"
          >
            本次先不绑定账号
          </Button>
        </template>
        <Button
          v-if="userError || (invalidatedAccount && !form.userId)"
          size="small"
          type="link"
          :disabled="saving || userLoading || !form.deptId"
          @click="searchAccounts(lastAccountKeyword)"
        >
          重新查询账号
        </Button>
        <Checkbox
          v-if="form.userId"
          v-model:checked="form.accountChecked"
          class="mt-2"
        >
          已核对员工工号、姓名和账号编号 #{{ form.userId }}
        </Checkbox>
      </FormItem>
      <FormItem
        v-if="action !== 'CREATE' && action !== 'BIND'"
        label="经办备注"
      >
        <Textarea v-model:value="form.note" :rows="2" :maxlength="500" />
      </FormItem>
      <div v-if="review?.employeeNos.length" class="mb-3">
        <p>
          同名档案 · {{ form.name }} · 已登记工号
          {{ review.employeeNos.join('、') }}
        </p>
        <Checkbox v-model:checked="checkedMatches">
          已核对工号，确为不同人员
        </Checkbox>
        <Button type="link" size="small" @click="recheck">
          重新核验同名工号
        </Button>
      </div>
      <Alert v-if="validation" type="warning" show-icon :message="validation" />
    </Form>
  </Modal>
</template>
