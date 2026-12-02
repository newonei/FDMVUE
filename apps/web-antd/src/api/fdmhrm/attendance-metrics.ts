import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';
export interface AttendanceMeasure {
  value: null | number;
  numerator: null | number;
  denominator: null | number;
  status: string;
}
export interface AttendanceReport {
  period: string;
  through: string;
  lockStatus: string;
  lockVersion: number;
  lockTime: null | string;
  metrics: Record<string, AttendanceMeasure>;
}
export function getAttendanceMetrics(scope: TeamPeriod) {
  return requestClient.get<AttendanceReport>('/fdmhrm/analytics/attendance', {
    params: scope,
  });
}
