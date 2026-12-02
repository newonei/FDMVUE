<script setup lang="ts">
import type { AttendanceRow } from '#/api/fdmhrm/attendance';
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';

import { computed, onMounted, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  InputNumber,
  InputSearch,
  message,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';

import {
  attendancePeriodAction,
  attendancePeriods,
  attendanceRecords,
  payTrials,
  saveAttendanceRecords,
} from '#/api/fdmhrm/attendance';
import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import AttendanceEditor from './AttendanceEditor.vue';
import CenterCost from './CenterCost.vue';
import EmployeeAttendanceInbox from './EmployeeAttendanceInbox.vue';
import EmployeePayPlans from './EmployeePayPlans.vue';
import EnterpriseCalendar from './EnterpriseCalendar.vue';
import { clockText, money, statusNames } from './format';
import GroupSummary from './GroupSummary.vue';
import MyTimeOffBalance from './MyTimeOffBalance.vue';
import PayContributions from './PayContributions.vue';
import PayrollDetail from './PayrollDetail.vue';
import PayrollPeriodCoverage from './PayrollPeriodCoverage.vue';
import PostAttendanceGroups from './PostAttendanceGroups.vue';
import PostPayBands from './PostPayBands.vue';
import TimeOffPolicy from './TimeOffPolicy.vue';
import WageTaxPanel from './WageTaxPanel.vue';
import { readRows, sheetValues } from './workbook';
defineOptions({ name: 'FdmHrmAttendance' });
const manage = computed(() => hasAccessByCodes(['fdmhrm:attendance:manage']));
const pay = computed(
  () =>
    hasAccessByCodes(['fdmhrm:attendance:payroll']) &&
    hasAccessByCodes(['fdmplatform:payroll:query']),
);
const { hasAccessByCodes } = useAccess();
const company = ref<number>();
const dept = ref<number>();
const dir = ref<HrmDirectory>({
  companies: [],
  departments: [],
  posts: [],
  scopes: [],
});
const option = (d: HrmOption) => ({ label: d.name, value: d.id });
const depts = computed(() =>
  dir.value.departments.filter(
    (d) =>
      !company.value ||
      dir.value.scopes.some(
        (s) =>
          s.companyId === company.value &&
          (s.deptId === null || s.deptId === d.id),
      ),
  ),
);
const keyword = ref('');
const page = ref(1);
const period = ref<AttendanceRow>();
const periods = ref<AttendanceRow[]>([]);
const pPage = ref(1);
const pTotal = ref(0);
const rows = ref<AttendanceRow[]>([]);
const tab = ref('day');
const term = ref('');
const total = ref(0);
const current = ref<AttendanceRow>();
const errorMessage = ref('');
const fileInput = ref<HTMLInputElement>();
const loading = ref(false);
const mode = ref('');
const pending = ref(false);
const trial = ref<number>();
const batch = ref(1);
const payPlanEmployee = ref<AttendanceRow>();
const centerCostOpen = ref(false);
const calendarContext = ref<{
  company: number;
  dept: number;
  id?: number;
  month?: string;
}>();
const balanceEmployee = ref<number>();
const timeOffPanel = ref('');
const bandsOpen = ref(false);
const coverageMonth = ref('');
const coverageOpen = ref(false);
const contributionOpen = ref(false);
const taxOpen = ref(false);
const coverageScope = computed(() => {
  const companyId = Number(period.value?.company_id ?? company.value);
  const deptId = Number(period.value?.dept_id ?? dept.value);
  if (!companyId || !deptId) return undefined;
  const companyLabel =
    dir.value.companies.find((c) => c.id === companyId)?.name ??
    `#${companyId}`;
  const deptLabel =
    dir.value.departments.find((d) => d.id === deptId)?.name ?? `#${deptId}`;
  return { companyId, deptId, scopeLabel: `${companyLabel} · ${deptLabel}` };
});
function openCoverage() {
  if (!pay.value || !coverageScope.value) return;
  coverageMonth.value = period.value ? String(period.value.period) : '';
  coverageOpen.value = true;
}
function showCoverageSnapshot(employeeNo: string) {
  coverageOpen.value = false;
  term.value = employeeNo;
  keyword.value = employeeNo;
  tab.value = 'snapshot';
}
watch(
  [company, dept, () => period.value?.id, pay],
  () => {
    coverageOpen.value = false;
    contributionOpen.value = false;
    taxOpen.value = false;
    coverageMonth.value = '';
    trial.value = undefined;
  },
  { flush: 'sync' },
);
const groupsOpen = ref(false);
const groupSummaryOpen = ref(false);
const canReadAttendance = computed(() =>
  hasAccessByCodes(['fdmhrm:attendance:query']),
);
watch([company, dept], () => {
  groupsOpen.value = false;
  groupSummaryOpen.value = false;
  bandsOpen.value = false;
});
watch(
  () => period.value?.id,
  () => {
    groupSummaryOpen.value = false;
    bandsOpen.value = false;
  },
);
watch(
  pay,
  (granted) => {
    if (!granted) bandsOpen.value = false;
  },
  { flush: 'sync' },
);
const bandContext = computed(() => {
  if (period.value) {
    return {
      periodId: period.value.id,
      month: String(period.value.period),
      scopeLabel: [
        display('company_id', period.value),
        display('dept_id', period.value),
        period.value.period,
      ].join(' · '),
    };
  }
  if (!company.value || !dept.value) return undefined;
  return {
    companyId: company.value,
    deptId: dept.value,
    scopeLabel: [
      dir.value.companies.find((c) => c.id === company.value)?.name ??
        `#${company.value}`,
      dir.value.departments.find((d) => d.id === dept.value)?.name ??
        `#${dept.value}`,
    ].join(' · '),
  };
});
const labels: Record<string, string> = {
  period: '考勤月',
  company_id: '公司',
  dept_id: '部门',
  status: '状态',
  lock_version: '锁月版本',
  rule_label: '排班规则',
  name: '姓名',
  employee_no: '工号',
  work_date: '日期',
  scheduled_minutes: '排班分钟',
  worked_minutes: '实勤分钟',
  leave_minutes: '请假分钟',
  unpaid_minutes: '扣薪分钟',
  overtime_minutes: '已批加班分钟',
  missing_minutes: '缺勤分钟',
  version: '版本',
  days_covered: '任职天数',
  booking_period: '入账月',
  kind: '类型',
  trial_gross_cents: '试算应发（元）',
  trial_net_cents: '试算实发（元）',
  delta_cents: '本次差额（元）',
  actions: '操作',
};
const cols = (keys: string[]) =>
  keys.map((k) => ({ title: labels[k], key: k, dataIndex: k }));
const pCols = cols([
  'period',
  'company_id',
  'dept_id',
  'rule_label',
  'lock_version',
  'status',
  'actions',
]);
const colsByTab: Record<string, string[]> = {
  day: [
    'work_date',
    'employee_no',
    'name',
    'scheduled_minutes',
    'worked_minutes',
    'leave_minutes',
    'overtime_minutes',
    'missing_minutes',
    'status',
    'actions',
  ],
  snapshot: [
    'employee_no',
    'name',
    'version',
    'days_covered',
    'scheduled_minutes',
    'worked_minutes',
    'leave_minutes',
    'unpaid_minutes',
    'overtime_minutes',
    'actions',
  ],
  trial: [
    'employee_no',
    'name',
    'booking_period',
    'kind',
    'trial_gross_cents',
    'trial_net_cents',
    'delta_cents',
    'status',
    'actions',
  ],
};
const listCols = computed(() => cols(colsByTab[tab.value] ?? []));
let generation = 0;
let pGen = 0;
function info(e: unknown) {
  return e instanceof Error ? e.message : '操作失败，请重试。';
}
async function loadPeriods() {
  const version = ++pGen;
  try {
    const r = await attendancePeriods(
      pPage.value,
      10,
      company.value,
      dept.value,
    );
    if (version !== pGen) return;
    periods.value = r.list;
    pTotal.value = r.total;
    if (period.value) {
      period.value = r.list.find((p) => p.id === period.value?.id);
    }
  } catch (error) {
    if (version === pGen) {
      periods.value = [];
      pTotal.value = 0;
      period.value = undefined;
      errorMessage.value = info(error);
    }
  }
}
async function load() {
  const seq = ++generation;
  rows.value = [];
  total.value = 0;
  loading.value = false;
  if (!period.value) return;
  loading.value = true;
  try {
    const r =
      tab.value === 'trial'
        ? await payTrials(period.value.id, page.value, 20)
        : await attendanceRecords(
            period.value.id,
            tab.value === 'snapshot',
            page.value,
            20,
            keyword.value,
          );
    if (seq === generation) {
      rows.value = r.list;
      total.value = r.total;
    }
  } catch (error) {
    if (seq === generation) errorMessage.value = info(error);
  } finally {
    if (seq === generation) loading.value = false;
  }
}
function reset() {
  if (page.value === 1) void load();
  else page.value = 1;
}
watch([() => period.value?.id, tab, keyword], reset);
watch(page, load);
watch([company, dept], () => {
  period.value = undefined;
  if (pPage.value === 1) void loadPeriods();
  else pPage.value = 1;
});
watch(pPage, loadPeriods);
onMounted(async () => {
  await Promise.all([
    loadPeriods(),
    getHrmDirectoryOptions()
      .then((r) => {
        dir.value = r;
      })
      .catch((error) => {
        errorMessage.value = info(error);
      }),
  ]);
});
function show(action: string, row?: AttendanceRow) {
  current.value = row;
  errorMessage.value = '';
  mode.value = action;
}
async function saved(trialId?: number) {
  mode.value = '';
  await loadPeriods();
  await load();
  if (trialId) trial.value = trialId;
}
async function run(fn: () => Promise<void>) {
  if (pending.value) return;
  pending.value = true;
  errorMessage.value = '';
  try {
    await fn();
  } catch (error) {
    errorMessage.value = info(error);
  } finally {
    pending.value = false;
  }
}
function act(action: 'lock' | 'sync') {
  const selected = period.value;
  if (!selected) return;
  const perform = () =>
    run(async () => {
      await attendancePeriodAction(selected.id, action);
      message.success(
        action === 'lock' ? '已生成锁月快照' : '已同步当前主岗任职',
      );
      await saved();
    });
  if (action === 'lock')
    Modal.confirm({
      title: `确认锁定 ${selected.period} 考勤？`,
      content: '系统将核对所有任职日和异常记录，并生成员工月度快照。',
      onOk: perform,
    });
  else void perform();
}
async function download() {
  if (!period.value) return;
  const count = total.value;
  const no = count <= 1000 ? 1 : Number(batch.value);
  const selected = period.value;
  const term = keyword.value;
  if (!Number.isInteger(no) || no < 1 || no > Math.ceil(count / 1000))
    throw new Error('请选择有效导出批次');
  const records: AttendanceRow[] = [];
  const first = (no - 1) * 10 + 1;
  for (let p = first; p < first + 10 && (p - 1) * 100 < count; p++) {
    const r = await attendanceRecords(selected.id, false, p, 100, term);
    if (r.total !== count) throw new Error('日记录数量已变化，请刷新后重试');
    records.push(...r.list);
  }
  if (new Set(records.map((r) => r.id)).size !== records.length)
    throw new Error('导出期间排班发生变化，请刷新后重试');
  const file = await import('xlsx');
  const wb = file.utils.book_new();
  const ws = file.utils.aoa_to_sheet(sheetValues(records));
  file.utils.book_append_sheet(wb, ws, '日记录');
  file.utils.book_append_sheet(
    wb,
    file.utils.aoa_to_sheet([
      [
        '日期时间请按文本 YYYY-MM-DDTHH:mm 填写。原始来源填入“审批或打卡依据”。',
      ],
      ['缺勤处理 PENDING 待核对、ABSENT 核准扣薪、EXCUSED 有据豁免。'],
      ['每次可从同一账期合并导入至多 1000 行。记录编号和版本须使用下载值。'],
    ]),
    '填写说明',
  );
  file.writeFile(wb, `考勤-${selected.period}-批次${no}.xlsx`);
}
async function upload(event: Event) {
  const id = period.value?.id;
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  input.value = '';
  if (!selected || !id) return;
  await run(async () => {
    if (selected.size > 8 * 1024 * 1024)
      throw new Error('请按批拆分至 8 MB 以内');
    const x = await import('xlsx');
    const wb = x.read(await selected.arrayBuffer(), { sheetRows: 1002 });
    const ws = wb.Sheets['日记录'];
    if (!ws) throw new Error('缺少日记录工作表');
    const days = readRows(
      x.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: false,
        defval: '',
      }),
    );
    const changed = await saveAttendanceRecords(id, days);
    message.success(`已校验 ${days.length} 行，更新 ${changed} 行`);
    await load();
  });
}
function display(key: string, r: AttendanceRow) {
  const v = r[key];
  if (key === 'company_id' || key === 'dept_id')
    return (
      (key === 'company_id' ? dir.value.companies : dir.value.departments).find(
        (d) => d.id === v,
      )?.name ?? v
    );
  if (key === 'work_date') return clockText(v, true);
  if (key.endsWith('_cents')) return money(v);
  return statusNames[String(v)] ?? v ?? '—';
}
</script>
<template>
  <HrmWorkspace section="工时与薪资" title="考勤与核薪">
    <template #tools>
      <Button
        v-if="pay"
        :disabled="!coverageScope"
        :title="
          coverageScope ? undefined : '请选择公司和部门，或打开一个考勤月'
        "
        @click="openCoverage"
      >
        按月逐人对账
      </Button>
      <Button v-if="manage" type="primary" @click="show('period')">
        建立考勤月
      </Button>
    </template>
    <Space direction="vertical" class="container hrm-panel attendance-panel">
      <Alert
        v-if="errorMessage"
        type="error"
        show-icon
        closable
        :message="errorMessage"
        @close="errorMessage = ''"
      />
      <Space wrap>
        <Select
          v-model:value="company"
          placeholder="全部公司"
          allow-clear
          :options="dir.companies.map(option)"
          style="min-width: 160px"
          @change="dept = undefined"
        />
        <Select
          v-model:value="dept"
          placeholder="全部部门"
          allow-clear
          :options="depts.map(option)"
          style="min-width: 160px"
        />
        <Button @click="loadPeriods">刷新</Button>
      </Space>
      <details class="hrm-details">
        <summary>{{ pay ? '排班与薪酬规则' : '排班配置' }}</summary>
        <div class="hrm-actions">
          <Button
            :disabled="!company || !dept"
            @click="calendarContext = { company: company!, dept: dept! }"
          >
            企业日历
          </Button>
          <Button
            v-if="canReadAttendance"
            :disabled="!company || !dept"
            @click="groupsOpen = true"
          >
            岗位考勤组
          </Button>
          <Button v-if="pay" @click="show('rule')">登记薪酬规则</Button>
          <Button
            v-if="pay"
            :disabled="!bandContext"
            :title="
              bandContext ? undefined : '请选择公司和部门，或打开一个考勤月'
            "
            @click="bandsOpen = true"
          >
            岗位薪档
          </Button>
          <Button v-if="pay" :disabled="!coverageScope" @click="taxOpen = true">
            工薪个税规则
          </Button>
          <Button
            v-if="pay"
            :disabled="!coverageScope"
            @click="contributionOpen = true"
          >
            社保与公积金核对
          </Button>
        </div>
      </details>
      <div class="hrm-list-heading"><h2>考勤账期</h2></div>
      <PostAttendanceGroups
        v-if="groupsOpen && canReadAttendance && company && dept"
        :company-id="company"
        :dept-id="dept"
        :posts="dir.posts"
        :manage="manage"
        @close="groupsOpen = false"
      />
      <Table
        size="small"
        row-key="id"
        :data-source="periods"
        :columns="pCols"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <Button
            v-if="column.key === 'actions'"
            type="link"
            @click="period = record as AttendanceRow"
          >
            {{ period?.id === record.id ? '当前账期' : '打开账期' }}
