<script setup lang="ts">
import type {
  WorkbenchRole,
  WorkbenchRoleAction,
} from './WorkbenchRoleOverview.vue';

import type {
  StaffRequest,
  StaffWorkspace,
  WorkbenchMetricKey,
  WorkbenchRoleKey,
} from '#/api/fdmhrm/workbench';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import { useNow } from '@vueuse/core';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Form,
  InputNumber,
  message,
  Modal,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Textarea,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  decideStaffRequest,
  getStaffRequests,
  getStaffWorkspace,
  submitStaffRequest,
  withdrawStaffRequest,
} from '#/api/fdmhrm/workbench';
import ApprovalReminderButton from '#/components/approval-reminder/ApprovalReminderButton.vue';

import MyTimeOffBalance from '../attendance/MyTimeOffBalance.vue';
import MyDirectTeam from '../employee/MyDirectTeam.vue';
import CourseRecommendationNotice from '../growth/CourseRecommendationNotice.vue';
import MyInterviews from '../recruitment/MyInterviews.vue';
import PanelReminderInbox from '../recruitment/PanelReminderInbox.vue';
import HrmWorkspace from '../shared/HrmWorkspace.vue';
import CalendarReminders from './CalendarReminders.vue';
import DirectTeamInbox from './DirectTeamInbox.vue';
import InternalTodo from './InternalTodo.vue';
import MyAttendanceDays from './MyAttendanceDays.vue';
import MyExitBpm from './MyExitBpm.vue';
import MyProfile from './MyProfile.vue';
import MyTeamPulse from './MyTeamPulse.vue';
import PersonalCalendar from './PersonalCalendar.vue';
import { roleLabels, useRoleWorkbench } from './role-workbench';
import TeamLoadAlerts from './TeamLoadAlerts.vue';
import WorkbenchRoleOverview from './WorkbenchRoleOverview.vue';
import WorkbenchShortcuts from './WorkbenchShortcuts.vue';
import WorkbenchWeek from './WorkbenchWeek.vue';

const { hasAccessByCodes } = useAccess();
const now = useNow({ interval: 60_000 });
const currentDay = computed(() => dayjs(now.value).format('YYYY-MM-DD'));
const self = computed(() => hasAccessByCodes(['fdmhrm:workbench:self']));
const review = computed(() => hasAccessByCodes(['fdmhrm:workbench:review']));
const teamReview = computed(() =>
  hasAccessByCodes(['fdmhrm:workbench:team-review']),
);
const payroll = computed(() => hasAccessByCodes(['fdmplatform:payroll:query']));
const router = useRouter();
const businessRoles = computed<WorkbenchRoleKey[]>(() => [
  ...(review.value ? ['HR' as const] : []),
  ...(teamReview.value ? ['MANAGER' as const] : []),
  ...(self.value ? ['EMPLOYEE' as const] : []),
  ...(payroll.value ? ['FINANCE' as const] : []),
]);
const {
  active: deskRole,
  companyOptions,
  departmentOptions,
  deptId: scopeDept,
  error: summaryError,
  load: refreshSummary,
  loading: summaryLoading,
  scope,
  setCompany,
  setDate,
  summary,
  switchRole,
} = useRoleWorkbench(businessRoles, currentDay);
const employeeView = computed(
  () => deskRole.value === 'EMPLOYEE' && self.value,
);
const hrView = computed(() => deskRole.value === 'HR' && review.value);
const managerView = computed(
  () => deskRole.value === 'MANAGER' && teamReview.value,
);
const hasQueue = computed(
  () => employeeView.value || hrView.value || managerView.value,
);
const queueTab = computed(() => {
  if (hrView.value) {
    return 'inbox';
  }
  if (managerView.value) {
    return 'team-inbox';
  }
  return 'mine';
});
const tabs = ref(queueTab.value);
const focused = ref<number>();
const personalFocus = ref<number>();
const route = useRoute();
const teamFocus = ref<number>();
const todoId = ref<number>();
const status = ref<string>();

