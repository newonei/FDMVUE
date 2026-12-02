<script setup lang="ts">
import type { TeamPeriod } from '#/api/fdmhrm/analytics';
import type {
  Basis,
  VarianceDetail,
  VariancePage,
} from '#/api/fdmhrm/pay-variance';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Space } from 'ant-design-vue';

import { varianceDetail, varianceRows } from '#/api/fdmhrm/pay-variance';

import { money } from '../attendance/format';
const props = defineProps<{ basis: Basis; scope: TeamPeriod }>();
const busy = ref(false);
const detail = ref<VarianceDetail>();
const error = ref('');
const page = ref(1);
const rows = ref<VariancePage>();
let version = 0;
function clear() {
  version++;
  rows.value = undefined;
  detail.value = undefined;
  page.value = 1;
  busy.value = false;
  error.value = '';
}
async function load(no: number) {
  clear();
  const v = version;
  busy.value = true;
  page.value = no;
  try {
    const r = await varianceRows({
      ...props.scope,
      basis: props.basis,
      page: no,
    });
    if (v === version) rows.value = r;
  } catch {
    if (v === version) error.value = '未能核对该部门的相关工资记录。';
  } finally {
    if (v === version) busy.value = false;
  }
}
async function show(trialId: number, id?: null | string) {
  const v = ++version;
  busy.value = true;
  detail.value = undefined;
  error.value = '';
  try {
    const r = await varianceDetail({
      ...props.scope,
      basis: props.basis,
      trialId,
      ...(id ? { formalRowId: id } : {}),
    });
    if (v === version) detail.value = r;
  } catch {
    if (v === version)
      error.value = '来源记录不在当前授权范围或工资版本已变化。';
  } finally {
    if (v === version) busy.value = false;
  }
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.period,
    props.basis,
  ],
  () => load(1),
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(clear);
</script>
<template>
  <section class="my-3" aria-label="核薪金额来源">
    <h4>
      {{
        basis === 'FORMAL'
          ? '构成本部门合计的已核实正式工资行'
          : '应发有差额的已确认基础试算'
      }}
    </h4>
    <p v-if="basis === 'FORMAL'">
      预算与银行回执按部门登记；此处核对构成本部门金额的工资行，个人到账需查财务原件。
    </p>
    <Alert v-if="error" :message="error" type="warning" /><Button
      v-if="error"
      @click="load(page)"
    >
      重新载入来源
    </Button>
    <p v-if="rows && !rows.rows.length">该范围没有可核对的记录。</p>
    <ul v-if="rows">
      <li
        v-for="row in rows.rows"
        :key="row.rowId ?? row.trials[0]"
        class="my-2"
      >
        <span v-if="row.rowId">正式工资行 {{ row.rowId }} · 版本 {{ row.version }} · </span>应发 {{ money(row.grossCents) }} 元 · 实发
        {{ money(row.netCents) }} 元<span v-if="row.differenceCents != null">
          · 应发差额 {{ money(row.differenceCents) }} 元</span>
        <Button
          v-for="id in row.trials"
          :key="id"
          size="small"
          :disabled="busy"
          @click="show(id, row.rowId)"
        >
          核对试算 #{{ id }}
        </Button>
      </li>
    </ul>
    <Space v-if="rows && rows.total > 20">
      <Button :disabled="busy || page <= 1" @click="load(page - 1)">
        上一页
</Button><span>第 {{ page }} 页</span><Button
        :disabled="busy || page * 20 >= rows.total"
        @click="load(page + 1)"
      >
        下一页
      </Button>
    </Space>
    <section v-if="detail" class="mt-2">
      <h4>
        试算 #{{ detail.trialId }} · 归属 {{ detail.wagePeriod }} · 入账
        {{ detail.bookingPeriod }}
      </h4>
      <p>
        来源应发 {{ money(detail.sourceGrossCents) }} 元，试算应发
        {{ money(detail.trialGrossCents) }} 元；来源实发
        {{ money(detail.sourceNetCents) }} 元，试算实发
        {{ money(detail.trialNetCents) }} 元。
      </p>
      <p v-if="detail.sourceRow">
        输入工资行 {{ detail.sourceRow.rowId }} · 原工资版本
        {{ detail.sourceRow.version }} · 工资期 {{ detail.sourceRow.period }}
      </p>
      <p v-else>输入工资行的版本、身份或归属待核。</p>
      <h5>核薪采用的锁月考勤</h5>
      <p v-if="detail.attendanceStatus === 'RESTRICTED'">
        查看考勤数据需要考勤查询权限。
      </p>
      <p v-else-if="!detail.attendance.length">缺少可核对的锁月快照。</p>
      <p v-for="s in detail.attendance" :key="s.snapshotId">
        部门 #{{ s.deptId }} · 月账 #{{ s.periodId }} · 快照 #{{
          s.snapshotId
        }}
        v{{ s.version }} · {{ s.days }} 天。计划
        {{ s.scheduledMinutes }} 分钟，实到 {{ s.workedMinutes }} 分钟，请假
        {{ s.leaveMinutes }} 分钟，未计薪 {{ s.unpaidMinutes }} 分钟，加班
        {{ s.overtimeMinutes }} 分钟。
      </p>
      <h5>核薪采用的已公示绩效</h5>
      <p v-if="detail.grade">
        结果 #{{ detail.grade.resultId }} · 实例 #{{
          detail.grade.instanceId
        }}
        · 批次 #{{ detail.grade.batchId }} · 等级 {{ detail.grade.grade }} ·
        公示 {{ detail.grade.publishedAt }} · 取用版本
        {{ detail.grade.revisedAt }}。{{
          detail.grade.currentStatus === 'CHANGED'
            ? '原绩效现行版本已有变化。'
            : '与原绩效当前版本相符。'
        }}
      </p>
      <p v-else>当前权限或冻结依据不足，无法核对此绩效版本。</p>
    </section>
  </section>
</template>
