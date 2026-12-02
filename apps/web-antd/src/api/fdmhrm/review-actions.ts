import { requestClient } from '#/api/request';

const base = '/fdmhrm/growth/self/review-actions';

export interface ReviewActionPlan {
  planId: number;
  goal: string;
  status: 'ACTIVE' | 'COMPLETED' | 'SUBMITTED';
  matchesSource: boolean;
  outcome: 'PASS' | 'RETRY' | 'UNREVIEWED';
  reviewedAt: null | string;
  feedback: null | string;
}

export interface ReviewAction {
  reviewId: number;
  label: string;
  confirmedAt: string;
  improvement: string;
  sourceKey: string;
  state: 'COMPLETED' | 'LINKED' | 'PENDING';
  plans: ReviewActionPlan[];
}

export const reviewActionsPageSize = 15;

export const getReviewActions = (pageNo: number) =>
  requestClient.get<{ list: ReviewAction[]; total: number }>(base, {
    params: { pageNo, pageSize: reviewActionsPageSize },
  });

export const getReviewAction = (reviewId: number) =>
  requestClient.get<ReviewAction>(`${base}/${reviewId}`);
