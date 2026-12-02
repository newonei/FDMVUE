<script setup lang="ts">
import type { PostCapacity } from '#/api/fdmhrm/post-plan';

import { computed, ref, watch } from 'vue';

import { Alert, Button, Descriptions, DescriptionsItem } from 'ant-design-vue';

import { getPostCapacity } from '#/api/fdmhrm/post-plan';

const props = defineProps<{
  asOf?: string;
  companyId?: number;
  deptId?: number;
  postId?: number;
  revision?: number;
}>();
const data = ref<PostCapacity>();
const failed = ref(false);
const loading = ref(false);
const ready = computed(() =>
  Boolean(props.companyId && props.deptId && props.postId && props.asOf),
);
let epoch = 0;
async function load() {
  const seq = ++epoch;
  data.value = undefined;
  failed.value = false;
  loading.value = false;
  if (!props.companyId || !props.deptId || !props.postId || !props.asOf) return;
  loading.value = true;
  try {
    const value = await getPostCapacity(
      {
        companyId: props.companyId,
        deptId: props.deptId,
        postId: props.postId,
      },
      props.asOf,
    );
    if (seq === epoch) data.value = value;
  } catch {
    if (seq === epoch) failed.value = true;
  } finally {
    if (seq === epoch) loading.value = false;
  }
}
watch(
  () => [
    props.companyId,
    props.deptId,
    props.postId,
    props.asOf,
    props.revision,
  ],
  load,
  { immediate: true },
);
</script>
<template>
  <div v-if="ready" class="my-3">
    <Alert v-if="failed" type="warning" message="岗位编制暂未载入">
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <div v-else-if="loading">正在查询岗位编制…</div>
    <Descriptions
      v-else-if="data"
      bordered
      size="small"
      :column="2"
      title="所选日期的岗位编制"
    >
      <DescriptionsItem label="已核准编制">
        {{ data.plan?.positions ?? '尚未核准' }}
      </DescriptionsItem>
      <DescriptionsItem label="主岗 / 兼岗人数">
        {{ data.primaryCount }} / {{ data.secondaryCount }}
      </DescriptionsItem>
      <DescriptionsItem v-if="data.balance !== null" label="主岗编制余额">
        {{ data.balance }}
      </DescriptionsItem>
      <DescriptionsItem v-if="data.plan" label="职级">
        {{ data.plan.grade }}
      </DescriptionsItem>
      <DescriptionsItem v-if="data.plan" label="岗位族">
        {{
          data.plan.familyCode
            ? `${data.plan.familyName}（${data.plan.familyCode}）`
            : '未登记'
        }}
      </DescriptionsItem>
      <DescriptionsItem v-if="data.plan" label="岗位职责" :span="2">
        {{ data.plan.duties }}
      </DescriptionsItem>
      <DescriptionsItem v-if="data.plan" label="任职要求" :span="2">
        {{ data.plan.qualifications }}
      </DescriptionsItem>
    </Descriptions>
  </div>
</template>
