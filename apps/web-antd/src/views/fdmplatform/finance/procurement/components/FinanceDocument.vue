<script setup lang="ts">
import type { ActionDefinition } from '../../../data';

import type { BusinessDocumentFile } from '#/api/fdmplatform/business-documents';
import type {
  ApprovalCustomization,
  DocumentApprovalView,
} from '#/api/fdmplatform/document-approval';
import type {
  ProcurementFinanceFile,
  ProcurementFinanceRecord,
  ProcurementFinanceType,
} from '#/api/fdmplatform/procurement-finance';

import { computed, nextTick, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  message,
  Modal,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import { getDirectory, newIdempotencyKey } from '#/api/fdmplatform';
import { downloadBusinessDocumentFile } from '#/api/fdmplatform/business-documents';
import { getExpenseContext } from '#/api/fdmplatform/expense';
import { getProcurementSettings } from '#/api/fdmplatform/procurement';
import {
  deleteProcurementFinanceFile,
  downloadProcurementFinanceFile,
  getProcurementFinance,
  getProcurementFinanceApprovalPreview,
  getProcurementFinanceFiles,
  getProcurementFinanceSummary,
  previewNewProcurementFinanceApproval,
  uploadProcurementFinanceFile,
} from '#/api/fdmplatform/procurement-finance';
import {
  createProcurementFinanceWithAttachments,
  procurementFinanceActionWithAttachments,
} from '#/api/fdmplatform/submissions';
import ApprovalReminderButton from '#/components/approval-reminder/ApprovalReminderButton.vue';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';
import {
  FILE_PASTE_HINT,
  takePastedFiles,
} from '#/components/upload/clipboard-files';
import AiCheckPanel from '#/views/fdmaicheck/components/AiCheckPanel.vue';

import ActionDialog from '../../../components/ActionDialog.vue';
import AttachmentActions from '../../../components/AttachmentActions.vue';
import AttachmentPreview from '../../../components/AttachmentPreview.vue';
import CreationAttachments from '../../../components/CreationAttachments.vue';
import DocumentApprovalCustomizationControl from '../../../components/DocumentApprovalCustomizationControl.vue';
import DocumentApprovalPanel from '../../../components/DocumentApprovalPanel.vue';
import { filePreviewKind } from '../../../components/file-preview';
import FilePreviewButton from '../../../components/FilePreviewButton.vue';
import RecordTable from '../../../components/RecordTable.vue';
import { errorText, field, money, rows, selectField } from '../../../data';
import { documentLabel } from '../../../document-label';
import { procurementFinanceAiCheckTypes } from '../../../documents/ai-check-types';
import { needsImportedValue } from '../../../documents/import-completion';
import { contractReferenceText } from '../../../documents/migration-display';
import MigrationSource from '../../../documents/MigrationSource.vue';
import { contractTarget, documentTarget } from '../../../documents/navigation';
import RelatedLink from '../../../documents/RelatedLink.vue';
import DocumentPrintButton from '../../../printing/DocumentPrintButton.vue';
import { currencyOptions } from '../../../products/model';
import { downloadBlob, sumAmounts } from '../../../purchase/manage/model';
import {
  actionNames,
  DINGTALK_STAGE,
  dingTalkApprovalMessage,
  expenseActionNames,
  financeRecordStatus,
  financeTitles,
  hasPayableBalance,
  payableBalance,
  paymentActionNames,
  paymentSavedMessage,
  reviewedPayment,
} from '../model';
import FinanceForm from './FinanceForm.vue';
import InvoiceSourcesDialog from './InvoiceSourcesDialog.vue';
import PaymentDetail from './PaymentDetail.vue';
import PaymentFields from './PaymentFields.vue';
import PaymentRecordDialog from './PaymentRecordDialog.vue';
import PaymentReviewDialog from './PaymentReviewDialog.vue';
import ReimbursementDetail from './ReimbursementDetail.vue';
import ReimbursementForm from './ReimbursementForm.vue';

const props = defineProps<{
  context?: Record<string, unknown>;
  /** 外贸、内销入口只办报销本身，付款与成本归集归采购、财务。 */
  hidePayment?: boolean;
  open: boolean;
  recordId?: string;
  type: ProcurementFinanceType;
}>();
const emit = defineEmits<{
  close: [];
  updated: [record: ProcurementFinanceRecord, approval?: DocumentApprovalView];
}>();
const record = ref<ProcurementFinanceRecord>();
const loading = ref(false);
const saving = ref(false);
const submitting = ref(false);
const pageError = ref('');
const files = ref<ProcurementFinanceFile[]>([]);
const draftFiles = ref<File[]>([]);
const actionFiles = ref<File[]>([]);
const canUpload = ref(false);
const enabled = ref(false);
const formRef = ref<InstanceType<typeof FinanceForm>>();
const reimbursementRef = ref<InstanceType<typeof ReimbursementForm>>();
const reimbursementInfoOpen = ref(false);
const userNames = ref<Record<string, string>>({});
const fileInput = ref<HTMLInputElement>();
const attachmentPreview = ref<InstanceType<typeof AttachmentPreview>>();
const previewingFile = ref('');
const actionDefinition = ref<ActionDefinition>();
const actionOpen = ref(false);
const approvalOpen = ref(false);
const invoiceRecognitionActive = ref(false);
const approvalCustomization = ref<ApprovalCustomization>();
const approvalRequest = computed(() =>
  approvalCustomization.value
    ? { approvalCustomization: approvalCustomization.value }
    : {},
);
const related = ref<{
  context: Record<string, unknown>;
  type: ProcurementFinanceType;
}>();
/** 发票付款查看来源：采购单经付款记录挂的发票查，付款记录自己不存 */
const sourcesOpen = ref(false);
/** 采购登记的付款：财务确认付款弹窗、修改后重新提交弹窗 */
const reviewOpen = ref(false);
const paymentEdit = ref<{
  available?: unknown;
  reference?: Record<string, unknown>;
}>();
const childOpen = computed(
  () =>
    actionOpen.value ||
    approvalOpen.value ||
    invoiceRecognitionActive.value ||
    !!related.value ||
    sourcesOpen.value ||
    reviewOpen.value ||
    !!paymentEdit.value,
);
const paymentView = computed(
  () => !!record.value && reviewedPayment(record.value),
);
const busy = computed(() => saving.value || submitting.value);
const operationKeys = new Map<string, string>();
const uploadKeys = new WeakMap<File, string>();
let sequence = 0;
let relatedRefreshSequence = 0;
const type = computed(() => record.value?.type ?? props.type);
const planAvailable = computed(() => {
  const periods = rows(record.value?.periods);
  return periods.every(
    (period) =>
      period.availableRequestAmount !== undefined &&
      period.availableRequestAmount !== null,
  )
    ? sumAmounts(periods.map((period) => period.availableRequestAmount))
    : '待计算';
});
const supportsActionFiles = computed(
  () =>
    type.value === 'PAYMENT' &&
    (actionDefinition.value?.action === 'COMPLETE_MIGRATED_PAYMENT' ||
      (actionDefinition.value?.action === 'REVERSE' &&
        ['CONFIRMED', 'PARTIALLY_REVERSED'].includes(
          record.value?.status ?? '',
        ))),
);
const editable = computed(
  () =>
    !record.value ||
    (!paymentView.value && record.value.allowedActions.includes('UPDATE')),
);
const showReimbursementEditor = computed(
  () => editable.value && type.value === 'REIMBURSEMENT',
);
const showApprovalEditor = computed(() => {
  if (type.value === 'REIMBURSEMENT') return showReimbursementEditor.value;
  const current = record.value;
  return (
    type.value === 'PAYMENT' &&
    !loading.value &&
    (!current ||
      (!current.migration &&
        current.allowedActions.some(
          (action) => action === 'SUBMIT' || action === 'CONFIRM',
        )))
  );
});
function previewApproval() {
  const current = record.value;
  const payload = reimbursementRef.value?.payload() ?? formRef.value?.payload();
  if (payload) return previewNewProcurementFinanceApproval(type.value, payload);
  if (current)
    return getProcurementFinanceApprovalPreview(
      current.id,
      current.allowedActions.includes('SUBMIT') ? 'SUBMIT' : 'CONFIRM',
    );
}
const showDocumentInfo = computed(
  () => !showReimbursementEditor.value || reimbursementInfoOpen.value,
);
const actions = computed(
  () =>
    record.value?.allowedActions.filter(
      (action) =>
        !['APPROVE', 'REJECT', 'UPDATE'].includes(action) &&
        !(
          type.value === 'PAYMENT' &&
          editable.value &&
          ['CONFIRM', 'SUBMIT'].includes(action)
        ),
    ) ?? [],
);
const reimbursementDraftActions = computed(() =>
  actions.value.filter((action) => action !== 'SUBMIT'),
);
const returnReason = computed(
  () =>
    [...rows(record.value?.history)]
      .toReversed()
      .find((entry) => entry.action === 'REJECT')?.reason,
);
const allowsPayment = computed(
  () =>
    record.value &&
    ['REIMBURSEMENT', 'REQUEST'].includes(record.value.type) &&
    record.value.status === 'APPROVED' &&
    record.value.summary?.complete !== false &&
    hasPayableBalance(record.value.summary?.availablePaymentAmount),
);
function key(action: string) {
  let value = operationKeys.get(action);
  if (!value) {
    value = newIdempotencyKey();
    operationKeys.set(action, value);
  }
  return value;
}
async function loadFiles() {
  if (!record.value) return;
  const id = record.value.id;
  const run = sequence;
  const listing = await getProcurementFinanceFiles(record.value.id);
  if (run !== sequence || record.value?.id !== id || !props.open) return;
  files.value = listing.items;
  canUpload.value = listing.canUpload;
  enabled.value = listing.enabled;
  return listing.version;
}
function close() {
  if (busy.value || childOpen.value) return;
  const finish = () => {
    draftFiles.value = [];
    actionFiles.value = [];
    emit('close');
  };
  if (
    draftFiles.value.length + actionFiles.value.length > 0 ||
    approvalCustomization.value ||
    reimbursementRef.value?.isDirty()
  )
    Modal.confirm({
      title: '关闭当前单据？',
      content: '当前填写内容或待上传附件尚未保存，关闭后将清除。',
      okText: '关闭',
      onOk: finish,
    });
  else finish();
}
function closeAction() {
  if (saving.value) return;
  const finish = () => {
    actionFiles.value = [];
    actionOpen.value = false;
  };
  if (actionFiles.value.length > 0)
    Modal.confirm({
      title: '关闭当前办理？',
      content: '待上传凭据尚未保存，关闭后将清除。',
      okText: '关闭',
      onOk: finish,
    });
  else finish();
}
/** 重新读取已回写的单据状态并通知列表。 */
async function reloadAfterApproval(approval?: DocumentApprovalView) {
  const id = record.value?.id;
  if (!id) return;
  try {
    const value = await getProcurementFinance(id);
    if (record.value?.id !== id) return;
    record.value = value;
    if (approval?.synchronized) emit('updated', value, approval);
    else emit('updated', value);
  } catch (error) {
    pageError.value = errorText(error);
  }
}
async function load() {
  const run = ++sequence;
  loading.value = false;
  record.value = undefined;
  files.value = [];
  draftFiles.value = [];
  actionFiles.value = [];
  pageError.value = '';
  operationKeys.clear();
  if (props.type === 'REIMBURSEMENT') {
    void getDirectory(0)
      .then((directory) => {
        if (run === sequence)
          userNames.value = Object.fromEntries(
            directory.users.map((user) => [String(user.id), user.nickname]),
          );
      })
      .catch(() => {
        /* IDs remain visible when the directory is temporarily unavailable. */
      });
  }
  if (!props.recordId) return;
  loading.value = true;
  try {
    const value = await getProcurementFinance(props.recordId);
    if (run !== sequence) return;
    record.value = value;
    await loadFiles();
  } catch (error) {
    if (run === sequence) pageError.value = errorText(error);
  } finally {
    if (run === sequence) loading.value = false;
  }
}
watch(
  () => [props.open, props.recordId, props.type],
  () => {
    actionOpen.value = false;
    approvalOpen.value = false;
    invoiceRecognitionActive.value = false;
    approvalCustomization.value = undefined;
    related.value = undefined;
    reimbursementInfoOpen.value = false;
    if (props.open) void load();
    else sequence++;
  },
  { immediate: true },
);
async function save(payload: Record<string, unknown>, quiet = false) {
  if (saving.value) return undefined;
  const run = sequence;
  saving.value = true;
  pageError.value = '';
  try {
    const pendingFiles =
      type.value === 'REIMBURSEMENT'
        ? (reimbursementRef.value?.pendingAttachments() ?? [])
        : draftFiles.value;
    const value = record.value
      ? await procurementFinanceActionWithAttachments(
          record.value.id,
          {
            action: 'UPDATE',
            expectedVersion: record.value.version,
            idempotencyKey: key('UPDATE'),
            payload,
            ...approvalRequest.value,
          },
          pendingFiles,
        )
      : await createProcurementFinanceWithAttachments(
          {
            type: props.type,
            idempotencyKey: key('CREATE'),
            payload,
            ...approvalRequest.value,
          },
          pendingFiles,
        );
    if (run !== sequence || !props.open) return undefined;
    draftFiles.value = [];
    record.value = value;
    approvalCustomization.value = undefined;
    await nextTick();
    if (run !== sequence || !props.open) return undefined;
    reimbursementRef.value?.markSaved();
    operationKeys.delete('UPDATE');
    operationKeys.delete('CREATE');
    emit('updated', value);
    await loadFiles();
    if (run !== sequence || !props.open) return undefined;
    if (!quiet) message.success('草稿已保存');
    return value;
  } catch (error) {
    if (run === sequence && props.open) pageError.value = errorText(error);
    return undefined;
  } finally {
    saving.value = false;
  }
}
async function submitDocument(payload: Record<string, unknown>) {
  if (busy.value || childOpen.value) return;
  const run = sequence;
  submitting.value = true;
  try {
    const saved = await save(payload, true);
    if (
      !saved ||
      run !== sequence ||
      record.value?.id !== saved.id ||
      !props.open
    )
      return;
    await execute('SUBMIT', {}, key('SUBMIT'), true);
  } finally {
    submitting.value = false;
  }
}
/** 部门负责人同意只留可选意见；财务通过时确认公司主体；退回必须写原因。 */
async function openExpenseApproval(action: string) {
  const current = record.value;
  if (!current) return;
  const finance = current.approvalStage !== 'MANAGER';
  const fields = [
    field('reason', action === 'REJECT' ? '退回原因' : '审批意见', 'textarea', {
      required: action === 'REJECT',
    }),
  ];
  if (action === 'APPROVE' && finance) {
    try {
      const { entities = [] } = await getExpenseContext();
      if (record.value !== current || !props.open) return;
      const options = (usage: string) =>
        entities
          .filter((entity) => entity.usages?.includes(usage))
          .map((entity) => ({ value: entity.id, label: entity.name }));
      const costs = options('COST');
      fields.unshift(
        selectField('expenseEntityId', '费用所属公司', costs, {
          default:
            current.expenseEntityId ||
            (costs.length === 1 ? costs[0]!.value : undefined),
        }),
      );
      if (!current.payerEntityId) {
        const payers = options('PAY');
        fields.splice(
          1,
          0,
          selectField('payerEntityId', '付款公司', payers, {
            default: payers.length === 1 ? payers[0]!.value : undefined,
          }),
        );
      }
    } catch (error) {
      pageError.value = errorText(error);
      return;
    }
  }
  let title = '退回报销';
  if (action === 'APPROVE') title = finance ? '财务审核通过' : '同意报销';
  let description = '退回后申请人可以修改再提交，钉钉会通知对方。';
  if (action === 'APPROVE')
    description = finance
      ? '通过后可以登记付款。公司主体确认后写入单据，后续改名不影响。'
      : '同意后转财务审核。';
  actionDefinition.value = { action, title, description, fields };
  actionOpen.value = true;
}
/** 付款记录详情上的操作：确认付款、修改重新提交用专门的弹窗，其余沿用通用办理。 */
async function paymentAction(action: string) {
  const value = record.value;
  if (busy.value || childOpen.value || !value) return;
  pageError.value = '';
  if (action === 'APPROVE') {
    reviewOpen.value = true;
    return;
  }
  if (action === 'SET_NO_INVOICE') {
    void execute(action, { noInvoice: !value.noInvoice }, key(action));
    return;
  }
  if (action === 'UPDATE') {
    if (value.invoiceId || value.sourceType === 'OTHER') {
      paymentEdit.value = {};
      return;
    }
    try {
      const summary = await getProcurementFinanceSummary(
        value.contractId || 'standalone',
        value.orderId,
      );
      if (record.value?.id !== value.id) return;
      paymentEdit.value = {
        available: summary.availablePaymentAmount,
        reference: {
          orderAmount: summary.orderAmount,
          paid: summary.paidAmount,
          pending: summary.pendingPaymentAmount,
          unpaid: summary.unpaidAmount,
        },
      };
    } catch (error) {
      pageError.value = errorText(error);
    }
    return;
  }
  if (action === 'REJECT' || action === 'WITHDRAW') {
    actionFiles.value = [];
    actionDefinition.value =
      action === 'REJECT'
        ? {
            action,
            title: '退回采购',
            description:
              '退回后采购可以按原因修改再提交，系统会通知登记人。退回不计入已付。',
            fields: [field('reason', '退回原因', 'textarea')],
          }
        : {
            action,
            title: '撤回付款',
            description: '撤回后变回草稿，财务看不到，修改后可以重新提交。',
            fields: [field('reason', '撤回原因', 'textarea')],
          };
    actionOpen.value = true;
    return;
  }
  await openAction(action);
}
function paymentChanged(value: ProcurementFinanceRecord, text: string) {
  reviewOpen.value = false;
  paymentEdit.value = undefined;
  record.value = value;
  emit('updated', value);
  void loadFiles();
  message.success(text);
}
async function openAction(action: string) {
  if (busy.value) return;
  actionFiles.value = [];
  if (['CONFIRM', 'SUBMIT'].includes(action)) {
    void execute(action, {}, key(action));
    return;
  }
  if (
    type.value === 'REIMBURSEMENT' &&
    ['APPROVE', 'REJECT'].includes(action)
  ) {
    await openExpenseApproval(action);
    return;
  }
  const fields = [field('reason', '原因与依据', 'textarea')];
  if (action === 'COMPLETE_MIGRATED_PAYMENT' && record.value) {
    const id = record.value.id;
    const run = sequence;
    try {
      const entities = await getProcurementSettings('entities', {
        active: true,
        usage: 'PAY',
      });
      if (!props.open || record.value?.id !== id || run !== sequence) return;
      const missing = [
        selectField('currency', '原付款币种', currencyOptions, {
          required: false,
        }),
        field('amount', '原付款金额', 'decimal', {
          min: 0.000001,
          required: false,
        }),
        field('paidAt', '实际付款日期', 'date', { required: false }),
        selectField(
          'payerEntityId',
          '实际付款主体',
          entities.map((entity) => ({ value: entity.id, label: entity.name })),
          { required: false },
        ),
        field('payerAccount', '付款账户', undefined, { required: false }),
        field('payeeName', '收款人', undefined, { required: false }),
        field('payeeAccount', '收款账户', undefined, { required: false }),
      ].filter((item) => needsImportedValue(record.value?.[item.key]));
      fields.unshift(
        ...missing,
        selectField(
          'evidenceRef',
          '核实凭证',
          files.value.map((file) => ({ value: file.id, label: file.name })),
        ),
      );
    } catch (error) {
      pageError.value = errorText(error);
      return;
    }
  }
  if (action === 'REDUCE_REMAINING')
    fields.unshift(field('amount', '调整后申请总额', 'decimal', { min: 0 }));
  if (action === 'REVERSE' && type.value === 'PAYMENT')
    fields.unshift(
      field('amount', '本次退款 / 冲销金额', 'decimal', { min: 0.000001 }),
      field('occurredDate', '实际发生日期', 'date'),
      selectField(
        'evidenceRef',
        '退款 / 冲销凭证',
        files.value.map((file) => ({ value: file.id, label: file.name })),
      ),
    );
  const payment = record.value;
  const cashPosting: ActionDefinition['cashPosting'] =
    action === 'REVERSE' &&
    type.value === 'PAYMENT' &&
    payment?.payerBankAccountId
      ? {
          accountId: payment.payerBankAccountId,
          amountField: 'amount',
          companyId:
            payment.payerBankAccountCompanyId ??
            payment.payerSnapshot?.companyId,
          currency: payment.currency,
          dateField: 'occurredDate',
          direction: 'INCOME',
        }
      : undefined;
  actionDefinition.value = {
    action,
    title: actionNames[action] ?? action,
    description:
      action === 'WITHDRAW'
        ? '撤回成功后将保留在当前单据，立即开放草稿编辑。已有付款等执行记录时以后台实际阻断信息为准。'
        : '此操作保留历史记录，并按当前版本核验关联执行。',
    fields,
    cashPosting,
  };
  actionOpen.value = true;
}
async function execute(
  action: string,
  payload: Record<string, unknown>,
  idempotencyKey: string,
  alreadySaved = false,
) {
  if (saving.value || !record.value) return;
  const run = sequence;
  pageError.value = '';
  if (
    ['CONFIRM', 'SUBMIT'].includes(action) &&
    editable.value &&
    formRef.value &&
    !alreadySaved
  ) {
    const saved = await save(formRef.value.payload());
    if (
      !saved ||
      run !== sequence ||
      record.value?.id !== saved.id ||
      !props.open
    )
      return;
  }
  saving.value = true;
  try {
    const value = await procurementFinanceActionWithAttachments(
      record.value.id,
      {
        action,
        expectedVersion: record.value.version,
        idempotencyKey,
        payload,
        ...(['CONFIRM', 'SUBMIT'].includes(action)
          ? approvalRequest.value
          : {}),
      },
      actionFiles.value,
    );
    if (run !== sequence || !props.open) return;
    actionFiles.value = [];
    record.value = value;
    if (['CONFIRM', 'SUBMIT'].includes(action))
      approvalCustomization.value = undefined;
    operationKeys.delete(action);
    actionOpen.value = false;
    emit('updated', value);
    await loadFiles();
    let successMessage = '操作已完成';
    if (value.type === 'PAYMENT' && ['CONFIRM', 'SUBMIT'].includes(action))
      successMessage = paymentSavedMessage(value);
    else if (paymentView.value && action === 'REJECT')
      successMessage = '已退回采购';
    else if (paymentView.value && action === 'WITHDRAW')
      successMessage = '已撤回为草稿';
    else if (action === 'WITHDRAW')
      successMessage = '已撤回，可在当前页面直接编辑';
    else if (value.approvalStage === DINGTALK_STAGE)
      successMessage = '已提交钉钉审批，通过后自动生效';
    else if (action === 'SUBMIT')
      successMessage =
        value.type === 'REIMBURSEMENT'
          ? '已提交审批'
          : '单据已生效，可继续办理付款与成本归集';
    else if (action === 'APPROVE') successMessage = '已同意';
    else if (action === 'REJECT') successMessage = '已退回';
    message.success(successMessage);
  } catch (error) {
    if (run === sequence && props.open) pageError.value = errorText(error);
  } finally {
    saving.value = false;
  }
}
const canSelectFile = computed(
  () => !editable.value && canUpload.value && enabled.value && !saving.value,
);
function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) void upload(file);
}
function pasteFile(event: ClipboardEvent) {
  if (!canSelectFile.value) return;
  const [file, ...otherFiles] = takePastedFiles(event);
  if (!file) return;
  if (otherFiles.length > 0) {
    pageError.value = '一次只能上传一个凭证文件';
    return;
  }
  void upload(file);
}
async function upload(file: File) {
  if (!canSelectFile.value || !record.value) return;
  pageError.value = '';
  saving.value = true;
  try {
    await uploadProcurementFinanceFile(record.value.id, file, {
      expectedVersion: record.value.version,
      idempotencyKey:
        uploadKeys.get(file) ??
        (() => {
          const value = newIdempotencyKey();
          uploadKeys.set(file, value);
          return value;
        })(),
    });
    record.value = await getProcurementFinance(record.value.id);
    emit('updated', record.value);
    await loadFiles();
  } catch (error) {
    pageError.value = errorText(error);
  } finally {
    saving.value = false;
  }
}
async function download(file: ProcurementFinanceFile) {
  if (!record.value) return;
  try {
    downloadBlob(
      await downloadProcurementFinanceFile(record.value.id, file.id),
      file.name,
    );
  } catch (error) {
    pageError.value = errorText(error);
  }
}
async function previewAttachment(file: ProcurementFinanceFile) {
  const id = record.value?.id;
  if (!id || previewingFile.value) return;
  if (!filePreviewKind(file.name)) {
    attachmentPreview.value?.show(undefined, file.name, () => download(file));
    return;
  }
  const run = sequence;
  previewingFile.value = file.id;
  try {
    const blob = await downloadProcurementFinanceFile(id, file.id);
    if (run === sequence && record.value?.id === id && props.open)
      attachmentPreview.value?.show(blob, file.name);
  } catch (error) {
    if (run === sequence) pageError.value = errorText(error);
  } finally {
    previewingFile.value = '';
  }
}
async function removeAttachment(file: ProcurementFinanceFile) {
  const current = record.value;
  if (!current || busy.value || childOpen.value) {
    throw new Error('请等待当前单据操作完成后再删除附件。');
  }
  const run = sequence;
  const previousVersion = current.version;
  saving.value = true;
  try {
    await deleteProcurementFinanceFile(current.id, file.id);
    if (run !== sequence || record.value !== current || !props.open) return;
    files.value = files.value.filter((item) => item.id !== file.id);
    try {
      const version = await loadFiles();
      if (run === sequence && record.value === current && props.open) {
        // Retain the draft inputs and advance only after this attachment mutation.
        if (version === previousVersion + 1) current.version = version;
        else
          pageError.value = '凭证已删除，单据同时有其他变更，请刷新后再办理。';
      }
    } catch (error) {
      if (run === sequence) pageError.value = errorText(error);
    }
  } finally {
    saving.value = false;
  }
}
async function downloadSource(file: BusinessDocumentFile) {
  const id = record.value?.sourceAttachmentDocumentId;
  if (!id) return;
  try {
    downloadBlob(await downloadBusinessDocumentFile(id, file.id), file.name);
  } catch (error) {
    pageError.value = errorText(error);
  }
}
function pay() {
  if (!record.value || childOpen.value || saving.value) return;
  createRelated('PAYMENT', {
    sourceDocumentId: record.value.id,
    contractId: record.value.contractId,
    orderId: record.value.orderId,
    payerEntityId: record.value.payerEntityId,
    ...(record.value.type === 'REIMBURSEMENT' && record.value.payerBankAccountId
      ? {
          payerAccount: record.value.payerAccount,
          payerBankAccountId: record.value.payerBankAccountId,
        }
      : {}),
    currency: record.value.currency,
    amount: record.value.summary?.availablePaymentAmount,
    payeeName: record.value.payeeName,
    payeeAccount: record.value.payeeAccount,
  });
}
function requestPeriod(period: Record<string, unknown>) {
  if (!record.value || childOpen.value || saving.value) return;
  createRelated('REQUEST', {
    contractId: record.value.contractId,
    orderId: record.value.orderId,
    currency: record.value.currency,
    planId: record.value.id,
    periodId: period.id,
    payerEntityId: period.payerEntityId,
    amount: period.availableRequestAmount ?? period.amount,
    name: period.name,
  });
}
function createRelated(
  type: ProcurementFinanceType,
  context: Record<string, unknown>,
) {
  related.value = { type, context };
}
function allocateCosts() {
  if (!record.value || childOpen.value || saving.value) return;
  createRelated('COST_ALLOCATION', {
    sourceType: 'REIMBURSEMENT',
    sourceDocumentId: record.value.id,
    contractId: record.value.contractId,
    orderId: record.value.orderId,
    currency: record.value.currency,
    costScope: 'ORDER',
  });
}
async function relatedUpdated() {
  const id = record.value?.id;
  const run = sequence;
  const refresh = ++relatedRefreshSequence;
  if (!id) return;
  try {
    const value = await getProcurementFinance(id);
    if (
      !props.open ||
      run !== sequence ||
      refresh !== relatedRefreshSequence ||
      record.value?.id !== id
    )
      return;
    record.value = value;
    emit('updated', value);
  } catch (error) {
    if (props.open && run === sequence && refresh === relatedRefreshSequence)
      pageError.value = errorText(error);
  }
}
const drawerTitle = computed(() => {
  const type = financeTitles[props.type];
  if (!record.value) return `新建${type}`;
  const subject = documentLabel(record.value, '');
  return subject ? `${type} · ${subject}` : type;
});
</script>
<template>
  <FdmResizableDrawer
    :resize-key="`finance-${type}`"
    :open="open"
    :title="drawerTitle"
    :width="type === 'REIMBURSEMENT' ? 'min(1440px,98vw)' : 'min(1180px,97vw)'"
    :mask-closable="!busy && !childOpen"
    :closable="!busy && !childOpen"
    :keyboard="!busy && !childOpen"
    @close="close"
  >
    <template v-if="record && (paymentView || showReimbursementEditor)" #extra>
      <DocumentPrintButton
        v-if="paymentView"
        :target="{ type: 'PAYMENT', id: record.id }"
        :disabled="loading || busy || childOpen"
      />
      <Button
        v-else
        size="small"
        :disabled="busy || childOpen"
        @click="reimbursementInfoOpen = !reimbursementInfoOpen"
      >
        {{ reimbursementInfoOpen ? '返回填写' : '单据资料' }}
      </Button>
    </template>
    <div
      class="finance-document-content"
      :class="{ 'reimbursement-document': !showDocumentInfo && !loading }"
    >
      <Alert v-if="pageError" type="error" :message="pageError" /><Alert
        v-if="loading"
        type="info"
        message="正在读取当前单据…"
      /><template v-else>
        <Alert
          v-if="
            record &&
            type !== 'REIMBURSEMENT' &&
            record.approvalStage === DINGTALK_STAGE
          "
          :message="dingTalkApprovalMessage(record)"
          :type="record.approval?.lastError ? 'warning' : 'info'"
          show-icon
          style="margin-bottom: 12px"
        />
        <div
          v-if="
            record?.type === 'REIMBURSEMENT' && record.canRemindLegacyApproval
          "
          class="mb-3 flex justify-end"
        >
          <ApprovalReminderButton
            :approval-id="record.id"
            button-type="default"
            source="LEGACY_REIMBURSEMENT"
          />
        </div>
        <DocumentApprovalPanel
          v-if="
            showDocumentInfo &&
            record &&
            (record.type === 'REIMBURSEMENT' || record.type === 'PAYMENT')
          "
          :target="{
            docType: record.type === 'PAYMENT' ? 'PAYMENT' : 'REIMBURSEMENT',
            id: record.id,
          }"
          style="margin-bottom: 12px"
          @changed="(_, approval) => reloadAfterApproval(approval)"
        />
        <AiCheckPanel
          v-if="showDocumentInfo && open && record"
          :doc-type="procurementFinanceAiCheckTypes[record.type]"
          :doc-id="record.id"
          :revision="record.version"
          default-collapsed
        />
        <Descriptions
          v-if="record && type !== 'REIMBURSEMENT' && !paymentView"
          bordered
          size="small"
          :column="3"
        >
          <Descriptions.Item label="名称">{{ record.name }}</Descriptions.Item><Descriptions.Item label="状态">
            <Tag>{{ financeRecordStatus(record) }}</Tag>
          </Descriptions.Item>
          <Descriptions.Item
            :label="type === 'PAYMENT' ? '付款金额' : '单据金额'"
          >
            {{
              money(
                record.amount,
                record.currency || '币种未注明',
                '金额未注明',
              )
            }}
          </Descriptions.Item>
          <Descriptions.Item
            v-if="type !== 'PAYMENT' || editable"
            label="关联合同"
          >
            <RelatedLink :target="contractTarget(record.contractId)">
              {{
                contractReferenceText(
                  record.contractCode,
                  record.contractInternalOrderNo ?? record.contractName,
                  record.contractId,
                )
              }}
            </RelatedLink>
          </Descriptions.Item>
          <Descriptions.Item
            v-if="record.invoiceId && (type !== 'PAYMENT' || editable)"
            label="来源（付款发票）"
          >
            {{ record.invoice?.invoiceNo ?? '付款发票' }}
            · {{ record.invoice?.orderCount ?? 1 }} 个采购单
            <Button type="link" size="small" @click="sourcesOpen = true">
              {{
                (record.invoice?.orderCount ?? 1) > 1
                  ? '集中收票-查看来源'
                  : '查看来源'
              }}
            </Button>
          </Descriptions.Item>
          <Descriptions.Item
            v-else-if="type !== 'PAYMENT' || editable"
            label="关联采购单"
          >
            <RelatedLink
              :target="
                documentTarget('orders', record.contractId, record.orderId)
              "
            >
              {{
                documentLabel(
                  { subject: record.orderSubject, code: record.orderCode },
                  '查看采购单',
                )
              }}
            </RelatedLink>
