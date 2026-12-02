<script setup lang="ts">
import type { RehireReview, RehireStatus } from '#/api/fdmhrm/rehire';

import { computed, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button, Input, Select } from 'ant-design-vue';

import { getRehireReview, recordRehireDecision } from '#/api/fdmhrm/rehire';

const props = defineProps<{
  disabled?: boolean;
  employeeId?: number;
  exitCaseId?: number;
}>();
const emit = defineEmits<{ approved: [decisionId?: number] }>();
const { hasAccessByCodes } = useAccess();
const canReview = computed(() => hasAccessByCodes(['fdmhrm:lifecycle:manage']));
const condition = ref('');
const evidence = ref('');
const review = ref('');
const status = ref<RehireStatus>();
const view = ref<RehireReview>();
const adopted = ref(false);
const busy = ref(false);
const editing = ref(false);
const errorMessage = ref('');
const loading = ref(false);
const labels: Record<RehireStatus, string> = {
  PENDING: '待核',
  ELIGIBLE: '可返聘',
  CONDITIONAL: '附条件待复核',
  RESTRICTED: '限制返聘',
};
const latest = computed(() => view.value?.history[0]);
const requiresReview = computed(
  () =>
    view.value?.history.find((d) =>
      ['CONDITIONAL', 'ELIGIBLE'].includes(d.status),
    )?.status === 'CONDITIONAL',
);
let version = 0;
async function load() {
  const ticket = ++version;
  emit('approved', undefined);
  view.value = undefined;
  loading.value = true;
  errorMessage.value = '';
  editing.value = false;
  adopted.value = false;
  status.value = undefined;
  evidence.value = '';
  condition.value = '';
  review.value = '';
  try {
    const id = props.exitCaseId ?? props.employeeId;
    if (!id) return;
    const result = await getRehireReview(
      props.exitCaseId ? 'exit' : 'employee',
      id,
    );
    if (ticket === version) view.value = result;
  } catch (error) {
    if (ticket === version)
      errorMessage.value =
        error instanceof Error ? error.message : '最近离职及返聘资格暂无法核验';
  } finally {
    if (ticket === version) loading.value = false;
  }
}
watch(() => [props.employeeId, props.exitCaseId], load, {
  immediate: true,
  flush: 'sync',
});

async function save() {
  const data = view.value;
  const ticket = version;
  const decision = status.value;
  if (
    busy.value ||
    props.disabled ||
    !data ||
    !decision ||
    !evidence.value.trim()
  )
    return;
  if (
    (decision === 'CONDITIONAL' && !condition.value.trim()) ||
    (decision === 'ELIGIBLE' && requiresReview.value && !review.value.trim())
  ) {
    errorMessage.value = '请填写待核条件或条件已满足的复核依据';
    return;
  }
  busy.value = true;
  errorMessage.value = '';
  try {
    await recordRehireDecision({
      employeeId: data.employeeId,
      assignmentId: data.assignmentId,
      expectedVersion: latest.value?.version ?? 0,
      status: decision,
      evidenceRef: evidence.value.trim(),
      conditionText:
        decision === 'CONDITIONAL' ? condition.value.trim() : undefined,
      reviewRef:
        decision === 'ELIGIBLE' && review.value.trim()
          ? review.value.trim()
          : undefined,
    });
    if (ticket === version) await load();
  } catch (error) {
    if (ticket === version)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '资格核定未保存，请核对最新版本';
  } finally {
    busy.value = false;
  }
}
function adopt() {
  if (
    latest.value?.status !== 'ELIGIBLE' ||
    !view.value?.latestDeparture ||
    view.value.usedDecisionId ||
    editing.value
  )
    return;
  adopted.value = true;
  emit('approved', latest.value.id);
}
function edit() {
  editing.value = true;
  adopted.value = false;
  emit('approved', undefined);
}
</script>
<template>
  <section class="my-3 rounded border p-3" aria-label="返聘资格核定">
    <h3>返聘资格核定</h3>
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      type="warning"
      show-icon
    />
    <Button
      size="small"
      :loading="loading"
      :disabled="disabled || busy"
      @click="load"
    >
      重新核对离职与资格
    </Button>
    <template v-if="view">
      <p>
        末次工作日 {{ view.lastWorkDate }} · {{ view.companyName }} /
        {{ view.deptName }} / {{ view.postName }}
      </p>
      <p>
        {{
          view.exitCaseId
            ? `已办结离职单 #${view.exitCaseId}`
            : `历史离职任职段 #${view.assignmentId}，请依据留存档案人工核验。`
        }}
      </p>
      <p v-if="!latest">尚未核定，办理返聘前请人事登记依据。</p>
      <div v-for="d in view.history" :key="d.id" class="my-2">
        <strong>第 {{ d.version }} 版 · {{ labels[d.status] }}</strong>
        <span v-if="view.usedDecisionId === d.id"> · 返聘已采用</span>
        <p>
          批准依据 {{ d.evidenceRef }} · 经办人 #{{ d.decidedBy }} ·
          {{ d.decidedAt }}
        </p>
        <p v-if="d.conditionText">待核条件 {{ d.conditionText }}</p>
        <p v-if="d.reviewRef">复核依据 {{ d.reviewRef }}</p>
      </div>
      <template v-if="view.latestDeparture && !view.usedDecisionId">
        <Button
          v-if="employeeId && latest?.status === 'ELIGIBLE' && !editing"
          :disabled="disabled || adopted || busy"
          @click="adopt"
        >
          {{ adopted ? '已采用本版资格' : '采用此放行版本' }}
        </Button>
        <Button
          v-if="canReview && !editing"
          :disabled="disabled || busy"
          @click="edit"
        >
          登记资格新版本
        </Button>
        <div v-if="editing && canReview" class="mt-2 grid gap-2">
          <label>人事核定结论<Select
              v-model:value="status"
              :disabled="disabled || busy"
              class="w-full"
              :options="
                Object.entries(labels).map(([value, label]) => ({
                  value,
                  label,
                }))
              "
          /></label>
          <label>核准依据或档号<Input
              v-model:value="evidence"
              :disabled="disabled || busy"
              :maxlength="160"
          /></label>
          <label v-if="status === 'CONDITIONAL'">待核条件<Input
              v-model:value="condition"
              :disabled="disabled || busy"
              :maxlength="300"
          /></label>
          <label v-if="status === 'ELIGIBLE' && requiresReview">条件复核依据<Input
              v-model:value="review"
              :disabled="disabled || busy"
              :maxlength="160"
          /></label>
          <Button
            :disabled="disabled || busy || !status || !evidence.trim()"
            @click="save"
          >
            保存人工核定
          </Button>
        </div>
      </template>
    </template>
  </section>
</template>
