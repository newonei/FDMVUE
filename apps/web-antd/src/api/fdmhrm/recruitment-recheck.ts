import type { PageResult } from '@vben/request';

import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';
export type SlotKind = 'NO_SHOW' | 'RESCHEDULE';
export type RecheckStatus = 'RETURNED' | 'VERIFIED';
export type Finding = 'CONFIRMED' | 'SUPPLEMENTED' | 'UNVERIFIABLE';
export interface RoundScope extends TeamPeriod {
  postId: number;
  roundNo: number;
}
export interface SourceScope extends RoundScope {
  kind: SlotKind;
}
export interface RoundTrend {
  direction: 'DECLINING' | 'INSUFFICIENT' | 'NOT_DECLINING';
  months: {
    attendance: { status: string; value: null | number };
    noShowSources: boolean;
    period: string;
    rescheduleSources: boolean;
  }[];
}
export interface SlotSource {
  sourceId: number;
  kind: SlotKind;
  originalReason: null | string;
  recordedAt: string;
  originalInterviewId: number;
  interviewId: number;
  applicationId: number;
  originalEnd: string;
  sessionStart: string;
  recheckId: null | number;
  status: null | RecheckStatus;
  revision: null | number;
}
export interface Receiver {
  id: number;
  name: string;
  duty: 'DELEGATE' | 'INTERVIEWER' | 'RECORDER';
}
export interface RecheckTask extends SourceScope {
  id: number;
  interviewId: number;
  status: RecheckStatus;
  revision: number;
  note?: string;
}
export interface RecheckHistory {
  task: RecheckTask;
  source: SlotSource;
  canVerify: boolean;
  events: {
    action: 'RETURN' | 'VERIFY';
    actorId: number;
    createTime: string;
    note: string;
    ownerId: number;
    result: Finding | null;
    revision: number;
    sourceRef: null | string;
  }[];
}
const base = '/fdmhrm/recruitment/rechecks/';
export const getRoundTrend = (params: RoundScope) =>
  requestClient.get<RoundTrend>(`${base}trend`, { params });
export const getRoundSources = (
  params: SourceScope & { pageNo: number; pageSize: number },
) => requestClient.get<PageResult<SlotSource>>(`${base}sources`, { params });
export const getReceivers = (
  params: SourceScope & { keyword?: string; sourceId: number },
) => requestClient.get<Receiver[]>(`${base}targets`, { params });
export const returnForRecheck = (
  body: SourceScope & {
    expectedRevision: number;
    instruction: string;
    ownerId: number;
    requestKey: string;
    sourceId: number;
  },
) => requestClient.post<number>(`${base}return`, body);
export const getRecheckInbox = (params: {
  pageNo: number;
  pageSize: number;
  status: RecheckStatus;
}) => requestClient.get<PageResult<RecheckTask>>(`${base}inbox`, { params });
export const getRecheckHistory = (id: number) =>
  requestClient.get<RecheckHistory>(`${base}history`, { params: { id } });
export const verifyRecheck = (body: {
  expectedRevision: number;
  finding: Finding;
  id: number;
  note: string;
  requestKey: string;
  sourceRef: string;
}) => requestClient.post<number>(`${base}verify`, body);
