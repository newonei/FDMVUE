import type { PageParam, PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export type EmploymentChange =
  | 'ADD_SECONDARY'
  | 'END_SECONDARY'
  | 'LEAVE'
  | 'REHIRE'
  | 'TRANSFER';

export interface EmploymentAssignment {
  id: number;
  employeeId: number;
  companyId: number;
  companyName: string;
  deptId: number;
  deptName: string;
  postId: number;
  postName: string;
  kind: 'PRIMARY' | 'SECONDARY';
  startDate: string;
  endDate: null | string;
  reason: string;
  note?: string;
  endReason?: null | string;
  endNote?: null | string;
}

export interface EmployeeRecord {
  id: number;
  employeeNo: string;
  name: string;
  userId: null | number;
  assignments: EmploymentAssignment[];
}

export interface EmployeeDetail extends EmployeeRecord {
  history: EmploymentAssignment[];
}

export interface EmployeePageQuery extends PageParam {
  asOf: string;
  keyword?: string;
  companyId?: number;
  deptId?: number;
  postId?: number;
}

export interface IdentityCheckResult {
  employeeNos: string[];
  reviewCode?: null | string;
}

export interface CreateEmployeeRequest {
  identityReviewCode?: string;
  requestId: string;
  employeeNo: string;
  name: string;
  userId?: number;
  companyId: number;
  deptId: number;
  postId: number;
  effectiveDate: string;
}

export interface ChangeEmploymentRequest {
  requestId: string;
  employeeId: number;
  type: EmploymentChange;
  effectiveDate: string;
  companyId?: number;
  deptId?: number;
  postId?: number;
  assignmentId?: number;
  rehireDecisionId?: number;
  note?: string;
}

const base = '/fdmhrm/employee';

export interface PostUsage {
  postId: number;
  primaryCount: number;
  secondaryCount: number;
}

export function getPostUsage(date: string, postIds: number[]) {
  return requestClient.get<{
    date: string;
    items: PostUsage[];
    scope: 'AVAILABLE' | 'NO_SCOPE';
  }>(`${base}/post-usage`, { params: { date, postIds: postIds.join(',') } });
}

export function getEmployeePage(params: EmployeePageQuery) {
  return requestClient.get<PageResult<EmployeeRecord>>(`${base}/page`, {
    params,
  });
}

export function getEmployeeDetail(id: number, asOf: string) {
  return requestClient.get<EmployeeDetail>(`${base}/get`, {
    params: { id, asOf },
  });
}

export function checkEmployeeIdentity(
  data: Pick<
    CreateEmployeeRequest,
    'companyId' | 'deptId' | 'effectiveDate' | 'employeeNo' | 'name'
  >,
) {
  return requestClient.post<IdentityCheckResult>(
    `${base}/identity-check`,
    data,
  );
}

export function createEmployee(data: CreateEmployeeRequest) {
  return requestClient.post<number>(`${base}/create`, data);
}

export function changeEmployment(data: ChangeEmploymentRequest) {
  return requestClient.post<boolean>(`${base}/change`, data);
}

export function bindEmployeeUser(data: {
  employeeId: number;
  requestId: string;
  userId: number;
}) {
  return requestClient.post<boolean>(`${base}/bind-user`, data);
}
