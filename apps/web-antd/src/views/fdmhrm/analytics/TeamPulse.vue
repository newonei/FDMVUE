<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type { PulseReport } from '#/api/fdmhrm/team-pulse';

import { ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  message,
  Popconfirm,
  Table,
} from 'ant-design-vue';

import { openTeamPoll, teamPulseReport } from '#/api/fdmhrm/team-pulse';
const props = defineProps<{ canManage: boolean; scope: TeamPeriod }>();
const busy = ref(false);
const data = ref<PulseReport>();
const error = ref('');
const shown = ref(false);
let seq = 0;
async function load() {
  const n = ++seq;
  error.value = '';
  data.value = undefined;
  if (!shown.value) return;
  try {
    const res = await teamPulseReport(props.scope);
    if (n === seq) data.value = res;
  } catch {
    if (n === seq) error.value = '团队体验汇总载入失败';
  }
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.period,
    shown.value,
  ],
  load,
);
async function open() {
  if (busy.value || !props.canManage) return;
  busy.value = true;
  const org = { ...props.scope };
  try {
    await openTeamPoll(org.companyId, org.deptId);
    message.success('本月部门问卷已开启');
    await load();
  } finally {
    busy.value = false;
  }
}
const columns = [
  { title: '月份', dataIndex: 'period' },
  { title: '参与覆盖率', key: 'coverage' },
  { title: '工作量可持续', key: 'workload' },
  { title: '交接清晰', key: 'handover' },
  { title: '了解成长机会', key: 'growth' },
];
</script>
<template>
  <Card title="团队体验">
    <Button @click="shown = !shown">
      {{ shown ? '收起问卷汇总' : '查看问卷汇总' }}
    </Button>
    <Alert v-if="shown && error" type="warning" :message="error">
      <template #action><Button @click="load">重试</Button></template>
    </Alert>
    <template v-if="shown && data">
      <div class="my-2" v-if="canManage">
        <span v-if="data.currentOpen">{{ data.currentMonth }} 问卷已开放至月底</span>
        <Popconfirm
          v-else
          :title="`向该部门月初主岗员工开放 ${data.currentMonth} 问卷？`"
          @confirm="open"
        >
          <Button :loading="busy">开启本月问卷</Button>
        </Popconfirm>
      </div>
      <p>
        肯定比例为回答“同意”或“很同意”的人数占比。汇总只展示已结束月份。参与者少于
        10 人、任一侧不足 5 人时，对应比例隐藏。
      </p>
      <Table
        size="small"
        row-key="period"
        :columns="columns"
        :data-source="data.months"
        :pagination="false"
        :scroll="{ x: 640 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key && column.key !== 'period'">
            {{
              record.status === 'NO_SOURCE'
                ? '未开展'
                : record[column.key] == null
                  ? '样本受保护'
                  : `${record[column.key]}%`
            }}
          </template>
        </template>
      </Table>
    </template>
  </Card>
</template>
