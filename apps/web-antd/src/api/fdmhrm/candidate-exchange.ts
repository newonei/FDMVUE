import { requestClient } from '#/api/request';

export const candidateVersion = 'CANDIDATE_TSV_V1';
export interface CandidateImportLine {
  sourceRef: string;
  name: string;
  contact: string;
  channel: string;
}
export interface CandidateImportInput {
  companyId: number;
  deptId: number;
  schemaVersion: string;
  rows: CandidateImportLine[];
}
export type MatchStatus = 'NEW' | 'RECORDED' | 'REVIEW' | 'SOURCE_CONFLICT';
export type CandidateDecision =
  | 'CREATE'
  | 'DISTINCT'
  | 'LINK_EARLIER'
  | 'LINK_EXISTING'
  | 'RECORDED'
  | 'SKIP';
export interface CandidateCheck {
  sourceRef: string;
  status: MatchStatus;
  fingerprint: string;
  recordedId?: number;
  matches: { candidateId: number; maskedContact: string; name: string }[];
  moreMatches: boolean;
  earlierSources: string[];
}
export interface CandidateReview {
  sourceRef: string;
  fingerprint: string;
  decision: CandidateDecision;
  existingId?: number;
  earlierSource?: string;
  reviewRef?: string;
}
export interface CandidateReceipt {
  schemaVersion: string;
  requestKey: string;
  rows: { action: string; candidateId?: null | number; sourceRef: string }[];
}
export type CandidateExportPurpose = 'DIRECTORY_CHECK' | 'POOL_CONTACT';
export interface CandidateExportFile {
  schemaVersion: string;
  fields: { code: string; label: string }[];
  rows: string[][];
  excluded: number;
}
const base = '/fdmhrm/recruitment/candidates/exchange';
export const previewCandidates = (input: CandidateImportInput) =>
  requestClient.post<CandidateCheck[]>(`${base}/preview`, input);
export const confirmCandidates = (body: {
  approvalRef: string;
  input: CandidateImportInput;
  requestKey: string;
  reviews: CandidateReview[];
}) => requestClient.post<CandidateReceipt>(`${base}/confirm`, body);
export const exportCandidates = (body: {
  approvalRef: string;
  candidateIds: number[];
  companyId: number;
  deptId: number;
  purpose: CandidateExportPurpose;
  requestKey: string;
}) => requestClient.post<CandidateExportFile>(`${base}/export`, body);
