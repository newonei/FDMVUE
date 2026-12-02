import { requestClient } from '#/api/request';

export type RehireStatus =
  | 'CONDITIONAL'
  | 'ELIGIBLE'
  | 'PENDING'
  | 'RESTRICTED';
export interface RehireDecision {
  id: number;
  version: number;
  status: RehireStatus;
  evidenceRef: string;
  conditionText?: null | string;
  reviewRef?: null | string;
  decidedBy: number;
  decidedAt: string;
}
export interface RehireReview {
  employeeId: number;
  assignmentId: number;
  companyName: string;
  deptName: string;
  postName: string;
  lastWorkDate: string;
  exitCaseId?: null | number;
  latestDeparture: boolean;
  usedDecisionId?: null | number;
  history: RehireDecision[];
}
const base = '/fdmhrm/employee/rehire-eligibility';
export function getRehireReview(source: 'employee' | 'exit', id: number) {
  return requestClient.get<RehireReview>(`${base}/${source}/${id}`);
}
export function recordRehireDecision(data: {
  assignmentId: number;
  conditionText?: string;
  employeeId: number;
  evidenceRef: string;
  expectedVersion: number;
  reviewRef?: string;
  status: RehireStatus;
}) {
  return requestClient.post<number>(`${base}/decision`, data);
}
