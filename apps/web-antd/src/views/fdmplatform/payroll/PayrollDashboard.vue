<script setup lang="ts">
import type {
  DashboardGrain,
  DashboardRange,
  DashboardTrendMetric,
  OrganizationDimension,
} from './dashboard-model';

import type {
  PayrollAnalyticsOptions,
  PayrollDepartmentMonth,
  PayrollEmployeeMatch,
  PayrollEmployeeMonth,
  PayrollMonthlyAnalytics,
  PayrollRow,
} from '#/api/fdmplatform/payroll';

import { computed, nextTick, ref, watch } from 'vue';

import {
  ArrowRightLeft,
  History,
  InspectionPanel,
  RefreshCw,
  UserRoundPen,
} from '@vben/icons';

import { Select } from 'ant-design-vue';

import {
  getPayrollDepartmentMonths,
  getPayrollEmployeeMonths,
  getPayrollMonthlyAnalytics,
  searchPayrollEmployees,
} from '#/api/fdmplatform/payroll';

import { errorText } from '../data';
import {
  dashboardLatestMonth,
  dashboardOrganizations,
  dashboardPeriods,
  dashboardTotals,
  payrollChange,
  payrollQueryWindows,
} from './dashboard-model';
import {
  currency,
  employeeGrossLabel,
  employeeGrossPay,
  employeeIncomeGroups,
  fields,
  monthLabel,
  monthOffset,
  payrollEmployeeOption,
  payrollEmployeeOptionKey,
  payrollPayerLabel,
  payrollPayingCompanies,
  validMonth,
} from './model';
import PayrollDashboardBreakdown from './PayrollDashboardBreakdown.vue';
import PayrollDashboardTrend from './PayrollDashboardTrend.vue';
import PayrollDepartmentChanges from './PayrollDepartmentChanges.vue';
import PayrollReportTable from './PayrollReportTable.vue';

const props = defineProps<{
  enabled: boolean;
  options?: PayrollAnalyticsOptions;
  optionsError: string;
  optionsLoading: boolean;
  refresh: number;
}>();
const emit = defineEmits<{
  detail: [row: PayrollRow, month: string, history: PayrollEmployeeMonth[]];
  refresh: [];
}>();

const grains = [
  { label: '月度', value: 'month' },
  { label: '季度', value: 'quarter' },
  { label: '年度', value: 'year' },
] as const;
const ranges = [
  { label: '全部历史', value: 'all' },
  { label: '近 12 个月', value: '12' },
  { label: '近 24 个月', value: '24' },
  { label: '自定义', value: 'custom' },
];
const grain = ref<DashboardGrain>('month');
const trendMetric = ref<DashboardTrendMetric>('amount');
const showingComposition = computed(() => trendMetric.value === 'composition');
const payrollFieldLabels = new Map<string, string>(fields);
const compositionDefinitions = employeeIncomeGroups.map((group) => ({
  title: group.title,
  items: group.keys.map((key) => payrollFieldLabels.get(key)).join('、'),
}));
const summaryMode = ref<'latest' | 'range'>('latest');
const rangeMode = ref('all');
const custom = ref<DashboardRange>();
const customStart = ref('');
const customEnd = ref('');
const rangeError = ref('');
const dimension = ref<OrganizationDimension>('department');
const region = ref<null | string>(null);
const company = ref('');
const department = ref('');
const payingCompany = ref<null | string>(null);
const selectedEmployee = ref<PayrollEmployeeMatch>();
const employeeKey = computed(() => selectedEmployee.value?.employeeKey);
const employeeSelection = computed(
  () =>
    selectedEmployee.value && payrollEmployeeOptionKey(selectedEmployee.value),
);
const selectedPeriod = ref('');
const details = ref<HTMLElement>();
const trendSection = ref<HTMLElement>();
const compositionDetail = ref<HTMLElement>();
const monthlyRows = ref<PayrollMonthlyAnalytics[]>([]);
const departmentRows = ref<PayrollDepartmentMonth[]>([]);
const employeeRows = ref<PayrollEmployeeMonth[]>([]);
const loading = ref(false);
const loadError = ref('');

