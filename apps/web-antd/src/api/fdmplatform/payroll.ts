import { requestClient } from '#/api/request';

const base = '/fdmplatform/payroll';

export type PayrollAmountField =
  | 'adjustment'
  | 'attendanceDeduction'
  | 'base'
  | 'beeAward'
  | 'bonus'
  | 'commission'
  | 'employerFund'
  | 'employerSocial'
  | 'grade'
  | 'gross'
  | 'net'
  | 'otherAddition'
  | 'otherAllowance'
  | 'otherDeduction'
  | 'performance'
  | 'performanceBase'
  | 'personalFund'
  | 'personalSocial'
  | 'priorBonus'
  | 'priorPaid'
  | 'shiftAllowance'
  | 'tax'
  | 'tenurePay';

export type PayrollStatisticField =
  | 'attendanceDays'
  | 'deductionDays'
  | 'performanceFactor'
  | 'seq'
  | 'sickDays'
  | 'tenure';

export type PayrollTextField =
  | 'company'
  | 'department'
  | 'joined'
  | 'left'
  | 'name';

export type PayrollValues = Record<PayrollAmountField, number> &
  Record<PayrollStatisticField, null | number> &
  Record<PayrollTextField, string> & {
    employeeNo?: null | string;
    payingCompany?: null | string;
    region?: string;
  };

export type PayrollRow = PayrollValues & { employeeKey: string; id: string };

export interface PayrollBatch {
  importedAt?: number | string;
  rows: PayrollRow[];
  source: string;
  version: number | string;
}

export interface PayrollImportPreview {
  errors: string[];
  rows: PayrollValues[];
  sheet: string;
  version: number | string;
}

export interface PayrollMonthlyTotals {
  /** Amounts are integer cents. */
  gross: number;
  month: string;
  net: number;
  people: number;
}

export interface PayrollOrganization {
  company: string;
  department: string;
  payingCompany?: string;
  region?: string;
}

export interface PayrollAnalyticsOptions {
  months: string[];
  organizations: PayrollOrganization[];
}

export interface PayrollEmployeeMatch extends PayrollOrganization {
  candidateEmployeeNo?: null | string;
  employeeKey: string;
  employeeNo?: null | string;
  firstMonth: string;
  lastMonth: string;
  name: string;
  payingCompanies?: string[];
  recordedEmployeeNo?: null | string;
}

export interface PayrollEmployeeMonth {
  month: string;
  row: PayrollRow;
}

export type PayrollIncome = Partial<Record<PayrollAmountField, number>>;

export interface PayrollMonthlyAnalytics extends PayrollMonthlyTotals {
  income: PayrollIncome;
}

export interface PayrollDepartmentMonth
  extends PayrollMonthlyTotals, PayrollOrganization {
  employerFund: number;
  employerSocial: number;
}

interface PayrollYearRange {
  endYear?: number;
  startYear?: number;
}

interface PayrollMonthRange {
  endMonth?: string;
  startMonth?: string;
}

interface PayrollAnalyticsScope {
  company?: string;
  department?: string;
  /** Omitted selects all payers. Empty selects records pending confirmation. */
  payingCompany?: string;
  region?: string;
}

export interface PayrollRangeQuery extends PayrollAnalyticsScope {
  endMonth: string;
  keyword?: string;
  startMonth: string;
}

interface PayrollRangePage {
  page: number;
  pageSize: number;
}

interface PayrollReconciliationAmounts {
  /** All reconciliation amounts are integer cents. */
  calculatedNet: number;
  deductionTotal: number;
  /** Calculated net pay minus the imported net pay. */
  difference: number;
  gross: number;
  net: number;
}

export type PayrollSourceMatchStatus = 'INSUFFICIENT' | 'MATCHED' | 'MISMATCH';

export interface PayrollSourceMatchCounts {
  insufficient: number;
  matched: number;
  mismatch: number;
}

export interface PayrollReconciliationBatch extends PayrollReconciliationAmounts {
  absoluteDifference: number;
  importedAt: null | number | string;
  mismatchCount: number;
  month: string;
  rowCount: number;
  source: string;
  sourceMatchCounts?: PayrollSourceMatchCounts;
  version: number;
}

