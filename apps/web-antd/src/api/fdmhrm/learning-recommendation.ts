import type { startPlan } from './growth';

import { requestClient } from '#/api/request';
export type RecommendationStatus = 'ADOPTED' | 'DISMISSED' | 'NEW';
export interface RecommendationKey {
  courseId: number;
  publicationVersion: number;
  matchKey: string;
}
export interface PersonalCourseRecommendation extends RecommendationKey {
  postId: number;
  postName: string;
  standardId: number;
  skill: string;
  targetLevel: number;
  title: string;
  minutes: number;
  currentPost: boolean;
  targetPost: boolean;
  interestMatch: boolean;
  reviewId?: null | number;
  outcome: RecommendationStatus;
  planId?: null | number;
}
export interface CourseInbox {
  identityStatus: 'NO_CURRENT_POST' | 'NO_EMPLOYEE' | 'READY';
  enabled: boolean;
  subscriptionRevision: number;
  pendingCount: number;
  total: number;
  items: PersonalCourseRecommendation[];
}
const base = '/fdmhrm/growth/self/recommendations';
export const getCourseInbox = (
  status: RecommendationStatus = 'NEW',
  pageNo = 1,
  pageSize = 10,
) =>
  requestClient.get<CourseInbox>(base, {
    params: { status, pageNo, pageSize },
  });
export const setCourseSubscription = (
  enabled: boolean,
  expectedRevision: number,
) =>
  requestClient.post<number>(`${base}/subscription`, {
    enabled,
    expectedRevision,
  });
export const recommendationKey = (
  r: PersonalCourseRecommendation,
): RecommendationKey => ({
  courseId: r.courseId,
  publicationVersion: r.publicationVersion,
  matchKey: r.matchKey,
});
export const openCourseRecommendation = (r: PersonalCourseRecommendation) =>
  requestClient.get<PersonalCourseRecommendation>(`${base}/item`, {
    params: recommendationKey(r),
  });
export const dismissCourse = (r: PersonalCourseRecommendation) =>
  requestClient.post<boolean>(`${base}/dismiss`, recommendationKey(r));
export const adoptCourse = (
  r: PersonalCourseRecommendation,
  plan: Parameters<typeof startPlan>[0],
) =>
  requestClient.post<number>(`${base}/adopt`, {
    recommendation: recommendationKey(r),
    plan,
  });
