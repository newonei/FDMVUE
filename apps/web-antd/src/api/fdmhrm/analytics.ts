import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';
export interface TeamScope {
  companyId: number;
  deptId: number;
}
export interface TeamPeriod extends TeamScope {
  period: string;
}
export interface TeamMetric {
  key: string;
  label: string;
  unit: string;
  source: string;
  definition: string;
}
export interface TeamValue {
  value: null | number;
  status: 'NO_SOURCE' | 'OK' | 'SMALL_SAMPLE';
}
export interface TeamReport {
  metrics: TeamMetric[];
  months: { period: string; values: Record<string, TeamValue> }[];
  minimumGroup: number;
  queriedAt: string;
}
export type CareTopic = 'DEVELOPMENT' | 'RETENTION' | 'STAFFING' | 'WORKLOAD';
export interface TeamAction extends TeamPeriod {
  id: number;
  topic: CareTopic;
  action: string;
  ownerUserId: number;
  followupDate: string;
  status: 'CLOSED' | 'OPEN';
  revision: number;
}
export interface ActionReview {
  revision: number;
  result: string;
  nextDate?: null | string;
  actorId: number;
  createdAt: string;
}
export interface TeamInsight {
  status: string;
  observations: string[];
  actions: string[];
  evidence: { key: string; ref: string; value: number }[];
}
const base = '/fdmhrm/analytics';
export const getTeamDashboard = (params: TeamPeriod) =>
  requestClient.get<TeamReport>(`${base}/dashboard`, { params });
export const getTeamActions = (
  params: TeamScope & { pageNo: number; pageSize: number },
) => requestClient.get<PageResult<TeamAction>>(`${base}/actions`, { params });
export const getActionReviews = (id: number) =>
  requestClient.get<ActionReview[]>(`${base}/reviews`, { params: { id } });
export const createTeamAction = (
  data: TeamPeriod & {
    action: string;
    followupDate: string;
    ownerUserId: number;
    requestId: string;
    topic: CareTopic;
  },
) => requestClient.post<number>(`${base}/create-action`, data);
export const followTeamAction = (data: {
  close: boolean;
  id: number;
  nextDate?: string;
  result: string;
  revision: number;
}) => requestClient.post<boolean>(`${base}/follow-up`, data);
export const createTeamInsight = (data: TeamPeriod) =>
  requestClient.post<number>(`${base}/insight`, data);
export const getTeamInsight = (id: number) =>
  requestClient.get<TeamInsight>(`${base}/insight`, { params: { id } });