</Descriptions.Item><Descriptions.Item
            v-if="
              type === 'PAYMENT_PLAN' ||
              record.summary?.availablePaymentAmount !== undefined
            "
            :label="type === 'PAYMENT_PLAN' ? '尚可请款' : '可付余额'"
          >
            {{
              record.summary?.complete === false
                ? '资料待补齐'
                : type === 'PAYMENT_PLAN'
                  ? planAvailable
                  : payableBalance(record)
            }}
</Descriptions.Item><Descriptions.Item
            v-if="type === 'PAYMENT'"
            label="人民币金额 / 实际汇率日期"
          >
            {{
              record.rmbAmount ??
              (record.migration ? '未提供人民币折算依据' : '确认付款后计算')
            }}
            /
            {{
              record.exchange?.rateDate ??
              (record.migration ? '未提供' : '待确认')
            }}
          </Descriptions.Item>
</Descriptions><MigrationSource
          v-if="record"
          :migration="record.migration"
          :block-reasons="record.blockReasons"
          :native-source="{ kind: 'PROC_FINANCE', nativeId: record.id }"
        /><Space v-if="type !== 'REIMBURSEMENT' && !paymentView" wrap>
          <Button
            v-for="action in actions"
            :key="action"
            :loading="saving"
            :disabled="childOpen"
            :danger="['REVERSE', 'CANCEL'].includes(action)"
            @click="openAction(action)"
          >
            {{
              action === 'CONFIRM'
                ? type === 'PAYMENT'
                  ? '提交付款审批'
                  : '确认已保存资料'
                : (actionNames[action] ?? action)
            }}
