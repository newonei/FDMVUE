import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

const base = '/fdmhrm/adviser';
export interface Assignment {
  id: number;
  companyName: string;
  deptName: string;
  postName: string;
  kind: string;
}
export interface Clause {
  companyId: number;
  deptId: number;
  postId?: number;
  topic: string;
  code: string;
  version: string;
  title: string;
  sourceRef: string;
  body: string;
  validFrom: string;
  validUntil?: string;
}
export interface Version extends Omit<Clause, 'code' | 'version'> {
  id: number;
  clauseCode: string;
  versionNo: string;
  status: string;
  createdBy: number;
  approvedBy?: number;
}
export interface Source {
  ref: string;
  id: number;
  title: string;
  version: string;
  sourceRef: string;
  excerpt: string;
  validity: string;
}
export interface Answer {
  status: string;
  evidenceVersion: string;
  sources: Source[];
  cited: string[];
  observations: string[];
  actions: string[];
}
export interface Result {
  id: number;
  instanceId: number;
  employeeName: string;
  employeeNo: string;
  periodKey: string;
  companyName: string;
  deptName: string;
  postName: string;
  publicTime: string;
}
export interface ResultDetail {
  result: Result;
  indicators: {
    dimensionName: string;
    id: number;
    name: string;
    stages: number;
    standard: string;
  }[];
  notes: {
    createTime: string;
    discussionNote: string;
    evidenceSnapshot: string;
    id: number;
  }[];
}
export interface Pick {
  indicatorId: number;
  competency: string;
}

export const getAdviserAssignments = () =>
  requestClient.get<Assignment[]>(`${base}/assignments`);
export const getPolicyVersions = (params: {
  companyId: number;
  deptId: number;
  pageNo: number;
  pageSize: number;
}) => requestClient.get<PageResult<Version>>(`${base}/policies`, { params });
export const createPolicyClause = (data: Clause) =>
  requestClient.post<boolean>(`${base}/policy`, data);
export const transitionPolicy = (id: number, approve: boolean) =>
  requestClient.post<boolean>(
    base + (approve ? '/approve' : '/retire'),
    undefined,
    { params: { id } },
  );
export const askPolicy = (data: {
  assignmentId: number;
  generate: boolean;
  intent: string;
  question: string;
  topic: string;
}) => requestClient.post<Answer>(`${base}/ask`, data);
export const getAdviserResults = (params: {
  keyword: string;
  pageNo: number;
  pageSize: number;
}) => requestClient.get<PageResult<Result>>(`${base}/results`, { params });
export const getAdviserResult = (id: number) =>
  requestClient.get<ResultDetail>(`${base}/result`, { params: { id } });
export const prepareConversation = (
  resultId: number,
  evidence: Pick[],
  generate: boolean,
) =>
  requestClient.post<Answer>(`${base}/review`, {
    resultId,
    evidence,
    generate,
  });
export const saveConversation = (data: {
  discussionNote: string;
  evidence: Pick[];
  evidenceVersion: string;
  resultId: number;
}) => requestClient.post<boolean>(`${base}/note`, data);
