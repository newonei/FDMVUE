import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';
const base = '/fdmhrm/analytics/pay-finance/';
export type Basis = 'FORMAL' | 'TRIAL';
export interface VarianceRow {
  rowId: null | string;
  version: null | number;
  grossCents: number;
  netCents: number;
  differenceCents: null | number;
  trials: number[];
}
export interface VariancePage {
  total: number;
  rows: VarianceRow[];
}
export interface PayrollSource {
  rowId: string;
  version: number;
  period: string;
  grossCents: number;
  netCents: number;
}
export interface Snapshot {
  snapshotId: number;
  periodId: number;
  version: number;
  deptId: number;
  days: number;
  scheduledMinutes: number;
  workedMinutes: number;
  leaveMinutes: number;
  unpaidMinutes: number;
  overtimeMinutes: number;
}
export interface GradeVersion {
  resultId: number;
  instanceId: number;
  batchId: number;
  grade: string;
  publishedAt: string;
  revisedAt: string;
  currentStatus: 'CHANGED' | 'CURRENT';
}
export interface VarianceDetail {
  trialId: number;
  wagePeriod: string;
  bookingPeriod: string;
  kind: string;
  sourceGrossCents: number;
  trialGrossCents: number;
  sourceNetCents: number;
  trialNetCents: number;
  sourceRow: null | PayrollSource;
  attendanceStatus: string;
  attendance: Snapshot[];
  gradeStatus: string;
  grade: GradeVersion | null;
}
export const varianceRows = (
  params: TeamPeriod & { basis: Basis; page: number },
) => requestClient.get<VariancePage>(`${base}variance-rows`, { params });
export const varianceDetail = (
  params: TeamPeriod & { basis: Basis; formalRowId?: string; trialId: number },
) => requestClient.get<VarianceDetail>(`${base}variance-detail`, { params });
