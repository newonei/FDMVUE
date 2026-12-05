<script setup lang="ts">
import type { ReimbursementLine } from './reimbursement-form';

import type {
  ExpenseContext,
  ExpenseInvoiceRecognition,
  ExpensePaymentAccount,
  ExpenseSourceRow,
} from '#/api/fdmplatform/expense';
import type {
  ProcurementFinanceFile,
  ProcurementFinanceRecord,
  ProcurementFinanceType,
} from '#/api/fdmplatform/procurement-finance';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { formatDate } from '@vben/utils';

import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Tag,
  Textarea,
} from 'ant-design-vue';

import { newIdempotencyKey } from '#/api/fdmplatform';
import {
  getExpenseContext,
  getExpensePaymentAccounts,
  getExpenseSource,
  recognizeExpenseInvoices,
} from '#/api/fdmplatform/expense';
import { downloadProcurementFinanceFile } from '#/api/fdmplatform/procurement-finance';
import {
  ATTACHMENT_FORMAT_TEXT,
  ATTACHMENT_LIMIT_TEXT,
  attachmentSize,
  REIMBURSEMENT_ATTACHMENT_ACCEPT,
  submissionFilesError,
} from '#/api/fdmplatform/submission-files';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';

import FilePreviewButton from '../../../components/FilePreviewButton.vue';
import { errorText, expenseCategories } from '../../../data';
import { documentLabel } from '../../../document-label';
import { currencyOptions } from '../../../products/model';
import { downloadBlob } from '../../../purchase/manage/model';
import { reimbursementGroupLabels } from '../reimbursements/groups';
import ExpenseSourcePicker from './ExpenseSourcePicker.vue';
import {
  appendReimbursementInvoices,
  copyReimbursementLine,
  EXPENSE_INVOICE_ACCEPT,
  expenseInvoiceFilesError,
  localDate,
  pendingFileKey,
  reimbursementDraft,
  reimbursementFiles,
  reimbursementLine,
  reimbursementPayload,
  reimbursementTotal,
  validateReimbursement,
} from './reimbursement-form';

const props = defineProps<{
  context?: Record<string, unknown>;
  files: ProcurementFinanceFile[];
  pendingFilesCount?: number;
  record?: ProcurementFinanceRecord;
  saving: boolean;
  type?: ProcurementFinanceType;
}>();
const emit = defineEmits<{
  pendingFiles: [files: File[]];
  recognizingInvoices: [active: boolean];
  save: [payload: Record<string, unknown>];
  submit: [payload: Record<string, unknown>];
}>();
const sections = [
  { key: 'basic', label: '基本信息' },
  { key: 'expenses', label: '费用明细' },
  { key: 'vouchers', label: '报销凭证' },
  { key: 'payment', label: '收款与说明' },
  { key: 'approval', label: '审批流程' },
] as const;
type ExpenseSource = Pick<ReimbursementLine, 'contractId' | 'orderId'>;

const root = ref<HTMLElement>();
const invoiceInput = ref<HTMLInputElement>();
const recognizingInvoices = ref(false);
const saving = computed(() => props.saving || recognizingInvoices.value);
const invoiceNotice = ref<{
  message: string;
  type: 'error' | 'success' | 'warning';
}>();
let invoiceRequest: AbortController | undefined;
const lineDetail = ref<{ key: string; kind: 'source' | 'voucher' }>();
const form = reactive(reimbursementDraft({}, newIdempotencyKey));
const me = ref<ExpenseContext>();
const reimbursementGroup = computed(() =>
  props.record
    ? (props.record.reimbursementGroup ?? 'GENERAL')
    : me.value?.reimbursementGroup,
);
const requiresContract = computed(
  () => reimbursementGroup.value === 'CONTRACT',
);
const pageError = ref('');
const lookupError = ref('');
const loadingOptions = ref(false);
const paymentAccounts = ref<ExpensePaymentAccount[]>([]);
const accountState = ref<'failed' | 'idle' | 'loading' | 'ready'>('idle');
const reloadAccounts = ref(0);
const errorField = ref('');
const baseline = ref('');
const pickerKey = ref<string>();
const pickerType = ref<'CONTRACT' | 'ORDER'>('CONTRACT');
const pickerOpen = ref(false);
const sourceLabels = reactive<Record<string, string>>({});
const productChoices = reactive<
  Record<string, { label: string; value: string }[]>
>({});
const total = computed(() => reimbursementTotal(form));
const categoryOptions = expenseCategories.filter(
  ({ value }) => value !== 'PURCHASE',
);
const pending = computed(() => reimbursementFiles(form));
const attachmentCount = computed(() =>
  form.expenses.reduce((count, line) => count + voucherCount(line), 0),
);
const filesById = computed(
  () => new Map(props.files.map((file) => [file.id, file])),
);
const applicant = computed(() =>
  props.record
    ? String(props.record.applicantName ?? `用户 #${props.record.createdBy}`)
    : (me.value?.userName ?? '当前账号'),
);
const applicantDept = computed(() =>
  props.record
    ? String(props.record.applicantDeptName ?? '')
    : (me.value?.departmentName ?? ''),
);
const applicationDate = computed(() =>
  formatDate(props.record?.createdAt ?? localDate()),
);
const selectedPayer = computed(() =>
  me.value?.payers?.find(({ id }) => id === form.payerEntityId),
);
const payerUnavailable = computed(
  () => !!form.payerEntityId && !!me.value?.payers && !selectedPayer.value,
);
const payerOptions = computed(() => {
  const options = (me.value?.payers ?? []).map(({ id, name }) => ({
    label: name,
    value: id,
    disabled: false,
  }));
  if (form.payerEntityId && !selectedPayer.value)
    options.push({
      label: props.record?.payerSnapshot?.name || '已选付款公司',
      value: form.payerEntityId,
      disabled: true,
    });
  return options;
});
const selectedAccount = computed(() =>
  paymentAccounts.value.find(({ id }) => id === form.payerBankAccountId),
);
const accountUnavailable = computed(
  () =>
    accountState.value === 'ready' &&
    !!form.payerBankAccountId &&
    !selectedAccount.value,
);
const accountOptions = computed(() => {
  const options = paymentAccounts.value.map((account) => ({
    label: [
      account.name,
      account.bankName === account.name ? undefined : account.bankName,
      account.accountNumberTail ? `尾号 ${account.accountNumberTail}` : '',
      account.currency,
    ]
      .filter(Boolean)
      .join(' · '),
    value: account.id,
    disabled: false,
  }));
  if (form.payerBankAccountId && !selectedAccount.value)
    options.push({
      label: form.payerAccount || '已选付款账户',
      value: form.payerBankAccountId,
      disabled: true,
    });
  return options;
});
const payerHint = computed(() => {
  if (payerUnavailable.value) return '原付款公司已不可选，请重新选择。';
  if (me.value?.payers?.length === 0) return '当前暂无可选付款公司。';
  return undefined;
});
const accountHint = computed(() => {
  if (accountUnavailable.value) return '原付款账户已不可选，请改选或清空。';
  if (accountState.value === 'failed') return '付款账户加载失败。';
  if (accountState.value === 'ready' && paymentAccounts.value.length === 0)
    return '该公司暂无可选账户，可由财务在登记付款时选择。';
  return undefined;
});

