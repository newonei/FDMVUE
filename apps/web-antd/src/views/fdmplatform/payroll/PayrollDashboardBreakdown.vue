<script setup lang="ts">
import { computed, ref } from 'vue';

import { currency } from './model';
import PayrollReportTable from './PayrollReportTable.vue';

type Dimension = 'company' | 'department' | 'region';

const props = defineProps<{
  composition: readonly { amount: number; label: string }[];
  employerContribution: null | number;
  payBeforeEmployer: null | number;
  rankings: readonly {
    detail: string;
    gross: number;
    key: string;
    label: string;
    net: number;
    people: number;
  }[];
  scopeLabel: string;
}>();

const emit = defineEmits<{ selectGroup: [key: string] }>();
const dimension = defineModel<Dimension>('dimension', { required: true });
const dimensions = [
  { label: '部门', value: 'department' },
  { label: '区域', value: 'region' },
  { label: '公司', value: 'company' },
] as const;
const columns = [
  { key: 'label', label: '分组' },
  { key: 'detail', label: '组织归属' },
  { format: 'currency' as const, key: 'gross', label: '应发' },
  { format: 'currency' as const, key: 'net', label: '实发' },
];
const previewCount = 6;
const expanded = ref(false);
const rankings = computed(() =>
  props.rankings.toSorted((first, second) => second.gross - first.gross),
);
const preview = computed(() => rankings.value.slice(0, previewCount));
const fullColumns = computed(() =>
  columns.filter(({ key }) => key !== 'detail' || dimension.value !== 'region'),
);
const rankScale = computed(() =>
  amountScale(rankings.value.map(({ gross }) => gross)),
);
const compositionScale = computed(() =>
  amountScale(props.composition.map(({ amount }) => amount)),
);

function amountScale(values: number[]) {
  let min = 0;
  let max = 0;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const span = max - min || 1;
  return { min, span, zero: (-min / span) * 100 };
}

function barStyle(value: number, scale: ReturnType<typeof amountScale>) {
  const end = ((value - scale.min) / scale.span) * 100;
  return {
    '--bar-offset': `${Math.min(scale.zero, end)}%`,
    '--bar-width': `${Math.abs(end - scale.zero)}%`,
    '--bar-zero': `${scale.zero}%`,
  };
}

function displayAmount(value: null | number) {
  return value === null ? '—' : currency(value);
}

function chooseDimension(value: Dimension) {
  dimension.value = value;
  expanded.value = false;
}
</script>

