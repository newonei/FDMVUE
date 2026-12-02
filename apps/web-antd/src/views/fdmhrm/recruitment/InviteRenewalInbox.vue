<script setup lang="ts">
import type { RenewalRow, RenewalState } from '#/api/fdmhrm/invite-renewal';

import { onBeforeUnmount, ref, watch } from 'vue';

import { useAppConfig } from '@vben/hooks';

import { Button, Input, Pagination } from 'ant-design-vue';

import {
  getRenewals,
  issueRenewal,
  reviewRenewal,
} from '#/api/fdmhrm/invite-renewal';

import { invitationAddress } from './invitation-link';
const props = defineProps<{
  companyId?: number;
  deptId?: number;
  revision: number;
}>();
const emit = defineEmits<{ reschedule: [row: RenewalRow] }>();
const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
const labels: Record<RenewalState, string> = {
  PENDING: '待核验',
  VERIFIED: '已核验待办理',
  CLOSED: '已关闭',
  ISSUED: '已生成回执',
  STALE: '原邀约已变更',
};
const page = ref(1);
const rows = ref<RenewalRow[]>([]);
const state = ref<RenewalState>('PENDING');
const total = ref(0);
const basisRef = ref('');
const decision = ref<'CLOSE' | 'VERIFY'>('VERIFY');
const note = ref('');
const selected = ref<number>();
const address = ref('');
const busy = ref(false);
const message = ref('');
const writing = ref(false);
let context = 0;
let read = 0;
function clearForm() {
  selected.value = undefined;
  basisRef.value = '';
  note.value = '';
  decision.value = 'VERIFY';
}
function reset() {
  context++;
  read++;
  rows.value = [];
  total.value = 0;
  address.value = '';
  message.value = '';
  writing.value = false;
  clearForm();
}
function err(error: unknown) {
  return error instanceof Error ? error.message : '办理失败，请重试。';
}
async function load() {
  const seq = ++read;
  busy.value = true;
  try {
    const result = await getRenewals({
      status: state.value,
      companyId: props.companyId,
      deptId: props.deptId,
      pageNo: page.value,
      pageSize: 20,
    });
    if (read === seq) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error) {
    if (read === seq) {
      rows.value = [];
      total.value = 0;
      message.value = err(error);
    }
  } finally {
    if (read === seq) busy.value = false;
  }
}
watch(
  () => [props.companyId, props.deptId, props.revision, state.value],
  () => {
    reset();
    if (page.value === 1) void load();
    else page.value = 1;
  },
  { immediate: true, flush: 'sync' },
);
watch(
  page,
  () => {
    reset();
    void load();
  },
  { flush: 'sync' },
);
onBeforeUnmount(reset);
function choose(id: number) {
  clearForm();
  address.value = '';
  message.value = '';
  selected.value = id;
}
async function review() {
  if (
    writing.value ||
    !selected.value ||
    !basisRef.value.trim() ||
    !note.value.trim()
  )
    return;
  const exact = context;
  writing.value = true;
  message.value = '';
  address.value = '';
  try {
    await reviewRenewal(selected.value, {
      decision: decision.value,
      basisRef: basisRef.value.trim(),
      note: note.value.trim(),
    });
    if (exact !== context) return;
    clearForm();
    message.value = '核验结论已登记。';
    await load();
  } catch (error) {
    if (exact === context) message.value = err(error);
  } finally {
    if (exact === context) writing.value = false;
  }
}
async function issue(row: RenewalRow) {
  if (writing.value) return;
  const exact = context;
  writing.value = true;
  address.value = '';
  message.value = '';
  try {
    const result = await issueRenewal(row.id);
    if (exact !== context) return;
    if (result.state === 'ISSUED' && result.link) {
      address.value = invitationAddress(apiURL, result.link);
      message.value =
        '新回执已生成。请通过候选人原登记的渠道交付，并在场次中登记交付结果。';
    } else
      message.value =
        '这份申请已生成回执。如需再次办理，请从面试场次核对交付记录。';
    await load();
  } catch (error) {
    if (exact === context) message.value = err(error);
  } finally {
    if (exact === context) writing.value = false;
  }
}
</script>
<template>
  <section class="my-4 rounded border p-4" aria-label="重新邀约申请">
    <h3>重新邀约申请</h3>
    <label>申请状态
      <select
        v-model="state"
        aria-label="申请状态"
        class="rounded border px-2 py-1"
      >
        <option v-for="(label, value) in labels" :key="value" :value="value">
          {{ label }}
        </option>
      </select></label>
    <Button
      class="ml-2"
      :disabled="busy || writing"
      @click="
        reset();
        load();
      "
    >
      刷新申请
    </Button>
    <p v-if="message" role="status">{{ message }}</p>
    <label v-if="address">本次生成的候选人回执链接<Input
        :value="address"
        readonly
        aria-label="本次生成的候选人回执链接"
    /></label>
    <p v-if="busy">正在读取申请…</p>
    <p v-else-if="rows.length === 0">此状态下暂无可见申请。</p>
    <article v-for="r in rows" :key="r.id" class="mt-3 border-t pt-3">
      <strong>{{ r.candidateName }} · 第 {{ r.roundNo }} 轮</strong>
      <p>
        候选人 #{{ r.candidateId }} · 应聘 #{{ r.applicationId }} · 面试场次 #{{
          r.interviewId
        }}
        · 北京时间 {{ r.startAt }}
      </p>
      <p>申请于 {{ r.requestedAt }} · {{ labels[r.state] }}</p>
      <p v-if="r.reviewedBy">
        核验人 #{{ r.reviewedBy }} · {{ r.reviewedAt }} · 凭据
        {{ r.basisRef }} · {{ r.reviewNote }}
      </p>
      <p v-if="r.issuedBy">回执生成人 #{{ r.issuedBy }} · {{ r.issuedAt }}</p>
      <p v-if="r.replacementId">接续场次 #{{ r.replacementId }}</p>
      <Button
        v-if="r.state === 'PENDING' && selected !== r.id"
        :disabled="writing"
        @click="choose(r.id)"
      >
        核对原登记资料
      </Button>
      <form
        v-if="selected === r.id && r.state === 'PENDING'"
        class="grid gap-2"
        @submit.prevent="review"
      >
        <p>
          请通过候选人原登记的联系渠道或已授权的业务记录核对身份。只填写内部凭据编号与核验结论，避免填写联系方式和证件号码。
        </p>
        <label>处理结论
          <select v-model="decision" aria-label="处理结论">
            <option value="VERIFY">已独立核验，可办理邀约</option>
            <option value="CLOSE">关闭申请</option>
          </select></label>
        <label>内部核验凭据编号
          <input
            v-model="basisRef"
            class="rounded border px-2"
            maxlength="120"
            required
            aria-label="核验凭据编号"
        /></label>
        <label>核验或关闭原因
          <input
            v-model="note"
            class="rounded border px-2"
            maxlength="400"
            required
            aria-label="核验结论"
        /></label>
        <div>
          <button
            type="submit"
            class="rounded border px-3 py-1"
            :disabled="writing || !basisRef.trim() || !note.trim()"
          >
            登记核验结论
          </button>
          <Button :disabled="writing" @click="clearForm">取消</Button>
        </div>
      </form>
      <template v-if="r.state === 'VERIFIED'">
        <Button v-if="r.upcoming" :disabled="writing" @click="issue(r)">
          为原场生成新回执
        </Button>
        <p v-else>原定开始时间已到，请先改约到未来场次。</p>
        <Button :disabled="writing" @click="emit('reschedule', r)">
          改约到新场次
        </Button>
      </template>
    </article>
    <Pagination
      v-if="total > 20"
      v-model:current="page"
      :total="total"
      :page-size="20"
      :show-size-changer="false"
      class="mt-3"
    />
  </section>
</template>
