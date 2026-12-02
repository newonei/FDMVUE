import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export type RenewalState =
  | 'CLOSED'
  | 'ISSUED'
  | 'PENDING'
  | 'STALE'
  | 'VERIFIED';
export interface RenewalRow {
  id: number;
  companyId: number;
  deptId: number;
  interviewId: number;
  applicationId: number;
  candidateId: number;
  candidateName: string;
  roundNo: number;
  startAt: string;
  state: RenewalState;
  upcoming: number;
  requestedAt: string;
  reviewedBy?: number;
  reviewedAt?: string;
  basisRef?: string;
  reviewNote?: string;
  issuedBy?: number;
  issuedAt?: string;
  replacementId?: number;
}
const base = '/fdmhrm/recruitment/invite-renewals';
export function getRenewals(params: {
  companyId?: number;
  deptId?: number;
  pageNo: number;
  pageSize: number;
  status: RenewalState;
}) {
  return requestClient.get<PageResult<RenewalRow>>(`${base}/page`, { params });
}
export function reviewRenewal(
  id: number,
  data: { basisRef: string; decision: 'CLOSE' | 'VERIFY'; note: string },
) {
  return requestClient.post<boolean>(`${base}/${id}/review`, data);
}
export function issueRenewal(id: number) {
  return requestClient.post<{
    link?: null | { tenantId: number; token: string };
    state: 'ALREADY_ISSUED' | 'ISSUED';
  }>(`${base}/${id}/issue`);
}
