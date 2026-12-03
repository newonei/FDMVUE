<script setup lang="ts">
import type { PaymentForm } from '../model';

import type { ApprovalCustomization } from '#/api/fdmplatform/document-approval';
import type { ProcurementSetting } from '#/api/fdmplatform/procurement';
import type { ProcurementFinanceRecord } from '#/api/fdmplatform/procurement-finance';

import { computed, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Select,
} from 'ant-design-vue';
import BigNumber from 'bignumber.js';

import { newIdempotencyKey } from '#/api/fdmplatform/idempotency';
import { getProcurementSettings } from '#/api/fdmplatform/procurement';
import {
  PaymentRegistrationCancelledError,
  previewNewProcurementFinanceApproval,
  procurementFinanceAction,
  registerInvoicePayment,
  registerOrderPayment,
  registerOtherPayment,
} from '#/api/fdmplatform/procurement-finance';
import PostingMatchField from '#/views/fdmcaiwu/bank-account/modules/posting-match-field.vue';

import CreationAttachments from '../../../components/CreationAttachments.vue';
import DocumentApprovalCustomizationControl from '../../../components/DocumentApprovalCustomizationControl.vue';
import { errorText, receiptCurrencyOptions } from '../../../data';
import { documentLabel } from '../../../document-label';
import { localDate } from '../../../purchase/quotes/comparison';
import {
  payerAccountLabel,
  PAYMENT_AUDIT,
  paymentDefaults,
  paymentFormProblem,
  paymentMethods,
} from '../model';
import PaymentCashAccountField from './PaymentCashAccountField.vue';

/**
 * 登记付款记录（金智「付款记录」）：采购单每付一笔钱登记一张，分期付款就是登记多张。
 * 不经请款，提交后由财务审核，财务确认已付款才计入已付；有审核权限的财务可以勾选直接确认。
 * 银行回单可一起上传，也可以之后在付款记录里补。
 * 传了 record 是修改被退回（或草稿）的付款记录，保存后重新提交。
 * 传了 invoice 是付款发票「增加付款」：付款挂整张发票，不再选采购单（来源经发票查），
 * 带出发票金额、已付、剩余可付，本次付款不能超过剩余可付。
 * other 是其他付款：不挂采购单（集团内往来款、押金等），币种自选，不计入任何采购单已付。
 */
const props = defineProps<{
  /** 本单最多还能登记的金额（采购应付 − 已付 − 历史请款未付部分） */
  available?: unknown;
  contractId: string;
  currency?: string;
  /** 从付款发票增加付款；此时 contractId / orderId 不用 */
  invoice?: {
    amount: unknown;
    code?: string;
    id: string;
    invoiceNo?: string;
    orderCount?: number;
    paidAmount?: unknown;
    supplierName?: string;
    unpaidAmount?: unknown;
  };
  open: boolean;
  orderCode?: string;
  orderId: string;
  /** 其他付款：不挂采购单；此时 contractId / orderId 不用 */
  other?: boolean;
  /** 本单已有的付款记录，用来带入上一笔的付款公司和收款账户 */
  previous?: Array<Record<string, unknown>>;
  /** 修改被退回或草稿的付款记录，保存后重新提交 */
  record?: ProcurementFinanceRecord;
  /** 采购单数据参考（金智同款）：采购金额、已付、待审核、未付、已收票 */
  reference?: {
    invoiced?: unknown;
    orderAmount?: unknown;
    paid?: unknown;
    pending?: unknown;
    unpaid?: unknown;
  };
  supplierName?: string;
}>();
const emit = defineEmits<{
  close: [];
  saved: [record: ProcurementFinanceRecord];
}>();