const firstMonth = computed(() => props.options?.months[0]);
const lastMonth = computed(() => props.options?.months.at(-1));
const range = computed<DashboardRange | undefined>(() => {
  const first = firstMonth.value;
  const last = lastMonth.value;
  if (!first || !last) return undefined;
  if (rangeMode.value === 'custom' && custom.value) return custom.value;
  if (rangeMode.value === 'all' || rangeMode.value === 'custom') {
    return { endMonth: last, startMonth: first };
  }
  const start = monthOffset(last, 1 - Number(rangeMode.value));
  return { endMonth: last, startMonth: start > first ? start : first };
});

function chooseRange(value: string) {
  const current = range.value;
  if (value === 'custom' && current) {
    custom.value = current;
    customStart.value = current.startMonth;
    customEnd.value = current.endMonth;
  }
  rangeMode.value = value;
  rangeError.value = '';
}

function applyRange() {
  if (!validMonth(customStart.value) || !validMonth(customEnd.value)) {
    rangeError.value = '请选择有效的开始和结束月份。';
  } else if (customStart.value > customEnd.value) {
    rangeError.value = '开始月份须早于或等于结束月份。';
  } else if (
    customStart.value < firstMonth.value! ||
    customEnd.value > lastMonth.value!
  ) {
    rangeError.value = '日期须在已导入工资的历史范围内。';
  } else {
    rangeError.value = '';
    custom.value = { endMonth: customEnd.value, startMonth: customStart.value };
  }
}

const organizations = computed(() => props.options?.organizations ?? []);
const payerOptions = computed(() =>
  payrollPayingCompanies(organizations.value, payingCompany.value),
);
const unique = (values: string[]) =>
  [...new Set(values)].toSorted((a, b) => a.localeCompare(b, 'zh-CN'));
const regions = computed(() =>
  unique(organizations.value.map((row) => row.region ?? '')),
);
const inRegion = computed(() =>
  organizations.value.filter(
    (row) => region.value === null || (row.region ?? '') === region.value,
  ),
);
const companies = computed(() =>
  unique(inRegion.value.map((row) => row.company)),
);
const departments = computed(() =>
  unique(
    inRegion.value
      .filter((row) => !company.value || row.company === company.value)
      .map((row) => row.department),
  ),
);
const organizationScope = computed(() => ({
  company: company.value || undefined,
  department: department.value || undefined,
  payingCompany: payingCompany.value ?? undefined,
  region: region.value ?? undefined,
}));
const scope = computed(() => ({
  ...organizationScope.value,
  employeeKey: employeeKey.value,
}));

function changeOrganization(level: 'company' | 'department' | 'region') {
  if (level === 'region') {
    company.value = '';
    if (region.value !== (selectedEmployee.value?.region ?? '')) {
      selectedEmployee.value = undefined;
    }
  }
  if (level !== 'department') department.value = '';
}

function reset() {
  region.value = null;
  payingCompany.value = null;
  changeOrganization('region');
  chooseRange('all');
  summaryMode.value = 'latest';
  selectedPeriod.value = '';
}

const employeeOpen = ref(false);
const searchTerm = ref('');
const employees = ref<PayrollEmployeeMatch[]>([]);
const employeeLoading = ref(false);
const employeeError = ref('');
const employeePage = ref(0);
const employeeMore = ref(false);
let employeeRequest = 0;

const employeeOptions = computed(() => {
  const available = employees.value.map(payrollEmployeeOption);
  const selected = selectedEmployee.value;
  if (
    selected &&
    !available.some((row) => row.value === employeeSelection.value)
  ) {
    available.unshift({ ...payrollEmployeeOption(selected), metadata: [] });
  }
  return available;
});

function chooseEmployee(value: unknown) {
  if (value === employeeSelection.value) return;
  const match = employees.value.find(
    (row) => payrollEmployeeOptionKey(row) === value,
  );
  selectedEmployee.value = match;
  if (match) region.value = match.region ?? '';
}

