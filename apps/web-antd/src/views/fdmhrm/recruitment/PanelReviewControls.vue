<script setup lang="ts">
import type {
  PanelReviewState,
  Recommendation,
} from '#/api/fdmhrm/panel-review';

import { ref, watch } from 'vue';

import { Button, Input, Select, Textarea } from 'ant-design-vue';

import {
  raisePanelDispute,
  resolvePanelDispute,
  sealPanelOpinion,
} from '#/api/fdmhrm/panel-review';
const props = defineProps<{ id: number; state: PanelReviewState }>();
const emit = defineEmits<{ refresh: [] }>();
const busy = ref(false);
const choice = ref<Recommendation>();
const err = ref('');
const note = ref('');
const objection = ref('');
const reference = ref('');
const review = ref('');
const source = ref('');
const choices: Record<Recommendation, string> = {
  ADVANCE: '建议进入下一阶段',
  DO_NOT_ADVANCE: '建议不进入下一阶段',
  REQUEST_REVIEW: '有分歧，申请复核',
};
const states: Record<PanelReviewState['status'], string> = {
  SINGLE: '单人面试',
  WAITING: '已安排联合面试，到场登记后可分别提交',
  FINALIZED: '场次已结案，可回查原意见与处置',
  HISTORICAL: '历史已结案 · 未采集独立意见',
  BLIND: '等待全员独立提交',
  AGREED: '意见一致，可办理场次结论',
  CONFLICT: '存在分歧，待独立复核',
  REVIEWED: '分歧已复核，可查看处置依据',
  RESTRICTED: '面评明细限本场面试官和授权独立复核人',
  CLOSED: '场次已关闭',
};
watch(
  () => [
    props.id,
    props.state.status,
    props.state.canSubmit,
    props.state.canResolve,
  ],
  () => {
    choice.value = undefined;
    note.value = '';
    source.value = '';
    review.value = '';
    reference.value = '';
    objection.value = '';
    err.value = '';
  },
  { flush: 'sync' },
);
async function run(action: 'raise' | 'resolve' | 'seal') {
  if (busy.value) return;
  const id = props.id;
  busy.value = true;
  err.value = '';
  try {
    if (
      action === 'seal' &&
      props.state.canSubmit &&
      choice.value &&
      note.value.trim() &&
      source.value.trim()
    )
      await sealPanelOpinion(id, {
        recommendation: choice.value,
        rationale: note.value.trim(),
        sourceRef: source.value.trim(),
      });
    else if (
      action === 'raise' &&
      props.state.canRaise &&
      objection.value.trim()
    )
      await raisePanelDispute(id, objection.value.trim());
    else if (
      action === 'resolve' &&
      props.state.canResolve &&
      review.value.trim() &&
      reference.value.trim()
    )
      await resolvePanelDispute(
        id,
        review.value.trim(),
        reference.value.trim(),
      );
    else return;
    if (id === props.id) emit('refresh');
  } catch (error) {
    if (id === props.id)
      err.value =
        error instanceof Error
          ? error.message
          : '联合面评办理失败，请刷新状态后核对';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section
    v-if="state.status !== 'SINGLE' || state.opinions.length > 0"
    class="my-4 rounded border p-3"
  >
    <h4>独立面评与分歧复核</h4>
    <p>
      {{ states[state.status] }}
      <Button @click="emit('refresh')">刷新面评</Button>
    </p>
    <p v-if="err" role="alert">{{ err }}</p>
    <p v-if="state.status === 'BLIND' && state.missing.length">
      尚待提交
      {{
        state.missing.map((id) => `#${id}`).join('、')
      }}。所有受邀面试官封存后可查看汇总。
    </p>
    <ol class="my-2 list-decimal pl-5">
      <li v-for="op in state.opinions" :key="op.authorId">
        面试官 #{{ op.authorId }} · {{ op.createTime }} ·
        <b>{{ choices[op.recommendation] }}</b>
        <p>{{ op.rationale }}（依据 {{ op.sourceRef }}）</p>
      </li>
    </ol>
    <form
      v-if="state.canSubmit"
      class="grid max-w-xl gap-2"
      @submit.prevent="run('seal')"
    >
      <p>
        先登记本人观察到的岗位证据。最终意见一经封存，本人的意见和面评证据均锁定。
      </p>
      <label>本人建议<Select
          v-model:value="choice"
          aria-label="本人建议"
          class="w-full"
          :options="
            Object.entries(choices).map(([value, label]) => ({ value, label }))
          "
      /></label>
      <label>判断依据<Textarea
          v-model:value="note"
          aria-label="判断依据"
          :maxlength="500"
/></label><label>对应凭据编号<Input
          v-model:value="source"
          aria-label="对应凭据编号"
          :maxlength="160"
      /></label>
      <Button
        html-type="submit"
        :disabled="busy || !choice || !note.trim() || !source.trim()"
      >
        封存本人最终意见
      </Button>
    </form>
    <form
      v-if="state.canRaise"
      class="grid max-w-xl gap-2"
      @submit.prevent="run('raise')"
    >
      <label>需要复核的分歧<Textarea
          v-model:value="objection"
          aria-label="需要复核的分歧"
          :maxlength="500"
/></label><Button html-type="submit" :disabled="busy || !objection.trim()">
        提交分歧复核
      </Button>
    </form>
    <p v-if="state.dispute.raisedBy">
      面试官 #{{ state.dispute.raisedBy }} 于
      {{ state.dispute.raisedAt }} 提出分歧 {{ state.dispute.raiseNote }}
    </p>
    <form
      v-if="state.canResolve"
      class="grid max-w-xl gap-2"
      @submit.prevent="run('resolve')"
    >
      <label>独立复核处置<Textarea
          v-model:value="review"
          aria-label="独立复核处置"
          :maxlength="500"
/></label><label>复核凭据编号<Input
          v-model:value="reference"
          aria-label="复核凭据编号"
          :maxlength="160"
/></label><Button
        html-type="submit"
        :disabled="busy || !review.trim() || !reference.trim()"
      >
        签署独立复核
      </Button>
    </form>
    <p v-if="state.dispute.resolvedBy">
      独立复核人 #{{ state.dispute.resolvedBy }} ·
      {{ state.dispute.resolvedAt }} · {{ state.dispute.resolution }}（依据
      {{ state.dispute.sourceRef }}）
    </p>
  </section>
</template>
