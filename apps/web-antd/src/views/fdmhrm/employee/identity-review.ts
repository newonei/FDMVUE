import type { IdentityCheckResult } from '#/api/fdmhrm/employee';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

export function useIdentityReview<T>(
  args: () => T,
  lookup: (input: T) => Promise<IdentityCheckResult>,
) {
  const anchor = computed(() => JSON.stringify(args()));
  const checked = ref(false);
  const review = ref<IdentityCheckResult>();
  let version = 0;
  function clear() {
    ++version;
    review.value = undefined;
    checked.value = false;
  }
  watch(anchor, clear, { flush: 'sync' });
  onBeforeUnmount(clear);
  async function verify(force = false) {
    if (force) clear();
    if (!review.value) {
      const request = version;
      const result = await lookup(args());
      if (request !== version) return false;
      review.value = result;
    }
    if (
      review.value.employeeNos.length > 0 &&
      (!checked.value || !review.value.reviewCode)
    )
      return false;
    return true;
  }
  function proof() {
    return review.value?.employeeNos.length
      ? { identityReviewCode: review.value.reviewCode! }
      : {};
  }
  return { checked, review, verify, proof, clear };
}

export function accountInvalidationMessage(error: unknown): string | undefined {
  const failure = error as null | {
    code?: number;
    msg?: string;
    response?: { data?: { code?: number; msg?: string } };
  };
  const reason = failure?.response?.data ?? failure;
  if (reason?.code === 4_091_002) {
    return (
      reason.msg || '账号已停用、删除或移出授权范围，请重新选择并核对账号。'
    );
  }
}

export function identityNeedsRefresh(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const result = error as null | {
    code?: number;
    response?: { data?: { code?: number } };
  };
  return (
    message.includes('同名核验') ||
    result?.code === 4_091_001 ||
    result?.response?.data?.code === 4_091_001
  );
}