async function loadEmployees(page: number, request: number) {
  employeeLoading.value = true;
  employeeError.value = '';
  try {
    const response = await searchPayrollEmployees({
      ...organizationScope.value,
      keyword: searchTerm.value.trim() || undefined,
      page,
    });
    if (request !== employeeRequest) return;
    const deduplicated = new Map(
      (page === 1 ? [] : employees.value).map((row) => [
        payrollEmployeeOptionKey(row),
        row,
      ]),
    );
    for (const row of response.items)
      deduplicated.set(payrollEmployeeOptionKey(row), row);
    employees.value = [...deduplicated.values()];
    employeePage.value = page;
    employeeMore.value = response.hasMore;
  } catch (error) {
    if (request === employeeRequest) employeeError.value = errorText(error);
  } finally {
    if (request === employeeRequest) employeeLoading.value = false;
  }
}

watch(
  [employeeOpen, searchTerm, organizationScope, () => props.refresh],
  (_, __, onCleanup) => {
    const request = ++employeeRequest;
    employeeLoading.value = false;
    employeeMore.value = false;
    employeeError.value = '';
    if (!employeeOpen.value) return;
    employees.value = [];
    employeeLoading.value = true;
    const timer = setTimeout(() => void loadEmployees(1, request), 220);
    onCleanup(() => clearTimeout(timer));
  },
);

function employeeScroll(event: Event) {
  const element = event.target as HTMLElement;
  if (
    employeeMore.value &&
    !employeeLoading.value &&
    element.scrollHeight - element.scrollTop - element.clientHeight < 56
  ) {
    void loadEmployees(employeePage.value + 1, employeeRequest);
  }
}

function employeeDropdown(open: boolean) {
  employeeOpen.value = open;
  if (!open) searchTerm.value = '';
}

const query = computed(() => {
  const dates = range.value;
  return props.enabled && dates ? { ...dates, ...scope.value } : undefined;
});

watch(
  [query, () => props.refresh],
  async ([params], _, onCleanup) => {
    if (!params) {
      loading.value = false;
      return;
    }
    let current = true;
    onCleanup(() => {
      current = false;
    });
    loading.value = true;
    loadError.value = '';
    try {
      const { startMonth, endMonth, ...filters } = params;
      const dates = { endMonth, startMonth };
      const prior = monthOffset(startMonth, -12);
      const monthWindows = payrollQueryWindows({
        endMonth,
        startMonth: prior > firstMonth.value! ? prior : firstMonth.value!,
      });
      const windows = payrollQueryWindows(dates);
      const jobs = [
        Promise.all(
          monthWindows.map((window) =>
            getPayrollMonthlyAnalytics({ ...filters, ...window }),
          ),
        ),
        Promise.all(
          monthWindows.map((window) =>
            getPayrollDepartmentMonths({ ...filters, ...window }),
          ),
        ),
        filters.employeeKey
          ? Promise.all(
              windows.map((window) =>
                getPayrollEmployeeMonths({
                  ...filters,
                  ...window,
                  employeeKey: filters.employeeKey!,
                }),
              ),
            )
          : Promise.resolve([]),
      ] as const;
      const [monthly, departments, employee] = await Promise.all(jobs);
      if (!current) return;
      monthlyRows.value = monthly.flat();
      departmentRows.value = departments.flat();
      employeeRows.value = employee.flat();
    } catch (error) {
      if (current) loadError.value = errorText(error);
    } finally {
      if (current) loading.value = false;
    }
  },
  { immediate: true },
);

watch([range, grain], () => {
  selectedPeriod.value = '';
});

const periods = computed(() =>
  range.value
    ? dashboardPeriods(range.value, grain.value, monthlyRows.value)
    : [],
);
const focusedPeriod = computed(() =>
  periods.value.find((item) => item.key === selectedPeriod.value),
);
const changesPeriod = computed(
  () =>
    focusedPeriod.value ??
    periods.value.findLast((period) => period.recordedMonths > 0) ??
    periods.value.at(-1),
);
const partialPeriods = computed(() => {
  const fullPeriodMonths = { month: 1, quarter: 3, year: 12 }[grain.value];
  return periods.value
    .filter((period) => period.expectedMonths < fullPeriodMonths)
    .map(({ label, startMonth, endMonth }) => {
      const first = Number(startMonth.slice(5));
      const last = Number(endMonth.slice(5));
      return `${label} 仅覆盖 ${first === last ? first : `${first}–${last}`} 月`;
    });
});
const detailsRange = computed(() => focusedPeriod.value ?? range.value);

