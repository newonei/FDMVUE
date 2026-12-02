import type { WeekReport } from './weekly-budget';

import { requestClient } from '#/api/request';
const base = '/fdmhrm/growth/self/resources/';
export interface ResourceOption {
  id: number;
  type: 'CLASS' | 'MENTOR' | 'ROTATION';
  sourceId: number;
  title: string;
  minutes: number;
  remaining: number;
  weekly: WeekReport;
  when: string;
  reasons: string[];
  refs: string[];
}
export interface ResourceBooking {
  id: number;
  kind: ResourceOption['type'];
  sourceId: number;
  title: string;
  reasons: string;
  refs: string;
  bookingId: number;
  status: string;
}
export interface Matches {
  options: ResourceOption[];
  unavailable?: ResourceOption[];
  bookings: ResourceBooking[];
  aiStatus: string;
}
export const getResourceMatches = (planId: number) =>
  requestClient.post<Matches>(`${base}match`, { planId });
export const suggestPlanCourses = (planId: number, requestKey: string) =>
  requestClient.post<number>(`${base}model`, { planId, requestKey });
export const bookResource = (
  planId: number,
  matchId: number,
  intent?: string,
  scheduleConfirmation?: string,
) =>
  requestClient.post<number>(`${base}book`, {
    planId,
    matchId,
    intent,
    ...(scheduleConfirmation ? { scheduleConfirmation } : {}),
  });
export interface OpportunityLimit {
  capacity: number;
  weeklyMinutes: number;
  skill: string;
  revision: number;
  startsOn?: string;
  endsOn?: string;
}
const limits = '/fdmhrm/talent/opportunity-limit';
export const getOpportunityLimit = (opportunityId: number) =>
  requestClient.get<Partial<OpportunityLimit>>(limits, {
    params: { opportunityId },
  });
export const saveOpportunityLimit = (
  data: Omit<OpportunityLimit, 'revision'> & {
    expectedRevision: number;
    opportunityId: number;
  },
) => requestClient.post<boolean>(limits, data);
