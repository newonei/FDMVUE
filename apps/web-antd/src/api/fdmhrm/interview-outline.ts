import type { InterviewDraft } from './recruitment';

import { requestClient } from '#/api/request';
export type SourceType = 'POST_DUTY' | 'POST_QUALIFICATION' | 'WORK_SAMPLE';
export type Competency =
  | 'COLLABORATION'
  | 'COMMUNICATION'
  | 'CUSTOMER_SERVICE'
  | 'DELIVERY'
  | 'PLANNING'
  | 'PROBLEM_SOLVING'
  | 'QUALITY';
export interface JobSource {
  type: SourceType;
  versionId: number;
  itemKey: string;
  stamp: string;
  title: string;
  requirement: string;
  basis: string;
}
export interface SelectedSource extends Pick<
  JobSource,
  'itemKey' | 'stamp' | 'type' | 'versionId'
> {
  competency: Competency;
}
export interface OutlineOptions {
  postId: number;
  asOf: string;
  sources: JobSource[];
  history: { createdAt: string; id: number }[];
}
export interface JobOutline extends Pick<
  InterviewDraft,
  'actions' | 'observations' | 'status'
> {
  id: number;
  citations: {
    alias: string;
    competency: Competency;
    question: string;
    source: JobSource;
  }[];
}
const base = (interview: number) =>
  `/fdmhrm/recruitment/interviews/${interview}/job-outline`;
export const getJobOutlineOptions = (interview: number) =>
  requestClient.get<OutlineOptions>(`${base(interview)}/options`);
export const saveJobOutline = (
  interview: number,
  selections: SelectedSource[],
  generate: boolean,
) => requestClient.post<JobOutline>(base(interview), { selections, generate });
export const readJobOutline = (interview: number, id: number) =>
  requestClient.get<JobOutline>(`${base(interview)}/${id}`);