const today = localDate();
const { hasAccessByCodes } = useAccess();
/** 财务可以不走审核，登记即确认已付款 */
const canConfirm = computed(() => hasAccessByCodes([PAYMENT_AUDIT]));
const confirmDirectly = ref(false);
const payers = ref<ProcurementSetting[]>([]);
const form = ref<PaymentForm>({});
const payerCompanyId = computed(
  () =>
    payers.value.find((row) => row.id === form.value.payerEntityId)?.companyId,
);
const files = ref<File[]>([]);
const saving = ref(false);
const approvalOpen = ref(false);
const approvalCustomization = ref<ApprovalCustomization>();
const error = ref('');
const otherCurrency = ref('CNY');
const currencyText = computed(() =>
  props.other ? otherCurrency.value : (props.currency ?? 'CNY'),
);
let editingRecord: ProcurementFinanceRecord | undefined;
let attempt:
  | undefined
  | {
      files: File[];
      fingerprint: string;
      key: string;
      updated?: ProcurementFinanceRecord;
    };

const referenceItems = computed(() => {
  const money = (input: unknown) => {
    const number = new BigNumber(String(input ?? ''));
    return number.isFinite() ? number : undefined;
  };
  const invoice = props.invoice;
  if (invoice) {
    const text = (input: unknown) => money(input)?.toFormat(2) ?? '—';
    return [
      {
        label: '供应商',
        text: invoice.supplierName ?? props.supplierName ?? '—',
      },
      { label: '付款发票', text: invoice.invoiceNo ?? '—' },
      { label: '发票金额', text: text(invoice.amount) },
      { label: '累计已付', text: text(invoice.paidAmount) },
      { label: '剩余可付', text: text(invoice.unpaidAmount) },
      { label: '来源采购单', text: `${invoice.orderCount ?? 1} 个` },
    ];
  }
  const value = props.reference;
  if (!value) return [];
  const order = money(value.orderAmount);
  const invoiced = money(value.invoiced) ?? new BigNumber(0);
  return [
    { label: '采购金额', value: order },
    { label: '已付款金额', value: money(value.paid) },
    ...(money(value.pending)?.gt(0)
      ? [{ label: '待财务审核', value: money(value.pending) }]
      : []),
    { label: '未付款金额', value: money(value.unpaid) },
    { label: '已收票额', value: invoiced },
    { label: '未收票额', value: order?.minus(invoiced) },
  ].map((item) => ({
    label: item.label,
    text: item.value === undefined ? '—' : item.value.toFormat(2),
  }));
});
const limit = computed(() => {
  const value = new BigNumber(String(props.available ?? ''));
  return value.isFinite() ? value : undefined;
});

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    attempt = undefined;
    approvalCustomization.value = undefined;
    approvalOpen.value = false;
    error.value = '';
    files.value = [];
    otherCurrency.value = 'CNY';
    confirmDirectly.value = false;
    const record = props.record;
    editingRecord = record;
    form.value = record
      ? {
          amount:
            record.amount === undefined ? undefined : String(record.amount),
          paidAt: record.paidAt ?? today,
          payerEntityId: record.payerEntityId,
          payerAccount: record.payerAccount,
          payerBankAccountId: record.payerBankAccountId,
          existingJournalEntryId: record.existingJournalEntryId,
          paymentMethod: record.paymentMethod,
          payeeName: record.payeeName,
          payeeAccount: record.payeeAccount,
          remark: record.remark,
          noInvoice: record.noInvoice,
        }
      : {
          ...paymentDefaults(props.previous ?? [], props.supplierName),
          paidAt: today,
          amount: limit.value?.gt(0) ? limit.value.toFixed(0) : undefined,
        };
    try {
      payers.value = await getProcurementSettings('entities', {
        usage: 'PAY',
        active: true,
      });
      if (!form.value.payerEntityId && payers.value.length === 1)
        pickPayer(payers.value[0]!.id);
    } catch (error_) {
      error.value = errorText(error_);
    }
  },
  { immediate: true },
);

