import type { BusinessDocumentFile, MigrationInfo } from './business-documents';
import type {
  ApprovalCustomization,
  DocumentApprovalPreview,
} from './document-approval';
import type { ReimbursementGroup } from './expense';
import type { BusinessRecord, Decimal, PageResult } from './index';
import type { PurchaseInvoice } from './procurement';

import { requestClient } from '#/api/request';
import {
  LARGE_FILE_TIMEOUT,
  withUploadProgress,
} from '#/components/upload-task';

import { submitWithAttachments } from './submission-request';

export type ProcurementFinanceType =
  | 'COST_ALLOCATION'
  | 'PAYMENT'
  | 'PAYMENT_PLAN'
  | 'REIMBURSEMENT'
  | 'REQUEST';
export interface ProcurementFinanceRecord extends BusinessRecord {
  reimbursementGroup?: ReimbursementGroup;
  standaloneId?: string;
  recordType?: string;
  sourceAttachmentDocumentId?: string;
  sourceAttachments?: BusinessDocumentFile[];
  migration?: MigrationInfo;
  blockReasons?: string[];
  type: ProcurementFinanceType;
  code: string;
  name: string;
  version: number;
  status: string;
  allowedActions: string[];
  contractId: string;
  contractCode?: string;
  contractInternalOrderNo?: string;
  relatedContracts?: {
    contractId: string;
    internalOrderNo?: string;
    salesChannel?: 'DOMESTIC' | 'FOREIGN';
  }[];
  orderId: string;
  orderCode?: string;
  orderSubject?: null | string;
  supplierId?: null | string;
  supplierName?: null | string;
  ownerName?: null | string;
  responsibleName?: null | string;
  /** 财务确认后计入采购单或付款发票的净额，已扣除后续退款。 */
  settledAmount?: Decimal;
  /** 发票付款：挂的付款发票及其摘要（sourceType=PURCHASE_INVOICE） */
  invoiceId?: string;
  invoice?: {
    amount: Decimal;
    code?: string;
    id: string;
    invoiceNo?: string;
    orderCount: number;
    orderSubjects?: string[];
    status?: string;
    supplierName?: string;
  };
  currency: string;
  amount: Decimal;
  payerEntityId?: string;
  payerSnapshot?: { companyId?: number; name?: string };
  payerBankAccountCompanyId?: number;
  expenseEntityId?: string;
  expenseEntitySnapshot?: { name?: string };
  /** 钉钉审批中才有：发起状态和最近一次失败原因。 */
  approval?: null | {
    lastError?: string;
    processInstanceId?: null | string;
    status: string;
  };
  approvalStage?: string;
  canRemindLegacyApproval?: boolean;
  exchange?: {
    fallback: boolean;
    fetchedAt: string;
    rateDate: string;
    rateToCny: Decimal;
    requestedDate: string;
    rmbAmount: Decimal;
    source: string;
  };
  history?: BusinessRecord[];
  summary?: Record<string, unknown>;
  /** 付款记录：直接挂采购单时为 PURCHASE_ORDER，从付款发票增加付款时为 PURCHASE_INVOICE，不挂采购单的其他付款为 OTHER */
  sourceType?: string;
  paidAt?: string;
  payerAccount?: string;
  payerBankAccountId?: number;
  existingJournalEntryId?: number;
  payeeName?: string;
  payeeAccount?: string;
  paymentMethod?: string;
  noInvoice?: boolean;
  batchNo?: string;
  remark?: string;
  /** 付款记录下属的付款发票 */
  invoices?: PurchaseInvoice[];
  invoicedAmount?: Decimal;
  invoiceState?: 'INVOICED' | 'NOT_REQUIRED' | 'PARTIAL' | 'PENDING';
  /** 付款记录：登记人、最近一次提交与财务审核的经办人和时间 */
  createdByName?: string;
  submittedAt?: string;
  submittedByName?: string;
  reviewedAt?: string;
  reviewedByName?: string;
  reviewAction?: 'APPROVE' | 'CONFIRM' | 'REJECT';
  actorNames?: Record<string, string>;
}
/** 付款记录的内容（金智「付款记录」）：每付一笔钱登记一张，分期就是多张。 */
export interface OrderPaymentInput {
  contractId: string;
  orderId: string;
  amount: Decimal;
  paidAt: string;
  payerEntityId: string;
  payerAccount: string;
  payerBankAccountId?: number;
  existingJournalEntryId?: number;
  paymentMethod?: string;
  payeeName: string;
  payeeAccount?: string;
  remark?: string;
  noInvoice?: boolean;
  batchNo?: string;
  name?: string;
}
const financePath = '/procurement-finance';
const base = `/fdmplatform/v1${financePath}`;
export function getProcurementFinancePage(params: {
  contractId?: string;
  keyword?: string;
  orderId?: string;
  pageNo: number;
  pageSize: number;
  paymentStatus?: 'PAID' | 'UNPAID';
  /** NATIVE 新系统单据 · JINZHI 金智迁入；不传看全部 */
  source?: 'JINZHI' | 'NATIVE';
  status?: string;
  type: ProcurementFinanceType;
}) {
  return requestClient.get<PageResult<ProcurementFinanceRecord>>(
    `${base}/page`,
    { params },
  );
}
export function getProcurementFinance(id: string) {
  return requestClient.get<ProcurementFinanceRecord>(
    `${base}/${encodeURIComponent(id)}`,
  );
}
export function previewNewProcurementFinanceApproval(
  type: ProcurementFinanceType,
  payload: Record<string, unknown>,
) {
  const expenses = payload.expenses;
  const previewPayload =
    type === 'REIMBURSEMENT' && Array.isArray(expenses)
      ? {
          ...payload,
          expenses: expenses.map((expense) => {
            const values = { ...expense };
            delete values.evidenceFileIndex;
            delete values.evidenceFileIndexes;
            return values;
          }),
        }
      : payload;
  return requestClient.post<DocumentApprovalPreview | null>(
    `${base}/approval-preview`,
    { type, payload: previewPayload },
    { silent: true },
  );
}
export function getProcurementFinanceApprovalPreview(
  id: string,
  action: 'APPROVE' | 'CONFIRM' | 'SUBMIT',
) {
  return requestClient.get<DocumentApprovalPreview | null>(
    `${base}/${encodeURIComponent(id)}/approval-preview`,
    { params: { action }, silent: true },
  );
}
export function createProcurementFinance(
  data: {
    approvalCustomization?: ApprovalCustomization;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    type: ProcurementFinanceType;
  },
  files: File[] = [],
) {
  return files.length > 0
    ? submitWithAttachments<ProcurementFinanceRecord>(
        financePath,
        data,
        files,
        {
          allowInvoiceXml: data.type === 'REIMBURSEMENT',
        },
      )
    : requestClient.post<ProcurementFinanceRecord>(base, data);
}
export function procurementFinanceAction(
  id: string,
  data: {
    action: string;
    approvalCustomization?: ApprovalCustomization;
    expectedVersion: number;
    idempotencyKey: string;
    payload: Record<string, unknown>;
  },
  files: File[] = [],
) {
  const path = `/${encodeURIComponent(id)}/actions`;
  return files.length > 0
    ? submitWithAttachments<ProcurementFinanceRecord>(
        `${financePath}${path}`,
        data,
        files,
        {
          allowInvoiceXml:
            data.action === 'UPDATE' && Array.isArray(data.payload.expenses),
        },
      )
    : requestClient.post<ProcurementFinanceRecord>(`${base}${path}`, data);
}
/**
 * SUBMIT 和旧客户端使用的 CONFIRM 都发起付款审批。
 */