function inRange(month: string, dates?: DashboardRange) {
  return Boolean(dates && month >= dates.startMonth && month <= dates.endMonth);
}
const totals = computed(() =>
  dashboardTotals(
    monthlyRows.value.filter((row) => inRange(row.month, range.value)),
  ),
);
const detailTotals = computed(() => focusedPeriod.value ?? totals.value);
const latest = computed(() =>
  dashboardLatestMonth(range.value, monthlyRows.value),
);
const isLatest = computed(() => summaryMode.value === 'latest');
const summaryTotals = computed(() =>
  isLatest.value ? latest.value.current : totals.value,
);
const rangeLabel = computed(() => {
  const dates = range.value;
  if (!dates) return '';
  const start = monthLabel(dates.startMonth);
  return dates.startMonth === dates.endMonth
    ? start
    : `${start} 至 ${monthLabel(dates.endMonth)}`;
});
const coverage = computed(() =>
  periods.value.reduce((sum, item) => sum + item.expectedMonths, 0),
);
const metrics = computed(() => {
  const recorded = summaryTotals.value;
  const previous = latest.value.previous;
  return [
    {
      icon: InspectionPanel,
      label: employeeGrossLabel,
      tint: 'indigo',
      value: recorded.cashGross,
      previous: previous.cashGross,
    },
    {
      icon: ArrowRightLeft,
      label: '员工实发工资',
      tint: 'teal',
      value: recorded.net,
      previous: previous.net,
    },
    {
      icon: UserRoundPen,
      label: isLatest.value ? '核算人数' : '核算人月',
      tint: 'blue',
      value: recorded.people,
      previous: previous.people,
      count: true,
    },
    {
      icon: History,
      label: '人均月实发工资',
      tint: 'violet',
      value: recorded.averageNet,
      previous: previous.averageNet,
    },
  ];
});
const percentFormat = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
  style: 'percent',
});
function changeLabel(value: null | number, prior: null | number) {
  if (value === null || prior === null) return '上月无可比数据';
  if (value === prior) return '与上月持平';
  const delta = payrollChange(value, prior);
  return delta === null ? '上月为零' : `较上月 ${percentFormat.format(delta)}`;
}
const rankings = computed(() =>
  dashboardOrganizations(
    departmentRows.value.filter((row) =>
      inRange(row.month, detailsRange.value),
    ),
    dimension.value,
  ),
);
const composition = computed(() =>
  employeeIncomeGroups.flatMap(({ key, title }) => {
    const amount = detailTotals.value.composition.amounts[key];
    return amount === null ? [] : [{ amount, label: title }];
  }),
);
const compositionChangeColumns = [
  { key: 'label', label: '工资项目' },
  { format: 'currency', key: 'current', label: '本期' },
  { format: 'currency', key: 'previous', label: '上期' },
  { format: 'currency', key: 'change', label: '增减额' },
] as const;
function compositionChangeRow(
  label: string,
  current: null | number,
  previous: null | number | undefined,
) {
  return {
    change:
      current === null || typeof previous !== 'number'
        ? null
        : current - previous,
    current,
    key: label,
    label,
    previous: previous ?? null,
  };
}
const compositionChanges = computed(() => {
  const period = focusedPeriod.value;
  if (!period?.recordedMonths) return [];
  const current = period.composition;
  const previous = period.priorPeriod?.composition;
  const rows = employeeIncomeGroups.map(({ key, title }) =>
    compositionChangeRow(title, current.amounts[key], previous?.amounts[key]),
  );
  rows.sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0));
  rows.push(
    compositionChangeRow('工资项目合计', current.total, previous?.total),
  );
  if (current.difference || previous?.difference) {
    rows.push(
      compositionChangeRow(
        '应发与项目合计差额',
        current.difference,
        previous?.difference,
      ),
    );
  }
  rows.push(
    compositionChangeRow(
      employeeGrossLabel,
      period.cashGross,
      period.priorPeriod?.cashGross,
    ),
  );
  return rows;
});
function spanLabel({ startMonth, endMonth }: DashboardRange) {
  return startMonth === endMonth ? startMonth : `${startMonth} 至 ${endMonth}`;
}
const comparisonCaption = computed(() => {
  const period = focusedPeriod.value;
  if (!period) return '';
  const caption = `本期 ${spanLabel(period)}`;
  if (period.priorPeriod)
    return `${caption} · 对比 ${spanLabel(period.priorPeriod)}`;
  return period.recordedMonths ? `${caption} · 上期无可比记录` : caption;
});
const scopeLabel = computed(() => focusedPeriod.value?.label ?? '所选全区间');
const periodTable = computed(() =>
  periods.value.toReversed().map((row) => ({
    averageNet: row.averageNet,
    cashGross: row.cashGross,
    ...row.composition.amounts,
    compositionDifference: row.composition.difference,
    compositionTotal: row.composition.total,
    coverage: `${row.recordedMonths} / ${row.expectedMonths}`,
    employerSocial: row.employerSocial,
    employerFund: row.employerFund,
    key: row.key,
    label: row.label,
    monthChange: payrollChange(row.cashGross, row.priorPeriod?.cashGross),
    net: row.net,
    people: row.people,
    span: spanLabel(row),
    yearChange: payrollChange(row.cashGross, row.previous?.cashGross),
  })),
);
const periodColumns = computed(() => {
  const periodFields = [
    { key: 'label', label: '工资期间' },
    ...(grain.value === 'month' ? [] : [{ key: 'span', label: '统计月份' }]),
    { key: 'coverage', label: '有记录月数' },
  ];
  if (showingComposition.value) {
    return [
      ...periodFields,
      ...employeeIncomeGroups.map(({ key, title }) => ({
        format: 'currency' as const,
        key,
        label: title,
      })),
      { format: 'currency', key: 'compositionTotal', label: '工资项目合计' },
      { format: 'currency', key: 'cashGross', label: employeeGrossLabel },
      {
        format: 'currency',
        key: 'compositionDifference',
        label: '应发与项目合计差额',
      },
    ] as const;
  }
  return [
    ...periodFields,
    { format: 'currency', key: 'cashGross', label: employeeGrossLabel },
    { format: 'currency', key: 'net', label: '员工实发工资' },
    { format: 'currency', key: 'employerSocial', label: '单位社保' },
    { format: 'currency', key: 'employerFund', label: '单位公积金' },
    {
      format: 'number',
      key: 'people',
      label: grain.value === 'month' ? '核算人数' : '核算人月',
    },
    { format: 'currency', key: 'averageNet', label: '人均月实发工资' },
    ...(grain.value === 'year'
      ? []
      : [
          {
            format: 'percent' as const,
            key: 'monthChange',
            label: '员工应发环比',
          },
        ]),
    { format: 'percent', key: 'yearChange', label: '员工应发同比' },
  ] as const;
});
const employeesInPeriod = computed(() =>
  employeeRows.value
    .filter(({ month }) => inRange(month, detailsRange.value))
    .toSorted((a, b) => b.month.localeCompare(a.month))
    .map(({ month, row }) => ({
      company: row.company,
      department: row.department,
      cashGross: employeeGrossPay(row.gross, row),
      employerSocial: row.employerSocial,
      employerFund: row.employerFund,
      key: row.id,
      month,
      net: row.net,
      payingCompany: payrollPayerLabel(row.payingCompany),
      region: row.region || '未填写',
    })),
);
const employeeColumns = [
  { key: 'month', label: '工资月份' },
  { key: 'region', label: '区域' },
  { key: 'company', label: '归属公司' },
  { key: 'department', label: '部门' },
  { key: 'payingCompany', label: '实际发薪公司' },
  { format: 'currency', key: 'cashGross', label: employeeGrossLabel },
  { format: 'currency', key: 'net', label: '员工实发工资' },
  { format: 'currency', key: 'employerSocial', label: '单位社保' },
  { format: 'currency', key: 'employerFund', label: '单位公积金' },
] as const;