function resetQueue() {
  focused.value = undefined;
  personalFocus.value = undefined;
  teamFocus.value = undefined;
  status.value = undefined;
  tabs.value = queueTab.value;
}
watch(deskRole, resetQueue, { flush: 'sync' });
watch(
  scope,
  () => {
    focused.value = undefined;
    personalFocus.value = undefined;
    teamFocus.value = undefined;
  },
  { flush: 'sync' },
);

function chooseRole(role: string) {
  switchRole(role);
}
function openTeamInbox() {
  if (managerView.value) resetQueue();
  else chooseRole('MANAGER');
}
const payrollRoute = computed(
  () =>
    payroll.value &&
    router
      ?.getRoutes()
      .find(
        (record) =>
          record.name === 'FdmPlatformPayroll' ||
          record.path === '/renshi/payroll',
      ),
);
const performanceRoute = computed(() => {
  const choices = [
    ['FdmPerformanceWorkbench', 'fdmperformance:assessment:query'],
    ['FdmPerformanceMy', 'fdmperformance:assessment:query'],
    ['FdmPerformanceDashboard', 'fdmperformance:dashboard:query'],
    ['FdmPerformanceConfiguration', 'fdmperformance:configuration:query'],
  ] as const;
  return choices
    .filter(([, code]) => hasAccessByCodes([code]))
    .map(([name]) => router?.getRoutes().find((record) => record.name === name))
    .find(Boolean);
});

function metric(
  key: WorkbenchMetricKey,
  label: string,
  description: string,
  unit = '项',
): WorkbenchRoleAction {
  return {
    key,
    label,
    description,
    unit,
    count:
      summary.value?.metrics?.find((item) => item.key === key)?.count ?? null,
  };
}

const roles = computed<WorkbenchRole[]>(() => {
  const result = businessRoles.value.map((key): WorkbenchRole => {
    if (key === 'FINANCE') {
      return {
        key,
        label: roleLabels[key],
        actions: payrollRoute.value
          ? [
              metric(
                'PAYROLL_ROWS',
                '工资明细',
                '所选月份可关联当前授权组织的工资行',
                '行',
              ),
              metric(
                'UNMATCHED_PAYROLL_ROWS',
                '员工未匹配',
                '本范围内尚未匹配系统账号的工资行',
                '行',
              ),
            ]
          : [],
      };
    }
    return {
      key,
      label: roleLabels[key],
      actions: [
        metric(
          'PENDING_REQUESTS',
          '当前待办',
          '截至所选日期提交、目前仍待办理的申请',
        ),
        metric(
          'HANDLED_REQUESTS',
          '已办理记录',
          '截至所选日期已批准或退回的申请',
        ),
        ...(key === 'EMPLOYEE'
          ? [
              {
                key: 'attendance-exceptions',
                label: '考勤异常',
                description: '查看本人异常考勤日和更正进度',
              },
            ]
          : []),
        ...(performanceRoute.value
          ? [
              {
                key: 'performance',
                label: '智能绩效',
                description: '进入已授权的绩效页面',
              },
            ]
          : []),
      ],
    };
  });
  if (result.length === 0 && performanceRoute.value) {
    result.push({
      key: 'PERFORMANCE',
      label: roleLabels.PERFORMANCE,
      actions: [
        {
          key: 'performance',
          label: '绩效工作台',
          description: '进入已授权的绩效页面',
        },
      ],
    });
  }
  return result;
});

function openItem(requestId: number) {
  resetQueue();
  if (hrView.value) focused.value = requestId;
  else if (employeeView.value) personalFocus.value = requestId;
  else if (managerView.value) teamFocus.value = requestId;
  status.value = 'PENDING';
}