export type PaymentRegisterMode = 'CONFIRM' | 'SUBMIT';

export class PaymentRegistrationCancelledError extends Error {}

/** 已保存付款草稿，等待管理员补齐付款审批配置。 */
export class PaymentApprovalSetupError extends Error {
  constructor(
    public readonly draft: ProcurementFinanceRecord,
    cause: unknown,
  ) {
    super('付款草稿已保存，请先在单据审批配置中设置采购付款审批流程。', {
      cause,
    });
  }
}

function paymentApprovalMissing(error: unknown) {
  const response = error as {
    data?: { msg?: string };
    message?: string;
    msg?: string;
    response?: { data?: { msg?: string } };
  };
  const message =
    response?.response?.data?.msg ??
    response?.data?.msg ??
    response?.msg ??
    response?.message ??
    error;
  return (
    message ===
    '付款必须走审批，请在单据审批配置中启用采购付款并配置适用的审批节点'
  );
}

/**
 * 登记付款记录：建单后发起审批。幂等键按调用方给的前缀区分，
 * 中途失败重试时已建好的单不会重复。
 */
export async function registerOrderPayment(
  input: OrderPaymentInput,
  key: string,
  mode: PaymentRegisterMode = 'SUBMIT',
  files: File[] = [],
  approvalCustomization?: ApprovalCustomization,
) {
  return registerPayment(
    {
      ...input,
      contractId: input.contractId || undefined,
      sourceType: 'PURCHASE_ORDER',
    },
    key,
    mode,
    files,
    approvalCustomization,
  );
}
async function registerPayment(
  payload: Record<string, unknown>,
  key: string,
  mode: PaymentRegisterMode,
  files: File[],
  approvalCustomization?: ApprovalCustomization,
) {
  const draft = await createProcurementFinance(
    {
      type: 'PAYMENT',
      idempotencyKey: `${key}:create`,
      payload,
      ...(approvalCustomization ? { approvalCustomization } : {}),
    },
    files,
  );
  if (draft.status === 'CANCELLED')
    throw new PaymentRegistrationCancelledError(
      '上次登记未完成已取消，请重新提交',
    );
  if (draft.status !== 'DRAFT') return draft;
  try {
    return await procurementFinanceAction(draft.id, {
      action: mode,
      expectedVersion: draft.version,
      idempotencyKey: `${key}:${mode === 'CONFIRM' ? 'confirm' : 'submit'}`,
      payload: {},
    });
  } catch (error) {
    if (paymentApprovalMissing(error))
      throw new PaymentApprovalSetupError(draft, error);
    // 仅在确认草稿已取消时换键。若提交其实已完成，重试会返回原付款。
    const cancelled = await procurementFinanceAction(draft.id, {
      action: 'CANCEL',
      expectedVersion: draft.version,
      idempotencyKey: `${key}:cancel`,
      payload: { reason: '登记付款未完成，自动取消草稿' },
    }).catch(() => undefined);
    if (files.length > 0 && cancelled?.status === 'CANCELLED')
      throw new PaymentRegistrationCancelledError('', { cause: error });
    throw error;
  }
}
/** 从付款发票「增加付款」：付款挂整张发票，不选采购单（来源采购单经发票查询）。 */
export interface InvoicePaymentInput extends Omit<
  OrderPaymentInput,
  'batchNo' | 'contractId' | 'orderId'