</Button><template v-else>
            {{ display(String(column.key), record as AttendanceRow) }}
          </template>
        </template>
      </Table>
      <Pagination
        v-model:current="pPage"
        :total="pTotal"
        :page-size="10"
        :show-size-changer="false"
      />
      <template v-if="period">
        <h3>
          {{ period.period }} · {{ display('dept_id', period) }}
          <Tag>{{ display('status', period) }}</Tag>
          <Button
            size="small"
            @click="
              calendarContext = {
                company: Number(period.company_id),
                dept: Number(period.dept_id),
                id: period.id,
                month: String(period.period),
              }
            "
          >
            本月日历与排班差异
          </Button>
        </h3>
        <Space wrap v-if="manage">
          <template v-if="period.status === 'OPEN'">
            <Button :loading="pending" @click="act('sync')">
              同步员工任职
</Button><Button :loading="pending" @click="act('lock')">
              锁定考勤月
            </Button>
</template><Button v-else @click="show('reopen')">重开账期</Button><Button @click="timeOffPanel = 'policy'">公司调休政策</Button>
        </Space>
        <Button v-if="pay" @click="centerCostOpen = true">成本中心汇总</Button>
        <Button
          v-if="canReadAttendance && Number(period.lock_version) > 0"
          @click="groupSummaryOpen = true"
        >
          按考勤组查看锁月汇总
        </Button>
        <GroupSummary
          v-if="canReadAttendance && groupSummaryOpen"
          :period-id="period.id"
          :latest="Number(period.lock_version)"
          @close="groupSummaryOpen = false"
        />
        <CenterCost
          v-if="centerCostOpen && pay"
          :period-id="period.id"
          :month="String(period.period)"
          @close="centerCostOpen = false"
        />
        <Tabs v-model:active-key="tab">
          <TabPane key="day" tab="日记录与异常" /><TabPane
            key="snapshot"
            tab="员工月度快照"
          /><TabPane v-if="pay" key="trial" tab="工资试算与复核" />
        </Tabs>
        <EmployeeAttendanceInbox
          v-if="tab === 'day' && manage && period"
          :key="period.id"
          :period-id="period.id"
        />
        <Space wrap>
          <InputSearch
            v-if="tab !== 'trial'"
            v-model:value="term"
            placeholder="搜索姓名或工号"
            allow-clear
            @search="keyword = term"
          /><Button @click="load">刷新记录</Button>
          <template v-if="tab === 'day' && manage && period.status === 'OPEN'">
            <template v-if="total > 1000">
              <span>导出批次（共 {{ Math.ceil(total / 1000) }} 批）</span><InputNumber
                v-model:value="batch"
                :min="1"
                :max="Math.ceil(total / 1000)"
                :precision="0"
              />