function pickPayer(id: string) {
  if (form.value.payerEntityId === id) return;
  form.value.payerEntityId = id;
  form.value.payerBankAccountId = undefined;
  form.value.existingJournalEntryId = undefined;
  form.value.payerAccount = payerAccountLabel(
    payers.value.find((row) => row.id === id),
  );
}

function selectBankAccount(id?: number) {
  form.value.payerBankAccountId = id;
  form.value.existingJournalEntryId = undefined;
}
function paymentFields() {
  return {
    amount: form.value.amount!,
    paidAt: form.value.paidAt!,
    payerEntityId: form.value.payerEntityId!,
    payerAccount: form.value.payerAccount?.trim() ?? '',
    payerBankAccountId: form.value.payerBankAccountId,
    existingJournalEntryId: form.value.payerBankAccountId
      ? form.value.existingJournalEntryId
      : undefined,
    paymentMethod: form.value.paymentMethod?.trim() || undefined,
    payeeName: form.value.payeeName!.trim(),
    payeeAccount: form.value.payeeAccount?.trim() || undefined,
    remark: form.value.remark?.trim() || undefined,
  };
}
function editedPaymentPayload(
  record: ProcurementFinanceRecord,
  fields: Record<string, unknown>,
) {
  return {
    ...fields,
    name: record.name,
    sourceType: record.sourceType,
    contractId: record.invoiceId ? undefined : record.contractId || undefined,
    orderId: record.invoiceId ? undefined : record.orderId,
    invoiceId: record.invoiceId,
    batchNo: record.batchNo,
    noInvoice: form.value.noInvoice || undefined,
    evidenceRefs: (record.evidenceRefs as string[] | undefined) ?? [],
  };
}
function previewApproval() {
  error.value = paymentFormProblem(form.value, today, props.available);
  if (error.value) return;
  const fields = paymentFields();
  let payload;
  if (editingRecord) payload = editedPaymentPayload(editingRecord, fields);
  else if (props.invoice)
    payload = {
      ...fields,
      invoiceId: props.invoice.id,
      sourceType: 'PURCHASE_INVOICE',
    };
  else
    payload = {
      ...fields,
      orderId: props.orderId,
      contractId:
        props.contractId === 'standalone' ? undefined : props.contractId,
      sourceType: 'PURCHASE_ORDER',
    };
  return previewNewProcurementFinanceApproval('PAYMENT', payload);
}
/** 修改被退回的付款：保存表单和新附件后重新提交，保留原附件。 */
async function resubmit(
  record: ProcurementFinanceRecord,
  fields: Record<string, unknown>,
  mode: 'CONFIRM' | 'SUBMIT',
  current: NonNullable<typeof attempt>,
) {
  if (!current.updated) {
    current.updated = await procurementFinanceAction(
      record.id,
      {
        action: 'UPDATE',
        expectedVersion: record.version,
        idempotencyKey: `${current.key}:update`,
        payload: editedPaymentPayload(record, fields),
        ...(approvalCustomization.value
          ? { approvalCustomization: approvalCustomization.value }
          : {}),
      },
      current.files,
    );
    editingRecord = current.updated;
    files.value = [];
    current.files = files.value;
  }
  return procurementFinanceAction(record.id, {
    action: mode,
    expectedVersion: current.updated.version,
    idempotencyKey: `${current.key}:${mode.toLowerCase()}`,
    payload: {},
  });
}

