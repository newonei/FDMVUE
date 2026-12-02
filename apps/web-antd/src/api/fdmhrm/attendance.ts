import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';
const base = '/fdmhrm/attendance';
export interface TimeOffPolicy {
  id: number;
  effective_day: number | string;
  enabled: number;
  factor: number;
  approval_ref: string;
}
export interface BalanceLedger {
  balances: {
    balance_minutes: number;
    company_id: number;
    company_name: string;
  }[];
  entries: PageResult<AttendanceRow>;
}
export function getTimeOffLedger(
  pageNo: number,
  periodId?: number,
  employeeId?: number,
) {
  return requestClient.get<BalanceLedger>(
    `${base}/time-off/${periodId ? 'ledger' : 'mine'}`,
    { params: { pageNo, pageSize: 20, periodId, employeeId } },
  );
}
export function getTimeOffPolicies(periodId: number) {
  return requestClient.get<{ canSet: boolean; versions: TimeOffPolicy[] }>(
    `${base}/time-off/policy`,
    { params: { periodId } },
  );
}
export function saveTimeOffPolicy(data: object) {
  return requestClient.post(`${base}/time-off/policy`, data);
}
export function adjustTimeOff(data: object) {
  return requestClient.post(`${base}/time-off/adjust`, data);
}
export function timeOffDay(periodId: number, dayId: number) {
  return requestClient.get<{
    allocation: { mode?: string };
    policy: Partial<TimeOffPolicy>;
  }>(`${base}/time-off/day`, { params: { periodId, dayId } });
}
export interface FactoryLine {
  item: string;
  categories: Record<string, number>;
  factoryCents: number;
  sourceCents: number;
  differenceCents: number;
}
export interface FactoryResults {
  factories: { id: number; name: string }[];
  checks: {
    factory_id: number;
    id: number;
    lines_json: string;
    settled_at: number | string;
    settlement_id: number;
  }[];
}
export function paySlipStatus(id: number) {
  return requestClient.get<{
    first_viewed_at?: number;
    sent_at?: number;
    status: string;
  }>(`${base}/pay/trials/${id}/payslip`);
}
export function payrollFactoryOptions(id: number) {
  return requestClient.get<FactoryResults>(
    `${base}/pay/trials/${id}/factories`,
  );
}
export function reconcileFactoryPay(
  id: number,
  factoryId: number,
  items: Record<string, string>,
) {
  return requestClient.post(`${base}/pay/trials/${id}/factory-check`, {
    factoryId,
    items,
  });
}
export interface DayProof {
  id: number;
  category: string;
  date_from: number | string;
  date_to: number | string;
  minutes: null | number;
  used_elsewhere: number;
  on_day: null | number;
}
export function attendanceProofs(period: number, day: number) {
  return requestClient.get<DayProof[]>(
    `${base}/periods/${period}/records/${day}/proofs`,
  );
}
export function reconcileAttendanceDay(
  period: number,
  day: AttendanceDay,
  claims: Record<number, number>,
  overtimeMode?: string,
) {
  return requestClient.post<number>(`${base}/periods/${period}/reconcile`, {
    day,
    claims,
    overtimeMode,
  });
}
export interface AttendanceRow {
  id: number;
  [key: string]: null | number | string | undefined;
}
export interface AttendanceDay {
  id: number;
  revision: number;
  scheduledStart: null | string;
  scheduledEnd: null | string;
  breakStart: null | string;
  breakEnd: null | string;
  clockIn: null | string;
  clockOut: null | string;
  leaveMinutes: number;
  unpaidMinutes: number;
  overtimeMinutes: number;
  disposition: string;
  evidence: string;
  reviewNote: string;
}
export interface PaySources {
  companyId: number;
  deptId: number;
  payroll: { department: string; id: string; version: number }[];
  results: {
    batch_id: number;
    company_basis: string;
    grade: string;
    id: number;
  }[];
  rules: { id: number; label: string; start_period: string }[];
}
export interface PayExplanation {
  status: string;
  evidenceRefs: string[];
  observations: string[];
  actions: string[];
}
export function attendancePeriods(
  pageNo: number,
  pageSize: number,
  companyId?: number,
  deptId?: number,
) {
  return requestClient.get<PageResult<AttendanceRow>>(`${base}/periods`, {
    params: { pageNo, pageSize, companyId, deptId },
  });
}
export function createAttendancePeriod(data: object) {
  return requestClient.post<number>(`${base}/periods`, data);
}
export function attendancePeriodAction(
  id: number,
  action: 'lock' | 'reopen' | 'sync',
  reason?: string,
) {
  return requestClient.post(
    `${base}/periods/${id}/${action}`,
    reason ? { reason } : undefined,
  );
}
export function attendanceRecords(
  id: number,
  snapshots: boolean,
  pageNo: number,
  pageSize: number,
  keyword: string,
) {
  return requestClient.get<PageResult<AttendanceRow>>(
    `${base}/periods/${id}/records`,
    { params: { snapshots, pageNo, pageSize, keyword } },
  );
}
export function saveAttendanceRecords(id: number, rows: AttendanceDay[]) {
  return requestClient.post<number>(`${base}/periods/${id}/records`, { rows });
}
export function retireAttendanceDay(id: number, day: number, reason: string) {
  return requestClient.post(`${base}/periods/${id}/records/${day}/retire`, {
    reason,
  });
}
export function savePayRule(data: object) {
  return requestClient.post<number>(`${base}/pay/rules`, data);
}
export function employeePayPlans(
  periodId: number,
  employeeId: number,
  pageNo: number,
) {
  return requestClient.get<PageResult<AttendanceRow>>(
    `${base}/pay/employee-plans`,
    { params: { periodId, employeeId, pageNo, pageSize: 10 } },
  );
}
export function proposeEmployeePayPlan(data: object) {
  return requestClient.post<number>(`${base}/pay/employee-plans`, data);
}
export function reviewEmployeePayPlan(
  id: number,
  approve: boolean,
  note: string,
) {
  return requestClient.post(`${base}/pay/employee-plans/${id}/review`, {
    approve,
    note,
  });
}
export function paySources(periodId: number, employeeId: number) {
  return requestClient.get<PaySources>(`${base}/pay/sources`, {
    params: { periodId, employeeId },
  });
}
export function preparePayTrial(data: object) {
  return requestClient.post<number>(`${base}/pay/trials`, data);
}
export function payTrials(periodId: number, pageNo: number, pageSize: number) {
  return requestClient.get<PageResult<AttendanceRow>>(`${base}/pay/trials`, {
    params: { periodId, pageNo, pageSize },
  });
}
export interface PayCenterCost {
  status: string;
  center_code: string;
  center_name: string;
  people: number;
  gross_cents: number;
}
export const payCenterCosts = (periodId: number, pageNo: number) =>
  requestClient.get<PageResult<PayCenterCost>>(`${base}/pay/center-cost`, {
    params: { periodId, pageNo, pageSize: 20 },
  });