function pickPayer(value: unknown) {
  const id = typeof value === 'string' ? value : '';
  if (form.payerEntityId === id) return;
  form.payerEntityId = id;
  form.payerBankAccountId = undefined;
  form.payerAccount = '';
}
function pickAccount(value: unknown) {
  form.payerBankAccountId = paymentAccounts.value.find(
    ({ id }) => id === value,
  )?.id;
  form.payerAccount = '';
}

watch(
  [() => selectedPayer.value?.id, reloadAccounts],
  async ([payerId], _previous, onCleanup) => {
    paymentAccounts.value = [];
    accountState.value = payerId ? 'loading' : 'idle';
    if (!payerId) return;

    let current = true;
    onCleanup(() => {
      current = false;
    });
    try {
      const accounts = await getExpensePaymentAccounts(payerId);
      if (!current) return;
      paymentAccounts.value = accounts;
      accountState.value = 'ready';
    } catch {
      if (current) accountState.value = 'failed';
    }
  },
  { immediate: true },
);
function fingerprint() {
  return JSON.stringify({
    payload: payload(),
    files: pending.value.map(pendingFileKey),
  });
}
function payload() {
  return reimbursementPayload(form);
}
function pendingAttachments() {
  return [...pending.value];
}
function isDirty() {
  return fingerprint() !== baseline.value;
}
function markSaved() {
  baseline.value = fingerprint();
}
function sourceKey(line: ExpenseSource) {
  return line.orderId
    ? `order:${line.contractId}:${line.orderId}`
    : `contract:${line.contractId}`;
}
function sourceLabel(line: ExpenseSource) {
  return sourceLabels[sourceKey(line)] || '已关联单据';
}
function voucherCount(line: ReimbursementLine) {
  return line.evidenceRefs.length + line.pendingFiles.length;
}
function showsDetail(line: ReimbursementLine, kind: 'source' | 'voucher') {
  return (
    lineDetail.value?.key === line.localKey && lineDetail.value.kind === kind
  );
}
function detailId(line: ReimbursementLine, kind: 'source' | 'voucher') {
  return `expense-${line.localKey}-${kind}`;
}
async function toggleDetail(
  line: ReimbursementLine,
  kind: 'source' | 'voucher',
) {
  if (showsDetail(line, kind)) {
    lineDetail.value = undefined;
    return;
  }
  await showDetail(line, kind);
}
async function showDetail(line: ReimbursementLine, kind: 'source' | 'voucher') {
  lineDetail.value = { key: line.localKey, kind };
  await nextTick();
  root.value
    ?.querySelector(`#${CSS.escape(detailId(line, kind))}`)
    ?.scrollIntoView?.({ block: 'nearest' });
}
function goToSection(key: (typeof sections)[number]['key']) {
  const target = root.value?.querySelector<HTMLElement>(
    `[data-expense-section="${key}"]`,
  );
  target?.scrollIntoView?.({ block: 'start' });
  target?.focus({ preventScroll: true });
}
function productOptions(line: ExpenseSource) {
  return productChoices[sourceKey(line)] ?? [];
}
async function loadSource(line: ExpenseSource) {
  if (!line.contractId) return;
  const key = sourceKey(line);
  if (productChoices[key]) return;
  try {
    const source = await getExpenseSource(line.contractId, line.orderId);
    sourceLabels[key] = documentLabel(
      { name: source.label },
      line.orderId ? '已关联采购单' : '已关联合同',
    );
    productChoices[key] = source.products;
  } catch (error) {
    pageError.value = errorText(error);
  }
}
/** 新单带出申请人和上次的收款信息，大多数人不用再填。 */
function applyPayeeDefaults() {
  if (props.record || !me.value) return;
  const wasClean = !isDirty();
  form.advanceUserName ||= me.value.userName;
  form.payeeName ||= me.value.lastPayee?.payeeName || me.value.userName;
  form.payeeAccount ||= me.value.lastPayee?.payeeAccount || '';
  if (wasClean) markSaved();
}
async function loadOptions() {
  loadingOptions.value = true;
  lookupError.value = '';
  try {
    me.value = await getExpenseContext();
    applyPayeeDefaults();
  } catch (error) {
    lookupError.value = `基础资料加载失败：${errorText(error)}`;
  }
  loadingOptions.value = false;
}
watch(
  () => [props.record, props.context],
  () => {
    cancelInvoiceRecognition();
    Object.assign(
      form,
      reimbursementDraft(
        props.record ?? props.context ?? {},
        newIdempotencyKey,
      ),
    );
    pageError.value = '';
    errorField.value = '';
    lineDetail.value = undefined;
    markSaved();
    const sources = new Map(
      [form, ...form.expenses].map((source) => [sourceKey(source), source]),
    );
    for (const source of sources.values()) void loadSource(source);
    applyPayeeDefaults();
  },
  { immediate: true },
);
watch(pending, (files) => emit('pendingFiles', files), { immediate: true });
onMounted(loadOptions);
onBeforeUnmount(cancelInvoiceRecognition);
async function addLine() {
  const line = reimbursementLine(newIdempotencyKey(), {
    contractId: form.contractId,
    orderId: form.orderId,
  });
  form.expenses.push(line);
  lineDetail.value = undefined;
  void loadSource(line);
  await focusField(`line-${line.localKey}-date`);
}
async function duplicate(index: number) {
  const line = form.expenses[index];
  if (!line) return;
  const copy = copyReimbursementLine(line, newIdempotencyKey());
  form.expenses.splice(index + 1, 0, copy);
  await focusField(`line-${copy.localKey}-amount`);
}
function removeLine(index: number) {
  const [line] = form.expenses.splice(index, 1);
  if (!line) return;
  if (lineDetail.value?.key === line.localKey) lineDetail.value = undefined;
  if (errorField.value.startsWith(`line-${line.localKey}-`)) {
    errorField.value = '';
    pageError.value = '';
  }
}
function openPicker(type: 'CONTRACT' | 'ORDER', line?: ReimbursementLine) {
  pickerKey.value = line?.localKey;
  pickerType.value = type;
  pickerOpen.value = true;
}
async function selectedSource(row: ExpenseSourceRow) {
  pickerOpen.value = false;
  const line = form.expenses.find(
    (entry) => entry.localKey === pickerKey.value,
  );
  if (pickerKey.value && !line) return;
  const source = { contractId: row.contractId, orderId: row.orderId ?? '' };
  const expenses = line
    ? [line]
    : form.expenses.filter((entry) => !entry.contractId);
  if (!line) Object.assign(form, source);
  for (const expense of expenses) {
    Object.assign(expense, source, { contractItemId: '' });
  }
  await loadSource(source);
  const products = productOptions(source);
  if (products.length !== 1) return;
  for (const expense of expenses) {
    if (sourceKey(expense) === sourceKey(source) && !expense.contractItemId) {
      expense.contractItemId = products[0]!.value;
    }
  }
}
function clearSource(line: ReimbursementLine) {
  line.contractId = '';
  line.orderId = '';
  line.contractItemId = '';
}
function chooseFiles(event: Event, line: ReimbursementLine) {
  const input = event.target as HTMLInputElement;
  const selected = [...(input.files ?? [])];
  input.value = '';
  addFiles(selected, line);
}
function pasteFiles(event: ClipboardEvent, line: ReimbursementLine) {
  if (saving.value) return;
  addFiles(takePastedFiles(event), line);
}
function addFiles(selected: File[], line: ReimbursementLine) {
  if (selected.length === 0 || saving.value) return;
  const seen = new Set(line.pendingFiles.map(pendingFileKey));
  const added = selected.filter((file) => {
    const key = pendingFileKey(file);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  pageError.value = submissionFilesError([...pending.value, ...added], true);
  errorField.value = pageError.value ? `line-${line.localKey}-file` : '';
  if (!pageError.value) line.pendingFiles.push(...added);
}
function cancelInvoiceRecognition() {
  if (!invoiceRequest) return;
  invoiceRequest.abort();
  invoiceRequest = undefined;
  recognizingInvoices.value = false;
  emit('recognizingInvoices', false);
}
async function chooseInvoices(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = [...(input.files ?? [])];
  input.value = '';
  if (selected.length === 0 || saving.value) return;

  const seen = new Set(pending.value.map(pendingFileKey));
  const requested = selected.filter((file) => {
    const key = pendingFileKey(file);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (requested.length === 0) {
    invoiceNotice.value = { message: '所选原件已在草稿中。', type: 'warning' };
    return;
  }
  const error = expenseInvoiceFilesError(requested, pending.value);
  if (error) {
    invoiceNotice.value = { message: error, type: 'error' };
    return;
  }

  invoiceNotice.value = undefined;
  const request = new AbortController();
  invoiceRequest = request;
  recognizingInvoices.value = true;
  emit('recognizingInvoices', true);
  let results: ExpenseInvoiceRecognition[] = [];
  try {
    const recognized = await recognizeExpenseInvoices(
      requested,
      request.signal,
    );
    if (Array.isArray(recognized) && recognized.length === requested.length)
      results = recognized;
  } catch {
    // A recognition failure still keeps the original file for manual entry.
  }
  if (invoiceRequest !== request) return;
  invoiceRequest = undefined;
  recognizingInvoices.value = false;
  emit('recognizingInvoices', false);

  const { attached, duplicates, lines, reviewFiles } =
    appendReimbursementInvoices(
      form,
      requested.map((file, index) => ({ file, recognition: results[index] })),
      new Set(categoryOptions.map(({ value }) => value)),
      filesById.value,
      newIdempotencyKey,
    );
  const skipped = selected.length - requested.length + duplicates;
  invoiceNotice.value = {
    message: [
      lines ? `已新增 ${lines} 条费用明细。` : '',
      attached ? `已关联 ${attached} 份发票原件。` : '',
      reviewFiles.length > 0
        ? `请核对并补填 ${reviewFiles.length} 份发票的信息：${reviewFiles.join('、')}。`
        : '',
      skipped ? `已跳过 ${skipped} 份重复原件。` : '',
    ].join(''),
    type: reviewFiles.length > 0 || !attached ? 'warning' : 'success',
  };
  if (attached) await save();
}
function existingFileOptions(line: ReimbursementLine) {
  return props.files
    .filter((file) => !line.evidenceRefs.includes(file.id))
    .map((file) => ({ label: file.name, value: file.id }));
}
function addExistingFile(line: ReimbursementLine, value: unknown) {
  if (typeof value !== 'string' || line.evidenceRefs.includes(value)) return;
  line.evidenceRefs.push(value);
  if (errorField.value === `line-${line.localKey}-file`) {
    pageError.value = '';
    errorField.value = '';
  }
}
async function download(fileId: string) {
  const file = filesById.value.get(fileId);
  if (!props.record || !file) return;
  try {
    downloadBlob(
      await downloadProcurementFinanceFile(props.record.id, file.id),
      file.name,
    );
  } catch (error) {
    pageError.value = errorText(error);
  }
}
async function focusField(name: string) {
  await nextTick();
  const field = root.value?.querySelector<HTMLElement>(
    `[data-field="${name}"]`,
  );
  field?.scrollIntoView({ block: 'nearest' });
  field
    ?.querySelector<HTMLElement>(
      'input:not([type="hidden"]), select, textarea, button',
    )
    ?.focus({ preventScroll: true });
}
function validation(field: string) {
  return errorField.value === field
    ? { help: pageError.value, validateStatus: 'error' as const }
    : {};
}
async function save(submit = false) {
  if (saving.value || (submit && !reimbursementGroup.value)) return;
  let error = validateReimbursement(
    form,
    submit,
    localDate(),
    reimbursementGroup.value,
  );
  if (!error && payerUnavailable.value)
    error = { field: 'payerEntityId', message: '请重新选择付款公司' };
  if (!error && accountUnavailable.value)
    error = { field: 'payerBankAccountId', message: '请改选或清空付款账户' };
  pageError.value = error?.message ?? submissionFilesError(pending.value, true);
  errorField.value = error?.field ?? '';
  if (pageError.value) {
    const field = errorField.value;
    const line = form.expenses.find(({ localKey }) =>
      field.startsWith(`line-${localKey}-`),
    );
    if (line && field.endsWith('-file')) {
      lineDetail.value = { key: line.localKey, kind: 'voucher' };
    } else if (line && /-(product|source)$/.test(field)) {
      lineDetail.value = { key: line.localKey, kind: 'source' };
    }
    if (field) await focusField(field);
    return;
  }
  if (submit) emit('submit', payload());
  else emit('save', payload());
}
defineExpose({ payload, pendingAttachments, isDirty, markSaved });
</script>

<template>
  <div ref="root" class="reimbursement-editor">
    <div class="editor-layout">
      <nav class="section-nav" aria-label="报销单填写区域">
        <button
          v-for="item in sections"
          v-show="item.key !== 'approval' || $slots.approval"
          :key="item.key"
          type="button"
          @click="goToSection(item.key)"
        >
          {{ item.label }}
        </button>
      </nav>
      <Form layout="vertical" class="editor-form">
        <section
          class="editor-section"
          data-expense-section="basic"
          aria-label="基本信息"
          tabindex="-1"
        >
          <header class="section-heading">
            <h3>基本信息</h3>
            <span v-if="reimbursementGroup" class="group-label">
              {{ reimbursementGroupLabels[reimbursementGroup] }}
            </span>
          </header>
          <div class="basic-fields">
            <Form.Item
              label="报销主题"
              required
              data-field="name"
              v-bind="validation('name')"
            >
              <Input
                v-model:value="form.name"
                :disabled="saving"
                :maxlength="200"
                placeholder="例如：办公用品采购"
                aria-label="报销主题"
              />
            </Form.Item>
            <Form.Item
              label="报销币种"
              required
              data-field="currency"
              v-bind="validation('currency')"
            >
              <Select
                v-model:value="form.currency"
                :disabled="saving"
                :options="currencyOptions"
                show-search
                option-filter-prop="label"
                aria-label="报销币种"
              />
            </Form.Item>
          </div>
          <dl class="document-facts">
            <div>
              <dt>报销单号</dt>
              <dd>{{ record?.code || '保存后自动生成' }}</dd>
            </div>
            <div>
              <dt>申请人</dt>
              <dd>{{ applicant }}</dd>
            </div>
            <div>
              <dt>申请部门</dt>
              <dd>{{ applicantDept || '—' }}</dd>
            </div>
            <div>
              <dt>申请日期</dt>
              <dd>{{ applicationDate }}</dd>
            </div>
            <div>
              <dt>费用所属公司</dt>
              <dd>{{ record?.expenseEntitySnapshot?.name || '待财务确认' }}</dd>
            </div>
            <div class="document-amount">
              <dt>报销金额</dt>
              <dd>{{ form.currency }} {{ total }}</dd>
            </div>
          </dl>
          <Form.Item label="关联单据" class="document-source">
            <div class="source-actions">
              <span v-if="form.contractId" class="source-name">{{
                sourceLabel(form)
              }}</span>
              <Button
                size="small"
                :disabled="saving"
                @click="openPicker('CONTRACT')"
              >
                选择合同
              </Button>
              <Button
                size="small"
                :disabled="saving"
                @click="openPicker('ORDER')"
              >
                选择采购单
              </Button>
              <Button
                v-if="form.contractId"
                size="small"
                type="text"
                :disabled="saving"
                @click="Object.assign(form, { contractId: '', orderId: '' })"
              >
                清除单据来源
              </Button>
            </div>
          </Form.Item>
        </section>
        <Alert
          v-if="pageError"
          :message="pageError"
          type="error"
          show-icon
          class="editor-alert"
        />
        <Alert
          v-if="lookupError"
          :message="lookupError"
          type="warning"
          show-icon
          class="editor-alert"
        >
          <template #action>
            <Button size="small" :loading="loadingOptions" @click="loadOptions">
              重新加载
            </Button>
          </template>
        </Alert>

        <section
          class="editor-section"
          data-expense-section="expenses"
          aria-label="费用明细"
          tabindex="-1"
        >
          <header class="section-heading">
            <h3>费用明细</h3>
            <div class="source-actions">
              <Button
                size="small"
                :disabled="saving"
                :loading="recognizingInvoices"
                @click="invoiceInput?.click()"
              >
                识别增值税发票
              </Button>
              <input
                ref="invoiceInput"
                type="file"
                hidden
                multiple
                :accept="EXPENSE_INVOICE_ACCEPT"
                :disabled="saving"
                aria-label="选择增值税发票"
                @change="chooseInvoices"
              />
              <Button size="small" :disabled="saving" @click="addLine">
                ＋ 添加费用
              </Button>
            </div>
          </header>
          <Alert
            v-if="invoiceNotice"
            :message="invoiceNotice.message"
            :type="invoiceNotice.type"
            show-icon
            class="editor-alert"
          />
          <div class="expense-list">
            <div
              v-if="form.expenses.length"
              class="expense-grid expense-columns"
              aria-hidden="true"
            >
              <span>序号</span>
              <span>费用日期 <em>*</em></span>
              <span>费用类别 <em>*</em></span>
              <span>金额（{{ form.currency }}） <em>*</em></span>
              <span>用途说明</span>
              <span>关联业务 <em v-if="requiresContract">*</em></span>
              <span>凭证 <em>*</em></span>
              <span>操作</span>
            </div>
            <div v-else class="empty-expenses" data-field="expenses">
              <p>还没有费用明细</p>
              <Button size="small" :disabled="saving" @click="addLine">
                添加第一项费用
              </Button>
            </div>
            <article
              v-for="(line, index) in form.expenses"
              :key="line.localKey"
              class="expense-line"
              :class="{
                'line-error': errorField.startsWith(`line-${line.localKey}-`),
              }"
              :aria-label="`第 ${index + 1} 项费用`"
            >
              <div class="expense-grid expense-row">
                <span class="line-index">{{ index + 1 }}</span>
                <Form.Item
                  class="line-date"
                  label="费用日期"
                  required
                  :data-field="`line-${line.localKey}-date`"
                  v-bind="validation(`line-${line.localKey}-date`)"
                >
                  <Input
                    v-model:value="line.expenseDate"
                    type="date"
                    :max="localDate()"
                    :disabled="saving"
                    aria-label="费用日期"
                  />
                </Form.Item>
                <Form.Item
                  class="line-category"
                  label="费用类别"
                  required
                  :data-field="`line-${line.localKey}-category`"
                  v-bind="validation(`line-${line.localKey}-category`)"
                >
                  <Select
                    :value="line.category || undefined"
                    :disabled="saving"
                    :options="categoryOptions"
                    placeholder="请选择"
                    aria-label="费用类别"
                    @update:value="line.category = String($event ?? '')"
                  />
                </Form.Item>
                <Form.Item
                  class="line-amount"
                  label="金额"
                  required
                  :data-field="`line-${line.localKey}-amount`"
                  v-bind="validation(`line-${line.localKey}-amount`)"
                >
                  <InputNumber
                    v-model:value="line.amount"
                    :disabled="saving"
                    string-mode
                    :min="0"
                    placeholder="0.00"
                    aria-label="金额"
                    class="line-amount-input"
                  />
                </Form.Item>
                <Form.Item
                  class="line-remark"
                  label="用途说明"
                  :required="line.category === 'OTHER'"
                  :data-field="`line-${line.localKey}-remark`"
                  v-bind="validation(`line-${line.localKey}-remark`)"
                >
                  <Input
                    v-model:value="line.remark"
                    :disabled="saving"
                    :maxlength="1000"
                    placeholder="填写用途"
                    aria-label="用途说明"
                  />
                </Form.Item>
                <Button
                  type="link"
                  size="small"
                  class="line-source detail-toggle"
                  :aria-expanded="showsDetail(line, 'source')"
                  :aria-controls="
                    showsDetail(line, 'source')
                      ? detailId(line, 'source')
                      : undefined
                  "
                  :disabled="saving"
                  :title="line.contractId ? sourceLabel(line) : undefined"
                  @click="toggleDetail(line, 'source')"
                >
                  {{ line.contractId ? sourceLabel(line) : '关联单据' }}
                </Button>
                <Button
                  type="link"
                  size="small"
                  class="line-voucher detail-toggle"
                  :aria-expanded="showsDetail(line, 'voucher')"
                  :aria-controls="
                    showsDetail(line, 'voucher')
                      ? detailId(line, 'voucher')
                      : undefined
                  "
                  :disabled="saving"
                  @click="toggleDetail(line, 'voucher')"
                >
                  {{
                    voucherCount(line)
                      ? `${voucherCount(line)} 份凭证`
                      : '添加凭证'
                  }}
                </Button>
                <div class="line-actions">
                  <Button
                    type="text"
                    size="small"
                    :disabled="saving"
                    @click="duplicate(index)"
                  >
                    复制
                  </Button>
                  <Button
                    type="text"
                    size="small"
                    danger
                    :disabled="saving"
                    @click="removeLine(index)"
                  >
                    删除
                  </Button>
                </div>
              </div>
              <div
                v-if="showsDetail(line, 'source')"
                :id="detailId(line, 'source')"
                class="line-detail source-detail"
              >
                <Form.Item
                  :label="requiresContract ? '关联合同' : '关联业务'"
                  :required="requiresContract"
                  :data-field="`line-${line.localKey}-source`"
                  v-bind="validation(`line-${line.localKey}-source`)"
                >
                  <div class="expense-source">
                    <span class="source-label">
                      {{
                        line.contractId
                          ? sourceLabel(line)
                          : requiresContract
                            ? '请选择合同或采购单'
                            : '不关联业务单据'
                      }}
                    </span>
                    <div class="source-actions">
                      <Button
                        size="small"
                        :disabled="saving"
                        @click="openPicker('CONTRACT', line)"
                      >
                        选择合同
                      </Button>
                      <Button
                        size="small"
                        :disabled="saving"
                        @click="openPicker('ORDER', line)"
                      >
                        选择采购单
                      </Button>
                      <Button
                        v-if="line.contractId"
                        type="text"
                        size="small"
                        :disabled="saving"
                        @click="clearSource(line)"
                      >
                        清除
                      </Button>
                    </div>
                  </div>
                </Form.Item>
                <Form.Item
                  v-if="line.contractId"
                  label="归属产品"
                  required
                  :data-field="`line-${line.localKey}-product`"
                  v-bind="validation(`line-${line.localKey}-product`)"
                  class="source-product"
                >
                  <Select
                    v-model:value="line.contractItemId"
                    :disabled="saving"
                    :options="productOptions(line)"
                    show-search
                    option-filter-prop="label"
                    placeholder="选择这笔费用对应的产品"
                  />
                </Form.Item>
              </div>
              <div
                v-if="showsDetail(line, 'voucher')"
                :id="detailId(line, 'voucher')"
                class="line-detail expense-voucher"
                :data-field="`line-${line.localKey}-file`"
              >
                <div
                  class="voucher-heading"
                  :tabindex="saving ? undefined : 0"
                  @paste="pasteFiles($event, line)"
                >
                  <div>
                    <strong>报销凭证 <span class="required-mark">*</span></strong>
                    <p>
                      可多选，单份不超过 {{ ATTACHMENT_LIMIT_TEXT }}。{{
                        ATTACHMENT_FORMAT_TEXT
                      }}。报销可附数电 XML。{{ FILE_PASTE_HINT }}。
                    </p>
                  </div>
                  <label class="upload-control" :class="{ disabled: saving }">
                    <span>{{
                      voucherCount(line) ? '继续添加凭证' : '上传凭证'
                    }}</span>
                    <input
                      type="file"
                      multiple
                      :accept="REIMBURSEMENT_ATTACHMENT_ACCEPT"
                      :disabled="saving"
                      :aria-label="`上传第 ${index + 1} 项费用凭证`"
                      @change="chooseFiles($event, line)"
                    />
                  </label>
                </div>
                <ul v-if="voucherCount(line)" class="voucher-list">
                  <li
                    v-for="(fileId, fileIndex) in line.evidenceRefs"
                    :key="fileId"
                    class="voucher-row"
                  >
                    <span class="voucher-name">
                      <FilePreviewButton
                        v-if="record && filesById.has(fileId)"
                        show-name
                        size="small"
                        :disabled="saving"
                        :name="filesById.get(fileId)!.name"
                        :load="
                          () =>
                            downloadProcurementFinanceFile(record!.id, fileId)
                        "
                      />
                      <template v-else>{{
                        filesById.get(fileId)?.name || '已有凭证（保留原引用）'
                      }}</template>
                    </span>
                    <div class="voucher-actions">
                      <template v-if="record && filesById.has(fileId)">
                        <Button
                          size="small"
                          :disabled="saving"
                          @click="download(fileId)"
                        >
                          下载
                        </Button>
                      </template>
                      <Button
                        type="text"
                        size="small"
                        :disabled="saving"
                        :aria-label="`移除凭证 ${filesById.get(fileId)?.name || fileId}`"
                        @click="line.evidenceRefs.splice(fileIndex, 1)"
                      >
                        移除
                      </Button>
                    </div>
                  </li>
                  <li
                    v-for="(file, fileIndex) in line.pendingFiles"
                    :key="pendingFileKey(file)"
                    class="voucher-row"
                  >
                    <span class="voucher-name">
                      <FilePreviewButton
                        show-name
                        size="small"
                        :disabled="saving"
                        :name="file.name"
                        :file="file"
                      />
                      <span class="muted">
                        · {{ attachmentSize(file.size) }}</span>
                    </span>
                    <div class="voucher-actions">
                      <Tag color="processing">待保存上传</Tag>
                      <Button
                        type="text"
                        size="small"
                        :disabled="saving"
                        :aria-label="`移除凭证 ${file.name}`"
                        @click="line.pendingFiles.splice(fileIndex, 1)"
                      >
                        移除
                      </Button>
                    </div>
                  </li>
                </ul>
                <Select
                  v-if="existingFileOptions(line).length"
                  mode="multiple"
                  :value="[]"
                  :disabled="saving"
                  :options="existingFileOptions(line)"
                  show-search
                  option-filter-prop="label"
                  placeholder="添加本单已有附件"
                  class="existing-voucher"
                  @select="addExistingFile(line, $event)"
                />
                <p
                  v-if="errorField === `line-${line.localKey}-file`"
                  role="alert"
                  class="voucher-error"
                >
                  {{ pageError }}
                </p>
              </div>
            </article>
          </div>
        </section>

        <section
          class="editor-section"
          data-expense-section="vouchers"
          aria-label="报销凭证"
          tabindex="-1"
        >
          <header class="section-heading"><h3>报销凭证</h3></header>
          <ul v-if="form.expenses.length" class="voucher-overview">
            <li v-for="(line, index) in form.expenses" :key="line.localKey">
              <div>
                <strong>第 {{ index + 1 }} 项费用</strong>
                <span v-if="line.remark" class="muted">
                  · {{ line.remark }}</span>
                <div class="voucher-overview-names muted">
                  {{
                    [
                      ...line.evidenceRefs.map(
                        (id) => filesById.get(id)?.name || '已有凭证',
                      ),
                      ...line.pendingFiles.map((file) => file.name),
                    ].join('、') || '待添加凭证'
                  }}
                </div>
              </div>
              <Button
                size="small"
                :aria-label="`管理第 ${index + 1} 项费用凭证`"
                @click="showDetail(line, 'voucher')"
              >
                {{ voucherCount(line) ? '管理凭证' : '上传凭证' }}
              </Button>
            </li>
          </ul>
          <p v-else class="muted">添加费用明细后可上传对应凭证。</p>
        </section>

        <section
          class="editor-section payment-panel"
          data-expense-section="payment"
          aria-label="收款与说明"
          tabindex="-1"
        >
          <header class="section-heading"><h3>收款与说明</h3></header>
          <div class="field-grid">
            <Form.Item
              label="付款公司"
              required
              data-field="payerEntityId"
              :extra="payerHint"
              v-bind="validation('payerEntityId')"
            >
              <Select
                :value="form.payerEntityId || undefined"
                :disabled="saving || loadingOptions"
                :loading="loadingOptions"
                :options="payerOptions"
                allow-clear
                show-search
                option-filter-prop="label"
                placeholder="请选择付款公司"
                aria-label="付款公司"
                @update:value="pickPayer"
              />
            </Form.Item>
            <Form.Item
              label="付款账户"
              data-field="payerBankAccountId"
              :extra="accountHint"
              v-bind="validation('payerBankAccountId')"
            >
              <Select
                :value="form.payerBankAccountId"
                :disabled="
                  saving || !selectedPayer || accountState === 'loading'
                "
                :loading="accountState === 'loading'"
                :options="accountOptions"
                allow-clear
                show-search
                option-filter-prop="label"
                :placeholder="
                  selectedPayer ? '选择付款账户（选填）' : '请先选择付款公司'
                "
                aria-label="付款账户"
                @update:value="pickAccount"
              />
              <Button
                v-if="accountState === 'failed'"
                :disabled="saving"
                size="small"
                type="link"
                @click="reloadAccounts++"
              >
                重新加载付款账户
              </Button>
            </Form.Item>
            <Form.Item
              label="垫付人"
              required
              data-field="advanceUserName"
              v-bind="validation('advanceUserName')"
            >
              <Input
                v-model:value="form.advanceUserName"
                :disabled="saving"
                placeholder="实际垫付本次费用的人"
              />
            </Form.Item>
            <Form.Item
              label="收款人 / 收款单位"
              required
              data-field="payeeName"
              v-bind="validation('payeeName')"
            >
              <Input
                v-model:value="form.payeeName"
                :disabled="saving"
                placeholder="填写收款账户户名"
              />
            </Form.Item>
            <Form.Item
              label="收款账户信息"
              required
              data-field="payeeAccount"
              v-bind="validation('payeeAccount')"
            >
              <Input
                v-model:value="form.payeeAccount"
                :disabled="saving"
                autocomplete="off"
                placeholder="银行名称及账号，或其他准确收款信息"
              />
            </Form.Item>
          </div>
          <Form.Item label="补充说明" class="remark-field">
            <Textarea
              v-model:value="form.remark"
              :disabled="saving"
              :maxlength="2000"
              :rows="3"
              placeholder="需要说明的其他事项（选填）"
            />
          </Form.Item>
        </section>
        <section
          v-if="$slots.approval"
          class="editor-section"
          data-expense-section="approval"
          aria-label="审批流程"
          tabindex="-1"
        >
          <header class="section-heading"><h3>审批流程</h3></header>
          <slot name="approval"></slot>
        </section>
      </Form>
    </div>
    <footer class="editor-bottom">
      <div class="editor-summary">
        <span class="summary-caption">报销合计</span>
        <strong>{{ form.currency }} {{ total }}</strong>
        <span class="summary-count">{{ form.expenses.length }} 项费用 ·
          {{ attachmentCount }} 份凭证</span>
      </div>
      <div class="editor-actions">
        <Button :disabled="saving" :loading="saving" @click="save()">
          保存草稿
        </Button>
        <Button
          type="primary"
          :disabled="saving || !reimbursementGroup"
          :loading="saving"
          @click="save(true)"
        >
          提交审批
        </Button>
      </div>
    </footer>
    <ExpenseSourcePicker
      :open="pickerOpen"
      :type="pickerType"
      @close="pickerOpen = false"
      @select="selectedSource"
    />
  </div>
</template>

<style scoped>
.reimbursement-editor {
  --expense-muted: hsl(var(--muted-foreground));
  --expense-border: hsl(var(--border));
  --expense-soft: hsl(var(--muted) / 50%);
  --expense-accent: hsl(var(--primary));

  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  container-type: inline-size;
  color: hsl(var(--foreground));
}

.editor-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 8.5rem minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.editor-form {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding-bottom: 6px;
}

.editor-section {
  min-width: 0;
  padding: 16px;
  scroll-margin-top: 6px;
  background: hsl(var(--card));
  border: 1px solid var(--expense-border);
  border-radius: 10px;
}

.editor-section:focus-visible {
  outline: 2px solid var(--expense-accent);
  outline-offset: -2px;
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.section-heading h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.4;
}

.group-label {
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--expense-accent);
  background: hsl(var(--primary) / 8%);
  border-radius: 4px;
}

.basic-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 9rem;
  gap: 12px;
}

.document-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 18px;
  padding: 12px;
  margin: 14px 0;
  background: var(--expense-soft);
  border-radius: 8px;
}

