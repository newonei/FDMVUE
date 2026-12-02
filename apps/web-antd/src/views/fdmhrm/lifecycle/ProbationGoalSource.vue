<script setup lang="ts">
import type { ProbationGoalSource } from '#/api/fdmhrm/lifecycle';

import { onScopeDispose, ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { getProbationGoalSource } from '#/api/fdmhrm/lifecycle';
const props = defineProps<{ caseId: number }>();
const error = ref(false);
const source = ref<ProbationGoalSource>();
let seq = 0;
async function load() {
  const id = props.caseId;
  const ticket = ++seq;
  source.value = undefined;
  error.value = false;
  try {
    const data = await getProbationGoalSource(id);
    if (ticket !== seq) return;
    if (data.caseId !== id) {
      error.value = true;
      return;
    }
    source.value = data;
  } catch {
    if (ticket === seq) error.value = true;
  }
}
watch(() => props.caseId, load, { immediate: true });
onScopeDispose(() => {
  seq++;
});
</script>
<template>
  <div class="mb-3">
    <p v-if="error">
      试用目标来源暂时无法读取。<Button type="link" size="small" @click="load">
        重读来源
      </Button>
    </p>
    <template v-else-if="source">
      <p v-if="source.mode === 'LEGACY'">历史报到单未登记目标来源。</p>
      <p v-else-if="source.mode === 'MANUAL'">
        目标由报到经办人 #{{ source.confirmedBy }} 填写。
      </p>
      <template v-else>
        <p>
          {{ source.mode === 'OVERRIDE' ? '经办人按模板修改' : '采用模板目标' }}
          · {{ source.templateName }} · 版本 {{ source.templateRevision }} ·
          依据 {{ source.sourceRef }} · 经办人 #{{ source.confirmedBy }}
        </p>
        <details v-if="source.mode === 'OVERRIDE'">
          <summary>查看报到时的模板原文</summary>
          <p class="whitespace-pre-wrap">{{ source.defaultProbationGoal }}</p>
        </details>
      </template>
    </template>
  </div>
</template>
