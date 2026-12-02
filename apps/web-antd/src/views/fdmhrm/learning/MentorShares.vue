<script setup lang="ts">
import type { Shared } from '#/api/fdmhrm/preference';

import { ref } from 'vue';

import { Button, Card } from 'ant-design-vue';

import { getMentorShares, labels } from '#/api/fdmhrm/preference';
const busy = ref(false);
const error = ref('');
const rows = ref<Shared[]>();
async function read() {
  busy.value = true;
  rows.value = undefined;
  error.value = '';
  try {
    rows.value = await getMentorShares();
  } catch {
    error.value = '辅导参考暂时无法读取。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Card title="学员主动分享的辅导参考" size="small" class="mb-3">
    <Button :loading="busy" @click="read">核对当前分享</Button>
    <p v-if="error">{{ error }}</p>
    <p v-if="rows && !rows.length">当前带教班级没有有效分享。</p>
    <div v-for="(r, i) in rows" :key="i" class="mt-2">
      <strong>{{ r.employeeName }} · {{ r.classTitle }}</strong>
      <p>
        {{ r.methods.map((m) => labels[m]).join('、') }} · {{ r.confirmedAt }}
      </p>
      <p>{{ r.explanation }}</p>
    </div>
  </Card>
</template>
