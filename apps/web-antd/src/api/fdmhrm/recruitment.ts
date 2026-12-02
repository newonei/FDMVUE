import type { PageResult } from '@vben/request';

import type { PanelReviewState } from './panel-review';

import { requestClient } from '#/api/request';

export type Section =
  | 'APPLICATIONS'
  | 'CANDIDATES'
  | 'HISTORY'
  | 'INTERVIEWS'
  | 'OFFERS'
  | 'ONBOARDING'
  | 'REQUISITIONS'
  | 'TALENT';
export interface RecruitingRow {
  id: number;
  company_id: number;
  dept_id: number;
  application_id?: number;
  title?: string;
  name?: string;
  status?: string;
  venue?: string;
  interviewer_id?: number;
  [column: string]: number | string | undefined;
}
const base = '/fdmhrm/recruitment';
export function editCandidate(id: number, data: object) {
  return requestClient.put(`${base}/candidates/${id}`, data);
}
export interface InterviewPanel {
  panelReview: PanelReviewState;
  lead: number;
  reviewers: number[];
  evidence: {
    author_id: number;
    competency: string;
    evidence_level: number;
    observation: string;
    source_ref: string;
  }[];
}
export interface InterviewDraft {
  status: string;
  observations: string[];
  actions: string[];
  evidenceRefs: string[];
}
export function readReserve(id: number) {
  return requestClient.get<Partial<RecruitingRow>>(
    `${base}/candidates/${id}/reserve`,
  );
}
export function saveReserve(id: number, data: object) {
  return requestClient.put(`${base}/candidates/${id}/reserve`, data);
}
export function withdrawReserve(id: number) {
  return requestClient.post(`${base}/candidates/${id}/withdraw-reserve`);
}
export function getInterviewPanel(id: number) {
  return requestClient.get<InterviewPanel>(`${base}/interviews/${id}/panel`);
}
export function setInterviewPanel(id: number, reviewers: number[]) {
  return requestClient.put(`${base}/interviews/${id}/panel`, { reviewers });
}
export function saveInterviewEvidence(id: number, data: object) {
  return requestClient.post(`${base}/interviews/${id}/evidence`, data);
}
export function interviewOutline(id: number, competencies: string[]) {
  return requestClient.post<InterviewDraft>(
    `${base}/interviews/${id}/outline`,
    { competencies },
  );
}
export function getRecruitingPage(params: {
  companyId?: number;
  deptId?: number;
  keyword?: string;
  pageNo: number;
  pageSize: number;
  section: Section;
  status?: string;
}) {
  return requestClient.get<PageResult<RecruitingRow>>(`${base}/page`, {
    params,
  });
}
export function createRecruitingRecord(
  entity:
    | 'applications'
    | 'candidates'
    | 'interviews'
    | 'offers'
    | 'requisitions',
  data: object,
) {
  return requestClient.post<number>(`${base}/${entity}`, data);
}
export function recruitingAction(
  entity: 'applications' | 'interviews' | 'offers' | 'requisitions',
  id: number,
  action: string,
  reason: string,
) {
  const verb = entity === 'applications' ? 'withdraw' : 'action';
  return requestClient.post<boolean>(`${base}/${entity}/${id}/${verb}`, {
    action,
    reason,
  });
}
export function issueRecruitingLink(id: number) {
  return requestClient.post<{ tenantId: number; token: string }>(
    `${base}/interviews/${id}/link`,
  );
}
export function updateRecruitingPosition(id: number, data: object) {
  return requestClient.put<boolean>(`${base}/requisitions/${id}`, data);
}