export interface PayrollReconciliationSummary {
  batches: PayrollReconciliationBatch[];
  mismatchRows: number;
  sourceMatchCounts?: PayrollSourceMatchCounts;
  tolerance: number;
  totalRows: number;
  unlinkedMismatchRows: number;
  unlinkedRows: number;
  unlinkedSourceMatchCounts?: PayrollSourceMatchCounts;
}

interface PayrollHistoricalSource {
  grossColumn: string;
  netColumn: string;
  rows: number[];
  sheet: string;
  workbook: string;
}

export interface PayrollReconciliationRow
  extends PayrollOrganization, PayrollReconciliationAmounts {
  employerFund: null | number;
  employerSocial: null | number;
  historicalDifference?: null | number;
  historicalSource?: null | PayrollHistoricalSource;
  id: string;
  month: string;
  name: string;
  otherDeduction: null | number;
  personalFund: null | number;
  personalSocial: null | number;
  priorPaid: null | number;
  sourceMatchStatus?: PayrollSourceMatchStatus;
  tax: null | number;
  version: number;
}

export type PayrollReconciliationQuery = PayrollRangePage &
  (
    | { month: string; scope?: never; version: number }
    | { month?: never; scope?: 'unlinked'; version?: never }
  ) & {
    payingCompany?: string;
    sourceMatchStatus?: PayrollSourceMatchStatus;
  };

export function getPayrollReconciliationBatches(payingCompany?: string) {
  return requestClient.get<PayrollReconciliationSummary>(
    `${base}/reconciliation/batches`,
    { params: { payingCompany } },
  );
}

export function getPayrollReconciliationRows(
  params: PayrollReconciliationQuery,
) {
  return requestClient.get<{
    items: PayrollReconciliationRow[];
    total: number;
  }>(`${base}/reconciliation/rows`, { params });
}

export function getPayrollAnalyticsOptions() {
  return requestClient.get<PayrollAnalyticsOptions>(
    `${base}/analytics/options`,
  );
}

export function searchPayrollEmployees(
  params: PayrollAnalyticsScope &
    PayrollMonthRange & { keyword?: string; page: number },
) {
  return requestClient.get<{ hasMore: boolean; items: PayrollEmployeeMatch[] }>(
    `${base}/analytics/employees`,
    { params },
  );
}

export function getPayrollEmployeeMonths(
  params: PayrollAnalyticsScope &
    PayrollMonthRange &
    PayrollYearRange & { employeeKey: string },
) {
  return requestClient.get<PayrollEmployeeMonth[]>(
    `${base}/analytics/employee-months`,
    { params },
  );
}

export function getPayrollMonthlyAnalytics(
  params: PayrollAnalyticsScope &
    PayrollMonthRange &
    PayrollYearRange & { employeeKey?: string; keyword?: string },
) {
  return requestClient.get<PayrollMonthlyAnalytics[]>(
    `${base}/analytics/monthly`,
    { params },
  );
}

export function getPayrollDepartmentMonths(
  params: PayrollAnalyticsScope &
    PayrollMonthRange & {
      employeeKey?: string;
      keyword?: string;
      year?: number;
    },
) {
  return requestClient.get<PayrollDepartmentMonth[]>(
    `${base}/analytics/departments`,
    { params },
  );
}

export type PayrollDeliveryStatus =
  | 'ACCEPTED'
  | 'DELIVERED'
  | 'EXPIRED'
  | 'FAILED'
  | 'QUEUED'
  | 'REVOKED'
  | 'SENDING'
  | 'UNCERTAIN'
  | 'VIEWED';

export type PayrollRowStatus = 'PENDING' | PayrollDeliveryStatus;

export interface PayrollRangeRow extends PayrollEmployeeMonth {
  status: PayrollRowStatus;
}

export interface PayrollPeriodDelivery {
  delivery: PayrollDelivery;
  month: string;
}

export interface PayrollDelivery {
  company: string;
  department: string;
  error?: string;
  id: string;
  minutes: number;
  name: string;
  recipient: string;
  rowId: string;
  sentAt?: number | string;
  status: PayrollDeliveryStatus;
  userId: number | string;
}

export interface PayrollCandidate {
  department: string;
  dingTalkName: string;
  nickname: string;
  userId: number | string;
}

