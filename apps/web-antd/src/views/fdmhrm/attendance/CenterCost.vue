<script setup lang="ts">
import type { PayCenterCost } from '#/api/fdmhrm/attendance';

import { ref, watch } from 'vue';

import { Alert, Button, Modal, Pagination, Table } from 'ant-design-vue';

import { payCenterCosts } from '#/api/fdmhrm/attendance';

import { money } from './format';

const props = defineProps<{ month: string; periodId: number }>();
const emit = defineEmits<{ close: [] }>();
const errorMessage = ref('');
const page = ref(1);
const rows = ref<PayCenterCost[]>([]);
const total = ref(0);
let version = 0;
const labels: Record<string, string> = {
  UNASSIGNED: '待归属',
  NEEDS_BASIS: '待明确分摊依据',
  HISTORICAL: '历史结算未冻结成本中心',
};
async function load() {
  const v = ++version;
  rows.value = [];
  try {
    const r = await payCenterCosts(props.periodId, page.value);
    if (v === version) {
      rows.value = r.list;
      total.value = r.total;
      errorMessage.value = '';
    }
  } catch (error) {
    if (v === version)
      errorMessage.value =
        error instanceof Error ? error.message : '成本汇总未能读取';
  }
}
watch(() => [props.periodId, page.value], load, { immediate: true });
</script>
<template>
  <Modal
    open
    :title="`${month} · 本部门成本中心汇总`"
    :footer="null"
    @cancel="emit('close')"
  >
    <p>
      金额取已复核基础试算的本部门应发成本。同一员工可分属多个中心，人数按中心内去重。后期追补单独入账。
    </p>
    <Alert v-if="errorMessage" type="error" :message="errorMessage">
      <template #action><Button @click="load">重试</Button></template>
    </Alert>
    <Table
      size="small"
      :pagination="false"
      :data-source="rows"
      :row-key="
        (r: PayCenterCost) =>
          JSON.stringify([r.status, r.center_code, r.center_name])
      "
    >
      <Table.Column title="成本中心" key="center">
        <template #default="{ record }">
          {{
            record.status === 'ASSIGNED'
              ? `${record.center_code} · ${record.center_name}`
              : labels[record.status]
          }}
        </template>
      </Table.Column>
      <Table.Column title="人数" data-index="people" />
      <Table.Column title="应发成本（元）" key="cost">
        <template #default="{ record }">
          {{ money(record.gross_cents) }}
        </template>
      </Table.Column>
</Table><Pagination
      v-model:current="page"
      :total="total"
      :page-size="20"
      :show-size-changer="false"
    />
  </Modal>
</template>