</template><Button
              :disabled="!rows.length"
              :loading="pending"
              @click="run(download)"
            >
              下载考勤工作表
</Button><Button :loading="pending" @click="fileInput?.click()">
              导入已核对工作表
</Button><input
              ref="fileInput"
              type="file"
              accept=".xlsx"
              hidden
              @change="upload"
            />
          </template>
        </Space>
        <Table
          size="small"
          row-key="id"
          :loading="loading"
          :data-source="rows"
          :columns="listCols"
          :pagination="false"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'actions'">
              <Space v-if="tab === 'day' && manage && period.status === 'OPEN'">
                <Button
                  type="link"
                  @click="show('day', record as AttendanceRow)"
                >
                  维护
</Button><Button
                  type="link"
                  @click="show('retire', record as AttendanceRow)"
                >
                  移除失效任职
                </Button>
              </Space>
              <Button
                v-else-if="
                  tab === 'snapshot' &&
                  pay &&
                  period.status === 'LOCKED' &&
                  record.version === period.lock_version
                "
                type="link"
                @click="show('prepare', record as AttendanceRow)"
              >
                工资试算
              </Button>
              <Button
                v-else-if="tab === 'trial'"
                type="link"
                @click="trial = Number(record.id)"
              >
                查看与复核
</Button><Button
                v-if="manage && tab !== 'trial'"
                type="link"
                @click="
                  balanceEmployee = Number(record.employee_id);
                  timeOffPanel = 'balance';
                "
              >
                调休余额
