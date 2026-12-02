<script setup lang="ts">
import type {
  FundingApproval,
  RequisitionFunding,
} from '#/api/fdmhrm/requisition-funding';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import {
  getFundingHistory,
  getRequisitionFunding,
  saveRequisitionFunding,
} from '#/api/fdmhrm/requisition-funding';
const props = defineProps<{ id: number }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const amount = ref('');
const currency = ref('');
const data = ref<RequisitionFunding>();
const evidence = ref('');
const mode = ref<'AMOUNT' | 'EXEMPT'>();
const over = ref('');
const busy = ref(false);
const errorMessage = ref('');
const notice = ref('');
const history = ref<FundingApproval[]>();
const editable = computed(() => data.value?.status === 'DRAFT');
const exception = computed(
  () =>
    !!data.value &&
    (data.value.planId === null ||
      data.value.planId === undefined ||
      data.value.available === null ||
      data.value.available === undefined ||
      data.value.available < data.value.headcount),
);
const options = [
  { value: 'AMOUNT', label: '已批准预算' },
  { value: 'EXEMPT', label: '企业批准豁免预算' },
];
let serial = 0;
function show(next: RequisitionFunding) {
  data.value = next;
  mode.value = next.budgetMode ?? undefined;
  amount.value =
    next.amount === null || next.amount === undefined
      ? ''
      : String(next.amount);
  currency.value = next.currency ?? '';
  evidence.value = next.budgetRef ?? '';
  over.value = next.overPlanRef ?? '';
}
async function load() {
  const id = props.id;
  const version = ++serial;
  data.value = undefined;
  history.value = undefined;
  busy.value = true;
  errorMessage.value = '';
  notice.value = '';
  try {
    const next = await getRequisitionFunding(id);
    if (version === serial) show(next);
  } catch (error) {
    if (version === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '编制与预算依据读取失败';
  } finally {
    if (version === serial) busy.value = false;
  }
}
watch(() => props.id, load, { immediate: true, flush: 'sync' });
onBeforeUnmount(() => {
  ++serial;
});
async function loadHistory() {
  if (busy.value || !data.value) return;
  const version = ++serial;
  busy.value = true;
  errorMessage.value = '';
  try {
    const rows = await getFundingHistory(props.id);
    if (version === serial) history.value = rows;
  } catch (error) {
    if (version === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '历史核准依据读取失败';
  } finally {
    if (version === serial) busy.value = false;
  }
}
async function save() {
  const row = data.value;
  if (!row || !editable.value || busy.value) return;
  errorMessage.value = '';
  notice.value = '';
  if (!mode.value || !evidence.value.trim()) {
    errorMessage.value = '请选择预算处理方式并填写对应的批准档号';
    return;
  }
  const code = currency.value.trim().toUpperCase();
  const money = amount.value.trim();
  if (
    mode.value === 'AMOUNT' &&
    (!/^\d{1,16}(\.\d{1,2})?$/.test(money) ||
      !/[1-9]/.test(money) ||
      !/^[A-Z]{3}$/.test(code))
  ) {
    errorMessage.value = '请填写有效预算金额（最多两位小数）和三位币种代码';
    return;
  }
  if (exception.value && !over.value.trim()) {
    errorMessage.value = '需要企业批准的编外或超编依据档号';
    return;
  }
  const id = props.id;
  const version = ++serial;
  busy.value = true;
  try {
    await saveRequisitionFunding(id, {
      expectedRevision: row.revision,
      planId: row.planId,
      budgetMode: mode.value,
      amount: mode.value === 'AMOUNT' ? money : undefined,
      currency: mode.value === 'AMOUNT' ? code : undefined,
      budgetRef: evidence.value.trim(),
      overPlanRef: over.value.trim() || undefined,
    });
    if (version !== serial) return;
    notice.value = '已保存本次用人依据。';
    history.value = undefined;
    emit('saved');
    const next = await getRequisitionFunding(id);
    if (version === serial) show(next);
  } catch (error) {
    if (version === serial)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '资料保存或刷新失败，请重新读取并核对版本';
  } finally {
    if (version === serial) busy.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    title="用人申请的编制与预算"
    width="min(600px,100vw)"
    @close="emit('close')"
  >
    <Button size="small" :loading="busy" @click="load">重新读取</Button>
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      type="error"
      class="my-2"
      show-icon
    />
    <Alert
      v-if="notice"
      :message="notice"
      type="success"
      class="my-2"
      show-icon
    />
    <template v-if="data">
      <p class="mt-3">
        目标到岗日 {{ data.targetDate }}，本申请 {{ data.headcount }} 人。
      </p>
      <p>
        目标日编制 {{ data.positions ?? '尚未核准' }}，在岗占用
        {{ data.occupied }} 人，其他用人申请占用 {{ data.reserved }} 人，剩余
        {{ data.available ?? '待核' }}。
      </p>
      <p>
        目标日适用编制版本 {{ data.planId ?? '待核准' }} · 本申请登记版本
        {{ data.recordedPlanId ?? '待登记' }}。
      </p>
      <template v-if="editable">
        <FormItem label="预算处理">
          <Select
            v-model:value="mode"
            placeholder="选择企业批准的方式"
            :options="options"
            :disabled="busy"
          />
        </FormItem>
        <Space v-if="mode === 'AMOUNT'" wrap>
          <FormItem label="本申请批准的总预算">
            <Input
              v-model:value="amount"
              inputmode="decimal"
              :disabled="busy"
            />
          </FormItem>
          <FormItem label="币种代码">
            <Input
              v-model:value="currency"
              placeholder="如 CNY"
              :maxlength="3"
              :disabled="busy"
            />
          </FormItem>
        </Space>
        <FormItem label="预算或预算豁免批准档号">
          <Input v-model:value="evidence" :maxlength="120" :disabled="busy" />
        </FormItem>
        <FormItem label="编外或超编批准档号">
          <Input
            v-model:value="over"
            :placeholder="exception ? '本次需求须提供' : '如已取得可填写'"
            :maxlength="120"
            :disabled="busy"
          />
        </FormItem>
        <Button type="primary" :loading="busy" @click="save">
          保存用人依据
        </Button>
      </template>
      <p
        v-if="
          data.needsRecording && ['SUBMITTED', 'APPROVED'].includes(data.status)
        "
      >
        本申请缺少当前编制或预算依据。在用人申请中退回修改，再登记并重新核准。
      </p>
      <Button size="small" :loading="busy" @click="loadHistory">
        查看用人依据版本
      </Button>
      <p v-if="history && !history.length">尚无已登记的版本。</p>
      <div v-for="r in history" :key="r.revision" class="mt-2 border-t pt-2">
        <strong>版本 {{ r.revision }} · {{ r.targetDate }} ·
          {{ r.headcount }} 人</strong>
        <p>
          {{
            r.budgetMode === 'EXEMPT'
              ? '预算豁免'
              : `${r.amount} ${r.currency}`
          }}，依据 {{ r.budgetRef
          }}<span v-if="r.overPlanRef">，编外依据 {{ r.overPlanRef }}</span>。
        </p>
        <p v-if="r.approvedBy">
          核准人 #{{ r.approvedBy }}，当时编制
          {{ r.approvedPositions ?? '无编制版' }}、在岗
          {{ r.approvedOccupied ?? '待核' }}、其他需求预留
          {{ r.approvedReserved ?? '待核' }}。
        </p>
        <p v-else>经办人 #{{ r.recordedBy }} 登记，尚无独立核准记录。</p>
        <span v-if="r.retired">此版本已停止使用</span>
      </div>
      <template v-if="!editable">
        <p>
          预算
          {{
            data.budgetMode === 'AMOUNT'
              ? `${String(data.amount)} ${data.currency}`
              : data.budgetMode === 'EXEMPT'
                ? '已登记预算豁免'
                : '历史资料待核'
          }}
          · 批准档号 {{ data.budgetRef || '无记录' }}
        </p>
        <p>
          编外或超编依据 {{ data.overPlanRef || '无记录'
          }}<span v-if="data.approvedBy">
            · 核准经办人 #{{ data.approvedBy }}</span>
        </p>
      </template>
    </template>
  </Drawer>
</template>
