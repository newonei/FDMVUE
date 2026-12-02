import type { CaseType } from './lifecycle';

import { requestClient } from '#/api/request';
export const externalKinds = {
  ESIGN: '电子签服务',
  ASSET: '资产系统',
  IDENTITY: '账号系统',
  CUSTOM: '其他企业系统',
};
export const externalStates = {
  WAITING: '待登记回执',
  REPORTED: '待独立复核',
  FAILED: '执行失败',
  DIFFERENCE: '存在差异',
  VERIFIED: '已独立复核',
};
export const externalResults = {
  SUCCESS: '外部记录为成功',
  FAILURE: '外部记录为失败',
  DIFFERENCE: '外部记录与期望有差异',
};
export const externalEvents = {
  EXPECT: '登记期望',
  RECEIPT: '登记外部回执',
  VERIFY: '独立复核通过',
  DISPUTE: '复核发现差异',
  RETRY: '登记处置并重办',
};
export type ExternalKind = keyof typeof externalKinds;
export type ExternalStatus = keyof typeof externalStates;
export type ExternalResult = keyof typeof externalResults;
export type ExternalDecision = 'DISPUTE' | 'RETRY' | 'VERIFY';
export interface ExternalExpectation {
  id: number;
  caseId: number;
  taskId: number;
  taskTitle: string;
  templateId?: number;
  templateRevision?: number;
  kind: ExternalKind;
  systemCode: string;
  expectedOp: string;
  approvalRef: string;
  status: ExternalStatus;
  attempt: number;
  revision: number;
  reporterId?: number;
}
export interface ExternalQueueRow extends ExternalExpectation {
  type: CaseType;
  companyId: number;
  deptId: number;
  dueDate: string;
}
export interface ExternalHistory {
  revision: number;
  attempt: number;
  action: keyof typeof externalEvents;
  status: ExternalStatus;
  receiptNo?: string;
  receiptDate?: string;
  result?: ExternalResult;
  actualOp?: string;
  basisRef: string;
  note?: string;
  actorId: number;
  createTime: string;
}
const root = '/fdmhrm/lifecycle/external/';
export const getExternalPending = (params: {
  companyId?: number;
  deptId?: number;
  pageNo: number;
  pageSize: number;
}) =>
  requestClient.get<{ list: ExternalQueueRow[]; total: number }>(
    `${root}pending`,
    { params },
  );
export const getExternalExpectations = (caseId: number) =>
  requestClient.get<ExternalExpectation[]>(`${root}list`, {
    params: { caseId },
  });
export const getExternalHistory = (caseId: number, id: number) =>
  requestClient.get<ExternalHistory[]>(`${root}history`, {
    params: { caseId, id },
  });
export const addExternalExpectation = (body: {
  approvalRef: string;
  caseId: number;
  expectedOp: string;
  kind: ExternalKind;
  requestKey: string;
  systemCode: string;
  taskId: number;
}) => requestClient.post<number>(`${root}expect`, body);
export const putExternalReceipt = (body: {
  actualOp: string;
  attempt: number;
  basisRef: string;
  caseId: number;
  expectedRevision: number;
  id: number;
  note?: string;
  receiptDate: string;
  receiptNo: string;
  requestKey: string;
  result: ExternalResult;
}) => requestClient.post<number>(`${root}receipt`, body);
export const decideExternalReceipt = (body: {
  basisRef: string;
  caseId: number;
  decision: ExternalDecision;
  expectedRevision: number;
  id: number;
  note: string;
  requestKey: string;
}) => requestClient.post<number>(`${root}decision`, body);
