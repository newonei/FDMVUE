import type { IntakeDetail } from './recruitment-intake';

import { requestClient } from '#/api/request';
export type Source =
  | 'CANDIDATE'
  | 'INTERNAL_ARCHIVE'
  | 'RECRUITING_EVENT'
  | 'REFERRAL';
export type Check = 'DISPUTED' | 'VERIFIED';
export interface Experience {
  kind: 'EDUCATION' | 'EMPLOYMENT' | 'PROJECT';
  organization: string;
  role: string;
  startDate: string;
  endDate?: string;
}
export interface ResumeInput {
  requestKey: string;
  source: Source;
  archiveRef: string;
  retainUntil: string;
  experiences: Experience[];
}
interface Version {
  id: number;
  versionNo: number;
  sourceKind: Source;
  archiveRef: string;
  experiences: Experience[];
  retainUntil: string;
  verification: 'PENDING' | Check;
  checkRef?: string;
  intake?: IntakeDetail;
}
export interface CandidateChoice {
  id: number;
  name: string;
  deptId?: number;
}
export interface CandidateDossier {
  versions: Version[];
  links: (CandidateChoice & { evidenceRef: string; retainUntil: string })[];
  journeys: {
    applicationId: number;
    applicationStatus: string;
    candidateId: number;
    interviewId?: number;
    roundNo?: number;
  }[];
  consentUntil: string;
}
const path = (id: number) => `/fdmhrm/recruitment/candidates/${id}/dossier`;
export const getCandidateDossier = (id: number) =>
  requestClient.get<CandidateDossier>(path(id));
export const getDossierOptions = (id: number, keyword: string) =>
  requestClient.get<CandidateChoice[]>(`${path(id)}/link-options`, {
    params: { keyword },
  });
export const registerResume = (id: number, data: ResumeInput) =>
  requestClient.post<number>(`${path(id)}/versions`, data);
export const verifyResume = (
  id: number,
  vid: number,
  decision: Check,
  evidenceRef: string,
) =>
  requestClient.post<boolean>(`${path(id)}/versions/${vid}/verify`, {
    decision,
    evidenceRef,
  });
export const removeResume = (id: number, vid: number) =>
  requestClient.delete<boolean>(`${path(id)}/versions/${vid}`);
export const linkCandidates = (
  id: number,
  otherCandidateId: number,
  confirmedSamePerson: boolean,
  evidenceRef: string,
) =>
  requestClient.post<boolean>(`${path(id)}/links`, {
    otherCandidateId,
    confirmedSamePerson,
    evidenceRef,
  });
export const unlinkCandidates = (id: number, otherId: number) =>
  requestClient.delete<boolean>(`${path(id)}/links/${otherId}`);
