import { requestClient } from '#/api/request';

export interface InterviewTimes {
  checkedInAt: null | string;
  startedAt: null | string;
  endedAt: null | string;
  evidenceRef: string;
  reason: string;
}
export interface TimeVersion extends InterviewTimes {
  version: number;
  actorId: number;
  recordedAt: string;
}
export interface InterviewTimeView {
  interviewId: number;
  canEdit: boolean;
  status: string;
  versions: TimeVersion[];
}
const path = (id: number) =>
  `/fdmhrm/recruitment/interviews/${id}/actual-times`;
export function getInterviewTimes(id: number) {
  return requestClient.get<InterviewTimeView>(path(id));
}
export function saveInterviewTimes(
  id: number,
  body: InterviewTimes & { expectedVersion: number; requestKey: string },
) {
  return requestClient.post<number>(path(id), body);
}
