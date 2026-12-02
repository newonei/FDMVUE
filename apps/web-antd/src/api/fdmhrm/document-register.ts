import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';
const path = '/fdmhrm/lifecycle/documents';
export type DocKind = 'CERTIFICATE' | 'CONTRACT' | 'MISSING';
export type DocStatus = 'COMPLETED' | 'IN_PROGRESS' | 'OPEN';
export type DocAction = 'ASSIGN' | 'CLOSE' | 'RENEW' | 'REVIEW';
export interface DocItem {
  id: number;
  kind: DocKind;
  employeeId: number;
  employeeNo: string;
  employeeName: string;
  companyId: number;
  deptId: number;
  title: string;
  referenceNo: string;
  sourceRef: string;
  initialDue?: string;
  dueDate?: string;
  status: DocStatus;
  revision: number;
  ownerId?: number;
  ownerName?: string;
  previousNo?: string;
}
export interface DocHistory {
  revision: number;
  action: DocAction;
  status: DocStatus;
  ownerId: number;
  ownerName?: string;
  dueDate?: string;
  note: string;
  actorId: number;
  createTime: string;
  successorNo?: string;
}
export interface DocumentFilter {
  pageNo: number;
  pageSize: number;
  from?: string;
  to?: string;
  kind?: DocKind;
  status?: 'PENDING' | DocStatus;
  mine?: boolean;
  employeeId?: number;
}
export interface DocumentCreate {
  kind: 'CERTIFICATE' | 'MISSING';
  employeeId: number;
  ownerId: number;
  title: string;
  referenceNo: string;
  dueDate: string;
  requestId: string;
}
export interface HandleDocument {
  kind: DocKind;
  id: number;
  expectedRevision: number;
  action: DocAction;
  ownerId: number;
  note: string;
  nextDueDate?: string;
  requestId: string;
  renewal?: {
    contractNo: string;
    employeeId: number;
    endDate?: string;
    reference?: string;
    startDate: string;
    type: string;
  };
}
export const getHrmDocuments = (params: DocumentFilter) =>
  requestClient.get<PageResult<DocItem>>(`${path}/page`, { params });
export const getHrmDocument = (kind: DocKind, id: number) =>
  requestClient.get<{ history: DocHistory[]; item: DocItem }>(`${path}/get`, {
    params: { kind, id },
  });
export const registerHrmDocument = (payload: DocumentCreate) =>
  requestClient.post<number>(`${path}/create`, payload);
export const handleHrmDocument = (payload: HandleDocument) =>
  requestClient.post<number>(`${path}/handle`, payload);
