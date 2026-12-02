<script setup lang="ts">
import type { ArchiveAudit } from '#/api/fdmhrm/archive-index';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, Pagination } from 'ant-design-vue';

import {
  archiveActions,
  archiveFields,
  archivePurposes,
  getArchiveAudit,
} from '#/api/fdmhrm/archive-index';
const props = defineProps<{ admin: boolean; grantId: number }>();
const loadError = ref('');
const page = ref(1);
const rows = ref<ArchiveAudit[]>([]);
const total = ref(0);
let version = 0;
async function load(p = 1) {
  const v = ++version;
  page.value = p;
  rows.value = [];
  total.value = 0;
  loadError.value = '';
  try {
    const result = await getArchiveAudit(props.grantId, props.admin, p);
    if (v === version) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error) {
    if (v === version)
      loadError.value =
        error instanceof Error ? error.message : '查阅记录读取失败';
  }
}
watch(
  () => [props.grantId, props.admin],
  () => load(),
  { immediate: true },
);
onBeforeUnmount(() => {
  ++version;
});
function fieldNames(encoded: string) {
  try {
    const fields: unknown = JSON.parse(encoded);
    return Array.isArray(fields)
      ? fields
          .map((x: keyof typeof archiveFields) => archiveFields[x])
          .filter(Boolean)
          .join('、')
      : '';
  } catch {
    return '';
  }
}
</script>
<template>
  <h4>档案操作记录</h4>
  <Alert v-if="loadError" type="error" :message="loadError" /><Button
    v-if="loadError"
    @click="load(page)"
  >
    重试
  </Button>
  <p v-if="!rows.length && !loadError">当前没有记录</p>
  <ul>
    <li v-for="(a, i) in rows" :key="i" class="mb-2">
      {{ a.createTime }} · {{ archiveActions[a.action] || a.action }} ·
      {{ archivePurposes[a.purpose] }} · 依据 {{ a.reasonRef }} · 授权 v{{
        a.policyRevision
      }}
      · 经办账号 #{{ a.actorId
      }}<span v-if="a.recordId"> · 索引 #{{ a.recordId }}</span><span v-if="fieldNames(a.fieldCodes)">
        · 字段 {{ fieldNames(a.fieldCodes) }}</span>
    </li>
  </ul>
  <Pagination
    v-if="total > 20"
    :current="page"
    :total="total"
    :page-size="20"
    :show-size-changer="false"
    @change="load"
  />
</template>