export interface PayrollRecipient {
  rowId: string;
  userId: PayrollCandidate['userId'];
}

export interface PayrollSlipField {
  group: string;
  key: string;
  label: string;
}

export interface PayrollSettings {
  availableFields: PayrollSlipField[];
  fields: string[];
  minutes: number;
}

export function getPayrollMonth(month: string) {
  return requestClient.get<PayrollBatch>(`${base}/month`, {
    params: { month },
  });
}

export function getPayrollTrend(
  month: string,
  company: string,
  department: string,
) {
  return requestClient.get<PayrollMonthlyTotals[]>(`${base}/trend`, {
    params: {
      company: company || undefined,
      department: department || undefined,
      month,
    },
  });
}

export function getPayrollRows(params: PayrollRangePage & PayrollRangeQuery) {
  return requestClient.get<{ items: PayrollRangeRow[]; total: number }>(
    `${base}/rows`,
    { params },
  );
}

export function getPayrollDeliveryRange(
  params: PayrollRangePage & PayrollRangeQuery,
) {
  return requestClient.get<{ items: PayrollPeriodDelivery[]; total: number }>(
    `${base}/deliveries/range`,
    { params },
  );
}

export function getPayrollDeliveryProgress(params: PayrollRangeQuery) {
  return requestClient.get<Partial<Record<PayrollRowStatus, number>>>(
    `${base}/delivery-progress`,
    { params },
  );
}

export function getPayrollHistory(rowId: string) {
  return requestClient.get<PayrollMonthlyTotals[]>(`${base}/history`, {
    params: { rowId },
  });
}

export function previewPayrollImport(
  file: File,
  month: string,
  payingCompany?: string,
  handoffIds?: number[],
) {
  return requestClient.upload<PayrollImportPreview>(
    `${base}/import/preview`,
    {
      file,
      month,
      ...(payingCompany ? { payingCompany } : {}),
      ...(handoffIds?.length ? { handoffIds: handoffIds.join(',') } : {}),
    },
    { timeout: 60_000 },
  );
}

export function commitPayrollImport(
  file: File,
  month: string,
  version: PayrollBatch['version'],
  payingCompany?: string,
  handoffIds?: number[],
) {
  return requestClient.upload<PayrollBatch>(
    `${base}/import/commit`,
    {
      file,
      month,
      version: String(version),
      ...(payingCompany ? { payingCompany } : {}),
      ...(handoffIds?.length ? { handoffIds: handoffIds.join(',') } : {}),
    },
    { timeout: 60_000 },
  );
}
export interface PayrollHandoff {
  id: number;
  trialId: number;
  name: string;
  kind: string;
  period: string;
  bookingPeriod: string;
  grossCents: number;
  netCents: number;
  status: string;
  appliedVersion?: number;
}
export const payrollHandoffs = (month: string, pageNo: number) =>
  requestClient.get<{ list: PayrollHandoff[]; total: number }>(
    `${base}/import/hr-handoffs`,
    { params: { month, pageNo, pageSize: 10 } },
  );
export const payrollHandoffItems = (id: number) =>
  requestClient.get<Record<string, number>>(`${base}/import/hr-handoff-items`, {
    params: { id },
  });

export function updatePayrollPayingCompany(params: {
  payingCompany: string;
  previousPayingCompany: string;
  rowId: string;
}) {
  return requestClient.put<boolean>(`${base}/rows/paying-company`, params);
}

export function getPayrollSettings() {
  return requestClient.get<PayrollSettings>(`${base}/settings`);
}

export function updatePayrollSettings(minutes: number, fields: string[]) {
  return requestClient.put<PayrollSettings>(`${base}/settings`, {
    fields,
    minutes,
  });
}

export function getPayrollDeliveries(month: string) {
  return requestClient.get<PayrollDelivery[]>(`${base}/deliveries`, {
    params: { month },
  });
}

export function getPayrollCandidates(rowIds: string[]) {
  return requestClient.post<Record<string, PayrollCandidate[]>>(
    `${base}/candidates`,
    { rowIds },
  );
}

export function sendPayrollSlips(
  recipients: PayrollRecipient[],
  fields: string[],
) {
  return requestClient.post<PayrollDelivery[]>(`${base}/send`, {
    fields,
    recipients,
  });
}
