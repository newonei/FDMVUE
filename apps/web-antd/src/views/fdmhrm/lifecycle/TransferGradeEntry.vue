<script setup lang="ts">
import type { EmploymentAssignment } from '#/api/fdmhrm/employee';
import type { EmployeeCase } from '#/api/fdmhrm/lifecycle';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button, Drawer } from 'ant-design-vue';

import { getEmployeeDetail } from '#/api/fdmhrm/employee';

import AssignmentGrade from '../employee/AssignmentGrade.vue';
const props = defineProps<{ record: EmployeeCase }>();
const { hasAccessByCodes } = useAccess();
const canManage = computed(() => hasAccessByCodes(['fdmhrm:employee:manage']));
const canQuery = computed(() => hasAccessByCodes(['fdmhrm:employee:query']));
const loadError = ref('');
const loading = ref(false);
const open = ref(false);
const rows = ref<EmploymentAssignment[]>([]);
const selected = ref<EmploymentAssignment>();
let generation = 0;
function close() {
  generation++;
  open.value = false;
  loading.value = false;
  rows.value = [];
  selected.value = undefined;
  loadError.value = '';
}
watch(
  () => [
    props.record.id,
    props.record.employeeId,
    props.record.effectiveDate,
    canQuery.value,
  ],
  close,
  { flush: 'sync' },
);
onBeforeUnmount(close);
async function read() {
  close();
  if (!canQuery.value) return;
  open.value = true;
  loading.value = true;
  const c = props.record;
  const n = generation;
  try {
    const result = await getEmployeeDetail(c.employeeId, c.effectiveDate);
    if (n !== generation || result.id !== c.employeeId) return;
    rows.value = result.history.filter(
      (a) =>
        a.kind === 'PRIMARY' &&
        a.employeeId === c.employeeId &&
        ((a.companyId === c.companyId &&
          a.deptId === c.deptId &&
          a.postId === c.postId) ||
          (a.companyId === c.targetCompanyId &&
            a.deptId === c.targetDeptId &&
            a.postId === c.targetPostId)),
    );
  } catch (error) {
    if (n === generation)
      loadError.value =
        error instanceof Error ? error.message : '任职段读取失败';
  } finally {
    if (n === generation) loading.value = false;
  }
}
</script>
<template>
  <Button v-if="canQuery" size="small" @click="read">
    核对调岗相关主岗职级
  </Button>
  <Drawer
    v-if="open && canQuery"
    open
    title="选择本人的主岗任职段"
    :width="580"
    @close="close"
  >
    <Alert v-if="loadError" type="error" :message="loadError" /><Button
      v-if="loadError"
      @click="read"
    >
      重试
    </Button>
    <p v-if="!loading && !loadError && !rows.length">
      未查到与调前或调后组织岗位一致的可见主岗任职段。
    </p>
    <section v-for="r in rows" :key="r.id">
      <p>
        {{ r.companyName }} / {{ r.deptName }} / {{ r.postName }} ·
        {{ r.startDate }} 至 {{ r.endDate || '未定' }} · 任职 #{{ r.id }}
      </p>
      <Button @click="selected = r">职级与晋降</Button>
    </section>
    <AssignmentGrade
      v-if="selected"
      :assignment-id="selected.id"
      :as-of="record.effectiveDate"
      :post-name="selected.postName"
      :can-manage="canManage"
      @close="selected = undefined"
    />
  </Drawer>
</template>
