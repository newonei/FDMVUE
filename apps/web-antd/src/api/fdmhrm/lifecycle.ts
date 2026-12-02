import type { PageParam, PageResult } from '@vben/request';

import type { IdentityCheckResult } from './employee';

import { requestClient } from '#/api/request';

export type CaseType = 'EXIT' | 'ONBOARDING' | 'PROBATION' | 'TRANSFER';
export type CaseStatus = 'CANCELLED' | 'COMPLETED' | 'OPEN';
export interface LifecyclePageQuery extends PageParam {
  keyword?: string;
  companyId?: number;
  deptId?: number;
}
export interface PendingArrival {
  id: number;
  offerId: number;
  name: string;
  companyId: number;
  deptId: number;
  postId: number;
  expectedStartDate: string;
  status: string;
}
export interface LifecycleEmployee {
  id: number;
  employeeNo: string;
  name: string;
  companyId?: null | number;
  deptId?: null | number;
  postId?: null | number;
}
export interface EmployeeCase {
  id: number;
  employeeId: number;
  employeeName: string;
  companyId: number;
  deptId: number;
  postId: number;
  type: CaseType;
  status: CaseStatus;
  effectiveDate: string;
  dueDate: string;
  goal: string;
  targetCompanyId?: null | number;
  targetDeptId?: null | number;
  targetPostId?: null | number;
}
export interface CaseTask {
  id: number;
  title: string;
  status: 'DONE' | 'OPEN';
  completedBy?: null | number;
  completedAt?: null | string;
}
export interface CaseDetail extends EmployeeCase {
  tasks: CaseTask[];
  conclusion?: null | string;
}
export interface EmploymentContract {
  id: number;
  employeeId: number;
  companyId: number;
  deptId: number;
  contractNo: string;
  type: string;
  startDate: string;
  endDate?: null | string;
  reference?: null | string;
}

const base = '/fdmhrm/lifecycle';
export interface ArrivalGoalTemplate {
  defaultProbationGoal: null | string;
  templateId: null | number;
  templateRevision: null | number;
  templateName: null | string;
  sourceRef: null | string;
}
export interface ArrivalGoalPreview extends ArrivalGoalTemplate {
  taskId: number;
  startDate: string;
}
export type ArrivalGoalSelection =
  | { mode: 'MANUAL' }
  | {
      mode: 'OVERRIDE' | 'TEMPLATE';
      templateId: number;
      templateRevision: number;
    };
export interface ProbationGoalSource extends ArrivalGoalTemplate {
  caseId: number;
  mode: 'LEGACY' | ArrivalGoalSelection['mode'];
  goal: string;
  confirmedBy: null | number;
}
export function getArrivalGoal(taskId: number, startDate: string) {
  return requestClient.get<ArrivalGoalPreview>(`${base}/arrival-goal`, {
    params: { taskId, startDate },
  });
}
export function getProbationGoalSource(caseId: number) {
  return requestClient.get<ProbationGoalSource>(
    `${base}/probation-goal-source`,
    { params: { caseId } },
  );
}
export function getPendingArrivals(params: LifecyclePageQuery) {
  return requestClient.get<PageResult<PendingArrival>>(`${base}/pending`, {
    params,
  });
}
export function getLifecycleCases(
  params: LifecyclePageQuery & { status?: CaseStatus; type?: CaseType },
) {
  return requestClient.get<PageResult<EmployeeCase>>(`${base}/page`, {
    params,
  });
}
export function getLifecycleCase(id: number) {
  return requestClient.get<CaseDetail>(`${base}/get`, { params: { id } });
}
export function getLifecycleEmployees(params: {
  asOf?: string;
  companyId?: number;
  deptId?: number;
  keyword: string;
}) {
  return requestClient.get<LifecycleEmployee[]>(`${base}/employee-options`, {
    params,
  });
}
export function checkArrivalIdentity(data: {
  employeeNo: string;
  startDate: string;
  taskId: number;
}) {
  return requestClient.post<IdentityCheckResult>(
    `${base}/identity-check`,
    data,
  );
}
export function arriveEmployee(data: {
  employeeNo?: string;
  goal: string;
  goalSelection?: ArrivalGoalSelection;
  identityReviewCode?: string;
  probationDueDate: string;
  rehireDecisionId?: number;
  rehireEmployeeId?: number;
  requestId: string;
  startDate: string;
  taskId: number;
  userId?: number;
}) {
  return requestClient.post<number>(`${base}/arrive`, data);
}
export function openLifecycleCase(data: {
  dueDate: string;
  effectiveDate: string;
  employeeId: number;
  goal: string;
  requestId: string;
  targetCompanyId?: number;
  targetDeptId?: number;
  targetPostId?: number;
  type: 'EXIT' | 'TRANSFER';
}) {
  return requestClient.post<number>(`${base}/open`, data);
}
export function updateCaseTask(caseId: number, taskId: number, done: boolean) {
  return requestClient.post<boolean>(`${base}/task`, { caseId, taskId, done });
}
export function finishLifecycleCase(caseId: number, conclusion: string) {
  return requestClient.post<boolean>(`${base}/finish`, { caseId, conclusion });
}
export function cancelLifecycleCase(caseId: number, conclusion: string) {
  return requestClient.post<boolean>(`${base}/cancel`, { caseId, conclusion });
}
export function getEmployeeContracts(employeeId: number) {
  return requestClient.get<EmploymentContract[]>(`${base}/contracts`, {
    params: { employeeId },
  });
}
export function registerEmployeeContract(data: {
  contractNo: string;
  employeeId: number;
  endDate?: string;
  reference?: string;
  startDate: string;
  type: string;
}) {
  return requestClient.post<number>(`${base}/contract`, data);
}
