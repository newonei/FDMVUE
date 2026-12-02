import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';
export interface PulseInvitation {
  id: number;
  department: string;
  period: string;
  closesOn: string;
  responded: boolean;
}
export interface PulseMonth {
  period: string;
  status: 'CLOSED' | 'NO_SOURCE' | 'SMALL_SAMPLE';
  coverage: null | number;
  workload: null | number;
  handover: null | number;
  growth: null | number;
}
export interface PulseReport {
  currentOpen: boolean;
  currentMonth: string;
  months: PulseMonth[];
}
export const myPolls = () =>
  requestClient.get<PulseInvitation[]>('/fdmhrm/pulse/mine');
export const submitBallot = (data: {
  consent: boolean;
  growth: number;
  handover: number;
  pollId: number;
  workload: number;
}) => requestClient.post<boolean>('/fdmhrm/pulse/respond', data);
export const openTeamPoll = (companyId: number, deptId: number) =>
  requestClient.post<boolean>('/fdmhrm/pulse/open', { companyId, deptId });
export const teamPulseReport = (params: TeamPeriod) =>
  requestClient.get<PulseReport>('/fdmhrm/pulse/report', { params });