</Button><Button
            v-if="allowsPayment"
            :disabled="childOpen || saving"
            type="primary"
            @click="pay"
          >
            登记本次付款
          </Button>
        </Space>
        <Alert
          v-if="type === 'REIMBURSEMENT' && record?.status === 'REJECTED'"
          type="warning"
          show-icon
          :message="`被退回：${returnReason || '请修改后重新提交。'}`"
        />
        <DocumentApprovalCustomizationControl
          v-if="open && showApprovalEditor && !showReimbursementEditor"
          v-model="approvalCustomization"
          :disabled="busy || childOpen"
          :existing="record?.approvalCustomization"
          :preview="previewApproval"
          @visibility-change="approvalOpen = $event"
        />
        <ReimbursementForm
          v-if="open && showReimbursementEditor"
          v-show="!showDocumentInfo"
          :key="recordId"
          ref="reimbursementRef"
          :record="record"
          :context="context"
          :files="files"
          :saving="busy || approvalOpen"
          @recognizing-invoices="invoiceRecognitionActive = $event"
          @save="(payload) => save(payload)"
          @submit="submitDocument"
        >
          <template #approval>
            <DocumentApprovalCustomizationControl
              v-if="open"
              v-model="approvalCustomization"
              :disabled="busy || childOpen"
              :existing="record?.approvalCustomization"
              :preview="previewApproval"
              @visibility-change="approvalOpen = $event"
            />
          </template>
        </ReimbursementForm>
        <ReimbursementDetail
          v-else-if="record && type === 'REIMBURSEMENT'"
          :record="record"
          :files="files"
          :user-names="userNames"
          :busy="busy || childOpen"
          :hide-payment="hidePayment"
          @action="openAction"
          @pay="pay"
          @allocate="allocateCosts"
          @download="download"
        />
        <PaymentDetail
          v-else-if="record && paymentView"
          :record="record"
          :busy="busy || childOpen"
          @action="paymentAction"
          @sources="sourcesOpen = true"
        />
        <FinanceForm
          v-else-if="editable"
          ref="formRef"
          :type="type"
          :record="record"
          :context="context"
          :files="files"
          :saving="busy || approvalOpen"
          :pending-files-count="draftFiles.length"
          @save="(payload) => save(payload)"
          @submit="submitDocument"
        >
          <template #attachments>
            <CreationAttachments
              v-model:files="draftFiles"
              :disabled="saving"
            />
          </template>
