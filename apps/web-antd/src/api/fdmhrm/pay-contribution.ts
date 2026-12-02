import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export type ContributionFamily = 'FUND' | 'SOCIAL';
export interface Rate {
  code: string;
  label: string;
  minCents: number;
  maxCents?: null | number;
  employerPercent: number;
  personalPercent: number;
}
interface Version {
  id: number;
  family: ContributionFamily;
  region: string;
  rates: Rate[];
  approval_ref: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  submitted_by: number;
  reviewed_by?: number;
  review_note?: string;
  replaces_id?: number;
}
export interface Rule extends Version {
  start_month: string;
  end_month?: string;
}
export interface Filing extends Version {
  wage_month: string;
  rule_id: number;
  bases: Record<string, number>;
  resolutions: Record<string, Resolution>;
}
export interface Resolution {
  planId: number;
  basis: 'EMPLOYEE_PLAN' | 'REGIONAL';
  approvalRef: string;
}
export interface ContributionSource {
  family: ContributionFamily;
  filingId: number;
  ruleId: number;
  effectiveRuleId?: number;
  region: string;
  ruleRef: string;
  filingRef: string;
  status: string;
  rates: {
    appliedBaseCents: number;
    declaredBaseCents: number;
    employerCents: number;
    personalCents: number;
    rate: Rate;
  }[];
  items: {
    appliedCents?: number;
    item: string;
    planCents?: number;
    planId?: number;
    regionalCents?: number;
    resolutionRef?: string;
    status: string;
  }[];
}
export interface ContributionScope {
  companyId: number;
  deptId: number;
}
export interface EmployeePick {
  id: number;
  employee_no: string;
  name: string;
}
export interface PayPlanPick {
  id: number;
  item_code: string;
  effective_date: string;
  monthly_cents: number;
  first_month_total_cents?: number;
}
const base = '/fdmhrm/attendance/pay/contributions';
export const contributionRules = (scope: ContributionScope, pageNo: number) =>
  requestClient.get<{ canMaintainRules: boolean; page: PageResult<Rule> }>(
    `${base}/rules`,
    { params: { ...scope, pageNo, pageSize: 10 } },
  );
export const contributionEmployees = (
  scope: ContributionScope,
  month: string,
  keyword: string,
) =>
  requestClient.get<EmployeePick[]>(`${base}/employees`, {
    params: { ...scope, month, keyword },
  });
export const contributionFilings = (
  scope: ContributionScope,
  employeeId: number,
  month: string,
  pageNo: number,
) =>
  requestClient.get<PageResult<Filing>>(`${base}/filings`, {
    params: { ...scope, employeeId, month, pageNo, pageSize: 10 },
  });
export const contributionPlans = (
  scope: ContributionScope,
  employeeId: number,
  month: string,
  family: ContributionFamily,
) =>
  requestClient.get<PayPlanPick[]>(`${base}/plan-options`, {
    params: { ...scope, employeeId, month, family },
  });
export const submitContributionRule = (
  body: ContributionScope & {
    approvalRef: string;
    endMonth?: string;
    family: ContributionFamily;
    rates: Rate[];
    region: string;
    requestKey: string;
    startMonth: string;
  },
) => requestClient.post<number>(`${base}/rules`, body);
export const submitContributionFiling = (
  body: ContributionScope & {
    approvalRef: string;
    bases: Record<string, number>;
    employeeId: number;
    month: string;
    requestKey: string;
    resolutions: Record<string, Resolution>;
    ruleId: number;
  },
) => requestClient.post<number>(`${base}/filings`, body);
export const reviewContribution = (
  scope: ContributionScope,
  kind: 'filings' | 'rules',
  id: number,
  approve: boolean,
  note: string,
) =>
  requestClient.post<boolean>(
    `${base}/${kind}/${id}/review`,
    { approve, note },
    { params: scope },
  );
