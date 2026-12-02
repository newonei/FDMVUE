<script setup lang="ts">
import type { ReviewAction } from '#/api/fdmhrm/review-actions';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { Alert, Button, Card, Space, Tag } from 'ant-design-vue';

import {
  getReviewAction,
  getReviewActions,
  reviewActionsPageSize,
} from '#/api/fdmhrm/review-actions';

const props = defineProps<{ focusId?: number; revision: number }>();
const emit = defineEmits<{
  all: [];
  claim: [row: ReviewAction, mode: 'COURSE' | 'PRACTICE'];
  open: [row: ReviewAction, planId: number];
}>();
const page = ref(1);
const total = ref(0);
const rows = ref<ReviewAction[]>([]);
const loading = ref(false);
const error = ref('');
const pageCount = computed(() =>
  Math.max(1, Math.ceil(total.value / reviewActionsPageSize)),
);
const states = {
  PENDING: '待认领',
  LINKED: '已关联计划',
  COMPLETED: '已独立复评通过',
};
const planStates = {
  ACTIVE: '进行中',
  SUBMITTED: '待复评',
  COMPLETED: '已完成',
};
const outcomes = {
  PASS: '复评通过',
  RETRY: '需补充实践',
  UNREVIEWED: '暂无独立复评结论',
};
let version = 0;
async function read() {
  const seq = ++version;
  const id = props.focusId;
  rows.value = [];
  total.value = 0;
  loading.value = true;
  error.value = '';
  try {
    if (id === undefined) {
      const result = await getReviewActions(page.value);
      if (seq !== version) return;
      total.value = result.total;
      if (page.value > pageCount.value) page.value = pageCount.value;
      else rows.value = result.list;
    } else {
      if (!Number.isSafeInteger(id) || id < 1) {
        error.value = '复盘链接无效，可查看全部本人行动。';
        return;
      }
      const row = await getReviewAction(id);
      if (seq === version && row.reviewId === id) rows.value = [row];
    }
  } catch {
    if (seq === version)
      error.value =
        id === undefined
          ? '暂时无法读取本人复盘行动，请核实权限后重试。'
          : '当前无法查看这项本人复盘行动。请核实来源仍获本人签认、权限有效，或重新读取。';
  } finally {
    if (seq === version) loading.value = false;
  }
}
watch(
  () => props.focusId,
  () => {
    page.value = 1;
  },
  { flush: 'sync' },
);
watch([page, () => props.focusId, () => props.revision], read, {
  immediate: true,
});
onScopeDispose(() => {
  ++version;
});
</script>
<template>
  <Card size="small" title="我的绩效复盘行动" class="mb-3">
    <Space wrap>
      <Button @click="read">刷新复盘行动</Button>
      <Button v-if="focusId !== undefined" @click="emit('all')">
        查看全部本人行动
      </Button>
    </Space>
    <Alert v-if="error" type="warning" :message="error" class="mt-2" />
    <p v-else-if="loading" role="status">正在读取本人已签认的复盘…</p>
    <p v-else-if="!rows.length" role="status">
      暂无本人已签认且含改进内容的复盘。
    </p>
    <section v-for="row in rows" :key="row.reviewId" class="mt-3 border-t pt-3">
      <strong>{{ row.label }} · 复盘 #{{ row.reviewId }}</strong>
      <Tag class="ml-2">{{ states[row.state] }}</Tag>
      <p>本人签认于 {{ row.confirmedAt }}</p>
      <p class="whitespace-pre-wrap">{{ row.improvement }}</p>
      <Space v-if="row.state === 'PENDING'" wrap>
        <Button @click="emit('claim', row, 'COURSE')">带入课程计划</Button>
        <Button @click="emit('claim', row, 'PRACTICE')">
          带入实践或观察计划
        </Button>
      </Space>
      <ul v-if="row.plans.length" class="mt-2 pl-4">
        <li v-for="plan in row.plans" :key="plan.planId" class="mb-2">
          <Button type="link" @click="emit('open', row, plan.planId)">
            查看计划 #{{ plan.planId }} · {{ plan.goal }}
          </Button>
          <Tag>{{ plan.matchesSource ? '本版改进项' : '历史复盘快照' }}</Tag>
          {{ planStates[plan.status] }} · {{ outcomes[plan.outcome] }}
          <span v-if="plan.reviewedAt"> · {{ plan.reviewedAt }}</span>
          <p v-if="plan.feedback" class="whitespace-pre-wrap">
            复评意见&#12288;{{ plan.feedback }}
          </p>
        </li>
      </ul>
    </section>
    <Space
      v-if="
        focusId === undefined &&
        !error &&
        !loading &&
        total > reviewActionsPageSize
      "
      class="mt-3"
    >
      <Button :disabled="page === 1" @click="page--">上一页行动</Button>
      <span>第 {{ page }} / {{ pageCount }} 页，共 {{ total }} 项</span>
      <Button :disabled="page >= pageCount" @click="page++">下一页行动</Button>
    </Space>
  </Card>
</template>
