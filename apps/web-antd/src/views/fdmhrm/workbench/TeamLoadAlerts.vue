<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { TeamAlert } from '#/api/fdmhrm/team-alert';

import { onMounted, ref } from 'vue';

import { Button, Card, Empty, message, Select, Space } from 'ant-design-vue';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import { getTeamAlertInbox, resolveTeamAlert } from '#/api/fdmhrm/team-alert';
const directory = ref<HrmDirectory>();
const loading = ref(false);
const reasons = ref<Record<number, string>>({});
const rows = ref<TeamAlert[]>([]);
const saving = ref(false);
const reasonNames: Record<string, string> = {
  SHIFT_REVIEWED: '已复核排班',
  STAFFING_REVIEWED: '已复核人力安排',
  DATA_RECHECKED: '已核查数据',
  NO_ACTION_AFTER_REVIEW: '经核查无须调整',
  PAST_DUE: '超出企业设定期限',
};
const states: Record<string, string> = {
  OPEN: '待处理',
  ESCALATED: '已升级',
  CLOSED: '已关闭',
  CREATED: '已创建',
  ACKNOWLEDGED: '已记录办理',
};
const options = Object.entries(reasonNames)
  .filter(([v]) => v !== 'PAST_DUE')
  .map(([value, label]) => ({ value, label }));
function evidenceSummary(rows: NonNullable<TeamAlert['evidence']>) {
  return rows
    .map(
      ({ coverage, hours, month }) =>
        `${month} 人均 ${hours} 小时、覆盖 ${coverage}%`,
    )
    .join('；');
}
async function load() {
  loading.value = true;
  try {
    rows.value = await getTeamAlertInbox();
    if (rows.value.length > 0 && !directory.value)
      directory.value = await getHrmDirectoryOptions();
  } finally {
    loading.value = false;
  }
}
onMounted(load);
async function resolve(id: number, close: boolean) {
  if (saving.value || !reasons.value[id]) return;
  saving.value = true;
  try {
    await resolveTeamAlert(id, reasons.value[id]!, close);
    message.success(close ? '提醒已关闭' : '办理已记录');
    await load();
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Card class="mb-4" title="我的团队负荷提醒" :loading="loading">
    <template #extra>
      <Button size="small" @click="load">刷新</Button>
    </template>
    <Empty v-if="!rows.length" description="暂无已分派的团队提醒" />
    <article v-for="r in rows" :key="r.id" class="mb-3 border-b pb-3">
      <p class="font-medium">
        {{
          directory?.companies.find((c) => c.id === r.companyId)?.name ??
          `公司 ${r.companyId}`
        }}
        ·
        {{
          directory?.departments.find((d) => d.id === r.deptId)?.name ??
          `部门 ${r.deptId}`
        }}
        · {{ r.startMonth }} 至 {{ r.period }} · {{ states[r.status] }}
      </p>
      <p>办理期限 {{ r.dueOn }}，配置阈值为每人每月 {{ r.threshold }} 小时。</p>
      <p v-if="r.sourceVerified">
        触发时锁账数据：{{ evidenceSummary(r.evidence) }}
      </p>
      <p v-else>当前锁账依据或覆盖已变化，需重新核对。</p>
      <p v-for="e in r.events" :key="e.type">
        {{ e.recordedAt.replace('T', ' ') }} · {{ states[e.type] }}
        {{ e.reason ? reasonNames[e.reason] : '' }}
      </p>
      <Space v-if="r.canClose" class="mt-2" wrap>
        <Select
          v-model:value="reasons[r.id]"
          :options="options"
          placeholder="选择实际核对结论"
          style="min-width: 180px"
        />
        <Button
          v-if="!r.events.some((e) => e.type === 'ACKNOWLEDGED')"
          :disabled="!reasons[r.id] || saving"
          @click="resolve(r.id, false)"
        >
          记录办理
</Button><Button
          :disabled="!reasons[r.id] || saving"
          @click="resolve(r.id, true)"
        >
          关闭提醒
        </Button>
      </Space>
    </article>
  </Card>
</template>
