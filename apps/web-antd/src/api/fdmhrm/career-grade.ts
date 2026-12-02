import { requestClient } from '#/api/request';

export type GradeStatus =
  | 'APPROVED'
  | 'CANCELLED'
  | 'PENDING'
  | 'RETURNED'
  | 'WITHDRAWN';
export type GradeAction = 'DEMOTE' | 'INITIAL' | 'PROMOTE';
export interface GradeOption {
  versionId: number;
  code: string;
  label: string;
  rankOrder: number;
}
export interface GradeScope {
  companyId: number;
  deptId: number;
  postId: number;
  asOf: string;
}
export interface GradeRecord {
  id: number;
  effectiveDate: string;
  basis: string;
  status: GradeStatus;
  reviewNote: null | string;
  withdrawNote: null | string;
  canReview: boolean;
  canWithdraw: boolean;
}
export interface GradeVersion extends GradeRecord {
  code: string;
  label: string;
  rankOrder: number;
  enabled: boolean;
  postIds: number[];
  priorVersionId: null | number;
}
export interface GradeEvent extends GradeRecord {
  action: 'CANCEL' | GradeAction;
  fromCode: null | string;
  fromLabel: null | string;
  toCode: string;
  toLabel: string;
  toVersionId: number;
  priorEventId: null | number;
}
export interface GradeCatalog {
  canManageCompany: boolean;
  options: GradeOption[];
  versions: GradeVersion[];
}
export interface GradeAssignment {
  assignmentId: number;
  employeeId: number;
  companyId: number;
  deptId: number;
  postId: number;
  activeOnDate: boolean;
  current: (GradeOption & { effectiveDate: string; eventId: number }) | null;
  options: GradeOption[];
  events: GradeEvent[];
}
export type GradeDecision = 'APPROVE' | 'RETURN' | 'WITHDRAW';
const base = '/fdmhrm/employee/grade';
export const getGradeCatalog = (params: GradeScope) =>
  requestClient.get<GradeCatalog>(`${base}/catalog`, { params });
export const proposeGradeVersion = (body: {
  basis: string;
  code: string;
  companyId: number;
  deptId: number;
  effectiveDate: string;
  enabled: boolean;
  label: string;
  postIds: number[];
  priorVersionId?: number;
  rankOrder: number;
  requestKey: string;
}) => requestClient.post<number>(`${base}/catalog`, body);
export const getAssignmentGrade = (assignmentId: number, asOf: string) =>
  requestClient.get<GradeAssignment>(`${base}/assignment`, {
    params: { assignmentId, asOf },
  });
export const proposeGradeEvent = (body: {
  action: GradeAction;
  assignmentId: number;
  basis: string;
  effectiveDate: string;
  priorEventId?: number;
  requestKey: string;
  targetVersionId: number;
}) => requestClient.post<number>(`${base}/assignment`, body);
export function decideGrade(
  kind: 'assignment' | 'catalog',
  id: number,
  operation: GradeDecision,
  note: string,
  requestKey: string,
  deptId?: number,
) {
  const context = kind === 'catalog' ? { deptId } : {};
  return operation === 'WITHDRAW'
    ? requestClient.post<number>(`${base}/${kind}/${id}/withdraw`, {
        ...context,
        note,
        requestKey,
      })
    : requestClient.post<boolean>(`${base}/${kind}/${id}/review`, {
        ...context,
        approve: operation === 'APPROVE',
        note,
      });
}
