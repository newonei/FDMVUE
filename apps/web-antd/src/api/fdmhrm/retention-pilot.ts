import type { TeamScope } from './analytics';

import { requestClient } from '#/api/request';
export interface RetentionTrial {
  id: number;
  month: string;
  snapshotDate: string;
  startsOn: string;
  endsOn: string;
  method: string;
  threshold: number;
  groupSize: number;
  trainWindows: number;
  validationWindows: number;
  baseline: null | number;
  baselineMae: null | number;
  trendMae: null | number;
  forecast: null | number;
  status: 'OBSERVED' | 'OPEN' | 'SUPPRESSED' | 'UNVERIFIABLE';
  actual: null | number;
  evaluatedAt: null | string;
  facts: {
    attendanceCoverage: null | number;
    growthPositive: null | number;
    handoverPositive: null | number;
    leaveShare: null | number;
    overtimeHours: null | number;
  };
}
export interface RetentionPilotDashboard {
  today: string;
  trials: RetentionTrial[];
  score: null | {
    actualHigh: number;
    actualLow: number;
    baselineMae: null | number;
    calibrationBias: null | number;
    evaluated: number;
    falsePositiveRate: null | number;
    issued: number;
    matured: number;
    modelMae: null | number;
    overlapping: number;
    recall: null | number;
    unevaluable: number;
  };
}
const base = '/fdmhrm/analytics/retention-pilot';
export const getRetentionPilots = (
  params: TeamScope & { threshold?: number },
) => requestClient.get<RetentionPilotDashboard>(base, { params });
export const startRetentionPilot = (
  data: TeamScope & {
    approvalRef: string;
    snapshotDate: string;
    threshold: number;
  },
) => requestClient.post<number>(`${base}/start`, data);
export const evaluateRetentionPilot = (params: TeamScope & { id: number }) =>
  requestClient.post<RetentionTrial>(`${base}/evaluate`, undefined, { params });
