import type { Source } from './candidate-dossier';

import { requestClient } from '#/api/request';
export type IntakeKind = 'EDUCATION' | 'EMPLOYMENT' | 'PROJECT' | 'SKILL';
export interface IntakeItem {
  kind: IntakeKind;
  description: string;
  line: number;
}
export interface IntakeDetail {
  rootId: number;
  latest: boolean;
  items: IntakeItem[];
  evidence: { line: number; text: string }[];
  correctionRef?: string;
}
interface Result {
  versionId: number;
  versionNo: number;
  reused: boolean;
}
const root = '/fdmhrm/recruitment';
export const extractResume = (
  id: number,
  data: {
    archiveRef: string;
    requestKey: string;
    retainUntil: string;
    source: Source;
    text: string;
  },
) =>
  requestClient.post<Result>(`${root}/candidates/${id}/dossier/extract`, data);
export const correctResume = (
  id: number,
  data: {
    evidenceRef: string;
    items: IntakeItem[];
    requestKey: string;
    versionId: number;
  },
) =>
  requestClient.post<Result>(`${root}/candidates/${id}/dossier/correct`, data);
export type Notice = 'INVITATION' | 'REMINDER';
export type DeliveryChannel = 'EMAIL' | 'IN_PERSON' | 'PHONE' | 'PLATFORM';
export type DeliveryOutcome = 'DELIVERED' | 'FAILED' | 'PLANNED';
export interface DeliveryEntry {
  id: number;
  noticeType: Notice;
  channel: DeliveryChannel;
  outcome: DeliveryOutcome;
  scheduleZone: string;
  recordedFor: string;
  evidenceRef: string;
  actorId: number;
  planId?: number;
  resolved: number;
}
export interface DeliveryView {
  zone: string;
  localStart: string;
  localEnd: string;
  entries: DeliveryEntry[];
}
export const getDelivery = (id: number, zone: string) =>
  requestClient.get<DeliveryView>(`${root}/interviews/${id}/delivery`, {
    params: { zone },
  });
export const logDelivery = (
  id: number,
  data: {
    channel: DeliveryChannel;
    evidenceRef: string;
    notice: Notice;
    outcome: DeliveryOutcome;
    planId?: number;
    recordedFor: string;
    requestKey: string;
    zone: string;
  },
) => requestClient.post<boolean>(`${root}/interviews/${id}/delivery`, data);
