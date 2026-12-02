<script setup lang="ts">
import type { InviteSessionText } from '#/api/fdmhrm/invitation-templates';

import { onScopeDispose, ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { readInviteSnapshot } from '#/api/fdmhrm/invitation-templates';
const props = defineProps<{ interviewId: number }>();
const result = ref<InviteSessionText | null>();
const failed = ref(false);
let version = 0;
async function load() {
  const request = ++version;
  result.value = undefined;
  failed.value = false;
  try {
    const data = await readInviteSnapshot(props.interviewId);
    if (request === version) result.value = data;
  } catch {
    if (request === version) failed.value = true;
  }
}
watch(() => props.interviewId, load, { immediate: true });
onScopeDispose(() => {
  ++version;
});
</script>
<template>
  <section class="mb-4">
    <h3>本场候选人邀约文案</h3>
    <p v-if="failed">
      读取失败。<Button type="link" @click="load">重读文案</Button>
    </p>
    <p v-else-if="result === null">本场仅登记了标准场次信息。</p>
    <template v-else-if="result">
      <p>{{ result.templateName }} · 第 {{ result.templateVersion }} 版</p>
      <p class="whitespace-pre-wrap">{{ result.templateText }}</p>
    </template>
  </section>
</template>