</Button><Button
                v-if="pay && tab !== 'trial'"
                type="link"
                @click="payPlanEmployee = record as AttendanceRow"
              >
                定调薪与福利
              </Button>
</template><template v-else>
              {{ display(String(column.key), record as AttendanceRow) }}
            </template>
          </template>
</Table><Pagination
          v-model:current="page"
          :total="total"
          :page-size="20"
          :show-size-changer="false"
        />
      </template>
</Space><AttendanceEditor
      v-if="mode"
      :mode="mode"
      :directory="dir"
      :period="period"
      :row="current"
      @close="mode = ''"
      @saved="saved"
    />
    <PostPayBands
      v-if="pay && bandsOpen && bandContext"
      v-bind="bandContext"
      @close="bandsOpen = false"
    />
    <PayrollPeriodCoverage
      v-if="pay && coverageOpen && coverageScope && !trial"
      v-bind="coverageScope"
      :selected-period-id="period?.id"
      v-model:month="coverageMonth"
      @close="coverageOpen = false"
      @trial="trial = $event"
      @snapshot="showCoverageSnapshot"
    />
    <WageTaxPanel
      v-if="pay && taxOpen && coverageScope"
      v-bind="coverageScope"
      @close="taxOpen = false"
    />
    <PayContributions
      v-if="pay && contributionOpen && coverageScope"
      v-bind="coverageScope"
      :initial-month="period ? String(period.period) : undefined"
      @close="contributionOpen = false"
    />
    <EmployeePayPlans
      v-if="pay && payPlanEmployee && period"
      :period="period"
      :employee-id="Number(payPlanEmployee.employee_id)"
      :name="String(payPlanEmployee.name)"
      @close="payPlanEmployee = undefined"
    />
    <PayrollDetail
      v-if="pay && trial"
      :id="trial"
      :directory="dir"
      @close="trial = undefined"
      @saved="load"
    /><Modal
      v-if="timeOffPanel && period"
      open
      :title="timeOffPanel === 'policy' ? '公司调休政策' : '员工调休余额'"
      width="720px"
      :footer="null"
      @cancel="timeOffPanel = ''"
    >
      <TimeOffPolicy
        v-if="timeOffPanel === 'policy'"
        :period-id="period.id"
      /><MyTimeOffBalance
        v-else-if="balanceEmployee"
        :period-id="period.id"
        :employee-id="balanceEmployee"
      />
</Modal><EnterpriseCalendar
      v-if="calendarContext"
      :company-id="calendarContext.company"
      :dept-id="calendarContext.dept"
      :company-name="
        dir.companies.find((x) => x.id === calendarContext?.company)?.name ??
        String(calendarContext.company)
      "
      :dept-name="
        dir.departments.find((x) => x.id === calendarContext?.dept)?.name ??
        String(calendarContext.dept)
      "
      :period-id="calendarContext.id"
      :period="calendarContext.month"
      :posts="dir.posts"
      :manage="manage"
      @saved="load"
      @close="calendarContext = undefined"
    />
  </HrmWorkspace>
</template>
<style scoped>
.container {
  width: 100%;
}

h3 {
  margin: 16px 0 0;
  font-size: 17px;
}
</style>
