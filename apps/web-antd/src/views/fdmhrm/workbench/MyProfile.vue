<script setup lang="ts">
import type { StaffProfile } from '#/api/fdmhrm/workbench';

import { onMounted, ref } from 'vue';

import { Alert, Button, Card, Spin, Table } from 'ant-design-vue';

import { getStaffProfile } from '#/api/fdmhrm/workbench';

import MyPostStandards from './MyPostStandards.vue';
defineProps<{ canReadGrowth?: boolean }>();
const data = ref<StaffProfile>();
const busy = ref(false);
const failed = ref(false);
const gradeMessages = {
  UNBOUND: '当前账号尚未绑定员工档案。请联系人事核对工号。',
  NEEDS_VERIFICATION: '任职资料需要核对。请联系人事确认当前主岗。',
  NO_CURRENT_PRIMARY: '员工档案尚无当前有效的主岗。',
  NOT_GRADED: '当前主岗尚无已生效的个人定级记录。',
};
async function loadProfile() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    data.value = await getStaffProfile();
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
onMounted(loadProfile);
</script>
<template>
  <Spin :spinning="busy">
    <Alert v-if="failed" type="error" message="岗位画像加载失败" show-icon>
      <template #action>
        <Button size="small" @click="loadProfile">重试</Button>
      </template>
    </Alert>
    <div v-else-if="data" class="grid gap-4">
      <Card v-if="data.currentGrade" size="small" title="我的正式职级">
        <p v-if="data.currentGrade.postName">
          当前主岗&#12288;{{ data.currentGrade.postName }}
        </p>
        <template
          v-if="
            data.currentGrade.status === 'GRADED' && data.currentGrade.decision
          "
        >
          <p>
            个人职级&#12288;<strong>{{
              data.currentGrade.decision.label
            }}</strong>（{{ data.currentGrade.decision.code }}）
          </p>
          <p>
            生效日期&#12288;{{ data.currentGrade.decision.effectiveDate }} ·
            定级记录 #{{ data.currentGrade.decision.eventId }}
          </p>
        </template>
        <p v-else-if="data.currentGrade.status !== 'GRADED'">
          {{ gradeMessages[data.currentGrade.status] }}
        </p>
        <p class="mb-0 text-xs text-gray-500">
          截至 {{ data.currentGrade.asOf }}
        </p>
      </Card>
      <MyPostStandards v-if="canReadGrowth" />
      <Card size="small" title="已锁账的工时记录">
        <Table
          size="small"
          row-key="periodId"
          :pagination="{ pageSize: 6 }"
          :data-source="data?.workingTime"
          :locale="{ emptyText: '暂无已锁月记录' }"
        >
          <Table.Column title="月份" data-index="period" /><Table.Column
            title="公司"
            data-index="companyName"
          /><Table.Column title="部门" data-index="deptName" /><Table.Column
            title="实勤（分钟）"
            data-index="workedMinutes"
          /><Table.Column
            title="请假（分钟）"
            data-index="leaveMinutes"
          /><Table.Column
            title="加班（分钟）"
            data-index="overtimeMinutes"
          /><Table.Column title="锁月版本" data-index="version" />
        </Table>
      </Card>
      <Card size="small" title="本人已确认的绩效">
        <Table
          size="small"
          row-key="resultId"
          :pagination="{ pageSize: 6 }"
          :data-source="data?.performance"
          :locale="{ emptyText: '暂无可查看的已确认结果' }"
        >
          <Table.Column title="考核期" data-index="periodKey" /><Table.Column
            title="绩效等级"
            data-index="grade"
          /><Table.Column title="公示时间" data-index="publicTime" />
        </Table>
      </Card>
      <Card v-if="canReadGrowth" size="small" title="本人既有计划与复评历史">
        <Table
          size="small"
          row-key="stepId"
          :pagination="{ pageSize: 6 }"
          :data-source="data?.learning"
          :locale="{ emptyText: '暂无可查看的成长记录' }"
        >
          <Table.Column title="技能" data-index="skill" /><Table.Column
            title="课程"
            data-index="title"
          /><Table.Column
            title="目标等级"
            data-index="targetLevel"
          /><Table.Column
            title="计划截止日"
            data-index="dueDate"
          /><Table.Column title="计划复评通过时间" data-index="reviewedAt" />
        </Table>
      </Card>
    </div>
  </Spin>
</template>
