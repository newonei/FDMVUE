import type { TeamPeriod, TeamValue } from './analytics';

import { requestClient } from '#/api/request';

export type RecruitingStage =
  | 'accepted'
  | 'arrived'
  | 'attended'
  | 'confirmed'
  | 'invited'
  | 'issued';
export interface RecruitingReport {
  period: string;
  attendanceRate: TeamValue;
  cycleDays: TeamValue;
  channels: { label: string; rates: Record<RecruitingStage, TeamValue> }[];
  channelStatus: TeamValue['status'];
}
export type FeedbackWindow = 24 | 48 | 72;
export interface InterviewRound {
  postId: number;
  postName: string;
  roundNo: number;
  rescheduleRate: TeamValue;
  attendanceRate: TeamValue;
  noShowRate: TeamValue;
  lateFeedbackRate: TeamValue;
  unreviewedRate: TeamValue;
}
export interface InterviewOperations {
  period: string;
  windowHours: FeedbackWindow;
  rounds: InterviewRound[];
  status: TeamValue['status'];
}
export function getInterviewMetrics(
  params: TeamPeriod & { windowHours: FeedbackWindow },
) {
  return requestClient.get<InterviewOperations>(
    '/fdmhrm/analytics/recruitment-metrics/interviews',
    { params },
  );
}
export function getRecruitmentMetrics(params: TeamPeriod) {
  return requestClient.get<RecruitingReport>(
    '/fdmhrm/analytics/recruitment-metrics',
    { params },
  );
}
