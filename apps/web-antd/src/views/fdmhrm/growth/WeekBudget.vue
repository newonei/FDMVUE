<script setup lang="ts">
import type { WeekReport, WeekState } from '#/api/fdmhrm/weekly-budget';

import { ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { classWeek, opportunityWeek } from '#/api/fdmhrm/weekly-budget';
const props = defineProps<{
  existing?: boolean;
  report?: WeekReport;
  sourceId: number;
  type: 'CLASS' | 'OPPORTUNITY';
}>();
const emit = defineEmits<{ state: [value: WeekState] }>();
const acknowledged = ref(false);
const data = ref<WeekReport>();
const failed = ref(false);
let sequence = 0;
async function load() {
  const v = ++sequence;
  data.value = undefined;
  acknowledged.value = false;
  failed.value = false;
  emit('state', { ready: false });
  try {
    const r =
      props.report ??
      (await (props.type === 'CLASS'
        ? classWeek(props.sourceId)
        : opportunityWeek(props.sourceId, props.existing)));
    if (v === sequence) {
      data.value = r;
      failed.value = !r;
    }
  } catch {
    if (v === sequence) failed.value = true;
  }
}
watch(() => [props.sourceId, props.type, props.report, props.existing], load, {
  immediate: true,
});
watch(
  [data, acknowledged],
  ([r, ok]) => {
    emit('state', {
      ready:
        !!r &&
        !r.timeConflict &&
        !r.exceedsBudget &&
        !r.past &&
        (!r.confirmationKey || ok) &&
        (!props.existing || !r.candidateUndated),
      confirmation: ok ? (r?.confirmationKey ?? undefined) : undefined,
    });
  },
  { immediate: true },
);
</script>
<template>
  <section aria-label="本人每周投入核对" class="my-2">
    <template v-if="data">
      <strong>本人每周投入核对</strong>
      <p>
        {{
          data.weeklyBudget == null
            ? '本人尚未设置每周可投入时间。'
            : `本人每周可投入 ${data.weeklyBudget} 分钟。`
        }}
      </p>
      <p v-if="data.startsAt && data.endsAt">
        本班上课时段 {{ data.startsAt.replace('T', ' ') }} 至
        {{ data.endsAt.replace('T', ' ') }}。
      </p>
      <p v-if="data.startsOn && data.endsOn">
        本项经核实期间 {{ data.startsOn }} 至 {{ data.endsOn }}。
      </p>
      <p v-if="data.sourceWeeklyMinutes != null">
        本项预计每周 {{ data.sourceWeeklyMinutes }} 分钟。
      </p>
      <p v-for="w in data.weeks" :key="w.fromWeek">
        周一 {{ w.fromWeek
        }}{{ w.fromWeek === w.toWeek ? ' 起' : ` 至 ${w.toWeek} 各周` }}：已安排
        {{ w.existingMinutes }} 分钟，本项 {{ w.addedMinutes }} 分钟，合计
        {{ w.totalMinutes }} 分钟。
      </p>
      <p v-if="data.unknownExisting">
        另有
        {{ data.unknownExisting }} 项本人报名缺少活动期间或周投入，暂未计入。
      </p>
      <p v-if="data.candidateUndated">
        本项尚缺经核实的活动期间或每周用时，报名截止日不能用于推算周计划。
      </p>
      <p v-if="data.impreciseTime">
        导师或实践机会按周登记，具体日内时段需要与负责人核对。
      </p>
      <p v-if="data.timeConflict">与本人已报名班次的上课时段重叠。</p>
      <p v-if="data.exceedsBudget">合计超过本人每周可投入时间。</p>
      <p v-if="data.past">该活动期间已结束。</p>
      <label
        v-if="
          data.confirmationKey &&
          !data.timeConflict &&
          !data.exceedsBudget &&
          !data.past &&
          (!existing || !data.candidateUndated)
        "
        ><input v-model="acknowledged" type="checkbox" />
        我已核对上述缺失信息，愿意继续。</label>
    </template>
    <p v-else-if="failed">
      暂未能读取本人的每周安排。<Button @click="load">重试</Button>
    </p>
    <p v-else>正在核对本人每周安排…</p>
    <Button v-if="data && !report" size="small" @click="load">
      刷新每周安排
    </Button>
  </section>
</template>