</FinanceForm><template v-else-if="record">
          <RecordTable
            v-if="type === 'PAYMENT_PLAN'"
            :data="rows(record.periods)"
            :columns="[
              { key: 'name', title: '期次' },
              { key: 'amount', title: '金额' },
              { key: 'payerSnapshot.name', title: '付款主体' },
              { key: 'availableRequestAmount', title: '尚可请款' },
              { key: 'dueDate', title: '到期日' },
              { key: 'condition', title: '付款条件' },
              { key: 'action', title: '办理' },
            ]"
          >
            <template #action="{ record: period }">
              <Button
                v-if="
                  record.status === 'CONFIRMED' &&
                  hasPayableBalance(
                    period.availableRequestAmount ?? period.amount,
                  )
                "
                type="link"
                :disabled="childOpen || saving"
                @click="requestPeriod(period)"
              >
                发起本期请款
              </Button>
            </template>
          </RecordTable>
          <div v-if="type === 'COST_ALLOCATION'">
            <Card
              v-for="(group, index) in rows(record.groups)"
              :key="String(group.id ?? index)"
              :title="`分配组 ${index + 1} · 基数 ${group.baseAmount}`"
              size="small"
            >
              <RecordTable
                :data="rows(group.allocations)"
                :columns="[
                  { key: 'entitySnapshot.name', title: '成本主体' },
                  { key: 'amount', title: '分配金额' },
                  { key: 'percentage', title: '比例' },
                  { key: 'roundingAdjustment', title: '尾差调整' },
                ]"
              />
            </Card>
          </div>
          <PaymentFields
            v-if="type === 'PAYMENT'"
            :record="record"
            @sources="sourcesOpen = true"
          />
          <Descriptions v-else :column="2" bordered size="small">
            <Descriptions.Item label="付款主体">
              {{
                record.payerSnapshot?.name ?? record.payerEntityId ?? '—'
              }}
