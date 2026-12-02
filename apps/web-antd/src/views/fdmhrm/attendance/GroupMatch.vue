<script setup lang="ts">
import type { GroupMatch } from '#/api/fdmhrm/attendance-groups';

import { onScopeDispose, ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { matchAttendanceGroup } from '#/api/fdmhrm/attendance-groups';
const props = defineProps<{
  companyId: number;
  date: string;
  deptId: number;
  postId: number;
}>();
const failed = ref(false);
const match = ref<GroupMatch>();
let ticket = 0;
async function load() {
  const seq = ++ticket;
  match.value = undefined;
  failed.value = false;
  if (!props.date) return;
  try {
    const r = await matchAttendanceGroup(
      props.companyId,
      props.deptId,
      props.postId,
      props.date,
    );
    if (seq === ticket) match.value = r;
  } catch {
    if (seq === ticket) failed.value = true;
  }
}
watch(() => [props.companyId, props.deptId, props.postId, props.date], load, {
  immediate: true,
});
onScopeDispose(() => {
  ++ticket;
});
</script>
<template>
  <p v-if="failed">
    考勤组暂时无法读取。<Button type="link" size="small" @click="load">
      重读归组
    </Button>
  </p>
  <p v-else-if="match?.source === 'GROUP' && match.rule">
    当日考勤组为 {{ match.rule.groupName }}（{{
      match.rule.groupCode
    }}），采用第 {{ match.rule.version }} 版，班次
    {{ match.rule.shiftStart }}–{{ match.rule.shiftEnd }}。
  </p>
  <p v-else-if="match">
    当日采用部门考勤月模板。<span v-if="match.rule">恢复依据 {{ match.rule.basis }} · 第 {{ match.rule.version }} 版。</span>
  </p>
</template>
