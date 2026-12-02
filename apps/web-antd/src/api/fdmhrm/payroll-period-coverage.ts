import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export type ReviewState =
  | 'NO_TRIAL'
  | 'PENDING_REVIEW'
  | 'REVIEWED'
  | 'SOURCE_CHANGED'
  | 'UNVERIFIED';

export interface ReconciliationEmployee {
  employeeId: number;
  employeeNo: string;
  name: string;
  postNames: string[];
  state: ReviewState;
  identity: 'LINKED' | 'UNBOUND';
  payrollMatch: 'AMBIGUOUS' | 'NONE' | 'ONE' | 'UNKNOWN';
  lockedAttendance: boolean;
  trialId: null | number;
  reviewMode: 'ITEMIZED' | 'LEGACY' | 'NO_DIFFERENCES' | 'SINGLE_REASON' | null;
  reasons: string[];
}

export interface PayrollCoverage {
  month: string;
  periodId: null | number;
  periodStatus: 'LOCKED' | 'MISSING' | 'OPEN';
  rosterTotal: number;
  restrictedCount: number;
  counts: Record<ReviewState, number>;
  rows: PageResult<ReconciliationEmployee>;
  payrollUniverse: 'UNPROVEN';
  orphanPayrollRows: null;
}

export function getPayrollCoverage(
  companyId: number,
  deptId: number,
  month: string,
  pageNo: number,
) {
  return requestClient.get<PayrollCoverage>(
    '/fdmhrm/attendance/pay/reconciliation-coverage',
    {
      params: { companyId, deptId, month, pageNo, pageSize: 20 },
    },
  );
}
