import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';
export interface RelationRow {
  revision: number;
  pointKey: string;
  effectiveDate: string;
  costCenterCode: string;
  costCenterName: string;
  voided: number;
  sourceRef: string;
  correctionReason: string;
  actorId: number;
  createTime: string;
  managerAssignmentId: null | number;
  managerNo: null | string;
  managerName: null | string;
  managerDept: null | string;
  managerPost: null | string;
  managerStart: null | string;
  managerEnd: null | string;
  managerRestricted: number;
}
export interface RelationView {
  revision: number;
  effective: null | RelationRow;
  history: RelationRow[];
}
export interface RelationCommand {
  assignmentId: number;
  expectedRevision: number;
  requestId: string;
  pointKey?: string;
  voided: boolean;
  effectiveDate: string;
  managerAssignmentId?: number;
  costCenterCode: string;
  costCenterName: string;
  sourceRef: string;
  correctionReason?: string;
}
export interface ManagerChoice {
  id: number;
  name: string;
  employeeNo: string;
  deptName: string;
  postName: string;
}
export interface DirectReport {
  id: number;
  name: string;
  employeeNo: string;
  kind: 'PRIMARY' | 'SECONDARY';
  companyName: string;
  deptName: string;
  postName: string;
  costCenterCode: string;
  costCenterName: string;
}
const base = '/fdmhrm/employee/assignment-relation';
export const readAssignmentRelation = (assignmentId: number, asOf: string) =>
  requestClient.get<RelationView>(base, { params: { assignmentId, asOf } });
export const listManagerChoices = (
  assignmentId: number,
  asOf: string,
  keyword?: string,
) =>
  requestClient.get<ManagerChoice[]>(`${base}/manager-options`, {
    params: { assignmentId, asOf, keyword },
  });
export const saveAssignmentRelation = (data: RelationCommand) =>
  requestClient.post<number>(base, data);
export const getMyDirectReports = (
  asOf: string,
  pageNo: number,
  keyword?: string,
) =>
  requestClient.get<PageResult<DirectReport>>(`${base}/my-team`, {
    params: { asOf, pageNo, pageSize: 20, keyword },
  });