function openRoleAction(key: string) {
  if (key === 'performance' && performanceRoute.value) {
    void router.push(performanceRoute.value.path);
  } else if (key === 'attendance-exceptions' && employeeView.value) {
    tabs.value = 'attendance-days';
  } else if (payrollRoute.value && deskRole.value === 'FINANCE') {
    const company = companyOptions.value.find(
      (item) => item.value === scope.value.companyId,
    )?.label;
    const department = departmentOptions.value.find(
      (item) => item.value === scope.value.deptId,
    )?.label;
    void router.push({
      path: payrollRoute.value.path,
      query: {
        month: scope.value.asOf.slice(0, 7),
        tab: 'detail',
        ...(company ? { company } : {}),
        ...(department ? { department } : {}),
      },
    });
  } else if (hasQueue.value) {
    resetQueue();
    if (key === 'PENDING_REQUESTS') status.value = 'PENDING';
  }
}
watch(
  [() => route?.query.requestId, () => route?.query.reviewType],
  ([value, type]) => {
    const id = Number(value);
    focused.value = undefined;
    teamFocus.value = undefined;
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (type === 'team' && teamReview.value) {
      switchRole('MANAGER');
      teamFocus.value = id;
      tabs.value = 'team-inbox';
    } else if (type !== 'team' && review.value) {
      switchRole('HR');
      focused.value = id;
      tabs.value = 'inbox';
    }
  },
  { immediate: true },
);
const interviewFocus = ref<number>();
function openMyInterview(id: number) {
  if (self.value && Number.isSafeInteger(id) && id > 0) {
    switchRole('EMPLOYEE');
    interviewFocus.value = id;
    tabs.value = 'my-interviews';
  }
}
watch(
  [self, () => route?.query.interviewId],
  ([allowed, value]) => {
    interviewFocus.value = undefined;
    if (allowed) openMyInterview(Number(value));
    else if (tabs.value === 'my-interviews')
      tabs.value = review.value ? 'inbox' : 'team-inbox';
  },
  { immediate: true },
);
const workspace = ref<StaffWorkspace>();
const briefs = computed(
  () =>
    new Map(
      workspace.value?.jobBriefs?.map((item) => [item.assignmentId, item]),
    ),
);
const rows = ref<StaffRequest[]>([]);
const loading = ref(false);
const page = ref(1);
const saving = ref(false);
const total = ref(0);
const approval = ref(true);
const requestOpen = ref(false);
const resolution = ref('');
const target = ref<StaffRequest>();
const labels: Record<string, string> = {
  LEAVE: '请假',
  OVERTIME: '加班',
  CLOCK_CORRECTION: '补卡',
  TIME_OFF: '调休',
  CERTIFICATE: '在职证明',
  PROFILE_CORRECTION: '资料更正',
  ONBOARDING: '入职办理',
  PROBATION: '试用转正',
  TRANSFER: '异动',
  EXIT: '离职交接',
  GROWTH: '成长计划',
};
const categories = [
  'LEAVE',
  'OVERTIME',
  'CLOCK_CORRECTION',
  'TIME_OFF',
  'CERTIFICATE',
  'PROFILE_CORRECTION',
].map((value) => ({ value, label: labels[value] }));
const statuses: Record<string, string> = {
  PENDING: '待复核',
  APPROVED: '已批准',
  DECLINED: '已退回',
  WITHDRAWN: '已撤回',
};
const form = reactive({
  category: 'LEAVE',
  dateFrom: '',
  dateTo: '',
  detail: '',
  minutes: undefined as number | undefined,
  requestKey: '',
});
const needsTime = computed(() =>
  ['LEAVE', 'OVERTIME', 'TIME_OFF'].includes(form.category),
);
let epoch = 0;
async function load() {
  const seq = ++epoch;
  const inbox = hrView.value && tabs.value === 'inbox';
  if (!inbox && !(employeeView.value && tabs.value === 'mine')) {
    loading.value = false;
    return;
  }
  loading.value = true;
  rows.value = [];
  try {
    const result = await getStaffRequests(
      inbox,
      page.value,
      status.value,
      inbox ? focused.value : personalFocus.value,
    );
    if (seq === epoch) {
      rows.value = result.list;
      total.value = result.total;
    }
  } finally {
    if (seq === epoch) loading.value = false;
  }
}
onMounted(async () => {
  if (self.value) workspace.value = await getStaffWorkspace();
  await load();
});
watch([tabs, status, focused, personalFocus], () => {
  if (page.value === 1) {
    void load();
  } else {
    page.value = 1;
  }
});
watch(page, load);
const calendarDay = ref<string>();
function showDay(value: string) {
  calendarDay.value = value;
  tabs.value = 'calendar';
}
function showMonth() {
  calendarDay.value = undefined;
  tabs.value = 'calendar';
}
function openRequest() {
  const today = dayjs().format('YYYY-MM-DD');
  Object.assign(form, {
    category: 'LEAVE',
    dateFrom: today,
    dateTo: today,
    detail: '',
    minutes: undefined,
    requestKey:
      globalThis.crypto?.randomUUID?.() ??
      `hr-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  });
  requestOpen.value = true;
}
async function submit() {
  if (saving.value) return;
  if (
    !form.detail.trim() ||
    !form.dateFrom ||
    !form.dateTo ||
    form.dateFrom > form.dateTo ||
    (needsTime.value && !form.minutes)
  ) {
    message.warning('请填写日期、说明及适用的申请时长');
    return;
  }
  saving.value = true;
  try {
    await submitStaffRequest({
      ...form,
      minutes: needsTime.value ? form.minutes : undefined,
    });
    requestOpen.value = false;
    await Promise.all([load(), refreshSummary()]);
    message.success('已提交申请');
  } finally {
    saving.value = false;
  }
}
function openReview(row: StaffRequest, approve: boolean) {
  target.value = row;
  approval.value = approve;
  resolution.value = '';
}
async function decide() {
  if (!target.value || !resolution.value.trim() || saving.value) return;
  saving.value = true;
  try {
    await decideStaffRequest(
      target.value.id,
      approval.value,
      resolution.value.trim(),
    );
    target.value = undefined;
    await Promise.all([load(), refreshSummary()]);
    message.success('已保存办理结果');
  } finally {
    saving.value = false;
  }
}
async function withdraw(id: number) {
  await withdrawStaffRequest(id);
  await Promise.all([load(), refreshSummary()]);
}
</script>

<template>
  <HrmWorkspace
    section="人事部门"
    auto-content-height
    featured
    title="人事工作台"
  >
    <template #summary>
      <span>{{ dayjs(currentDay).format('YYYY 年 M 月 D 日') }}&#12288;{{
          [
            '星期日',
            '星期一',
            '星期二',
            '星期三',
            '星期四',
            '星期五',
            '星期六',
          ][dayjs(currentDay).day()]
        }}</span>
    </template>
    <template v-if="employeeView" #tools>
      <WorkbenchWeek
        :today="currentDay"
        :focus="tabs === 'calendar' ? calendarDay : undefined"
        @select="showDay"
      />
    </template>
    <div
      v-if="businessRoles.length"
      class="desk-scope"
      aria-label="工作台统计范围"
    >
      <label>
        <span>公司</span>
        <Select
          :value="scope.companyId"
          :options="companyOptions"
          allow-clear
          aria-label="工作台公司"
          placeholder="授权公司"
          @change="
            (value) => setCompany(typeof value === 'number' ? value : undefined)
          "
        />
      </label>
      <label>
        <span>部门</span>
        <Select
          v-model:value="scopeDept"
          :disabled="!scope.companyId"
          :options="departmentOptions"
          allow-clear
          aria-label="工作台部门"
          placeholder="授权部门"
        />
      </label>
      <label>
        <span>统计日期</span>
        <DatePicker
          :value="scope.asOf"
          :disabled-date="(date) => date.isAfter(dayjs(currentDay), 'day')"
          aria-label="工作台统计日期"
          value-format="YYYY-MM-DD"
          @update:value="
            (value) => setDate(typeof value === 'string' ? value : undefined)
          "
        />
      </label>
    </div>
    <WorkbenchRoleOverview
      v-if="roles.length"
      :roles="roles"
      :model-value="deskRole"
      :loading="summaryLoading"
      :error="summaryError"
      @update:model-value="chooseRole"
      @open="openRoleAction"
      @retry="refreshSummary"
    />
    <section
      v-if="summary?.recent?.length"
      class="desk-trace"
      aria-label="最近待办"
    >
      <strong>最近待办</strong>
      <Button
        v-for="item in summary.recent"
        :key="item.requestId"
        size="small"
        @click="openItem(item.requestId)"
      >
        {{ labels[item.category] ?? '人事申请' }} #{{ item.requestId }}
      </Button>
    </section>
    <WorkbenchShortcuts v-if="hrView" />
    <CourseRecommendationNotice
      v-if="employeeView && hasAccessByCodes(['fdmhrm:growth:self'])"
    />
    <div
      v-if="hasQueue"
      class="hrm-desk"
      :class="{
        'has-side':
          employeeView ||
          (hrView && hasAccessByCodes(['fdmhrm:analytics:query'])),
      }"
    >
      <Card class="hrm-task-card" title="事项办理">
        <p
          v-if="scope.companyId || scope.asOf !== currentDay"
          class="hrm-muted"
        >
          上方统计与最近待办按所选范围显示。这里保留当前角色的完整办理队列。
        </p>
        <Tabs v-model:active-key="tabs">
          <Tabs.TabPane v-if="employeeView" key="mine" tab="我的申请" />
          <Tabs.TabPane v-if="hrView" key="inbox" tab="经办收件箱" />
          <Tabs.TabPane
            v-if="managerView"
            key="team-inbox"
            tab="直属团队待办"
          />
          <Tabs.TabPane
            v-if="employeeView"
            key="my-interviews"
            tab="我的面试"
          />
          <Tabs.TabPane
            v-if="employeeView"
            key="attendance-days"
            tab="我的日考勤"
          />
          <Tabs.TabPane
            v-if="employeeView && hasAccessByCodes(['bpm:task:query'])"
            key="exit-bpm"
            tab="离职审批交接"
          />
          <Tabs.TabPane v-if="employeeView" key="profile" tab="我的岗位画像" />
          <Tabs.TabPane
            v-if="self && (employeeView || managerView)"
            key="team"
            tab="我的直属团队"
          />
          <Tabs.TabPane v-if="employeeView" key="calendar" tab="我的月历" />
          <Tabs.TabPane
            v-if="hrView && hasAccessByCodes(['fdmhrm:recruitment:query'])"
            key="panel-reminders"
            tab="我的面评催办"
          />
        </Tabs>
        <MyDirectTeam
          v-if="tabs === 'team'"
          :can-review="teamReview"
          @review="openTeamInbox"
        />
        <PanelReminderInbox
          v-else-if="
            tabs === 'panel-reminders' &&
            hasAccessByCodes(['fdmhrm:recruitment:query'])
          "
        />
        <MyInterviews
          v-else-if="tabs === 'my-interviews' && self"
          :focus-id="interviewFocus"
        />
        <DirectTeamInbox
          v-else-if="tabs === 'team-inbox' && managerView"
          :focus-id="teamFocus"
          @clear-focus="teamFocus = undefined"
          @handled="refreshSummary"
        />
        <MyAttendanceDays v-else-if="tabs === 'attendance-days' && self" />
        <MyExitBpm
          v-else-if="
            tabs === 'exit-bpm' && self && hasAccessByCodes(['bpm:task:query'])
          "
        />
        <PersonalCalendar
          v-else-if="tabs === 'calendar' && self"
          :selected-day="calendarDay"
          @focus="calendarDay = $event"
          @interview="openMyInterview"
        />
        <div v-else-if="tabs === 'profile' && self" class="grid gap-4">
          <MyTimeOffBalance />
          <MyProfile
            :can-read-growth="self && hasAccessByCodes(['fdmhrm:growth:self'])"
          />
          <MyTeamPulse />
        </div>
        <template
          v-else-if="
            (tabs === 'mine' && employeeView) || (tabs === 'inbox' && hrView)
          "
        >
          <Space class="mb-4">
            <Select
              v-model:value="status"
              allow-clear
              placeholder="全部状态"
              style="width: 140px"
              :options="
                Object.entries(statuses).map(([value, label]) => ({
                  value,
                  label,
                }))
              "
            />
            <Button
              v-if="tabs === 'mine'"
              type="primary"
              :disabled="!workspace?.assignments.length"
              @click="openRequest"
            >
              发起申请
            </Button>
          </Space>
          <Button
            v-if="tabs === 'inbox' && focused"
            class="mb-3"
            @click="focused = undefined"
          >
            事项 #{{ focused }} · 查看全部收件
          </Button>
          <Button
            v-if="tabs === 'mine' && personalFocus"
            class="mb-3"
            @click="personalFocus = undefined"
          >
            事项 #{{ personalFocus }} · 查看全部申请
          </Button>
          <Table
            :data-source="rows"
            row-key="id"
            :loading="loading"
            :pagination="false"
            :scroll="{ x: 850 }"
          >
            <template #emptyText>
              <div v-if="!loading" class="hrm-list-empty">
                <strong>{{
                  status
                    ? '本状态下没有申请'
                    : tabs === 'inbox'
                      ? '暂无待经办的申请'
                      : '暂无申请记录'
                }}</strong>
                <span v-if="tabs === 'mine'">{{
                  workspace?.assignments.length
                    ? '发起申请后，可在这里查看办理进度。'
                    : '核实员工档案和有效岗位后，即可发起申请。'
                }}</span>
              </div>
            </template>
            <Table.Column title="申请人" data-index="employeeName" />
            <Table.Column title="类型" key="category">
              <template #default="{ record }">
                {{ labels[record.category] }}
              </template>
            </Table.Column>
            <Table.Column title="申请期间" key="dates">
              <template #default="{ record }">
                {{ record.dateFrom }} 至 {{ record.dateTo }}
                <div v-if="record.minutes">{{ record.minutes }} 分钟</div>
              </template>
            </Table.Column>
            <Table.Column title="申请说明" data-index="detail" />
            <Table.Column title="状态" key="status">
              <template #default="{ record }">
                <Tag
                  :color="
                    record.status === 'APPROVED'
                      ? 'green'
                      : record.status === 'PENDING'
                        ? 'gold'
                        : undefined
                  "
                >
                  {{ statuses[record.status] }}
                </Tag>
              </template>
            </Table.Column>
            <Table.Column title="经办答复" data-index="resolution" />
            <Table.Column title="操作" key="actions">
              <template #default="{ record }">
                <Space v-if="record.status === 'PENDING'">
                  <ApprovalReminderButton
                    v-if="tabs === 'mine'"
                    :approval-id="record.id"
                    source="HR_STAFF_REQUEST"
                  />
                  <Popconfirm
                    v-if="tabs === 'mine'"
                    title="确认撤回申请？"
                    @confirm="withdraw(record.id)"
                  >
                    <Button type="link">撤回</Button>
                  </Popconfirm>
                  <template v-else>
                    <Button type="link" @click="openReview(record, true)">
                      批准
</Button><Button type="link" @click="openReview(record, false)">
                      退回
                    </Button>
                  </template>
                </Space>
                <Button
                  v-if="tabs === 'inbox' && review"
                  type="link"
                  @click="todoId = record.id"
                >
                  钉钉内部待办
                </Button>
              </template>
            </Table.Column>
          </Table>
          <Pagination
            v-model:current="page"
            class="mt-4"
            :page-size="15"
            :total="total"
            :show-size-changer="false"
          />
        </template>
      </Card>
      <aside class="hrm-desk-side">
        <template v-if="employeeView && workspace">
          <Card title="日程提醒">
            <CalendarReminders
              @calendar="showMonth"
              @interview="openMyInterview"
            />
            <details v-if="workspace.deadlines?.length" class="mt-3">
              <summary>我的待办期限（含逾期）</summary>
              <ul class="mt-2">
                <li v-for="(item, index) in workspace.deadlines" :key="index">
                  {{ item.dueDate }}&#12288;{{
                    labels[item.category] ?? item.category
                  }}
                </li>
              </ul>
            </details>
          </Card>
          <Card title="我的岗位">
            <p v-if="!workspace.assignments.length" class="hrm-muted">
              账号尚无有效任职，请联系人事核对工号与岗位。
            </p>
            <div v-for="a in workspace.assignments" :key="a.id" class="mb-2">
              <Tag :color="a.kind === 'PRIMARY' ? 'blue' : 'default'">
                {{ a.kind === 'PRIMARY' ? '主岗' : '兼岗' }}
              </Tag>
              <strong>{{ a.postName }}</strong> · {{ a.companyName }} /
              {{ a.deptName }}
              <details v-if="briefs.has(a.id)" class="mt-1">
                <summary>我的岗位说明</summary>
                <p class="mt-2">
                  <span v-if="briefs.get(a.id)?.grade">岗位说明职级 {{ briefs.get(a.id)?.grade }} ·
                  </span>
                  {{ briefs.get(a.id)?.effectiveDate }} 生效
                </p>
                <p>岗位职责&#12288;{{ briefs.get(a.id)?.duties }}</p>
                <p>任职要求&#12288;{{ briefs.get(a.id)?.qualifications }}</p>
              </details>
            </div>
          </Card>
        </template>
        <TeamLoadAlerts
          v-if="
            (employeeView || hrView) &&
            hasAccessByCodes(['fdmhrm:analytics:query'])
          "
        />
      </aside>
    </div>
    <InternalTodo
      v-if="todoId && review"
      kind="REQUEST"
      :id="todoId"
      @close="todoId = undefined"
    />
    <Modal
      v-model:open="requestOpen"
      title="发起人事申请"
      ok-text="提交"
      :confirm-loading="saving"
      @ok="submit"
    >
      <Form layout="vertical">
        <Form.Item label="办理事项">
          <Select v-model:value="form.category" :options="categories" />
        </Form.Item>
        <Space>
          <Form.Item label="开始日期">
            <DatePicker
              v-model:value="form.dateFrom"
              value-format="YYYY-MM-DD"
            />
</Form.Item><Form.Item label="结束日期">
            <DatePicker v-model:value="form.dateTo" value-format="YYYY-MM-DD" />
          </Form.Item>
        </Space>
        <Form.Item v-if="needsTime" label="申请分钟数">
          <InputNumber
            v-model:value="form.minutes"
            :min="1"
            :max="44640"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="办理说明">
          <Textarea v-model:value="form.detail" :maxlength="1000" :rows="3" />
        </Form.Item>
      </Form>
    </Modal>
    <Modal
      :open="!!target"
      :title="approval ? '批准申请' : '退回申请'"
      ok-text="保存答复"
      :ok-button-props="{ disabled: !resolution.trim() }"
      :confirm-loading="saving"
      @ok="decide"
      @cancel="target = undefined"
    >
      <Alert v-if="target" class="mb-4" :message="target.detail" />
      <Form.Item label="办理结果或归档凭证号">
        <Textarea v-model:value="resolution" :maxlength="1000" :rows="4" />
      </Form.Item>
    </Modal>
  </HrmWorkspace>
</template>

<style scoped>
.desk-scope {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 18px;
  padding: 11px 16px;
  margin: 0 0 14px;
  background: var(--hr-surface);
  border: 1px solid var(--hr-line);
  border-radius: 12px;
}

.desk-scope label {
  display: flex;
  flex: 0 1 220px;
  gap: 8px;
  align-items: center;
  color: var(--hr-muted);
}

.desk-scope :is(.ant-select, .ant-picker) {
  flex: 1;
  min-inline-size: 0;
}

.desk-trace {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 16px;
  color: var(--hr-ink);
}
</style>
