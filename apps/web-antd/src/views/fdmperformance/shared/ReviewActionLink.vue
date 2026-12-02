<script setup lang="ts">
import type { JixiaoApi } from '#/api/fdmperformance';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAccess } from '@vben/access';
import { useUserStore } from '@vben/stores';
import { Button } from 'ant-design-vue';

const props = defineProps<{ review?: JixiaoApi.Review }>();
const router = useRouter();
const user = useUserStore();
const { hasAccessByCodes } = useAccess();
const routeName = 'FdmHrmGrowth';
const visible = computed(() => {
  if (
    !user.userInfo?.id ||
    !hasAccessByCodes(['fdmperformance:assessment:query']) ||
    !hasAccessByCodes(['fdmhrm:growth:self']) ||
    !router.hasRoute(routeName)
  )
    return false;
  const review = props.review;
  if (!review) return true;
  return (
    Number.isSafeInteger(review.id) &&
    Number(review.id) > 0 &&
    review.status === 3 &&
    String(review.userId) === String(user.userInfo.id) &&
    review.employeeConfirmedUserId === review.userId &&
    !!review.employeeConfirmedTime &&
    !!review.improvementPlan?.trim()
  );
});
function open() {
  if (!visible.value) return;
  const query: Record<string, string> = { tab: 'self' };
  if (props.review?.id) query.reviewId = String(props.review.id);
  void router.push({ name: routeName, query });
}
</script>

<template>
  <Button v-if="visible" type="link" @click="open">
    {{ review ? '查看这条复盘的发展行动' : '查看我的复盘发展行动' }}
  </Button>
</template>