> {
  invoiceId: string;
}
/** 发票付款登记：建单后发起审批，审批通过后计入发票已付。 */
export async function registerInvoicePayment(
  input: InvoicePaymentInput,
  key: string,
  mode: PaymentRegisterMode = 'SUBMIT',
  files: File[] = [],
  approvalCustomization?: ApprovalCustomization,
) {
  return registerPayment(
    { ...input, sourceType: 'PURCHASE_INVOICE' },
    key,
    mode,
    files,
    approvalCustomization,
  );
}
/** 其他付款：不挂采购单（集团内往来款、押金等），币种自选。 */
export interface OtherPaymentInput extends Omit<
  OrderPaymentInput,
  'batchNo' | 'contractId' | 'orderId'
> {
  currency: string;
}
export async function registerOtherPayment(
  input: OtherPaymentInput,
  key: string,
  files: File[] = [],
  approvalCustomization?: ApprovalCustomization,
) {
  return registerPayment(
    { ...input, sourceType: 'OTHER' },
    key,
    'SUBMIT',
    files,
    approvalCustomization,
  );
}
export function getProcurementFinanceSummary(
  contractId: string,
  orderId: string,
) {
  return requestClient.get<Record<string, unknown>>(`${base}/order-summary`, {
    params: { contractId, orderId },
  });
}

export interface ProcurementFinanceFile {
  canDelete?: boolean;
  id: string;
  name: string;
  type?: string;
  size: number;
  createdAt?: number | string;
}
export function getProcurementFinanceFiles(id: string) {
  return requestClient.get<{
    canUpload: boolean;
    enabled: boolean;
    items: ProcurementFinanceFile[];
    version: number;
  }>(`${base}/${encodeURIComponent(id)}/attachments`);
}
export function uploadProcurementFinanceFile(
  id: string,
  file: File,
  data: { expectedVersion: number; idempotencyKey: string },
) {
  return withUploadProgress([file], (onUploadProgress) =>
    requestClient.upload<{
      file: ProcurementFinanceFile;
      version: number;
    }>(
      `${base}/${encodeURIComponent(id)}/attachments`,
      { file, ...data },
      { onUploadProgress, timeout: LARGE_FILE_TIMEOUT },
    ),
  );
}
export function downloadProcurementFinanceFile(id: string, fileId: string) {
  return requestClient.download<Blob>(
    `${base}/${encodeURIComponent(id)}/attachments/${encodeURIComponent(fileId)}/download`,
    { timeout: LARGE_FILE_TIMEOUT },
  );
}
export function deleteProcurementFinanceFile(id: string, fileId: string) {
  return requestClient.delete<boolean>(
    `${base}/${encodeURIComponent(id)}/attachments/${encodeURIComponent(fileId)}`,
  );
}

/** 采购退款记录：付款单上登记的一笔退款 / 冲销。 */
export interface ProcurementRefund {
  id: string;
  paymentId: string;
  paymentCode?: string;
  contractId?: string;
  orderId?: string;
  orderCode?: string;
  supplierName?: string;
  payeeName?: string;
  currency?: string;
  amount: Decimal;
  rmbAmount?: Decimal;
  paymentAmount?: Decimal;
  paidAt?: string;
  occurredDate?: string;
  reason?: string;
  evidenceRef?: string;
  actorId?: number;
  createdAt?: string;
}
export function getProcurementRefunds(params: {
  contractId?: string;
  from?: string;
  keyword?: string;
  orderId?: string;
  pageNo: number;
  pageSize: number;
  to?: string;
}) {
  return requestClient.get<PageResult<ProcurementRefund>>(
    `${base}/refunds/page`,
    { params },
  );
}