export interface PayReviewLine {
  item: string;
  sourceCents: number;
  trialCents: number;
  differenceCents: number;
  note: null | string;
  evidenceRef: null | string;
  reviewedBy: null | number;
  reviewedAt: null | string;
}
export interface PayItemReview {
  state:
    | 'HISTORICAL_SUMMARY'
    | 'NO_DIFFERENCES'
    | 'PENDING'
    | 'SIGNED'
    | 'SUPERSEDED';
  mode: 'ITEMIZED' | 'NO_DIFFERENCES' | 'SINGLE_REASON' | null;
  fingerprint: string;
  items: PayReviewLine[];
}
export interface PayTrialDetail {
  company_id?: number;
  dept_id?: number;
  id: number;
  status: string;
  kind: string;
  period: string;
  booking_period: string;
  trial_gross_cents: number;
  trial_net_cents: number;
  delta_cents: number;
  payroll_row_id: string;
  payroll_version: number;
  prior_trial_id?: null | number;
  prepared_by: number;
  confirmed_by?: null | number;
  confirmed_at?: null | number | string;
  disposition?: null | string;
  source_json: string;
  lines_json: string;
  itemReview?: null | PayItemReview;
}
export interface PayReviewSubmission {
  reason: string;
  fingerprint: string;
  items: { evidenceRef: string; item: string; note: string }[];
}
export function payTrialDetail(id: number) {
  return requestClient.get<PayTrialDetail>(`${base}/pay/trials/${id}`);
}
export interface HandoffState {
  id?: number;
  booking_period?: string;
  applied_version?: number;
}
export const hrPayHandoff = (id: number) =>
  requestClient.get<HandoffState>(`${base}/pay/trials/${id}/handoff`);
export const submitPayHandoff = (id: number) =>
  requestClient.post<HandoffState>(`${base}/pay/trials/${id}/handoff`);
export function confirmPayTrial(id: number, data: PayReviewSubmission) {
  return requestClient.post(`${base}/pay/trials/${id}/confirm`, data);
}
export function explainPayTrial(id: number) {
  return requestClient.post<PayExplanation>(`${base}/pay/trials/${id}/explain`);
}
