import { requestClient } from '#/api/request';
export interface OwnAttendanceDay {
  id: number;
  periodId: number;
  revision: number;
  workDate: string;
  company?: string;
  department?: string;
  post?: string;
  shiftStart?: string;
  shiftEnd?: string;
  breakStart?: string;
  breakEnd?: string;
  clockIn?: string;
  clockOut?: string;
  scheduledMinutes: number;
  workedMinutes: number;
  leaveMinutes: number;
  overtimeMinutes: number;
  missingMinutes: number;
  disposition: string;
  dayStatus: string;
  periodStatus: string;
  lockVersion: number;
}
export type FeedbackAction = 'ACKNOWLEDGE' | 'CLOCK_CORRECTION' | 'DISPUTE';
export interface DayFeedback {
  id: number;
  category: FeedbackAction;
  note: string;
  status: string;
  basis: OwnAttendanceDay;
  requestId?: number;
  requestStatus?: string;
  answer?: string;
  answeredDayRevision?: number;
  createdAt: string;
  answeredAt?: string;
  employeeName: string;
  currentRevision: number;
  dayRetired: boolean;
  current: Pick<
    OwnAttendanceDay,
    | 'breakEnd'
    | 'breakStart'
    | 'clockIn'
    | 'clockOut'
    | 'leaveMinutes'
    | 'lockVersion'
    | 'missingMinutes'
    | 'overtimeMinutes'
    | 'periodStatus'
    | 'scheduledMinutes'
    | 'shiftEnd'
    | 'shiftStart'
    | 'workedMinutes'
  >;
}
export interface DayReply {
  revision: number;
  answer: string;
  answeredAt: string;
}
export const ownAttendanceDays = (period: string, anomalies: boolean) =>
  requestClient.get<OwnAttendanceDay[]>('/fdmhrm/workbench/attendance-days', {
    params: { period, anomalies },
  });
export const ownAttendanceFeedback = (period: string) =>
  requestClient.get<DayFeedback[]>('/fdmhrm/workbench/attendance-feedback', {
    params: { period },
  });
export const submitDayFeedback = (
  day: OwnAttendanceDay,
  action: FeedbackAction,
  note: string,
  requestKey: string,
) =>
  requestClient.post<number>('/fdmhrm/workbench/attendance-feedback', {
    dayId: day.id,
    revision: day.revision,
    periodStatus: day.periodStatus,
    lockVersion: day.lockVersion,
    action,
    note,
    requestKey,
  });
export const attendanceFeedbackInbox = (
  periodId: number,
  pageNo: number,
  status?: string,
) =>
  requestClient.get<{ list: DayFeedback[]; total: number }>(
    `/fdmhrm/attendance/periods/${periodId}/employee-feedback`,
    { params: { pageNo, pageSize: 15, status } },
  );
export const answerDayFeedback = (
  periodId: number,
  id: number,
  currentRevision: number,
  answer: string,
) =>
  requestClient.post<boolean>(
    `/fdmhrm/attendance/periods/${periodId}/employee-feedback/answer`,
    { id, currentRevision, answer },
  );
export const attendanceFeedbackReplies = (id: number, periodId?: number) =>
  requestClient.get<DayReply[]>(
    periodId === undefined
      ? `/fdmhrm/workbench/attendance-feedback/${id}/replies`
      : `/fdmhrm/attendance/periods/${periodId}/employee-feedback/${id}/replies`,
  );
