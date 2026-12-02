<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import { Button, Empty, TabPane, Tabs } from 'ant-design-vue';

import Classes from '../learning/Classes.vue';
import HrmWorkspace from '../shared/HrmWorkspace.vue';
import Catalog from './Catalog.vue';
import Plans from './Plans.vue';
import Portfolio from './Portfolio.vue';

defineOptions({ name: 'FdmHrmGrowth' });
const { hasAccessByCodes } = useAccess();
const router = useRouter();
const route = useRoute();
const canOpenAssessment = computed(
  () =>
    hasAccessByCodes(['fdmhrm:assessment:self']) &&
    router.getRoutes().some((route) => route.path === '/renshi/assessment'),
);
const canReadPerformance = computed(() =>
  hasAccessByCodes(['fdmperformance:assessment:query']),
);
const personal = computed(() => hasAccessByCodes(['fdmhrm:growth:self']));
const read = computed(() => hasAccessByCodes(['fdmhrm:growth:query']));
const manage = computed(() => hasAccessByCodes(['fdmhrm:growth:manage']));
const active = ref(personal.value ? 'self' : 'plans');
const requestedReview = computed(() => {
  const raw = route.query.reviewId;
  if (route.query.tab !== 'self' || raw === undefined) return undefined;
  const id =
    typeof raw === 'string' && /^[1-9]\d*$/.test(raw) ? Number(raw) : 0;
  return Number.isSafeInteger(id) ? id : 0;
});
function clearReviewLink() {
  const { reviewId: _reviewId, ...query } = route.query;
  void router.replace({ query });
}
watch(
  [() => route.query.tab, personal, read, requestedReview],
  ([tab, self]) => {
    if (tab === 'learning-self' && self) active.value = 'learning-self';
    else active.value = self ? 'self' : 'plans';
  },
  { immediate: true },
);
</script>

<template>
  <HrmWorkspace section="人才发展" title="人才发展">
    <div class="rounded-lg bg-card px-5 py-2">
      <Button
        v-if="canOpenAssessment"
        class="mb-2"
        @click="router.push('/renshi/assessment')"
      >
        自愿发展测评
      </Button>
      <p
        v-if="
          requestedReview !== undefined && (!personal || !canReadPerformance)
        "
        role="status"
      >
        查看本人复盘行动需要「我的成长」和原智能绩效查询权限。
      </p>
      <Tabs
        v-if="personal || read"
        v-model:active-key="active"
        destroy-inactive-tab-pane
      >
        <TabPane v-if="personal" key="self" tab="我的成长">
          <Plans
            self
            :can-read-performance="canReadPerformance"
            :focus-review-id="canReadPerformance ? requestedReview : undefined"
            @all-reviews="clearReviewLink"
          />
        </TabPane>
        <TabPane v-if="read" key="plans" tab="计划与复评">
          <Plans :self="false" :manage="manage" />
        </TabPane>
        <TabPane v-if="read" key="catalog" tab="岗位能力与课程">
          <Catalog :manage="manage" />
        </TabPane>
        <TabPane v-if="personal" key="learning-self" tab="我的学习班">
          <Classes view="self" />
        </TabPane>
        <TabPane v-if="personal" key="learning-teacher" tab="我的授课与辅导">
          <Classes view="teacher" />
        </TabPane>
        <TabPane v-if="read" key="learning-admin" tab="培训开班">
          <Classes view="admin" :manage="manage" />
        </TabPane>
        <TabPane v-if="personal" key="portfolio" tab="我的发展档案">
          <Portfolio self />
        </TabPane>
        <TabPane v-if="manage" key="portfolio-check" tab="发展证据核验">
          <Portfolio :self="false" />
        </TabPane>
      </Tabs>
      <Empty v-else description="当前账号没有人才发展权限" />
    </div>
  </HrmWorkspace>
</template>
