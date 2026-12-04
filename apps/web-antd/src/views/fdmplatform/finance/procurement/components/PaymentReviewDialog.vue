<script setup lang="ts">
import type { ApprovalCustomization } from '#/api/fdmplatform/document-approval';
import type { ProcurementSetting } from '#/api/fdmplatform/procurement';
import type { ProcurementFinanceRecord } from '#/api/fdmplatform/procurement-finance';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  AutoComplete,
  Button,
  Input,
  Modal,
  Select,
} from 'ant-design-vue';

import { newIdempotencyKey } from '#/api/fdmplatform';
import { getProcurementSettings } from '#/api/fdmplatform/procurement';
import {
  getProcurementFinanceApprovalPreview,
  procurementFinanceAction,
  uploadProcurementFinanceFile,
} from '#/api/fdmplatform/procurement-finance';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';
import PostingMatchField from '#/views/fdmcaiwu/bank-account/modules/posting-match-field.vue';

import DocumentApprovalCustomizationControl from '../../../components/DocumentApprovalCustomizationControl.vue';
import FilePreviewButton from '../../../components/FilePreviewButton.vue';
import { errorText, money } from '../../../data';
import { documentLabel } from '../../../document-label';
import { localDate } from '../../../purchase/quotes/comparison';
import { payerAccountLabel, paymentMethods } from '../model';
import PaymentCashAccountField from './PaymentCashAccountField.vue';

/**
 * 将此前待财务审核的付款转入付款审批，保留实际付款资料和回单。
 */
const props = defineProps<{
  open: boolean;
  record?: ProcurementFinanceRecord;
}>();
const emit = defineEmits<{
  close: [];
  done: [record: ProcurementFinanceRecord];
  /** 回单已上传（确认前），让详情刷新附件 */
  uploaded: [];
}>();

const today = localDate();
const payers = ref<ProcurementSetting[]>([]);
const form = ref<{
  existingJournalEntryId?: number;
  paidAt?: string;
  payerAccount?: string;
  payerBankAccountId?: number;
  payerEntityId?: string;
  paymentMethod?: string;
  reason?: string;
}>({});
const files = ref<File[]>([]);
const saving = ref(false);
const approvalOpen = ref(false);
const approvalCustomization = ref<ApprovalCustomization>();
const error = ref('');
let key = newIdempotencyKey();
/** 本次办理中已上传回单后的单据版本 */
let version: number | undefined;

const amountText = computed(() =>
  money(props.record?.amount, props.record?.currency, '—'),
);
const payerCompanyId = computed(
  () =>
    payers.value.find((row) => row.id === form.value.payerEntityId)?.companyId,
);

watch(
  [() => props.open, () => props.record?.id],
  async () => {
    if (!props.open || !props.record) return;
    key = newIdempotencyKey();
    version = undefined;
    approvalOpen.value = false;
    approvalCustomization.value = undefined;
    error.value = '';
    files.value = [];
    form.value = {
      paidAt: props.record.paidAt ?? today,
      payerEntityId: props.record.payerEntityId,
      payerAccount: props.record.payerAccount,
      payerBankAccountId: props.record.payerBankAccountId,
      existingJournalEntryId: props.record.existingJournalEntryId,
      paymentMethod: props.record.paymentMethod,
    };
    try {
      payers.value = await getProcurementSettings('entities', {
        usage: 'PAY',
        active: true,
      });
    } catch (error_) {
      error.value = errorText(error_);
    }
  },
  { immediate: true },
);

function pickPayer(id: string) {
  if (form.value.payerEntityId === id) return;
  form.value.payerEntityId = id;
  form.value.existingJournalEntryId = undefined;
  if (!form.value.payerBankAccountId) {
    form.value.payerAccount = payerAccountLabel(
      payers.value.find((row) => row.id === id),
    );
  }
}
function selectBankAccount(id?: number) {
  form.value.payerBankAccountId = id;
  form.value.existingJournalEntryId = undefined;
}
function pickFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  files.value = [...files.value, ...(input.files ?? [])];
  input.value = '';
}
function pasteFiles(event: ClipboardEvent) {
  if (saving.value) return;
  const selected = takePastedFiles(event);
  if (selected.length > 0) files.value = [...files.value, ...selected];
}

function previewApproval() {
  if (props.record)
    return getProcurementFinanceApprovalPreview(props.record.id, 'APPROVE');
}

