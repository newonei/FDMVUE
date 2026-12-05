import type { PageResult } from '@vben/request';

import type { ProcurementFinanceRecord } from './procurement-finance';

import { requestClient } from '#/api/request';

const base = '/fdmplatform/v1/expense';

export type ReimbursementGroup =
  | 'B2C'
  | 'CONTRACT'
  | 'FINANCE'
  | 'GENERAL'
  | 'HR';

export interface ExpenseEntity {
  active?: boolean;
  id: string;
  name: string;
  usages?: string[];
}
export interface ExpensePayer {
  companyId: number;
  id: string;
  name: string;
}
export interface ExpensePaymentAccount {
  accountNumberTail?: string;
  bankName?: string;
  currency?: string;
  id: number;
  name: string;
}
export interface ExpenseInvoiceRecognition {
  amount?: number | string;
  category?: string;
  error?: string;
  invoiceDate?: string;
  invoiceNo?: string;
  itemName?: string;
  recognized: boolean;
  sellerName?: string;
}
/** 当前账号在费用报销里的身份，和新建时带出的上次收款信息。 */
export interface ExpenseContext {
  canAudit: boolean;
  canPay: boolean;
  canSummarize: boolean;
  canViewAll: boolean;
  departmentName?: string;
  entities?: ExpenseEntity[];
  lastPayee?: { payeeAccount?: string; payeeName?: string };
  payers?: ExpensePayer[];
  reimbursementGroup: ReimbursementGroup;
  userId: number;
  userName: string;
  visibleReimbursementGroups: ReimbursementGroup[];
}
export interface ExpensePageParams {
  category?: string;
  contractId?: string;
  from?: string;
  group?: ReimbursementGroup;
  keyword?: string;
  orderId?: string;
  pageNo: number;
  pageSize: number;
  paymentStatus?: 'PAID' | 'UNPAID';
  status?: string;
  to?: string;
  view?: 'mine' | 'pending';
}
export interface ExpenseSourceRow {
  code: string;
  contractCode?: string;
  contractId: string;
  id: string;
  name?: string;
  orderId?: string;
  supplierName?: string;
}
export interface ExpenseSource {
  contractId: string;
  label: string;
  orderId?: string;
  products: { label: string; value: string }[];
}
export interface ExpenseSummaryRow {
  amount: number | string;
  currency: string;
  name: string;
}
export interface ExpenseSummary {
  byBinding: ExpenseSummaryRow[];
  byCategory: ExpenseSummaryRow[];
  byDepartment: ExpenseSummaryRow[];
  byMonth: ExpenseSummaryRow[];
}

export function getExpenseContext() {
  return requestClient.get<ExpenseContext>(`${base}/context`);
}
export function getExpensePaymentAccounts(payerEntityId: string) {
  return requestClient.get<ExpensePaymentAccount[]>(
    `${base}/payment-accounts`,
    {
      params: { payerEntityId },
      silent: true,
    },
  );
}
export function recognizeExpenseInvoices(
  files: readonly File[],
  signal?: AbortSignal,
) {
  const form = new FormData();
  for (const file of files) form.append('files', file, file.name);
  return requestClient.post<ExpenseInvoiceRecognition[]>(
    `${base}/invoices/recognize`,
    form,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      silent: true,
      timeout: 300_000,
    },
  );
}
export function getExpensePage(params: ExpensePageParams) {
  return requestClient.get<PageResult<ProcurementFinanceRecord>>(
    `${base}/page`,
    { params },
  );
}
export function getExpenseSources(params: {
  keyword?: string;
  pageNo: number;
  pageSize: number;
  type: 'CONTRACT' | 'ORDER';
}) {
  return requestClient.get<PageResult<ExpenseSourceRow>>(`${base}/sources`, {
    params,
  });
}
export function getExpenseSource(contractId: string, orderId?: string) {
  return requestClient.get<ExpenseSource>(`${base}/source`, {
    params: { contractId, orderId: orderId || undefined },
  });
}
export function getExpenseSummary(params: {
  from?: string;
  group?: ReimbursementGroup;
  to?: string;
}) {
  return requestClient.get<ExpenseSummary>(`${base}/summary`, { params });
}