async function save() {
  if (saving.value || approvalOpen.value) return;
  error.value = paymentFormProblem(form.value, today, props.available);
  if (error.value) return;
  saving.value = true;
  try {
    const fields = paymentFields();
    const mode =
      canConfirm.value && confirmDirectly.value ? 'CONFIRM' : 'SUBMIT';
    const fingerprint = JSON.stringify([
      fields,
      mode,
      otherCurrency.value,
      form.value.noInvoice,
      approvalCustomization.value,
    ]);
    if (attempt?.fingerprint !== fingerprint || attempt.files !== files.value) {
      attempt = { fingerprint, files: files.value, key: newIdempotencyKey() };
    }
    const { key } = attempt;
    let record: ProcurementFinanceRecord;
    if (editingRecord)
      record = await resubmit(editingRecord, fields, mode, attempt);
    else if (props.other)
      // 其他付款不走财务审核，登记即确认
      record = await registerOtherPayment(
        {
          ...fields,
          currency: otherCurrency.value,
          name: `${fields.paymentMethod ?? '其他付款'} · ${fields.payeeName}`,
          noInvoice: form.value.noInvoice || undefined,
        },
        key,
        attempt.files,
      );
    else if (props.invoice)
      record = await registerInvoicePayment(
        {
          ...fields,
          invoiceId: props.invoice.id,
          name: `${props.invoice.invoiceNo ?? '发票'} 付款`,
        },
        key,
        mode,
        attempt.files,
        ...(approvalCustomization.value ? [approvalCustomization.value] : []),
      );
    else
      record = await registerOrderPayment(
        {
          ...fields,
          contractId: props.contractId === 'standalone' ? '' : props.contractId,
          orderId: props.orderId,
          name: `${documentLabel({ subject: props.orderCode }, '采购单')} 付款`.trim(),
          noInvoice: form.value.noInvoice || undefined,
        },
        key,
        mode,
        attempt.files,
        ...(approvalCustomization.value ? [approvalCustomization.value] : []),
      );
    emit('saved', record);
  } catch (error_) {
    if (error_ instanceof PaymentRegistrationCancelledError) {
      attempt = undefined;
      error.value = errorText(error_.cause ?? error_);
    } else {
      if (!editingRecord && attempt?.files.length === 0) attempt = undefined;
      error.value = errorText(error_);
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="
      record
        ? documentLabel(record, '修改付款')
        : other
          ? '登记其他付款'
          : invoice
            ? `增加付款 · ${invoice.invoiceNo ?? '付款发票'}`
            : `登记付款${orderCode ? ` · ${documentLabel({ subject: orderCode }, '采购单')}` : ''}`
    "
    width="760px"
    :mask-closable="false"
    :closable="!saving && !approvalOpen"
    :keyboard="!saving && !approvalOpen"
    @cancel="!saving && !approvalOpen && emit('close')"
  >
    <div class="payment">
      <Alert
        type="info"
        show-icon
        :message="
          other
            ? '不挂采购单的付款，如集团内公司往来款、押金。只登记付款事实，不计入任何采购单的已付。'
            : invoice
              ? `付款针对整张发票，可以只付一部分，之后再增加付款。来源采购单跟随发票，不用重新选。提交后由财务审核付款。${
                  limit
                    ? `本次最多可付 ${currency ?? ''} ${limit.toFormat(2)}。`
                    : ''
                }`
              : `每付一笔钱登记一张付款记录，分期付款就登记多张。提交后由财务审核付款，财务确认已付款后才计入已付。${
                  limit
                    ? `本单还可登记 ${currency ?? ''} ${limit.toFormat(2)}。`
                    : ''
                }`
        "
      />
      <Alert v-if="error" type="error" :message="error" show-icon />
      <div v-if="referenceItems.length > 0" class="reference">
        <span class="reference-title">
          {{ invoice ? '发票数据参考' : '采购单数据参考' }}
        </span>
        <span v-for="item in referenceItems" :key="item.label">
          {{ item.label }}：<b>{{ item.text }}</b>
        </span>
      </div>
      <div class="sheet">
        <label v-if="other">
          <span><em>*</em>币种</span>
          <Select
            v-model:value="otherCurrency"
            :options="receiptCurrencyOptions()"
          />
        </label>
        <label>
          <span><em>*</em>付款金额（{{ currencyText }}）</span>
          <InputNumber
            v-model:value="form.amount"
            string-mode
            :min="0"
            :controls="false"
            style="width: 100%"
          />
        </label>
        <label>
          <span><em>*</em>付款日期（财务确认时填实际日期）</span>
          <Input v-model:value="form.paidAt" type="date" :max="today" />
        </label>
        <label>
          <span>付款分类</span>
          <AutoComplete
            v-model:value="form.paymentMethod"
            :options="paymentMethods.map((value) => ({ value }))"
            placeholder="公对公转账"
          />
        </label>
        <label>
          <span><em>*</em>所属公司（付款公司）</span>
          <Select
            :value="form.payerEntityId"
            :options="
              payers.map((entry) => ({
                value: entry.id,
                label: entry.legalName ?? entry.name,
              }))
            "
            placeholder="选择所属公司"
            @update:value="(value) => pickPayer(String(value))"
          />
        </label>
        <label class="wide">
          <span><em>*</em>付款方式（付款账户）</span>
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
        <div v-if="open && form.payerBankAccountId" class="wide">
          <PostingMatchField
            :account-id="form.payerBankAccountId"
            :amount="form.amount"
            :company-id="payerCompanyId"
            :currency="currencyText"
            :date="form.paidAt"
            :disabled="saving"
            :value="form.existingJournalEntryId"
            direction="EXPENSE"
            @update:value="
              (id) => (form.existingJournalEntryId = id ?? undefined)
            "
          />
        </div>
        <label>
          <span><em>*</em>收款方</span>
          <Input v-model:value="form.payeeName" />
        </label>
        <label class="wide">
          <span>收款账户信息</span>
          <Input
            v-model:value="form.payeeAccount"
            placeholder="开户行 + 账号；现金付款可不填"
          />
        </label>
        <label class="full">
          <span>备注</span>
          <Input v-model:value="form.remark" placeholder="如：首款 30%、尾款" />
        </label>
        <label v-if="!invoice && !record?.invoiceId">
          <span><em>*</em>是否收票</span>
          <Select
            :value="form.noInvoice ? 'NONE' : 'PENDING'"
            :options="[
              { value: 'PENDING', label: '未收票（之后登记付款发票）' },
              { value: 'NONE', label: '无需发票' },
            ]"
            @update:value="(value) => (form.noInvoice = value === 'NONE')"
          />
        </label>
      </div>
      <CreationAttachments
        v-if="open"
        v-model:files="files"
        :disabled="saving"
        title="银行回单 / 付款附件（选填）"
      />
      <DocumentApprovalCustomizationControl
        v-if="open && !other"
        v-model="approvalCustomization"
        :disabled="saving"
        :existing="record?.approvalCustomization"
        :preview="previewApproval"
        @visibility-change="approvalOpen = $event"
      />
    </div>
    <template #footer>
      <Checkbox
        v-if="canConfirm"
        v-model:checked="confirmDirectly"
        class="direct"
        :disabled="saving"
      >
        我是财务，已转账，直接确认已付款
      </Checkbox>
      <Button :disabled="saving" @click="emit('close')">取消</Button>
      <Button type="primary" :loading="saving" @click="save">
        {{ confirmDirectly && canConfirm ? '确认已付款' : '提交财务审核' }}
      </Button>
    </template>
  </Modal>
</template>

<style scoped>
.payment {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.direct {
  float: left;
  margin-top: 5px;
}

.sheet {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 14px;
}

.sheet label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  font-size: 13px;
}

.sheet span {
  color: hsl(var(--muted-foreground));
}

.sheet .wide {
  grid-column: span 2;
}

.sheet .full {
  grid-column: 1 / -1;
}

.reference {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 8px 12px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
  background: hsl(var(--accent));
  border-radius: 6px;
}

.reference b {
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
}

.reference-title {
  color: hsl(var(--foreground));
}

em {
  margin-right: 2px;
  font-style: normal;
  color: hsl(var(--destructive));
}

@media (max-width: 760px) {
  .sheet {
    grid-template-columns: minmax(0, 1fr);
  }

  .sheet .wide {
    grid-column: auto;
  }
}
</style>