.document-facts dt {
  margin-bottom: 4px;
  font-size: 12px;
  color: var(--expense-muted);
}

.document-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.document-amount dd {
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.document-source {
  margin-bottom: 0;
}

.source-name {
  min-width: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.basic-fields :deep(.ant-form-item),
.expense-row :deep(.ant-form-item) {
  min-width: 0;
  margin-bottom: 0;
}

.basic-fields :deep(.ant-form-item-label),
.payment-panel :deep(.ant-form-item-label),
.source-detail :deep(.ant-form-item-label) {
  padding-bottom: 4px;
}

.editor-alert {
  padding-block: 4px;
  margin-bottom: 8px;
}

.section-nav {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  background: hsl(var(--card));
  border: 1px solid var(--expense-border);
  border-radius: 10px;
}

.section-nav button {
  padding: 8px 10px;
  font-size: 14px;
  font-weight: 500;
  color: var(--expense-muted);
  text-align: start;
  white-space: nowrap;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 6px;
}

.section-nav button:hover,
.section-nav button:focus-visible {
  color: var(--expense-accent);
  background: hsl(var(--primary) / 8%);
}

.expense-list {
  border: 1px solid var(--expense-border);
  border-radius: 8px;
}

.voucher-overview {
  padding: 0;
  margin: 0;
  list-style: none;
}

.voucher-overview li {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
}

.voucher-overview li + li {
  border-top: 1px solid var(--expense-border);
}

.voucher-overview-names {
  margin-top: 4px;
  overflow-wrap: anywhere;
}

.expense-grid {
  display: grid;
  grid-template-columns:
    2.1rem minmax(8.5rem, 0.9fr) minmax(7.5rem, 1fr) minmax(6.2rem, 0.75fr)
    minmax(8.5rem, 1.6fr) minmax(5.4rem, 0.7fr) 5rem 5.25rem;
  gap: 8px;
  align-items: start;
  padding-inline: 12px;
}

.expense-columns {
  position: sticky;
  top: 0;
  z-index: 2;
  align-items: center;
  min-height: 38px;
  font-size: 12px;
  font-weight: 600;
  color: var(--expense-muted);
  background: hsl(var(--muted));
  border-bottom: 1px solid var(--expense-border);
}

.expense-columns em,
.required-mark {
  font-style: normal;
  color: #ff4d4f;
}

.expense-line {
  border-bottom: 1px solid var(--expense-border);
}

.expense-line:last-child {
  border-bottom: 0;
}

.expense-line:nth-child(odd) {
  background: hsl(var(--muted) / 20%);
}

.expense-line:focus-within {
  background: hsl(var(--primary) / 4%);
}

.expense-line.line-error {
  box-shadow: inset 2px 0 #ff4d4f;
}

.expense-row {
  padding-block: 7px;
}

.line-index {
  align-self: start;
  padding-block: 6px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--expense-muted);
}

.expense-row :deep(.ant-form-item-label) {
  display: none;
}

.line-amount-input,
.existing-voucher {
  width: 100%;
}

.line-actions,
.editor-actions,
.source-actions,
.voucher-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.line-actions,
.detail-toggle {
  margin-top: 4px;
}

.line-actions {
  flex-wrap: nowrap;
  gap: 0;
}

.detail-toggle {
  justify-self: start;
  max-width: 100%;
  padding-inline: 4px;
  text-align: left;
}

.detail-toggle[aria-expanded='true'] {
  background: hsl(var(--primary) / 10%);
}

.detail-toggle :deep(span) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line-detail {
  padding: 10px 12px;
  margin: 0 12px 10px;
  background: var(--expense-soft);
  border-radius: 6px;
}

.source-detail {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: 12px;
}

.source-detail :deep(.ant-form-item) {
  margin-bottom: 0;
}

.expense-source {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
  min-height: 32px;
}

.source-label {
  font-size: 12px;
  overflow-wrap: anywhere;
}

.expense-voucher,
.voucher-list {
  display: grid;
  gap: 8px;
}

.voucher-heading,
.voucher-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
}