<template>
  <div class="breakdown">
    <section class="breakdown-card">
      <header class="card-heading">
        <div>
          <h2>组织薪酬对比</h2>
          <p>{{ scopeLabel }} · 按应发金额排序</p>
        </div>
        <div class="dimension-switch" role="group" aria-label="组织对比维度">
          <button
            v-for="item in dimensions"
            :key="item.value"
            type="button"
            :aria-pressed="dimension === item.value"
            @click="chooseDimension(item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </header>

      <p v-if="!rankings.length" class="empty">当前范围内暂无组织薪酬数据。</p>
      <template v-else>
        <div
          v-if="expanded && rankings.length > previewCount"
          class="ranking-table"
        >
          <PayrollReportTable
            :columns="fullColumns"
            :rows="rankings"
            action="筛选此组"
            empty="当前范围内暂无组织薪酬数据。"
            @select="emit('selectGroup', $event)"
          />
        </div>
        <ul v-else class="amount-list">
          <li v-for="item in preview" :key="item.key">
            <button
              type="button"
              class="amount-row rank-group"
              :aria-label="`筛选${item.label}${item.detail ? `，${item.detail}` : ''}，应发${currency(item.gross)}`"
              @click="emit('selectGroup', item.key)"
            >
              <span class="row-label">
                <strong>{{ item.label }}</strong>
                <small v-if="item.detail">{{ item.detail }}</small>
              </span>
              <span class="amount-value">{{ currency(item.gross) }}</span>
              <span
                class="amount-track"
                :class="{ negative: item.gross < 0 }"
                :style="barStyle(item.gross, rankScale)"
                aria-hidden="true"
              ></span>
            </button>
          </li>
        </ul>

        <div class="rank-footer">
          <span>选择分组可筛选看板</span>
          <button
            v-if="rankings.length > previewCount"
            type="button"
            class="text-action"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            {{ expanded ? '收起列表' : `查看全部 ${rankings.length} 组` }}
          </button>
        </div>
      </template>
    </section>

    <section class="breakdown-card">
      <header class="card-heading">
        <div>
          <h2>薪酬构成</h2>
          <p>按工资表已导入项目汇总，金额单位为元</p>
        </div>
      </header>

      <ul v-if="composition.length" class="amount-list breakdown-composition">
        <li v-for="item in composition" :key="item.label" class="amount-row">
          <span>{{ item.label }}</span>
          <span class="amount-value">{{ currency(item.amount) }}</span>
          <span
            class="amount-track"
            :class="{ negative: item.amount < 0 }"
            :style="barStyle(item.amount, compositionScale)"
            aria-hidden="true"
          ></span>
        </li>
      </ul>
      <p v-else class="empty">当前范围内暂无薪酬项目数据。</p>

      <dl
        v-if="employerContribution !== null || payBeforeEmployer !== null"
        class="related-amounts"
      >
        <div>
          <dt>单位缴费（社保、公积金）</dt>
          <dd>{{ displayAmount(employerContribution) }}</dd>
        </div>
        <div>
          <dt>应发工资（扣除单位缴费）</dt>
          <dd>{{ displayAmount(payBeforeEmployer) }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.breakdown {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.breakdown-card {
  min-width: 0;
  padding: 18px;
  color: var(--board-ink, hsl(var(--card-foreground)));
  background: var(--board-panel, hsl(var(--card)));
  border: 1px solid var(--board-line, hsl(var(--border)));
  border-radius: 10px;
}

.card-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 15px;
}

.card-heading h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.card-heading p {
  margin: 5px 0 0;
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.dimension-switch {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  background: var(--board-tint, hsl(var(--muted)));
  border-radius: 7px;
}

.dimension-switch button {
  min-height: 29px;
  padding-inline: 10px;
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
  border-radius: 5px;
}

.dimension-switch [aria-pressed='true'] {
  font-weight: 650;
  color: var(--board-accent, hsl(var(--primary)));
  background: var(--board-panel, hsl(var(--card)));
  box-shadow: 0 1px 2px hsl(var(--foreground) / 12%);
}

.amount-list {
  display: grid;
  gap: 7px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.amount-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 5px 10px;
  align-items: baseline;
  width: 100%;
  padding: 5px 0;
  font-size: 13px;
  color: inherit;
  text-align: left;
  border-radius: 5px;
}

.rank-group:hover {
  color: var(--board-accent, hsl(var(--primary)));
  background: var(--board-tint, hsl(var(--muted)));
}

.row-label {
  overflow-wrap: anywhere;
}

.row-label strong {
  font-weight: 650;
}

.row-label small {
  margin-inline-start: 6px;
  font-size: 11px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.amount-value,
.related-amounts dd {
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.amount-track {
  position: relative;
  grid-column: 1 / -1;
  height: 5px;
  overflow: hidden;
  background: var(--board-tint, hsl(var(--muted)));
  border-radius: 3px;
}

.amount-track::before,
.amount-track::after {
  position: absolute;
  inset-block: 0;
  content: '';
}

.amount-track::before {
  inset-inline-start: var(--bar-offset);
  width: var(--bar-width);
  background: var(--board-accent, hsl(var(--primary)));
  border-radius: inherit;
}

.amount-track::after {
  inset-inline-start: var(--bar-zero);
  width: 1px;
  background: hsl(var(--muted-foreground) / 48%);
}

.amount-track.negative::before {
  background: hsl(var(--destructive));
}

.breakdown-composition .amount-track:not(.negative)::before {
  opacity: 0.7;
}

.rank-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
  font-size: 12px;
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.text-action {
  padding-block: 3px;
  font-weight: 650;
  color: var(--board-accent, hsl(var(--primary)));
}

.text-action:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.breakdown button:focus-visible {
  outline: 2px solid var(--board-accent, hsl(var(--primary)));
  outline-offset: 2px;
}

.ranking-table {
  --accent-text: var(--board-accent, hsl(var(--primary)));
  --line: var(--board-line, hsl(var(--border)));
  --muted: var(--board-muted, hsl(var(--muted-foreground)));
  --subtle: var(--board-tint, hsl(var(--accent)));
}

.related-amounts {
  display: grid;
  gap: 8px;
  padding-top: 13px;
  margin: 15px 0 0;
  font-size: 12px;
  border-top: 1px solid var(--board-line, hsl(var(--border)));
}

.related-amounts > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 5px 10px;
  align-items: baseline;
}

.related-amounts dt,
.empty {
  color: var(--board-muted, hsl(var(--muted-foreground)));
}

.related-amounts dd {
  margin: 0;
}

.empty {
  padding: 18px 0;
  margin: 0;
  font-size: 13px;
}

@media (max-width: 900px) {
  .breakdown {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
