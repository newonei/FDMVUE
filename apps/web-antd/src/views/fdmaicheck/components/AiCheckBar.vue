<script setup lang="ts">
import type { Checklist, DrawerFilter } from './checklist';

import { computed } from 'vue';

import { headline, RESULT_META, RESULT_ORDER, segments } from './checklist';

/** 一行结果条：比例条、各结论数量、最要紧的问题。右侧按钮由使用方放进 default 插槽。 */
const props = defineProps<{
  label?: string;
  list: Checklist;
  summary?: string;
}>();
const emit = defineEmits<{ select: [] }>();
const filter = defineModel<DrawerFilter>('filter', { default: 'ALL' });

function select(value: DrawerFilter) {
  filter.value = value === filter.value ? 'ALL' : value;
  emit('select');
}

const seg = computed(() => segments(props.list));
const title = computed(() => headline(props.list));
const filters = computed(() => {
  const { openIssues, tally, total } = props.list;
  if (total > 0 && tally.PASS === total && openIssues.length === 0) {
    return [
      { count: total, label: '全部通过', tone: 'pass', value: 'PASS' as const },
    ];
  }

  return [
    { count: total, label: '查看全部', tone: 'all', value: 'ALL' as const },
    ...RESULT_ORDER.filter((result) => tally[result] > 0).map((result) => ({
      count: tally[result],
      label: RESULT_META[result].label,
      tone: RESULT_META[result].tone,
      value: result,
    })),
  ];
});
</script>

<template>
  <div class="bar">
    <span class="bar-title">{{ label || 'AI 检查' }}</span>
    <template v-if="list.total > 0">
      <span class="bar-seg" aria-hidden="true">
        <i class="f" :style="{ width: seg.fail }"></i>
        <i class="w" :style="{ width: seg.warn }"></i>
        <i class="u" :style="{ width: seg.unknown }"></i>
        <i class="p" :style="{ width: seg.pass }"></i>
      </span>
      <div class="bar-counts" role="group" aria-label="按检查结果筛选">
        <button
          v-for="item in filters"
          :key="item.value"
          type="button"
          class="bar-filter"
          :class="`is-${item.tone}`"
          :aria-label="`${item.label} ${item.count} 项`"
          :aria-pressed="filter === item.value"
          :title="
            item.value === 'ALL'
              ? '查看全部检查点'
              : '查看对应检查点，再次点击恢复全部'
          "
          @click="select(item.value)"
        >
          <span>{{ item.label }}</span>
          <span class="bar-count">{{ item.count }}</span>
          <span class="bar-chevron" aria-hidden="true"></span>
        </button>
      </div>
    </template>
    <span v-if="title" class="bar-headline" :title="title">{{ title }}</span>
    <span v-else-if="summary" class="bar-headline muted" :title="summary">{{
      summary
    }}</span>
    <span class="bar-right"><slot></slot></span>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
}

.bar-title {
  font-weight: 600;
}

.bar-seg {
  display: inline-flex;
  width: 110px;
  height: 8px;
  overflow: hidden;
  background: var(--ant-color-fill-secondary, rgb(0 0 0 / 6%));
  border-radius: 4px;
}

.bar-seg i {
  display: block;
  height: 100%;
}

.bar-seg .f {
  background: var(--ant-color-error, #ff4d4f);
}

.bar-seg .w {
  background: var(--ant-color-warning, #faad14);
}

.bar-seg .u {
  background: var(--ant-geekblue-6, #2f54eb);
}

.bar-seg .p {
  background: var(--ant-color-success, #52c41a);
}

.bar-counts {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.bar-filter {
  --filter-text: hsl(var(--foreground, 0 0% 16%));
  --filter-surface: var(--ant-color-bg-container, hsl(var(--card, 0 0% 100%)));
  --filter-accent: #536174;

  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-height: 32px;
  padding: 3px 8px;
  font: inherit;
  font-weight: 600;
  line-height: 18px;
  color: color-mix(in srgb, var(--filter-accent) 65%, var(--filter-text));
  white-space: nowrap;
  cursor: pointer;
  background-color: color-mix(
    in srgb,
    var(--filter-surface) 89%,
    var(--filter-accent)
  );
  border: 1px solid
    color-mix(in srgb, var(--filter-surface) 38%, var(--filter-accent));
  border-radius: 6px;
  box-shadow: 0 1px 2px rgb(15 23 42 / 12%);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    box-shadow 0.15s;
}

.bar-filter:hover {
  background-color: color-mix(
    in srgb,
    var(--filter-surface) 81%,
    var(--filter-accent)
  );
  border-color: var(--filter-accent);
  box-shadow: 0 2px 4px rgb(15 23 42 / 16%);
}

.bar-filter[aria-pressed='true'] {
  color: #fff;
  background-color: var(--filter-accent);
  border-color: var(--filter-accent);
}

.bar-filter[aria-pressed='true']:hover {
  background-color: color-mix(in srgb, var(--filter-accent) 90%, #000);
}

.bar-filter:focus-visible {
  outline: 2px solid var(--ant-color-primary, #1677ff);
  outline-offset: 2px;
}

.bar-filter.is-all {
  --filter-accent: #075fca;
}

.bar-filter.is-fail {
  --filter-accent: #b42632;
}

.bar-filter.is-warn {
  --filter-accent: #8e4c06;
}

.bar-filter.is-unknown {
  --filter-accent: #3549b6;
}

.bar-filter.is-pass {
  --filter-accent: #24713d;
}

.bar-count {
  min-width: 18px;
  padding: 0 4px;
  font-size: 12px;
  line-height: 18px;
  text-align: center;
  background-color: color-mix(in srgb, var(--filter-accent) 16%, transparent);
  border-radius: 4px;
}

.bar-filter[aria-pressed='true'] .bar-count {
  background-color: rgb(255 255 255 / 22%);
}

.bar-chevron {
  width: 6px;
  height: 6px;
  margin-inline: 1px 2px;
  border: solid currentcolor;
  border-width: 0 1.5px 1.5px 0;
  transform: translateY(-1px) rotate(45deg);
}

.bar-headline {
  flex: 1 1 160px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  color: var(--ant-color-error, #ff4d4f);
  white-space: nowrap;
}

.bar-headline.muted {
  color: var(--ant-color-text-secondary, #595959);
}

.bar-right {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-inline-start: auto;
  font-size: 12px;
  color: var(--ant-color-text-tertiary, #8c8c8c);
}
</style>
