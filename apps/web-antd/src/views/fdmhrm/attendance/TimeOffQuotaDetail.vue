<script setup lang="ts">
import type { QuotaAccount } from '#/api/fdmhrm/timeoff-quota';

import { ref, watch } from 'vue';

import { Alert, Button, Input, Space } from 'ant-design-vue';

import { readQuotaAccount, settleQuota } from '#/api/fdmhrm/timeoff-quota';
const props = defineProps<{
  companyId: number;
  employeeId?: number;
  periodId?: number;
}>();
const emit = defineEmits<{ changed: [] }>();
const busy = ref(false);
const data = ref<QuotaAccount>();
const day = ref('');
const errorMessage = ref('');
const open = ref(false);
let revision = 0;
watch(
  () => [props.companyId, props.employeeId, props.periodId],
  () => {
    revision++;
    open.value = false;
    day.value = '';
    errorMessage.value = '';
    data.value = undefined;
    busy.value = false;
  },
);
async function load(execute = false) {
  const g = ++revision;
  busy.value = true;
  errorMessage.value = '';
  data.value = undefined;
  try {
    if (execute && props.periodId && props.employeeId) {
      await settleQuota(props.periodId, props.employeeId);
      if (g !== revision) return;
      emit('changed');
    }
    const r = await readQuotaAccount(
      props.companyId,
      props.periodId,
      props.employeeId,
      day.value || undefined,
    );
    if (g === revision) data.value = r;
  } catch (error) {
    if (g === revision)
      errorMessage.value =
        error instanceof Error ? error.message : '读取额度明细失败';
  } finally {
    if (g === revision) busy.value = false;
  }
}
const names: Record<string, string> = {
  USE: '核销',
  CARRY: '年度结转',
  CAP_LOSS: '年度上限扣减',
  EXPIRE: '到期',
};
function toggle() {
  open.value = !open.value;
  if (open.value) void load();
  else {
    revision++;
    busy.value = false;
    data.value = undefined;
    errorMessage.value = '';
  }
}
</script>
<template>
  <Button size="small" @click="toggle">
    {{ open ? '收起批次' : '批次与到期明细' }}
  </Button>
  <section v-if="open">
    <Space wrap>
      <label>预演日期
        <Input v-model:value="day" type="date" @change="load()" /></label><Button
        @click="
          day = '';
          load();
        "
      >
        查看今日
      </Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
    <template v-if="data">
      <p>
        截至 {{ data.asOf }}，可用
        {{ data.availableMinutes }}
        分钟。预演使用已登记的流水，保留之后更正的依据。
      </p>
      <p v-if="!data.managed">截至所选日期无已绑定的额度批次。</p>
      <div v-for="s in data.lots" :key="s.sourceId">
        来源流水 #{{ s.sourceId }} · 制度 #{{ s.quotaPolicyId }} ·
        {{ s.earnedOn }} 取得 {{ s.earnedMinutes }} 分钟 · 可用至
        {{ s.validThrough }} · 剩余 {{ s.remainingMinutes }} 分钟
      </div>
      <div
        v-for="e in data.events"
        :key="
          [e.sourceId, e.targetId, e.kind, e.effectiveDay, e.policyId].join('-')
        "
      >
        {{ e.effectiveDay }} · {{ names[e.kind] }} {{ e.minutes }} 分钟 · 来源
        #{{ e.sourceId }} · 制度 #{{ e.policyId
        }}<template v-if="e.targetId"> · 核销流水 #{{ e.targetId }}</template>
      </div>
      <details v-if="data.audit.length">
        <summary>已登记变动及冲正</summary>
        <div v-for="a in data.audit" :key="a.id">
          {{ a.recordedAt }} 登记 · {{ a.effectiveDay }} 生效 · 来源 #{{
            a.sourceId
          }}
          · {{ names[a.kind] }} {{ a.deltaMinutes }} 分钟<template
            v-if="a.changeEntryId"
          >
            · 触发流水 #{{ a.changeEntryId }}
          </template>
        </div>
      </details>
      <Button
        v-if="data.managed && periodId && employeeId && !day"
        size="small"
        :loading="busy"
        @click="load(true)"
      >
        登记截至今日的到期与结转
      </Button>
    </template>
  </section>
</template>
