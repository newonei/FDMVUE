<script setup lang="ts">
import type {
  PayReviewSubmission,
  PayTrialDetail,
} from '#/api/fdmhrm/attendance';

import { computed, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import { Button, FormItem, Input, Textarea } from 'ant-design-vue';

import { clockText, money, payItems } from './format';

const props = defineProps<{
  busy: boolean;
  history: boolean;
  trial: PayTrialDetail;
}>();
const emit = defineEmits<{
  confirm: [submission: PayReviewSubmission];
  reload: [];
}>();
const user = useUserStore();
const actor = computed(() =>
  Number(user.userInfo?.id ?? user.userInfo?.userId),
);
const review = computed(() => props.trial.itemReview);
const pending = computed(
  () =>
    !props.history &&
    props.trial.status === 'DRAFT' &&
    review.value?.state === 'PENDING',
);
const selfPrepared = computed(
  () => actor.value > 0 && actor.value === Number(props.trial.prepared_by),
);
const reason = ref('');
const inputs = ref<Record<string, { evidenceRef: string; note: string }>>({});
watch(
  () => [
    props.trial.id,
    review.value?.fingerprint,
    props.trial.status,
    review.value?.state,
  ],
  () => {
    reason.value = '';
    inputs.value = Object.fromEntries(
      (review.value?.items ?? []).map((line) => [
        line.item,
        { note: '', evidenceRef: '' },
      ]),
    );
  },
  { immediate: true, flush: 'sync' },
);
const canConfirm = computed(() => {
  const data = review.value;
  return (
    !!data?.fingerprint &&
    pending.value &&
    !selfPrepared.value &&
    !props.busy &&
    !!reason.value.trim() &&
    data.items.every((line) => {
      const input = inputs.value[line.item];
      return input?.note.trim() && input.evidenceRef.trim();
    })
  );
});
function confirm() {
  const data = review.value;
  if (!data || !canConfirm.value) return;
  emit('confirm', {
    reason: reason.value.trim(),
    fingerprint: data.fingerprint,
    items: data.items.map((line) => ({
      item: line.item,
      note: inputs.value[line.item]!.note.trim(),
      evidenceRef: inputs.value[line.item]!.evidenceRef.trim(),
    })),
  });
}
const hasOffset = computed(
  () =>
    (review.value?.items.some((i) => i.differenceCents > 0) ?? false) &&
    (review.value?.items.some((i) => i.differenceCents < 0) ?? false),
);
</script>
<template>
  <section aria-label="工资项差异复核">
    <h3>工资项差异复核</h3>
    <p>
      本次试算 #{{ trial.id }} · {{ trial.period }}，入账月
      {{ trial.booking_period }}
    </p>
    <p v-if="trial.kind === 'ADJUSTMENT'">
      金额对照基准为上一笔已确认试算
      {{
        trial.prior_trial_id ? `#${trial.prior_trial_id}` : '（历史编号缺失）'
      }}。
    </p>
    <p v-else>
      金额对照基准为原工资行 {{ trial.payroll_row_id }}，工资表版本
      {{ trial.payroll_version }}。
    </p>
    <p v-if="trial.prepared_by">试算制单人 #{{ trial.prepared_by }}</p>
    <p v-if="trial.confirmed_by || trial.confirmed_at">
      整单复核人
      {{ trial.confirmed_by ? `#${trial.confirmed_by}` : '未留记录' }} ·
      复核时间
      {{
        trial.confirmed_at
          ? clockText(trial.confirmed_at).replace('T', ' ')
          : '未留记录'
      }}
    </p>
    <p v-if="trial.disposition">整单复核依据&emsp;{{ trial.disposition }}</p>
    <template v-if="!review">
      <p>当前明细未返回逐项复核凭据。</p>
      <Button
        v-if="trial.status === 'DRAFT'"
        size="small"
        :disabled="busy"
        @click="emit('reload')"
      >
        重新读取差异
      </Button>
    </template>
    <p v-else-if="review.state === 'HISTORICAL_SUMMARY'">
      历史版本仅保留整单复核依据，未记录逐工资项处置。
    </p>
    <template v-else>
      <p v-if="review.state === 'SUPERSEDED'">
        此版试算已被替代，请打开最新草稿办理。
      </p>
      <p v-if="review.mode === 'SINGLE_REASON'">
        本版仅一项差异，旧版确认使用整单理由，未单独登记该项依据编号。
      </p>
      <p v-if="review.items.length">
        本次共有 {{ review.items.length }} 项非零差异。<span v-if="hasOffset">其中含正向和负向差异，请逐项核对。</span>
      </p>
      <p v-else-if="pending || review.state === 'NO_DIFFERENCES'">
        本版按逐项金额核对，没有非零差异。
      </p>
      <article
        v-for="line in review.items"
        :key="line.item"
        :aria-label="payItems[line.item] || line.item"
        class="my-3 border-b pb-2"
      >
        <strong>{{ payItems[line.item] || line.item }}</strong>
        <p>
          基准 {{ money(line.sourceCents) }} 元 · 本版
          {{ money(line.trialCents) }} 元 · 差额
          {{ line.differenceCents > 0 ? '+' : ''
          }}{{ money(line.differenceCents) }} 元
        </p>
        <template v-if="pending && !selfPrepared && inputs[line.item]">
          <FormItem label="本项差额处置说明" required>
            <Textarea
              v-model:value="inputs[line.item]!.note"
              :maxlength="300"
              :disabled="busy"
            />
          </FormItem>
          <FormItem label="本项核对依据编号" required>
            <Input
              v-model:value="inputs[line.item]!.evidenceRef"
              :maxlength="160"
              :disabled="busy"
            />
          </FormItem>
        </template>
        <template v-else-if="review.state === 'SIGNED'">
          <p v-if="line.note">
            {{
              review.mode === 'SINGLE_REASON' ? '整单理由' : '处置说明'
            }}&emsp;{{ line.note }}
          </p>
          <p v-if="line.evidenceRef">核对依据&emsp;{{ line.evidenceRef }}</p>
          <p v-if="line.reviewedBy || line.reviewedAt">
            复核人 {{ line.reviewedBy ? `#${line.reviewedBy}` : '未留记录' }} ·
            {{
              line.reviewedAt ? line.reviewedAt.replace('T', ' ') : '未留时间'
            }}
          </p>
        </template>
      </article>
      <p v-if="pending && selfPrepared">
        请由另一名具备该范围薪酬权限的人员复核本人制备的试算。
      </p>
      <template v-else-if="pending">
        <FormItem label="整单复核依据" required>
          <Textarea v-model:value="reason" :maxlength="500" :disabled="busy" />
        </FormItem>
        <Button
          type="primary"
          :loading="busy"
          :disabled="!canConfirm"
          @click="confirm"
        >
          复核确认
        </Button>
      </template>
    </template>
  </section>
</template>
