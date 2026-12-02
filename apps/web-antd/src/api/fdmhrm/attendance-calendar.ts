import { requestClient } from '#/api/request';
const base = '/fdmhrm/attendance/calendar';
export interface CalendarVersion {
  id: number;
  deptId: number;
  postId: number;
  date: string;
  revision: number;
  lastRevision: number;
  approvedRevision: number;
  kind: string;
  basis: string;
  shiftStart?: string;
  shiftEnd?: string;
  breakStart?: string;
  breakEnd?: string;
  status: string;
  reviewNote?: string;
  submittedBy: number;
  submittedAt: string;
  reviewedBy?: number;
  reviewedAt?: string;
  canReview: boolean;
}
export interface CalendarProposal {
  companyId: number;
  contextDeptId: number;
  companyWide: boolean;
  postId: number;
  date: string;
  lastRevision: number;
  kind: string;
  shiftStart?: string;
  shiftEnd?: string;
  breakStart?: string;
  breakEnd?: string;
  basis: string;
}
export interface CalendarLine {
  groupRuleId?: null | number;
  groupVersion?: null | number;
  groupCode?: null | string;
  groupName?: null | string;
  dayId: number;
  employeeId: number;
  employeeName: string;
  assignmentId: number;
  postId: number;
  revision: number;
  status: string;
  currentShift: string;
  proposedShift: string;
  currentMinutes: number;
  proposedMinutes: number;
  sourceId: number;
  sourceRevision: number;
  basis: string;
}
export interface CalendarPreview {
  periodStatus: string;
  date: string;
  fingerprint: string;
  days: CalendarLine[];
  changeable: number;
  protectedDays: number;
}
export const getCalendarVersions = (
  companyId: number,
  deptId: number,
  month: string,
) =>
  requestClient.get<CalendarVersion[]>(`${base}/list`, {
    params: { companyId, deptId, month },
  });
export const proposeCalendar = (body: CalendarProposal) =>
  requestClient.post<number>(`${base}/propose`, body);
export const reviewCalendar = (
  id: number,
  contextDeptId: number,
  revision: number,
  approve: boolean,
  reason: string,
) =>
  requestClient.post<boolean>(`${base}/review`, {
    id,
    contextDeptId,
    revision,
    approve,
    reason,
  });
export const previewCalendar = (periodId: number, date: string) =>
  requestClient.get<CalendarPreview>(`${base}/preview`, {
    params: { periodId, date },
  });
export const applyCalendar = (
  periodId: number,
  date: string,
  fingerprint: string,
) =>
  requestClient.post<{ updated: number }>(`${base}/apply`, {
    periodId,
    date,
    fingerprint,
  });
export const getCalendarHistory = (periodId: number, dayId: number) =>
  requestClient.get<
    {
      appliedAt: string;
      basis: string;
      calendarId: number;
      calendarRevision: number;
      dayRevision: number;
      groupBasis?: null | string;
      groupCode?: null | string;
      groupName?: null | string;
      groupRuleId?: null | number;
      groupSource?: null | string;
      groupVersion?: null | number;
      operation: string;
    }[]
  >(`${base}/history`, { params: { periodId, dayId } });
