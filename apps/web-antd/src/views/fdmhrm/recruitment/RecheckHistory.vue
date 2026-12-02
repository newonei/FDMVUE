<script setup lang="ts">
import type { Finding, RecheckHistory } from '#/api/fdmhrm/recruitment-recheck';

import { onBeforeUnmount, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import { Button, Input, Select, Textarea } from 'ant-design-vue';

import {
  getRecheckHistory,
  verifyRecheck,
} from '#/api/fdmhrm/recruitment-recheck';
const props = defineProps<{ id: number }>();
const emit = defineEmits<{ verified: [] }>();
const busy = ref(false);
const data = ref<RecheckHistory>();
const errorMessage = ref('');
const finding = ref<Finding>();
const note = ref('');
const sourceRef = ref('');
const findings: Record<Finding, string> = {
  CONFIRMED: '原记录属实',
  SUPPLEMENTED: '已补充说明',
  UNVERIFIABLE: '目前无法核实',
};
const options = Object.entries(findings).map(([value, label]) => ({
  value,
  label,
}));
let key = '';
let last = '';
let version = 0;
async function load() {
  const v = ++version;
  errorMessage.value = '';
  data.value = undefined;
  busy.value = false;
  finding.value = undefined;
  sourceRef.value = '';
  note.value = '';
  last = '';
  try {
    const result = await getRecheckHistory(props.id);
    if (v === version) data.value = result;
  } catch (error) {
    if (v === version)
      errorMessage.value =
        error instanceof Error ? error.message : '补核历史读取失败';
  }
}
watch(() => props.id, load, { immediate: true, flush: 'sync' });
onBeforeUnmount(() => {
  version++;
});
async function submit() {
  if (
    busy.value ||
    !data.value?.canVerify ||
    !finding.value ||
    !sourceRef.value.trim() ||
    !note.value.trim()
  )
    return;
  const body = {
    id: props.id,
    expectedRevision: data.value.task.revision,
    finding: finding.value,
    sourceRef: sourceRef.value.trim(),
    note: note.value.trim(),
  };
  const signature = JSON.stringify(body);
  if (last !== signature) {
    last = signature;
    key = buildUUID();
  }
  const v = version;
  busy.value = true;
  errorMessage.value = '';
  try {
    await verifyRecheck({ ...body, requestKey: key });
    if (v === version) {
      await load();
      emit('verified');
    }
  } catch (error) {
    if (v === version)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '核验登记失败，可重试或刷新任务';
  } finally {
    if (v === version) busy.value = false;
  }
}
</script>
<template>
  <section class="my-3 rounded border p-3" aria-label="场次补核记录">
    <h4>场次补核记录</h4>
    <p v-if="errorMessage" role="alert">
      {{ errorMessage }} <Button @click="load">重新读取</Button>
    </p>
    <template v-if="data">
      <p>
        面试场次 #{{ data.source.interviewId }} · 来源 #{{
          data.source.sourceId
        }}
        · {{ data.source.recordedAt }}
      </p>
      <p>原始原因 {{ data.source.originalReason || '原记录未填写' }}</p>
      <ol class="my-2 list-decimal pl-5">
        <li v-for="e in data.events" :key="e.revision">
          第 {{ e.revision }} 版 · {{ e.createTime }} ·
          <span v-if="e.action === 'RETURN'">主管 #{{ e.actorId }} 退回给经办人 #{{ e.ownerId }}</span>
          <span v-else>经办人 #{{ e.actorId }} 登记{{
              e.result ? findings[e.result] : '核验'
            }}</span>
          · {{ e.note }}
          <span v-if="e.sourceRef">（依据 {{ e.sourceRef }}）</span>
        </li>
      </ol>
      <form
        v-if="data.canVerify"
        class="grid max-w-xl gap-2"
        @submit.prevent="submit"
      >
        <label>核验结论<Select
            v-model:value="finding"
            aria-label="核验结论"
            :options="options"
            class="w-full"
        /></label>
        <label>内部凭据索引<Input
            v-model:value="sourceRef"
            aria-label="内部凭据索引"
            :maxlength="100"
        /></label>
        <label>核验说明<Textarea
            v-model:value="note"
            aria-label="核验说明"
            :maxlength="500"
        /></label>
        <Button
          html-type="submit"
          :disabled="!finding || !sourceRef.trim() || !note.trim()"
          :loading="busy"
        >
          登记核验
        </Button>
      </form>
    </template>
  </section>
</template>
