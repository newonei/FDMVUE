import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';
export type FinanceKind = 'BANK' | 'BUDGET';
interface FinanceTotal {
  amountCents: number;
  expectedRows: number;
  evidenceDate: string;
}
export interface FinanceEvidence extends FinanceTotal {
  id: number;
  kind: FinanceKind;
  archiveRef: string;
  status: 'APPROVED' | 'PENDING' | 'RETURNED';
  authorId: number;
  reviewerId?: number;
}
export interface FinanceReport {
  unchangedReimports: number;
  needsReviewRows: number;
  unverifiedScopeReceipts: number;
  bankBasisMatches: boolean;
  matchedRows: number;
  formalGross: null | number;
  formalNet: null | number;
  employerCosts: null | number;
  items: Record<string, number>;
  deliveries: Record<string, number>;
  baseTrialDifference: null | number;
  budget: FinanceTotal | null;
  bank: FinanceTotal | null;
  budgetDifference: null | number;
  bankDifference: null | number;
}
const base = '/fdmhrm/analytics/pay-finance';
export const payFinance = (params: TeamPeriod) =>
  requestClient.get<FinanceReport>(base, { params });
export const financeHistory = (params: TeamPeriod) =>
  requestClient.get<FinanceEvidence[]>(`${base}/evidence`, { params });
export const enterFinance = (
  data: FinanceTotal &
    TeamPeriod & {
      archiveRef: string;
      kind: FinanceKind;
      requestKey: string;
    },
) => requestClient.post<number>(`${base}/evidence`, data);
export const reviewFinance = (
  params: TeamPeriod & { approve: boolean; id: number },
) => requestClient.post<boolean>(`${base}/review`, undefined, { params });
