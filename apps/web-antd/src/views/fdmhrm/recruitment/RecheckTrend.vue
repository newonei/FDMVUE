<script setup lang="ts">
import type {
  RoundScope,
  RoundTrend,
  SlotKind,
  SourceScope,
} from '#/api/fdmhrm/recruitment-recheck';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Button } from 'ant-design-vue';

import { getRoundTrend } from '#/api/fdmhrm/recruitment-recheck';

import RecheckSources from './RecheckSources.vue';
const props = defineProps<{ name: string; scope: RoundScope }>();
const { hasAccessByCodes } = useAccess();
const permit = (codes: string[]) => codes.every((c) => hasAccessByCodes([c]));
const read = computed(() =>
  permit(['fdmhrm:analytics:query', 'fdmhrm:recruitment:query']),
);
const supervise = computed(
  () =>
    read.value &&
    permit(['fdmhrm:recruitment:manage', 'fdmhrm:recruitment:recheck']),
);
const data = ref<RoundTrend>();
const scopeSource = ref<SourceScope>();
const errorMessage = ref('');
let generation = 0;
async function load() {
  const v = ++generation;
  data.value = undefined;
  scopeSource.value = undefined;
  errorMessage.value = '';
  if (!read.value) return;
  try {
    const r = await getRoundTrend(props.scope);
    if (v === generation) data.value = r;
  } catch (error) {
    if (v === generation)
      errorMessage.value =
        error instanceof Error ? error.message : '岗位轮次趋势读取失败';
  }
}
watch(
  () => [
    props.scope.companyId,
    props.scope.deptId,
    props.scope.postId,
    props.scope.roundNo,
    props.scope.period,
    read.value,
    supervise.value,
  ],
  load,
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  generation++;
});
function sources(period: string, kind: SlotKind) {
  if (supervise.value) scopeSource.value = { ...props.scope, period, kind };
}
</script>
<template>
  <section v-if="read" class="my-3 rounded border p-3">
    <h4>{{ name }} · 第 {{ scope.roundNo }} 轮到面率走势</h4>
    <p v-if="errorMessage" role="alert">
      {{ errorMessage }} <Button @click="load">重试查询</Button>
    </p>
    <template v-if="data">
      <p>
        {{
          data.direction === 'DECLINING'
            ? '连续两次下降'
            : data.direction === 'NOT_DECLINING'
              ? '近三个完整月未连续下降'
              : '合格月份不足，无法判断走势'
        }}
      </p>
      <ul>
        <li v-for="m in data.months" :key="m.period" class="my-1">
          {{ m.period }} · 到面率
          {{
            m.attendance.value === null
              ? m.attendance.status === 'SMALL_SAMPLE'
                ? '样本不足'
                : '资料不足'
              : `${m.attendance.value}%`
          }}
          <Button
            v-if="supervise && m.rescheduleSources"
            @click="sources(m.period, 'RESCHEDULE')"
          >
            查看改期原因
</Button><Button
            v-if="supervise && m.noShowSources"
            @click="sources(m.period, 'NO_SHOW')"
          >
            查看未到原因
          </Button>
        </li>
      </ul>
</template><RecheckSources v-if="supervise && scopeSource" :scope="scopeSource" />
  </section>
</template>