</Descriptions.Item><Descriptions.Item label="收款人">
              {{ record.payeeName ?? '—' }}
</Descriptions.Item><Descriptions.Item label="收款账户">
              {{ record.payeeAccount ?? '—' }}
</Descriptions.Item><Descriptions.Item v-if="record.exchange" label="人民币参考汇率">
              1 {{ record.currency }} = {{ record.exchange.rateToCny }} CNY ·
              {{ record.exchange.source }} ·
              {{
                record.exchange.fallback ? '采用此前公布值' : '匹配发生日'
              }}
</Descriptions.Item><Descriptions.Item v-if="type === 'REQUEST'" label="代付说明">
              {{ record.agencyReason || '无代付说明' }}
</Descriptions.Item><Descriptions.Item label="说明">
              {{ record.remark ?? '—' }}
            </Descriptions.Item>
          </Descriptions>
        </template>
        <Space
          v-if="
            showDocumentInfo &&
            type === 'REIMBURSEMENT' &&
            editable &&
            reimbursementDraftActions.length
          "
          wrap
        >
          <Button
            v-for="action in reimbursementDraftActions"
            :key="action"
            :disabled="busy || childOpen"
            :danger="action === 'CANCEL'"
            @click="openAction(action)"
          >
            {{ actionNames[action] ?? action }}
          </Button>
        </Space>
        <Card
          v-if="showDocumentInfo && record"
          :title="paymentView ? '银行回单 / 凭证' : '凭证附件'"
          size="small"
        >
          <div
            v-if="!editable"
            class="mb-2 flex flex-wrap items-center gap-2"
            :tabindex="canSelectFile ? 0 : undefined"
            @paste="pasteFile"
          >
            <Button :disabled="!canSelectFile" @click="fileInput?.click()">
              上传凭证
            </Button>
            <span v-if="canSelectFile" class="text-xs text-muted-foreground">
              {{ FILE_PASTE_HINT }}
            </span>
            <input ref="fileInput" type="file" hidden @change="chooseFile" />
          </div>
          <span v-if="!enabled">附件存储未启用</span>
          <Table
            :data-source="files"
            row-key="id"
            :columns="[
              { title: '文件', dataIndex: 'name' },
              { title: '大小', dataIndex: 'size' },
              { title: '操作', key: 'action' },
            ]"
          >
            <template #bodyCell="{ column, record: file }">
              <Button
                v-if="column.dataIndex === 'name' && record"
                type="link"
                size="small"
                class="max-w-full !px-0"
                :title="file.name"
                :disabled="busy || childOpen"
                :loading="previewingFile === file.id"
                @click.stop="previewAttachment(file as ProcurementFinanceFile)"
              >
                <span class="block truncate">{{ file.name }}</span>
              </Button>
              <template v-else-if="column.key === 'action' && record">
                <AttachmentActions
                  :name="file.name"
                  :context-key="record.id"
                  :disabled="busy || childOpen"
                  :loading="previewingFile === file.id"
                  :download="() => download(file as ProcurementFinanceFile)"
                  :preview="
                    filePreviewKind(file.name)
                      ? () => previewAttachment(file as ProcurementFinanceFile)
                      : undefined
                  "
                  :remove="
                    file.canDelete
                      ? () => removeAttachment(file as ProcurementFinanceFile)
                      : undefined
                  "
                />
              </template>
            </template>
          </Table>
          <AttachmentPreview
            ref="attachmentPreview"
            @download="downloadBlob"
          />
