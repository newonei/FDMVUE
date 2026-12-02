import { requestClient } from '#/api/request';
const base = '/fdmhrm/attendance/time-off/quota';
export interface QuotaPolicy {
  id: number;
  effectiveDay: string;
  enabled: boolean;
  validityUnit?: string;
  validityCount?: number;
  useOrder?: string;
  carryMonth?: number;
  carryDay?: number;
  carryCapMinutes?: number;
  carryDays?: number;
  approvalRef: string;
  reviewNote?: string;
  status: string;
  canReview: boolean;
}
export interface QuotaAccount {
  asOf: string;
  availableMinutes: number;
  managed: boolean;
  lots: {
    earnedMinutes: number;
    earnedOn: string;
    quotaPolicyId: number;
    remainingMinutes: number;
    sourceDeptId: number;
    sourceId: number;
    validThrough: string;
  }[];
  events: {
    effectiveDay: string;
    kind: string;
    minutes: number;
    policyId: number;
    sourceId: number;
    targetId: number;
  }[];
  audit: {
    changeEntryId?: number;
    deltaMinutes: number;
    effectiveDay: string;
    id: number;
    kind: string;
    policyId: number;
    recordedAt: string;
    sourceId: number;
    targetId: number;
  }[];
}
export const readQuotaPolicies = (periodId: number) =>
  requestClient.get<{ canSet: boolean; versions: QuotaPolicy[] }>(
    `${base}/policies`,
    { params: { periodId } },
  );
export const proposeQuota = (data: object) =>
  requestClient.post<number>(`${base}/policy`, data);
export const reviewQuota = (id: number, data: object) =>
  requestClient.post(`${base}/policy/${id}/review`, data);
export function readQuotaAccount(
  companyId: number,
  periodId?: number,
  employeeId?: number,
  asOf?: string,
) {
  return periodId
    ? requestClient.get<QuotaAccount>(`${base}/details`, {
        params: { periodId, employeeId, asOf },
      })
    : requestClient.get<QuotaAccount>(`${base}/mine`, {
        params: { companyId, asOf },
      });
}
export const settleQuota = (periodId: number, employeeId: number) =>
  requestClient.post(`${base}/execute`, { periodId, employeeId });
