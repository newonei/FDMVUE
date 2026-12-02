<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  LaborMeasure,
  LaborReport,
} from '#/api/fdmhrm/labor-relations-metrics';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Card, DatePicker, Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { getLaborRelationsMetrics } from '#/api/fdmhrm/labor-relations-metrics';
const props = defineProps<{ scope: TeamPeriod }>();
const routeName = 'FdmHrmLifecycle';
const router = useRouter();
const today = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const asOf = ref('');
const report = ref<LaborReport>();
const loading = ref(false);
const loadError = ref('');
const canOpen = computed(() => router?.hasRoute?.(routeName));
const metrics = [
  [
    'pendingArrival',
    '待报到任务',
    '观察日仍开放的待报到任务，含已接受 Offer 且约定未来报到的任务。',
  ],
  [
    'completeMaterials',
    '入职材料齐套率',
    '分母为本月已实际报到并建单的入职单。分子须完成“核验报到材料”，且员工在该公司部门的缺件台账已清。缺件登记以员工为单位。',
  ],
  [
    'probationDue',
    '试用将到期',
    '试用已开始、尚未办结，截止日在观察日至之后第30天（含）的单数。',
  ],
  [
    'probationOverdue',
    '转正逾期待办',
    '试用已开始、截止日早于观察日且尚未办结的单数。',
  ],
  [
    'contractDue',
    '合同到期待办',
    '截至未来第30天到期和此前已逾期、仍未办结的合同份数。排除无固定期限与已续签结案的原合同。',
  ],
  [
    'certificateDue',
    '证照到期待办',
    '截至未来第30天到期和此前已逾期、仍未办结的证照份数。复核延期按当日已登记的最新版本。',
  ],
] as const;
const steps = [
  ['onboardingEquipment', '入职设备及账号交付'],
  ['transferWork', '调岗工作交接'],
  ['transferPay', '调岗薪档与考勤交接'],
  ['exitProjects', '离职项目与审批交接'],
  ['exitEquipment', '离职设备和账号回收安排核验'],
  ['exitFinal', '离职薪酬余额与离职证明核验'],
] as const;
let version = 0;
function clear() {
  version++;
  report.value = undefined;
  loadError.value = '';
  loading.value = false;
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  () => {
    clear();
    const end = dayjs(`${props.scope.period}-01`)
      .endOf('month')
      .format('YYYY-MM-DD');
    asOf.value = end < today() ? end : today();
  },
  { immediate: true, flush: 'sync' },
);
watch(asOf, clear, { flush: 'sync' });
onBeforeUnmount(clear);
async function query() {
  clear();
  if (!asOf.value || asOf.value > today()) {
    loadError.value = '请选择今天或过去的观察日';
    return;
  }
  const token = version;
  loading.value = true;
  try {
    const a = await getLaborRelationsMetrics(
      props.scope.companyId,
      props.scope.deptId,
      asOf.value,
    );
    if (token === version) report.value = a;
  } catch (error) {
    if (token === version)
      loadError.value =
        error instanceof Error ? error.message : '劳动关系指标读取失败';
  } finally {
    if (token === version) loading.value = false;
  }
}
function display(m?: LaborMeasure, rate = false) {
  if (m?.status === 'UNKNOWN_HISTORY') return '未知 · 状态不能还原';
  if (!m || m.status !== 'OK' || m.value === null || m.value === undefined)
    return '未知 · 无可用来源';
  return rate
    ? `${Number(m.value).toLocaleString('zh-CN', {
        maximumFractionDigits: 2,
      })}%（${m.numerator} / ${m.denominator}）`
    : `${m.value} 项`;
}
</script>
<template>
  <Card class="mb-3" :bordered="false">
    <h3>入职与劳动关系办理看板</h3>
    <Space wrap>
      <label>观察日
        <DatePicker v-model:value="asOf" value-format="YYYY-MM-DD" /></label><Button
        @click="
          asOf = today();
          query();
        "
      >
        查看今日待办
</Button><Button type="primary" :loading="loading" @click="query">
        按观察日查询
</Button><Button v-if="canOpen" @click="router.push({ name: routeName })">
        进入入转调离办理
      </Button>
    </Space>
    <Alert v-if="loadError" type="error" :message="loadError" /><template
      v-if="report"
    >
      <p class="mt-3">
        截至 {{ report.asOf }}，到期提醒统计至
        {{ report.windowEnd }}。只汇总当前授权公司和部门可查看的办理记录。
      </p>
      <dl class="grid gap-3 md:grid-cols-2">
        <div v-for="[key, label, note] in metrics" :key="key">
          <dt>{{ label }}</dt>
          <dd class="m-0 text-lg font-semibold">
            {{ display(report.metrics[key], key === 'completeMaterials') }}
          </dd>
          <dd class="m-0">{{ note }}</dd>
        </div>
      </dl>
      <h4>各项交接完成率</h4>
      <p>
        每一项按“已验收清单 /
        应验收清单”统计。入职按本月实际报到，调岗和离职按本月建单。剔除观察日前已撤销的单据。
      </p>
      <dl class="grid gap-2 md:grid-cols-2">
        <div v-for="[key, label] in steps" :key="key">
          <dt>{{ label }}</dt>
          <dd class="m-0">{{ display(report.metrics[key], true) }}</dd>
        </div>
      </dl>
      <p class="text-sm">
        历史日以当时已登记的报到、放弃、办结及档案版本为依据。办理清单可重开；既有数据未保存历次勾选，不能还原时整项显示未知。尚无来源或分母为空也显示未知。设备和账号指标反映现场清单验收。
      </p>
    </template>
  </Card>
</template>
