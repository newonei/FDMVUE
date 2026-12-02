import { requestClient } from '#/api/request';
export interface TransferImpact {
  oldDate: string;
  newDate: string;
  fromDate: string;
  toDate: string;
  months: string[];
  attendanceDays: number;
  lockedSnapshots: number;
  confirmedTrials: number;
  impactHash: string;
}
export interface TransferRevision {
  id: number;
  oldDate: string;
  newDate: string;
  sourceRef: string;
  reason: string;
  status: 'APPLIED' | 'PENDING' | 'REJECTED' | 'WITHDRAWN';
  impact: TransferImpact;
  authorId: number;
  attendanceReviewer: null | number;
  attendanceNote: null | string;
  payrollReviewer: null | number;
  payrollNote: null | string;
  closeNote: null | string;
}
export interface TransferHistory {
  currentDate: string;
  records: TransferRevision[];
}
const base = '/fdmhrm/lifecycle/transfer-correction';
export const getTransferHistory = (caseId: number) =>
  requestClient.get<TransferHistory>(`${base}/history`, { params: { caseId } });
export const previewTransferDate = (caseId: number, newDate: string) =>
  requestClient.get<TransferImpact>(`${base}/preview`, {
    params: { caseId, newDate },
  });
export const proposeTransferDate = (data: {
  caseId: number;
  impactHash: string;
  newDate: string;
  reason: string;
  requestKey: string;
  sourceRef: string;
}) => requestClient.post<number>(`${base}/propose`, data);
export const reviewTransferDate = (data: {
  approve: boolean;
  caseId: number;
  domain: 'ATTENDANCE' | 'PAYROLL';
  id: number;
  note: string;
}) => requestClient.post<boolean>(`${base}/review`, data);
export const applyTransferDate = (data: {
  caseId: number;
  id: number;
  note: string;
}) => requestClient.post<boolean>(`${base}/apply`, data);
export const withdrawTransferDate = (data: {
  caseId: number;
  id: number;
  note: string;
}) => requestClient.post<boolean>(`${base}/withdraw`, data);
