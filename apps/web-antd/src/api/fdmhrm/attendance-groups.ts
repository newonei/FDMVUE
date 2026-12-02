import { requestClient } from '#/api/request';

const base = '/fdmhrm/attendance/groups';
export interface GroupProposal {
  companyId: number;
  deptId: number;
  postId: number;
  effectiveFrom: string;
  useDefault?: boolean;
  groupCode?: string;
  groupName?: string;
  weekdays?: number[];
  shiftStart?: string;
  shiftEnd?: string;
  breakStart?: string;
  breakEnd?: string;
  basis: string;
  expectedVersion: number;
  requestId: string;
}
export interface GroupRule {
  id: number;
  companyId: number;
  deptId: number;
  postId: number;
  effectiveFrom: string;
  version: number;
  groupCode: null | string;
  groupName: null | string;
  weekdays: null | number[];
  shiftStart: null | string;
  shiftEnd: null | string;
  breakStart?: null | string;
  breakEnd?: null | string;
  useDefault: boolean;
  basis: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  submittedBy: number;
  reviewedBy?: null | number;
  reviewNote?: null | string;
}
export interface GroupMatch {
  source: 'GROUP' | 'PERIOD_DEFAULT';
  rule: GroupRule | null;
}
export interface GroupTotal {
  groupCode: null | string;
  groupName: null | string;
  source: 'HISTORICAL_UNKNOWN' | GroupMatch['source'];
  ruleId: null | number;
  ruleVersion: null | number;
  days: number;
  scheduledMinutes: number;
  workedMinutes: number;
  leaveMinutes: number;
  overtimeMinutes: number;
  unpaidMinutes: number;
}
export function attendanceGroupRules(companyId: number, deptId: number) {
  return requestClient.get<GroupRule[]>(`${base}/list`, {
    params: { companyId, deptId },
  });
}
export function proposeAttendanceGroup(input: GroupProposal) {
  return requestClient.post<number>(`${base}/propose`, input);
}
export function reviewAttendanceGroup(
  id: number,
  approve: boolean,
  reason: string,
) {
  return requestClient.post<boolean>(`${base}/review`, { id, approve, reason });
}
export function matchAttendanceGroup(
  companyId: number,
  deptId: number,
  postId: number,
  date: string,
) {
  return requestClient.get<GroupMatch>(`${base}/match`, {
    params: { companyId, deptId, postId, date },
  });
}
export function lockedAttendanceGroups(periodId: number, version: number) {
  return requestClient.get<GroupTotal[]>(`${base}/summary`, {
    params: { periodId, version },
  });
}
