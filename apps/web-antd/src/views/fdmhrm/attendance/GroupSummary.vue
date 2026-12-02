<script setup lang="ts">
import type { GroupTotal } from '#/api/fdmhrm/attendance-groups';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { Alert, Button, Drawer, InputNumber, Table } from 'ant-design-vue';

import { lockedAttendanceGroups } from '#/api/fdmhrm/attendance-groups';
const props = defineProps<{ latest: number; periodId: number }>();
const emit = defineEmits<{ close: [] }>();
const busy = ref(false);
const errorMessage = ref('');
const rows = ref<GroupTotal[]>([]);
const version = ref<number>(props.latest);
const names = {
  PERIOD_DEFAULT: '部门月模板',
  HISTORICAL_UNKNOWN: '历史版本缺少分组凭据',
  GROUP: '岗位考勤组',
};
const showVersions = ref(false);
const totals = computed(() => {
  const groups = new Map<string, GroupTotal>();
  for (const row of rows.value) {
    const key = JSON.stringify([row.source, row.groupCode]);
    const sum = groups.get(key);
    if (!sum) {
      groups.set(key, { ...row, ruleId: null, ruleVersion: null });
      continue;
    }
    sum.days += row.days;
    sum.scheduledMinutes += row.scheduledMinutes;
    sum.workedMinutes += row.workedMinutes;
    sum.leaveMinutes += row.leaveMinutes;
    sum.overtimeMinutes += row.overtimeMinutes;
    sum.unpaidMinutes += row.unpaidMinutes;
    if (row.groupName !== sum.groupName) sum.groupName = null;
  }
  return [...groups.values()];
});
let ticket = 0;
async function load() {
  const seq = ++ticket;
  rows.value = [];
  errorMessage.value = '';
  busy.value = false;
  if (
    !Number.isInteger(version.value) ||
    version.value < 1 ||
    version.value > props.latest
  )
    return;
  busy.value = true;
  try {
    const r = await lockedAttendanceGroups(props.periodId, version.value);
    if (seq === ticket) rows.value = r;
  } catch (error) {
    if (seq === ticket)
      errorMessage.value =
        error instanceof Error ? error.message : '无法读取该版锁月分组。';
  } finally {
    if (seq === ticket) busy.value = false;
  }
}
watch(
  () => [props.periodId, props.latest],
  () => {
    version.value = props.latest;
  },
  { flush: 'sync' },
);
watch(() => [props.periodId, version.value], load, { immediate: true });
onScopeDispose(() => {
  ++ticket;
});
const columns = [
  { key: 'group', title: '归组来源' },
  { key: 'days', dataIndex: 'days', title: '人天' },
  {
    key: 'scheduledMinutes',
    dataIndex: 'scheduledMinutes',
    title: '应出勤分钟',
  },
  { key: 'workedMinutes', dataIndex: 'workedMinutes', title: '实勤分钟' },
  { key: 'leaveMinutes', dataIndex: 'leaveMinutes', title: '请假分钟' },
  { key: 'overtimeMinutes', dataIndex: 'overtimeMinutes', title: '加班分钟' },
  { key: 'unpaidMinutes', dataIndex: 'unpaidMinutes', title: '扣薪分钟' },
];
</script>
<template>
  <Drawer open title="锁月考勤组汇总" :width="800" @close="emit('close')">
    <label>锁月版本
      <InputNumber
        v-model:value="version"
        :min="1"
        :max="latest"
        :precision="0"
    /></label>
    <Button type="link" @click="load">刷新</Button>
    <Button
      v-if="rows.length"
      size="small"
      @click="showVersions = !showVersions"
    >
      {{ showVersions ? '按考勤组合计' : '查看规则版本明细' }}
    </Button>
    <Alert v-if="errorMessage" type="warning" :message="errorMessage" />
    <Table
      size="small"
      :row-key="(r: GroupTotal) => [r.source, r.ruleId, r.groupCode].join('-')"
      :data-source="showVersions ? rows : totals"
      :columns="columns"
      :loading="busy"
      :pagination="false"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'group'">
          {{ record.groupName || names[record.source as GroupTotal['source']] }}
          <span v-if="record.groupCode">({{ record.groupCode }})</span><span v-if="record.ruleVersion">
            · 规则 #{{ record.ruleId }} 第 {{ record.ruleVersion }} 版</span>
        </template>
      </template>
    </Table>
  </Drawer>
</template>