async function selectPeriod(key: string) {
  selectedPeriod.value = key;
  await nextTick();
  const target = compositionDetail.value ?? details.value;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}

async function showCompositionTrend() {
  trendMetric.value = 'composition';
  await nextTick();
  trendSection.value?.focus({ preventScroll: true });
  trendSection.value?.scrollIntoView({ block: 'start' });
}

function selectGroup(key: string) {
  const group = rankings.value.find((item) => item.key === key)?.organization;
  if (!group) return;
  if (group.region !== undefined) region.value = group.region;
  if (group.company !== undefined) company.value = group.company;
  if (group.department !== undefined) department.value = group.department;
}

function openEmployee(key: string) {
  const match = employeeRows.value.find(({ row }) => row.id === key);
  if (match)
    emit(
      'detail',
      match.row,
      match.month,
      employeeRows.value.filter(
        ({ month, row }) =>
          inRange(month, detailsRange.value) && row.region === match.row.region,
      ),
    );
}
</script>

<template>
  <div class="payroll-dashboard">
    <div v-if="optionsError" class="board-panel board-status" role="alert">
      <p>{{ optionsError }}</p>
      <button type="button" class="board-button" @click="emit('refresh')">
        重试
      </button>
    </div>
    <p
      v-else-if="optionsLoading && !options"
      class="board-panel board-status"
      role="status"
    >
      正在读取已导入的工资历史…
    </p>
    <div v-else-if="!range" class="board-panel board-status">
      <h2>暂无已导入的工资数据</h2>
      <p>导入工资表后，可按月、季度和年度查看薪酬变化。</p>
    </div>
    <template v-else>
      <section class="board-panel board-filters" aria-label="看板筛选">
        <div class="board-scope">
          <label>
            <span>区域</span>
            <select v-model="region" @change="changeOrganization('region')">
              <option :value="null">全部区域</option>
              <option v-for="item in regions" :key="item" :value="item">
                {{ item || '未填写' }}
              </option>
            </select>
          </label>
          <label title="选项来自已导入工资表的「所属公司」列">
            <span>工资表归属公司</span>
            <select v-model="company" @change="changeOrganization('company')">
              <option value="">全部工资表归属公司</option>
              <option v-for="item in companies" :key="item" :value="item">
                {{ item }}
              </option>
            </select>
          </label>
          <label>
            <span>部门</span>
            <select
              v-model="department"
              @change="changeOrganization('department')"
            >
              <option value="">全部部门</option>
              <option v-for="item in departments" :key="item" :value="item">
                {{ item }}
              </option>
            </select>
          </label>
          <label>
            <span>实际发薪公司</span>
            <select v-model="payingCompany">
              <option :value="null">全部发薪公司</option>
              <option v-for="payer in payerOptions" :key="payer" :value="payer">
                {{ payrollPayerLabel(payer) }}
              </option>
            </select>
          </label>
          <label class="employee-filter">
            <span>人员</span>
            <Select
              :value="employeeSelection"
              aria-label="人员"
              allow-clear
              show-search
              :filter-option="false"
              :loading="employeeLoading"
              :options="employeeOptions"
              :virtual="false"
              :dropdown-match-select-width="false"
              :not-found-content="
                employeeError || (employeeLoading ? '正在查找…' : '无匹配人员')
              "
              placeholder="按姓名或钉钉工号搜索"
              @change="chooseEmployee"
              @dropdown-visible-change="employeeDropdown"
              @popup-scroll="employeeScroll"
              @search="searchTerm = $event"
            >
              <template #option="{ label, metadata }">
                <div class="employee-option">
                  <strong>{{ label }}</strong>
                  <small v-for="item in metadata" :key="item">{{ item }}</small>
                </div>
              </template>
            </Select>
          </label>
        </div>
        <div class="board-filter-footer">
          <div class="board-periods">
            <label class="range-label">
              <span>时间范围</span>
              <select
                :value="rangeMode"
                @change="
                  chooseRange(($event.target as HTMLSelectElement).value)
                "
              >
                <option
                  v-for="item in ranges"
                  :key="item.value"
                  :value="item.value"
                >
                  {{ item.label }}
                </option>
              </select>
            </label>
            <form
              v-if="rangeMode === 'custom'"
              class="custom-range"
              @submit.prevent="applyRange"
            >
              <input
                v-model="customStart"
                type="month"
                aria-label="开始月份"
                :min="firstMonth"
                :max="lastMonth"
                required
              />
              <span>至</span>
              <input
                v-model="customEnd"
                type="month"
                aria-label="结束月份"
                :min="firstMonth"
                :max="lastMonth"
                required
              />
              <button class="board-button" type="submit">应用</button>
            </form>
            <span v-else class="range-caption">{{ rangeLabel }}</span>
          </div>
          <div class="board-actions">
            <button type="button" class="board-button ghost" @click="reset">
              重置筛选
            </button>
            <button type="button" class="board-button" @click="emit('refresh')">
              <RefreshCw :size="14" aria-hidden="true" /> 刷新
            </button>
          </div>
        </div>
        <p v-if="rangeError" class="board-error" role="alert">
          {{ rangeError }}
        </p>
      </section>

      <div v-if="loadError" class="board-panel board-status" role="alert">
        <p>{{ loadError }}</p>
        <button type="button" class="board-button" @click="emit('refresh')">
          重试
        </button>
      </div>
      <p v-else-if="loading" class="board-panel board-status" role="status">
        正在汇总薪酬数据…
      </p>
      <template v-else>
        <div class="board-section-heading board-summary-heading">
          <div>
            <h2>工资概览</h2>
            <p v-if="isLatest && latest.month">
              {{ monthLabel(latest.month) }} · 当前筛选范围内最近有记录的工资月
            </p>
            <p v-else-if="isLatest">当前筛选范围内暂无工资记录</p>
            <p v-else>
              {{ rangeLabel }} · {{ totals.recordedMonths }} /
              {{ coverage }} 个月有工资记录
            </p>
          </div>
          <div class="board-grain" role="group" aria-label="工资概览期间">
            <button
              type="button"
              :aria-pressed="isLatest"
              @click="summaryMode = 'latest'"
            >
              最近工资月
            </button>
            <button
              type="button"
              :aria-pressed="!isLatest"
              @click="summaryMode = 'range'"
            >
              所选区间
            </button>
          </div>
        </div>
        <div class="board-metrics">
          <article
            v-for="item in metrics"
            :key="item.label"
            class="board-panel board-metric"
          >
            <component
              :is="item.icon"
              class="metric-icon"
              :class="item.tint"
              :size="34"
              aria-hidden="true"
            />
            <div>
              <h3>{{ item.label }}</h3>
              <strong>{{
                item.value === null
                  ? '—'
                  : item.count
                    ? item.value.toLocaleString('zh-CN')
                    : currency(item.value)
              }}</strong>
              <p v-if="isLatest && latest.month" class="metric-comparison">
                {{ changeLabel(item.value, item.previous) }}
              </p>
            </div>
          </article>
        </div>
        <dl class="board-contributions" aria-label="单位缴费及工资表核对">
          <div>
            <dt>单位社保</dt>
            <dd>
              {{
                summaryTotals.employerSocial === null
                  ? '—'
                  : currency(summaryTotals.employerSocial)
              }}
            </dd>
          </div>
          <div>
            <dt>单位公积金</dt>
            <dd>
              {{
                summaryTotals.employerFund === null
                  ? '—'
                  : currency(summaryTotals.employerFund)
              }}
            </dd>
          </div>
          <div>
            <dt>工资表应发合计（含单位缴费）</dt>
            <dd>
              {{
                summaryTotals.gross === null
                  ? '—'
                  : currency(summaryTotals.gross)
              }}
            </dd>
          </div>
        </dl>

        <section
          ref="trendSection"
          class="board-panel board-trend"
          tabindex="-1"
          aria-label="薪酬趋势"
        >
          <div class="board-card-heading">
            <div>
              <h2>薪酬趋势</h2>
              <p>{{ rangeLabel }} · {{ periods.length }} 个统计期间</p>
              <p v-if="partialPeriods.length">
                {{ partialPeriods.join(' · ') }}
              </p>
            </div>
            <div class="board-grain" role="group" aria-label="统计粒度">
              <button
                v-for="item in grains"
                :key="item.value"
                :aria-pressed="grain === item.value"
                type="button"
                @click="grain = item.value"
              >
                {{ item.label }}
              </button>
            </div>
          </div>
          <PayrollDashboardTrend
            v-model:metric="trendMetric"
            :grain="grain"
            :points="periods"
            @select-period="selectPeriod"
          />
          <p v-if="!totals.recordedMonths" class="trend-note" role="status">
            当前条件下暂无工资记录，可调整日期或组织范围。
          </p>
        </section>

        <section ref="details" class="board-breakdown" tabindex="-1">
          <div class="board-section-heading">
            <h2>分析明细</h2>
            <button
              v-if="focusedPeriod"
              type="button"
              class="board-button"
              @click="selectedPeriod = ''"
            >
              {{ focusedPeriod.label }} · 返回全区间
            </button>
            <p v-else>可在趋势图或期间明细中选择具体期间</p>
          </div>
          <PayrollDepartmentChanges
            :rows="departmentRows"
            :grain="grain"
            :period="changesPeriod"
            :imported-months="options?.months ?? []"
            :employee-key="employeeKey"
            :paying-company="payingCompany ?? undefined"
          />
          <PayrollDashboardBreakdown
            v-model:dimension="dimension"
            :scope-label="scopeLabel"
            :rankings="rankings"
            :composition="composition"
            :employer-social="detailTotals.employerSocial"
            :employer-fund="detailTotals.employerFund"
            @select-group="selectGroup"
            @show-composition-trend="showCompositionTrend"
          >
            <template v-if="showingComposition && focusedPeriod" #composition>
              <div
                ref="compositionDetail"
                class="composition-detail"
                tabindex="-1"
              >
                <div class="board-card-heading">
                  <div>
                    <h2>工资构成变动</h2>
                    <p>{{ comparisonCaption }}</p>
                  </div>
                  <button
                    type="button"
                    class="board-button"
                    @click="showCompositionTrend"
                  >
                    返回趋势
                  </button>
                </div>
                <PayrollReportTable
                  :columns="compositionChangeColumns"
                  :rows="compositionChanges"
                  empty="该期间在当前筛选范围内暂无工资记录。"
                />
              </div>
            </template>
          </PayrollDashboardBreakdown>
        </section>

        <section v-if="employeeKey" class="board-panel board-report">
          <div class="board-card-heading">
            <div>
              <h2>员工薪资记录</h2>
              <p>{{ scopeLabel }}</p>
            </div>
          </div>
          <PayrollReportTable
            :columns="employeeColumns"
            :rows="employeesInPeriod"
            empty="当前范围内暂无该员工的工资记录。"
            action="查看工资明细"
            @select="openEmployee"
          />
        </section>

        <section class="board-panel board-report">
          <div class="board-card-heading">
            <div>
              <h2>
                {{ showingComposition ? '工资构成期间明细' : '期间明细' }}
              </h2>
              <p v-if="showingComposition">
                金额单位为元。未单列的工资项目按零汇总，无工资记录的期间显示「—」。差额为员工应发工资减去项目合计。
              </p>
              <p v-else>
                变化率按相同月份比较，缺少可比记录时显示「—」。跨月人数按各月核算人数累加。
              </p>
              <details
                v-if="showingComposition"
                class="composition-definitions"
              >
                <summary>查看工资项目归类</summary>
                <dl>
                  <template
                    v-for="group in compositionDefinitions"
                    :key="group.title"
                  >
                    <dt>{{ group.title }}</dt>
                    <dd>{{ group.items }}</dd>
                  </template>
                </dl>
              </details>
            </div>
          </div>
          <PayrollReportTable
            :columns="periodColumns"
            :rows="periodTable"
            empty="当前范围内暂无期间记录。"
            action="分析本期"
            @select="selectPeriod"
          />
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped src="./dashboard.css"></style>

<style scoped>
.composition-detail {
  min-width: 0;
  scroll-margin-top: 16px;
}

.composition-detail .board-card-heading {
  margin-bottom: 12px;
}

.composition-definitions {
  margin-top: 8px;
  font-size: 13px;
}

.composition-definitions summary {
  width: fit-content;
  cursor: pointer;
}

.composition-definitions dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 16px;
  margin: 8px 0 0;
}

.composition-definitions dd {
  margin: 0;
}

.employee-filter :deep(.ant-select-selector) {
  min-height: 34px;
}

.employee-option {
  display: grid;
  gap: 2px;
  max-width: min(360px, 80vw);
  overflow-wrap: anywhere;
  white-space: normal;
}

.employee-option small {
  color: hsl(var(--muted-foreground));
}
</style>
