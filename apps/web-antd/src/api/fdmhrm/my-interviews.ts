import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';
export interface AssignedMeeting {
  id: number;
  roundNo: number;
  startAt: string;
  endAt: string;
  venue: string;
  status: 'ATTENDED' | 'CHANGE_REQUESTED' | 'CONFIRMED' | 'INVITED';
  role: 'LEAD' | 'PANEL';
  positionTitle: string;
  postId: number;
  candidateName: string;
  reminded: number;
}
export interface OwnEvidence {
  competency: string;
  evidenceLevel: number;
  observation: string;
  sourceRef: string;
}
export interface OwnOpinion {
  recommendation: 'ADVANCE' | 'DO_NOT_ADVANCE' | 'REQUEST_REVIEW';
  rationale: string;
  sourceRef: string;
  createTime?: string;
}
export interface AssignedReview {
  meeting: AssignedMeeting;
  evidence: OwnEvidence[];
  opinion: null | OwnOpinion;
  canEdit: boolean;
}
const root = '/fdmhrm/recruitment/my-interviews';
export const getMyInterviews = (pageNo: number) =>
  requestClient.get<PageResult<AssignedMeeting>>(`${root}/page`, {
    params: { pageNo, pageSize: 20 },
  });
export const getMyInterview = (id: number) =>
  requestClient.get<AssignedReview>(`${root}/${id}`);
export const saveMyEvidence = (
  id: number,
  data: {
    competency: string;
    level: number;
    observation: string;
    sourceRef: string;
  },
) => requestClient.post<boolean>(`${root}/${id}/evidence`, data);
export const submitMyOpinion = (id: number, data: OwnOpinion) =>
  requestClient.post<boolean>(`${root}/${id}/opinion`, data);