</Card><Card
          v-if="showDocumentInfo && record?.sourceAttachments?.length"
          title="原付款来源凭据"
          size="small"
        >
          <Table
            :data-source="record.sourceAttachments"
            row-key="id"
            :columns="[
              { title: '原水单 / 凭据', dataIndex: 'name' },
              { title: '大小（字节）', dataIndex: 'size' },
              { title: '操作', key: 'action' },
            ]"
          >
            <template #bodyCell="{ column, record: file }">
              <FilePreviewButton
                v-if="
                  column.dataIndex === 'name' &&
                  record?.sourceAttachmentDocumentId
                "
                show-name
                :name="file.name"
                :load="
                  () =>
                    downloadBusinessDocumentFile(
                      record!.sourceAttachmentDocumentId!,
                      file.id,
                    )
                "
              />
              <Button
                v-else-if="
                  column.key === 'action' && record?.sourceAttachmentDocumentId
                "
                type="link"
                @click="downloadSource(file as BusinessDocumentFile)"
              >
                下载
              </Button>
            </template>
          </Table>
</Card><Card
          v-if="showDocumentInfo && record && rows(record.reversals).length"
          title="已登记退款与冲销"
          size="small"
        >
          <RecordTable
            :data="rows(record.reversals)"
            :columns="[
              { key: 'amount', title: '原币退款金额' },
              { key: 'rmbAmount', title: '人民币冲回金额' },
              { key: 'occurredDate', title: '发生日期' },
              { key: 'reason', title: '原因' },
            ]"
          />