.voucher-heading > div,
.voucher-name {
  flex: 1;
  min-width: 150px;
  overflow-wrap: anywhere;
}

.expense-voucher p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--expense-muted);
}

.expense-voucher .voucher-error {
  color: #ff4d4f;
}

.voucher-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.voucher-row {
  padding-top: 8px;
  font-size: 12px;
  border-top: 1px solid var(--expense-border);
}

.upload-control {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 2px 10px;
  overflow: hidden;
  color: var(--expense-accent);
  cursor: pointer;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--primary) / 45%);
  border-radius: 6px;
}

.upload-control:focus-within {
  outline: 2px solid var(--expense-accent);
  outline-offset: 2px;
}

.upload-control.disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.upload-control input {
  position: absolute;
  inset: 0;
  width: 100%;
  cursor: inherit;
  opacity: 0;
}

.empty-expenses {
  padding: 36px 12px;
  color: var(--expense-muted);
  text-align: center;
}

.empty-expenses p {
  margin-bottom: 10px;
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.editor-bottom {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0 0;
}

.editor-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
  font-size: 12px;
  color: var(--expense-muted);
}

.editor-summary strong {
  font-size: 18px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
  overflow-wrap: anywhere;
}

@container (max-width: 1120px) {
  .expense-columns {
    display: none;
  }

  .expense-row {
    grid-template-areas:
      'index date category amount remark'
      '. source voucher actions actions';
    grid-template-columns: 1.5rem repeat(4, minmax(0, 1fr));
    row-gap: 4px;
  }

  .expense-row :deep(.ant-form-item-label) {
    display: block;
    padding-bottom: 2px;
  }

  .expense-row :deep(.ant-form-item-label label) {
    font-size: 12px;
  }

  .line-index {
    grid-area: index;
  }

  .line-date {
    grid-area: date;
  }

  .line-category {
    grid-area: category;
  }

  .line-amount {
    grid-area: amount;
  }

  .line-remark {
    grid-area: remark;
  }

  .line-source {
    grid-area: source;
  }

  .line-voucher {
    grid-area: voucher;
  }

  .line-actions {
    grid-area: actions;
    justify-self: end;
  }
}

@container (max-width: 880px) {
  .editor-layout {
    display: block;
    scroll-padding-top: 58px;
  }

  .section-nav {
    flex-direction: row;
    padding: 4px;
    margin-bottom: 10px;
    overflow-x: auto;
  }
}

@container (max-width: 620px) {
  .editor-layout {
    scroll-padding-top: 82px;
  }

  .section-nav {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .section-nav button {
    padding: 6px 8px;
    font-size: 13px;
  }

  .expense-row {
    grid-template-areas:
      'index actions'
      'date category'
      'amount remark'
      'source voucher';
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .line-index {
    padding-block: 2px;
  }

  .line-index::before {
    content: '#';
  }

  .source-detail,
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .basic-fields {
    grid-template-columns: minmax(0, 1fr) minmax(5.5rem, 28%);
    gap: 8px;
  }

  .editor-section {
    padding: 12px;
  }

  .document-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .editor-actions {
    margin-left: auto;
  }
}
</style>
