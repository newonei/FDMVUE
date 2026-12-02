import { requestClient } from '#/api/request';
export interface RequisitionFunding {
  status: string;
  targetDate: string;
  headcount: number;
  planId: null | number;
  positions: null | number;
  occupied: number;
  reserved: number;
  available: null | number;
  revision: number;
  recordedPlanId: null | number;
  budgetMode: 'AMOUNT' | 'EXEMPT' | null;
  amount: null | string;
  currency: null | string;
  budgetRef: null | string;
  overPlanRef: null | string;
  approvedBy: null | number;
  needsRecording: boolean;
}
export interface FundingApproval {
  revision: number;
  recordedPlanId: null | number;
  targetDate: string;
  headcount: number;
  budgetMode: 'AMOUNT' | 'EXEMPT';
  amount: null | string;
  currency: null | string;
  budgetRef: string;
  overPlanRef: null | string;
  recordedBy: number;
  approvedBy: null | number;
  approvedPositions: null | number;
  approvedOccupied: null | number;
  approvedReserved: null | number;
  retired: boolean;
}
export const getFundingHistory = (id: number) =>
  requestClient.get<FundingApproval[]>(
    `/fdmhrm/recruitment/requisitions/${id}/funding/history`,
  );
export const getRequisitionFunding = (id: number) =>
  requestClient.get<RequisitionFunding>(
    `/fdmhrm/recruitment/requisitions/${id}/funding`,
  );
export const saveRequisitionFunding = (
  id: number,
  data: {
    amount?: string;
    budgetMode: 'AMOUNT' | 'EXEMPT';
    budgetRef: string;
    currency?: string;
    expectedRevision: number;
    overPlanRef?: string;
    planId: null | number;
  },
) =>
  requestClient.post<unknown>(
    `/fdmhrm/recruitment/requisitions/${id}/funding`,
    data,
  );
