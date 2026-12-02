import { requestClient } from '#/api/request';
export interface SecondaryJob {
  assignment_id: number;
  dept_id: number;
  dept_name: string;
  post_id: number;
  post_name: string;
  start_date: string;
  end_date: null | string;
}
export interface SecondaryLine extends SecondaryJob {
  monthly_cents: number;
  first_partial_cents: null | number;
  last_partial_cents: null | number;
  status?: string;
  monthCents?: null | number;
  from?: null | string;
  to?: null | string;
}
export type AllowanceMode = 'CAP' | 'STOP' | 'SUM';
export interface SecondaryPolicy {
  id: number;
  first_month: string;
  last_month: string;
  mode: AllowanceMode;
  base_cents: number;
  cap_cents: null | number;
  approval_ref: string;
  basis: string;
  status: string;
  submitted_by: number;
  reviewed_by: null | number;
  review_note: null | string;
  prior_id: null | number;
  lines: SecondaryLine[];
}
export interface SecondaryEvidence extends Omit<SecondaryPolicy, 'lines'> {
  assignments: SecondaryLine[];
  sumCents: number;
  afterCapCents: null | number;
  expectedCents: null | number;
  sourceCents: number;
  employeePlanId: null | number;
  employeePlanCents: null | number;
}
const base = '/fdmhrm/attendance/pay/secondary-allowances';
export const secondaryContext = (
  periodId: number,
  employeeId: number,
  firstMonth: string,
  lastMonth: string,
) =>
  requestClient.get<{
    assignments: SecondaryJob[];
    policies: SecondaryPolicy[];
  }>(base, { params: { periodId, employeeId, firstMonth, lastMonth } });
export const proposeSecondaryAllowance = (data: object) =>
  requestClient.post<number>(base, data);
export const reviewSecondaryAllowance = (
  id: number,
  periodId: number,
  employeeId: number,
  approve: boolean,
  note: string,
) =>
  requestClient.post<boolean>(`${base}/${id}/review`, {
    periodId,
    employeeId,
    approve,
    note,
  });
