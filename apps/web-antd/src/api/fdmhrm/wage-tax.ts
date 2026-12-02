import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export type WageTaxMode = 'NONRESIDENT_MONTHLY' | 'RESIDENT_CUMULATIVE';
export interface WageTaxBracket {
  upperCents: null | number;
  ratePercent: number;
  quickCents: number;
}
export interface TaxScope {
  companyId: number;
  deptId: number;
}
export interface TaxRuleInput extends TaxScope {
  payerRef: string;
  mode: WageTaxMode;
  startMonth: string;
  endMonth?: string;
  brackets: WageTaxBracket[];
  incomeCodes: string[];
  approvalRef: string;
  requestKey: string;
}
interface Version {
  id: number;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  submittedBy: number;
  reviewedBy?: null | number;
  reviewNote?: string;
  replacesId?: null | number;
}
export interface TaxRule
  extends Omit<TaxRuleInput, 'companyId' | 'deptId' | 'requestKey'>, Version {}
export interface TaxPrevious {
  throughMonth?: string;
  incomeCents: number;
  deductionCents: number;
  reliefCents: number;
  withheldCents: number;
  reference: string;
}
export interface TaxLedger {
  incomeBasis: 'EXTERNAL' | 'PAYROLL_ITEMS';
  externalIncomeCents?: number;
  incomeRef: string;
  socialBasis: 'EXTERNAL' | 'NONE' | 'VERIFIED_CONTRIBUTIONS';
  personalItems: string[];
  externalSocialCents?: number;
  socialRef: string;
  exemptCents: number;
  basicCents: number;
  additionalCents: number;
  otherCents: number;
  reliefCents: number;
  previous?: TaxPrevious;
  conflictingPlanId?: number;
  resolutionRef?: string;
}
export interface TaxSource {
  sourceHash: string;
  payrollRowId: string;
  payrollVersion: number;
  sourceTaxCents: number;
  wageItems: Record<string, number>;
  verifiedPersonalItems: Record<string, number>;
  taxPlanId?: null | number;
  taxPlanCents?: null | number;
}
export interface TaxFilingInput {
  trialId: number;
  ruleId: number;
  paidOn: string;
  sourceHash: string;
  ledger: TaxLedger;
  filingRef: string;
  requestKey: string;
}
export interface TaxFiling extends Version {
  ruleId: number;
  payerRef: string;
  wageMonth: string;
  paidOn: string;
  taxMonth: string;
  sourceTrialId: number;
  sourceHash: string;
  payrollRowId: string;
  payrollVersion: number;
  ledger: TaxLedger;
  filingRef: string;
}
export interface TaxContext extends TaxScope {
  employeeId: number;
  wageMonth: string;
  source: TaxSource;
  filings: TaxFiling[];
}
export interface TaxCalculation {
  currentIncomeCents: number;
  personalDeductionCents: number;
  currentDeductionsCents: number;
  cumulativeIncomeCents: number;
  cumulativeDeductionsCents: number;
  taxableCents: number;
  bracketNo: number;
  bracket: WageTaxBracket;
  taxBeforeReliefCents: number;
  reliefCents: number;
  previousWithheldCents: number;
  signedBalanceCents: number;
  taxCents: number;
}
export interface WageTaxEvidence {
  filingId: number;
  ruleId: number;
  effectiveRuleId?: null | number;
  sourceTrialId: number;
  wageMonth: string;
  paidOn: string;
  taxMonth: string;
  payerRef: string;
  mode: WageTaxMode;
  status: string;
  ruleRef: string;
  filingRef: string;
  sourceHash: string;
  ledger: TaxLedger;
  calculation?: null | TaxCalculation;
  planId?: null | number;
  planCents?: null | number;
  resolutionRef?: string;
}
const base = '/fdmhrm/attendance/pay/tax';
export const taxRules = (scope: TaxScope, pageNo: number) =>
  requestClient.get<{
    canManageCompany: boolean;
    eligibleIncomeCodes: string[];
    page: PageResult<TaxRule>;
  }>(`${base}/rules`, { params: { ...scope, pageNo, pageSize: 10 } });
export const taxContext = (trialId: number) =>
  requestClient.get<TaxContext>(`${base}/context`, { params: { trialId } });
export const proposeTaxRule = (input: TaxRuleInput) =>
  requestClient.post<number>(`${base}/rules`, input);
export const previewTaxFiling = (input: TaxFilingInput) =>
  requestClient.post<TaxCalculation>(`${base}/preview`, input);
export const proposeTaxFiling = (input: TaxFilingInput) =>
  requestClient.post<number>(`${base}/filings`, input);
export const reviewTax = (
  kind: 'filings' | 'rules',
  id: number,
  scope: TaxScope,
  approve: boolean,
  note: string,
) =>
  requestClient.post<boolean>(
    `${base}/${kind}/${id}/review`,
    { approve, note },
    { params: scope },
  );
