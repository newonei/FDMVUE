import type { DevelopmentIntent, Standard } from './growth';

import { requestClient } from '#/api/request';
const base = '/fdmhrm/growth/self/practice/';
export interface PracticeOpportunity {
  id: number;
  postId: number;
  postName: string;
  title: string;
  type: 'MENTOR' | 'ROTATION';
  skill: string;
  revision: number;
  remaining: number;
  weeklyMinutes: number;
  deadline: string;
  startsOn?: string;
  endsOn?: string;
}
export interface PracticeOptions {
  developmentIntent?: DevelopmentIntent | null;
  jobs: { id: number; name: string }[];
  standards: (Standard & { postName: string })[];
  opportunities: PracticeOpportunity[];
}
export interface PracticeStartInput {
  mode: 'OBSERVATION' | 'OPPORTUNITY';
  requestId: string;
  targetPostId: number;
  standardId?: number;
  goal: string;
  interest?: string;
  reviewId?: number;
  dueDate: string;
  practice: string;
  criterion: string;
  reviewerId?: number;
  opportunityId?: number;
  expectedRevision?: number;
  intent?: string;
  scheduleConfirmation?: string;
  consent: boolean;
}
export interface PracticeReceipt {
  kind: 'MENTOR' | 'OBSERVATION' | 'ROTATION';
  title: string;
  practice: string;
  criterion: string;
  reviewerName?: string;
  reviewerId?: number;
  opportunityId?: number;
  applicationId?: number;
  applicationStatus?: string;
  weeklyMinutes?: number;
  capacityRevision?: number;
}
export const practiceOptions = () =>
  requestClient.get<PracticeOptions>(`${base}options`);
export const practiceReviewers = (term: string) =>
  requestClient.get<{ id: number; name: string }[]>(`${base}reviewers`, {
    params: { term },
  });
export const startPractice = (
  data: PracticeStartInput,
  reviewSourceKey?: string,
) =>
  reviewSourceKey
    ? requestClient.post<number>(`${base}start`, data, {
        params: { reviewSourceKey },
      })
    : requestClient.post<number>(`${base}start`, data);
