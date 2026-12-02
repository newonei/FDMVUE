<script setup lang="ts">
import type {
  TeamInsight,
  TeamPeriod,
  TeamReport,
  TeamValue,
} from '#/api/fdmhrm/analytics';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  Select,
  Space,
  Spin,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  createTeamInsight,
  getTeamDashboard,
  getTeamInsight,
} from '#/api/fdmhrm/analytics';
import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';

import { departmentOptions } from '../employee/employment';
import HrmWorkspace from '../shared/HrmWorkspace.vue';
import AttendanceMetrics from './AttendanceMetrics.vue';
import LaborRelationsMetrics from './LaborRelationsMetrics.vue';
import OrgCapacity from './OrgCapacity.vue';
import PayrollFinanceMetrics from './PayrollFinanceMetrics.vue';
import PerformanceDevelopmentMetrics from './PerformanceDevelopmentMetrics.vue';
import RecruitmentMetrics from './RecruitmentMetrics.vue';
import RetentionBacktest from './RetentionBacktest.vue';
import RetentionPilot from './RetentionPilot.vue';
import TalentDevelopmentMetrics from './TalentDevelopmentMetrics.vue';
import TeamActions from './TeamActions.vue';
import TeamPulse from './TeamPulse.vue';
import TeamTrend from './TeamTrend.vue';
import WorkloadRules from './WorkloadRules.vue';
defineOptions({ name: 'FdmHrmAnalytics' });
const { hasAccessByCodes } = useAccess();
const canManage = computed(() => hasAccessByCodes(['fdmhrm:analytics:manage']));
const canRead = computed(() => hasAccessByCodes(['fdmhrm:analytics:query']));
const reportPermissions = [
  'fdmhrm:analytics:query',
  'fdmhrm:analytics:salary',
  'fdmhrm:analytics:retention',
  'fdmhrm:growth:query',
  'fdmhrm:talent:query',
  'fdmperformance:dashboard:query',
  'fdmperformance:assessment:query',
  'fdmperformance:hr',
];
const filters = reactive({
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  period: dayjs().subtract(1, 'month').format('YYYY-MM'),
});
const applied = ref<TeamPeriod>();
const directory = ref<HrmDirectory>();
const report = ref<TeamReport>();
const metricKey = ref('headcount');
const loadError = ref('');
const loading = ref(false);
const orgFailed = ref(false);
const depts = computed(() =>
  departmentOptions(directory.value, filters.companyId),
);
const metric = computed(() =>
  report.value?.metrics.find((m) => m.key === metricKey.value),
);
const groups = [
  { name: '经营与组织', keys: ['headcount', 'dailyAverage'] },
  { name: '招聘', keys: ['applications', 'acceptedOffers'] },
  { name: '入职与劳动关系', keys: ['arrivals', 'probationDue'] },
  { name: '考勤与负荷', keys: ['attendanceCoverage', 'overtime'] },
  { name: '薪资与成本', keys: ['trialGross'] },
  {
    name: '绩效与发展',
    keys: [
      'performanceConfirmed',
      'performanceReviews',
      'growthPlans',
      'growthPassed',
    ],
  },
  {
    name: '人才储备',
    keys: ['talentPipeline', 'successionCoverage', 'internalFillRate'],
  },
  {
    name: '组织留任',
    keys: [
      'exits',
      'exitRate',
      'voluntaryExitRate',
      'exitClassificationCoverage',
    ],
  },
  { name: '数据质量', keys: ['accountCoverage'] },
];
const visibleGroups = computed(() =>
  groups
    .map((g) => ({
      name: g.name,
      metrics:
        report.value?.metrics.filter((m) => g.keys.includes(m.key)) ?? [],
    }))
    .filter((g) => g.metrics.length),
);
const activeGroup = ref('全部指标');
const displayed = computed(
  () =>
    visibleGroups.value.find((g) => g.name === activeGroup.value)?.metrics ??
    report.value?.metrics ??
    [],
);
function selectGroup(name: string) {
  activeGroup.value = name;
  if (!displayed.value.some((m) => m.key === metricKey.value))
    metricKey.value = displayed.value[0]?.key ?? 'headcount';
}
const latest = computed(() => report.value?.months.at(-1));
const summaryMetrics = computed(() =>
  (report.value?.metrics ?? []).filter((m) =>
    ['applications', 'headcount', 'overtime', 'performanceConfirmed'].includes(
      m.key,
    ),
  ),
);
function openSummaryMetric(key: string) {
  activeGroup.value = '全部指标';
  metricKey.value = key;
}
const enough = computed(() => latest.value?.values.headcount?.status === 'OK');
const retention = computed(
  () => !!report.value?.metrics.some((m) => m.key === 'exits'),
);
const hasPoints = computed(() =>
  report.value?.months.some((m) => m.values[metricKey.value]?.status === 'OK'),
);
const insight = ref<TeamInsight>();
const insightEvidence = computed(() =>
  insight.value?.evidence
    .map((item) => {
      const label = report.value?.metrics.find(
        (metric) => metric.key === item.key,
      )?.label;
      return `${item.ref} ${label} ${item.value}`;
    })
    .join('；'),
);
const insightId = ref<number>();
const insightLoading = ref(false);
const insightError = ref('');
let insightVersion = 0;
let reportVersion = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const statuses: Record<string, string> = {
  PENDING: '模型正在生成解读。',
  MANUAL: '当前使用人工分析。',
  INVALID: '模型回复未通过证据校验。',
  STALE: '数据或授权发生变化，请重新生成解读。',
};
function display(value?: TeamValue) {
  if (value?.status === 'SMALL_SAMPLE') return '样本不足';
  if (
    value?.status !== 'OK' ||
    value.value === null ||
    value.value === undefined
  )
    return '缺少来源';
  return Number(value.value).toLocaleString('zh-CN', {
    maximumFractionDigits: 2,
  });
}
async function loadDirectory() {
  orgFailed.value = false;
  try {
    directory.value = await getHrmDirectoryOptions();
    if (directory.value.companies.length === 1) {
      filters.companyId = directory.value.companies[0]?.id;
      const options = departmentOptions(directory.value, filters.companyId);
      if (options.length === 1) filters.deptId = options[0]?.id;
    }
  } catch {
    orgFailed.value = true;
  }
}
function resetInsight() {
  ++insightVersion;
  clearTimeout(timer);
  insight.value = undefined;
  insightId.value = undefined;
  insightLoading.value = false;
  insightError.value = '';
}
watch(
  () => [
    filters.companyId,
    filters.deptId,
    filters.period,
    ...reportPermissions.map((code) => hasAccessByCodes([code])),
  ],
  () => {
    ++reportVersion;
    loading.value = false;
    loadError.value = '';
    report.value = undefined;
    applied.value = undefined;
    resetInsight();
  },
  { flush: 'sync' },
);
onBeforeUnmount(() => {
  ++reportVersion;
  resetInsight();
});
onMounted(() => {
  if (canRead.value) void loadDirectory();
});
async function query() {
  const { companyId, deptId, period } = filters;
  if (!companyId || !deptId || !period) return;
  const token = ++reportVersion;
  loading.value = true;
  loadError.value = '';
  resetInsight();
  try {
    const selection = { companyId, deptId, period };
    const data = await getTeamDashboard(selection);
    if (token === reportVersion) {
      applied.value = selection;
      report.value = data;
      activeGroup.value = '全部指标';
      if (!data.metrics.some((m) => m.key === metricKey.value))
        metricKey.value = data.metrics[0]?.key ?? 'headcount';
    }
  } catch (error) {
    if (token === reportVersion) {
      report.value = undefined;
      applied.value = undefined;
      loadError.value =
        error instanceof Error ? error.message : '趋势读取失败。';
    }
  } finally {
    if (token === reportVersion) loading.value = false;
  }
}
async function readInsight(token: number, attempt = 0) {
  const id = insightId.value;
  if (!id || token !== insightVersion) return;
  clearTimeout(timer);
  insightLoading.value = true;
  insightError.value = '';
  try {
    const data = await getTeamInsight(id);
    if (token !== insightVersion) return;
    insight.value = data;
    if (data.status === 'PENDING' && attempt < 10)
      timer = setTimeout(() => void readInsight(token, attempt + 1), 3000);
  } catch (error) {
    if (token === insightVersion)
      insightError.value =
        error instanceof Error ? error.message : '模型结果读取失败。';
  } finally {
    if (token === insightVersion) insightLoading.value = false;
  }
}
async function analyze() {
  if (
    !applied.value ||
    !enough.value ||
    insightLoading.value ||
    !canManage.value
  )
    return;
  resetInsight();
  const token = insightVersion;
  insightLoading.value = true;
  try {
    const id = await createTeamInsight(applied.value);
    if (token !== insightVersion) return;
    insightId.value = id;
    await readInsight(token);
  } catch (error) {
    if (token === insightVersion)
      insightError.value =
        error instanceof Error ? error.message : '分析提交失败。';
  } finally {
    if (token === insightVersion) insightLoading.value = false;
  }
}
</script>
<template>
  <HrmWorkspace section="组织分析" title="人事看板与团队关怀">
    <Alert
      v-if="!canRead"
      type="warning"
      message="当前账号没有人事分析查询权限"
      show-icon
    />
    <template v-else>
      <Card :bordered="false" class="mb-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="grid w-52 gap-1">公司<Select
              v-model:value="filters.companyId"
              :options="directory?.companies"
              :field-names="{ label: 'name', value: 'id' }"
              placeholder="选择公司"
              @change="filters.deptId = undefined"
          /></label>
          <label class="grid w-52 gap-1">直属部门<Select
              v-model:value="filters.deptId"
              :options="depts"
              :disabled="!filters.companyId"
              :field-names="{ label: 'name', value: 'id' }"
              show-search
              option-filter-prop="name"
              placeholder="选择部门"
          /></label>
          <label class="grid gap-1">截至月份<DatePicker
              v-model:value="filters.period"
              picker="month"
              value-format="YYYY-MM"
              :allow-clear="false"
              :disabled-date="
                (date) =>
                  date.isAfter(dayjs().subtract(1, 'month').endOf('month'))
              "
          /></label>
          <Button
            type="primary"
            :disabled="!filters.companyId || !filters.deptId || !filters.period"
            @click="query"
          >
            查看六个月趋势
          </Button>
        </div>
      </Card>
      <Alert
        v-if="orgFailed"
        type="warning"
        message="组织目录加载失败"
        show-icon
      >
        <template #action>
          <Button size="small" @click="loadDirectory">重试</Button>
        </template>
      </Alert>
      <Alert v-if="loadError" type="error" :message="loadError" show-icon />
      <Spin v-if="loading" />
      <template v-else-if="report && applied">
        <section
          v-if="latest && summaryMetrics.length"
          class="hrm-metric-strip"
          :aria-label="`${latest.period}组织指标`"
        >
          <button
            v-for="item in summaryMetrics"
            :key="item.key"
            type="button"
            :aria-pressed="metricKey === item.key"
            :title="item.definition"
            @click="openSummaryMetric(item.key)"
          >
            <span>{{ item.label }}</span>
            <strong>{{ display(latest.values[item.key])
              }}<small
                v-if="
                  latest.values[item.key]?.status === 'OK' &&
                  latest.values[item.key]?.value != null
                "
                >{{ item.unit }}</small></strong>
            <time>{{ latest.period }}</time>
          </button>
        </section>
        <Card :bordered="false" class="mb-3">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 class="m-0 text-lg font-semibold">团队月度趋势</h2>
            <Select
              v-model:value="metricKey"
              class="w-52"
              :options="
                displayed.map((m) => ({ value: m.key, label: m.label }))
              "
            />
          </div>
          <Space wrap class="mb-3" aria-label="看板类别">
            <Button
              v-for="name in ['全部指标', ...visibleGroups.map((g) => g.name)]"
              :key="name"
              size="small"
              :type="activeGroup === name ? 'primary' : 'default'"
              @click="selectGroup(name)"
            >
              {{ name }}
            </Button>
          </Space>
          <p v-if="metric">
            {{ metric.definition }}&#12288;来源：{{ metric.source }}
          </p>
          <TeamTrend
            v-if="metric && hasPoints"
            :report="report"
            :metric="metric"
          /><Empty v-else description="该指标在所选期间没有可展示的数值" />
          <div class="overflow-x-auto">
            <table class="metrics-table">
              <thead>
                <tr>
                  <th>指标</th>
                  <th v-for="m in report.months" :key="m.period">
                    {{ m.period }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in displayed" :key="m.key">
                  <th>
                    <button
                      type="button"
                      :title="m.definition"
                      @click="metricKey = m.key"
                    >
                      {{ m.label }}（{{ m.unit }}）
                    </button>
                  </th>
                  <td v-for="month in report.months" :key="month.period">
                    {{ display(month.values[m.key]) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="mb-0 mt-3 text-sm">
            统计查询时间
            {{
              report.queriedAt
            }}。按直属部门及完整自然月统计，组内当月和月末主岗人数均需达到
            {{ report.minimumGroup }} 人。稀少事件及其他来源样本不足时隐藏数值。
          </p>
        </Card>
        <Card :bordered="false" class="mb-3">
          <div class="mb-2 flex items-center justify-between">
            <h3 class="m-0 font-semibold">组织指标解读</h3>
            <Space>
              <Button
                v-if="canManage"
                :loading="insightLoading"
                :disabled="!enough"
                @click="analyze"
              >
                分析 {{ applied.period }}
              </Button>
              <Button
                v-if="
                  insightId && (insight?.status === 'PENDING' || insightError)
                "
                :disabled="insightLoading"
                @click="readInsight(insightVersion)"
              >
                刷新结果
              </Button>
            </Space>
          </div>
          <p>
            依据授权范围内的实测指标，供 HR
            核对趋势和制定团队措施。当前尚无经过效度验证的离职预测。
          </p>
          <Alert
            v-if="insightError"
            type="warning"
            :message="insightError"
            show-icon
          />
          <template v-if="insight?.status === 'SUCCEEDED'">
            <h4>模型观察</h4>
            <ul>
              <li v-for="(text, i) in insight.observations" :key="i">
                {{ text }}
              </li>
            </ul>
            <h4>可核验的措施建议</h4>
            <ul>
              <li v-for="(text, i) in insight.actions" :key="i">{{ text }}</li>
            </ul>
            <p>
              引用指标 ·
              {{ insightEvidence }}
            </p>
          </template>
          <p v-else-if="insight">
            {{ statuses[insight.status] || '模型暂未返回可用解读。' }}
          </p>
        </Card>
        <RecruitmentMetrics
          v-if="activeGroup === '招聘' || activeGroup === '全部指标'"
          :scope="applied"
        />
        <OrgCapacity
          v-if="
            (activeGroup === '经营与组织' || activeGroup === '全部指标') &&
            hasAccessByCodes(['fdmhrm:employee:query'])
          "
          :scope="applied"
        />
        <LaborRelationsMetrics
          v-if="
            (activeGroup === '入职与劳动关系' || activeGroup === '全部指标') &&
            hasAccessByCodes(['fdmhrm:lifecycle:query'])
          "
          :scope="applied"
        />
        <RetentionBacktest v-if="retention" :scope="applied" />
        <RetentionPilot
          v-if="
            retention &&
            (activeGroup === '组织留任' || activeGroup === '全部指标')
          "
          :scope="applied"
          :manage="canManage"
        />
        <TalentDevelopmentMetrics
          v-if="
            (activeGroup === '人才储备' || activeGroup === '全部指标') &&
            (hasAccessByCodes(['fdmhrm:talent:query']) ||
              hasAccessByCodes(['fdmhrm:growth:query']))
          "
          :scope="applied"
        />
        <PerformanceDevelopmentMetrics
          v-if="
            (activeGroup === '绩效与发展' || activeGroup === '全部指标') &&
            hasAccessByCodes(['fdmperformance:dashboard:query']) &&
            (hasAccessByCodes(['fdmperformance:assessment:query']) ||
              hasAccessByCodes(['fdmperformance:hr']))
          "
          :scope="applied"
        />
        <PayrollFinanceMetrics
          v-if="
            (activeGroup === '薪资与成本' || activeGroup === '全部指标') &&
            hasAccessByCodes(['fdmhrm:analytics:salary'])
          "
          :summary="latest?.values.trialGross"
          :formal="
            ['fdmhrm:attendance:payroll', 'fdmplatform:payroll:query'].every(
              (code) => hasAccessByCodes([code]),
            )
          "
          :scope="applied"
          :manage="hasAccessByCodes(['fdmhrm:finance:verify'])"
        />
        <AttendanceMetrics
          v-if="
            (activeGroup === '考勤与负荷' || activeGroup === '全部指标') &&
            hasAccessByCodes(['fdmhrm:attendance:query'])
          "
          :scope="applied"
        />
        <WorkloadRules v-if="canManage" :scope="applied" />
        <TeamPulse v-if="retention" :scope="applied" :can-manage="canManage" />
        <Card :bordered="false">
          <TeamActions
            :scope="applied"
            :can-manage="canManage"
            :can-retention="retention"
            :enough="enough"
          />
        </Card>
      </template>
    </template>
  </HrmWorkspace>
</template>
<style scoped>
.metrics-table {
  width: 100%;
  min-width: 730px;
  font-size: 13px;
  border-collapse: collapse;
}

.metrics-table th,
.metrics-table td {
  padding: 9px 12px;
  text-align: right;
  white-space: nowrap;
  border-bottom: 1px solid var(--ant-color-border-secondary, #e3e8ed);
}

.metrics-table th:first-child {
  text-align: left;
}

.metrics-table thead {
  background: var(--ant-color-fill-quaternary, #f5f7f9);
}

.metrics-table button {
  color: var(--ant-color-link, #286d83);
  text-align: left;
}
</style>