async function confirm() {
  const record = props.record;
  if (!record || saving.value || approvalOpen.value) return;
  if (!form.value.paidAt) error.value = '请填写实际付款日期';
  else if (form.value.paidAt > today) error.value = '付款日期不能晚于今天';
  else if (!form.value.payerEntityId) error.value = '请选择付款公司';
  else if (form.value.payerBankAccountId || form.value.payerAccount?.trim()) {
    error.value = '';
  } else {
    error.value = '请填写付款账户';
  }
  if (error.value) return;
  saving.value = true;
  try {
    // 回单先传到这笔付款下，再确认；传好的从待传列表移走，确认失败重试时不会重复上传
    version ??= record.version;
    while (files.value.length > 0) {
      const file = files.value[0]!;
      const uploaded = await uploadProcurementFinanceFile(record.id, file, {
        expectedVersion: version,
        idempotencyKey: newIdempotencyKey(),
      });
      version = uploaded.version;
      files.value.shift();
      emit('uploaded');
    }
    const value = await procurementFinanceAction(record.id, {
      action: 'APPROVE',
      expectedVersion: version,
      idempotencyKey: `${key}:approve`,
      ...(approvalCustomization.value
        ? { approvalCustomization: approvalCustomization.value }
        : {}),
      payload: {
        paidAt: form.value.paidAt,
        payerEntityId: form.value.payerEntityId,
        payerAccount: form.value.payerAccount?.trim(),
        payerBankAccountId: form.value.payerBankAccountId ?? null,
        existingJournalEntryId: form.value.existingJournalEntryId ?? null,
        paymentMethod: form.value.paymentMethod?.trim() || undefined,
        reason: form.value.reason?.trim() || undefined,
      },
    });
    emit('done', value);
  } catch (error_) {
    error.value = errorText(error_);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="documentLabel(record, '提交付款审批')"
    width="680px"
    :mask-closable="false"
    :closable="!saving && !approvalOpen"
    :keyboard="!saving && !approvalOpen"
    @cancel="!saving && !approvalOpen && emit('close')"
  >
    <div v-if="record" class="review">
      <div class="check">
        <div>
          <span>付款金额</span>
          <b class="amount">{{ amountText }}</b>
        </div>
        <div>
          <span>收款方</span>
          <b>{{ record.payeeName || '—' }}</b>
        </div>
        <div>
          <span>收款账户</span>
          <b>{{ record.payeeAccount || '—' }}</b>
        </div>
        <div>
          <span>采购填写的付款日期</span>
          <b>{{ record.paidAt || '—' }}</b>
        </div>
        <div v-if="record.remark" class="full">
          <span>备注</span>
          <b>{{ record.remark }}</b>
        </div>
      </div>
      <Alert
        type="info"
        show-icon
        message="核对付款资料后提交审批。审批通过后计入已付，并按付款日期冻结汇率。"
      />
      <Alert v-if="error" type="error" show-icon :message="error" />
      <div class="sheet">
        <label>
          <span><em>*</em>实际付款日期</span>
          <Input v-model:value="form.paidAt" type="date" :max="today" />
        </label>
        <label>
          <span>付款分类</span>
          <AutoComplete
            v-model:value="form.paymentMethod"
            :options="paymentMethods.map((value) => ({ value }))"
          />
        </label>
        <label>
          <span><em>*</em>付款公司</span>
          <Select
            :value="form.payerEntityId"
            :options="
              payers.map((entry) => ({
                value: entry.id,
                label: entry.legalName ?? entry.name,
              }))
            "
            placeholder="选择付款公司"
            @update:value="(value) => pickPayer(String(value))"
          />
        </label>
        <label>
          <span><em>*</em>付款账户</span>
          <PaymentCashAccountField
            v-model:account-text="form.payerAccount"
            :account-id="form.payerBankAccountId"
            :company-id="payerCompanyId"
            :disabled="saving"
            :open="open"
            :payer-selected="!!form.payerEntityId"
            @update:account-id="selectBankAccount"
          />
        </label>
        <div v-if="open && form.payerBankAccountId" class="full">
          <PostingMatchField
            :account-id="form.payerBankAccountId"
            :amount="record.amount"
            :company-id="payerCompanyId"
            :currency="record.currency"
            :date="form.paidAt"
            :disabled="saving"
            :value="form.existingJournalEntryId"
            direction="EXPENSE"
            use-account-company
            @update:value="
              (id) => (form.existingJournalEntryId = id ?? undefined)
            "
          />
        </div>
        <div class="full files">
          <span>银行回单（选填，也可以之后补传）</span>
          <div :tabindex="saving ? undefined : 0" @paste="pasteFiles">
            <input
              type="file"
              multiple
              :disabled="saving"
              @change="pickFiles"
            />
            <p class="text-xs text-muted-foreground">{{ FILE_PASTE_HINT }}</p>
            <ul v-if="files.length > 0">
              <li v-for="(file, index) in files" :key="`${file.name}-${index}`">
                <FilePreviewButton
                  show-name
                  size="small"
                  :disabled="saving"
                  :name="file.name"
                  :file="file"
                />
                <Button
                  type="link"
                  size="small"
                  :disabled="saving"
                  @click="files.splice(index, 1)"
                >
                  移除
                </Button>
              </li>
            </ul>
          </div>
        </div>
        <label class="full">
          <span>审核意见</span>
          <Input.TextArea
            v-model:value="form.reason"
            :rows="2"
            placeholder="填写审核说明（选填）"
          />
        </label>
      </div>
      <DocumentApprovalCustomizationControl
        v-if="open"
        v-model="approvalCustomization"
        :disabled="saving"
        :existing="record.approvalCustomization"
        :preview="previewApproval"
        @visibility-change="approvalOpen = $event"
      />
    </div>
    <template #footer>
      <Button :disabled="saving" @click="emit('close')">取消</Button>
      <Button type="primary" :loading="saving" @click="confirm">
        提交付款审批
      </Button>
    </template>
  </Modal>
</template>

<style scoped>
.review {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.check {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  padding: 12px 14px;
  background: hsl(var(--accent));
  border-radius: 8px;
}

.check > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.check span,
.sheet span {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.check b {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.check .amount {
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}

.check .full,
.sheet .full {
  grid-column: 1 / -1;
}

.sheet {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}

.sheet label,
.files {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.files ul {
  padding-left: 18px;
  margin: 4px 0 0;
}

em {
  margin-right: 2px;
  font-style: normal;
  color: hsl(var(--destructive));
}

@media (max-width: 640px) {
  .check,
  .sheet {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
