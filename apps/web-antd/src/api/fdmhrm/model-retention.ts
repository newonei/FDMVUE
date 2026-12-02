import { requestClient } from '#/api/request';
const base = '/fdmhrm/model-config/retention/';
export interface RetentionPolicy {
  revision: number;
  enabled: boolean;
  automatic: boolean;
  keepDays?: null | number;
  approvalRef?: null | string;
  cleared: number;
}
export interface BodyPreview {
  ticket: string;
  revision: number;
  eligible: number;
  unverifiable: number;
  nextBatch: number;
  cutoffUtc: string;
  validUntilUtc: string;
}
export const policyState = (companyId: number, scene: string) =>
  requestClient.get<RetentionPolicy>(`${base}state`, {
    params: { companyId, scene },
  });
export const previewBodies = (
  companyId: number,
  scene: string,
  keepDays: number,
  automatic: boolean,
) =>
  requestClient.post<BodyPreview>(`${base}preview`, {
    companyId,
    scene,
    keepDays,
    automatic,
  });
export const setBodyPolicy = (
  ticket: string,
  approvalRef: string,
  enable: boolean,
) =>
  requestClient.post<number>(`${base}policy`, { ticket, approvalRef, enable });
export const clearExpiredBodies = (ticket: string) =>
  requestClient.post<number>(`${base}execute`, { ticket, confirmed: true });