</Card><Card v-if="showDocumentInfo && record" title="操作记录" size="small">
          <RecordTable
            :data="
              rows(record.history).map((entry) => ({
                ...entry,
                actor:
                  (record?.actorNames as Record<string, string> | undefined)?.[
                    String(entry.actorId)
                  ] ||
                  userNames[String(entry.actorId)] ||
                  `用户 #${entry.actorId}`,
                action:
                  (type === 'REIMBURSEMENT'
                    ? expenseActionNames[String(entry.action)]
                    : paymentView
                      ? paymentActionNames[String(entry.action)]
                      : undefined) ??
                  actionNames[String(entry.action)] ??
                  (entry.action === 'CREATE' ? '新建草稿' : entry.action),
              }))
            "
            :columns="[
              { key: 'action', title: '操作' },
              { key: 'actor', title: '经办人' },
              { key: 'at', title: '时间' },
              { key: 'reason', title: '原因' },
            ]"
          />
        </Card>
      </template>
    </div>
    <ActionDialog
      :open="actionOpen"
      :definition="actionDefinition"
      :saving="saving"
      :error="pageError"
      :evidence-ready="actionFiles.length > 0"
      @close="closeAction"
      @submit="
        (payload, key) => execute(actionDefinition!.action, payload, key)
      "
    >
      <template #attachments>
        <CreationAttachments
          v-if="supportsActionFiles"
          v-model:files="actionFiles"
          :disabled="saving"
        />
      </template>
    </ActionDialog>
    <PaymentReviewDialog
      :open="reviewOpen && open"
      :record="record"
      @close="reviewOpen = false"
      @uploaded="
        reloadAfterApproval();
        loadFiles();
      "
      @done="(value) => paymentChanged(value, paymentSavedMessage(value))"
    />
    <PaymentRecordDialog
      v-if="paymentEdit && record"
      :open="!!paymentEdit && open"
      :record="record"
      :other="record.sourceType === 'OTHER'"
      :contract-id="record.contractId || ''"
      :order-id="record.orderId || ''"
      :order-code="
        documentLabel(
          { subject: record.orderSubject, code: record.orderCode },
          '',
        )
      "
      :currency="record.currency"
      :available="paymentEdit.available"
      :reference="paymentEdit.reference"
      @close="paymentEdit = undefined"
      @saved="(value) => paymentChanged(value, paymentSavedMessage(value))"
    />
    <InvoiceSourcesDialog
      :open="sourcesOpen && open"
      :invoice-id="record?.invoiceId"
      title="付款记录"
      @close="sourcesOpen = false"
    />
  </FdmResizableDrawer>
  <FinanceDocument
    v-if="related"
    :open="open"
    :type="related.type"
    :context="related.context"
    @close="related = undefined"
    @updated="relatedUpdated"
  />
</template>

<style scoped>
.finance-document-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-width: 0;
}

.reimbursement-document {
  height: 100%;
}

.reimbursement-document > :deep(.reimbursement-editor) {
  flex: 1 0 0;
  min-width: 0;
  min-height: min(100%, 24rem);
}
</style>
