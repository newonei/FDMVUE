<script setup lang="ts">
import { onMounted, onScopeDispose, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Button } from 'ant-design-vue';

import { getCourseInbox } from '#/api/fdmhrm/learning-recommendation';
const count = ref(0);
const router = useRouter();
let serial = 0;
async function load() {
  const token = ++serial;
  try {
    const r = await getCourseInbox('NEW', 1, 1);
    if (token === serial) count.value = r.enabled ? r.pendingCount : 0;
  } catch {
    if (token === serial) count.value = 0;
  }
}
function focus() {
  if (document.visibilityState === 'visible') void load();
}
onMounted(() => {
  void load();
  document.addEventListener('visibilitychange', focus);
});
onScopeDispose(() => {
  serial++;
  document.removeEventListener('visibilitychange', focus);
});
</script>
<template>
  <Button
    v-if="count > 0 && router?.hasRoute('FdmHrmGrowth')"
    class="mb-3"
    @click="router.push({ name: 'FdmHrmGrowth', query: { tab: 'self' } })"
  >
    有 {{ count }} 门岗位课程建议待查看
  </Button>
</template>
