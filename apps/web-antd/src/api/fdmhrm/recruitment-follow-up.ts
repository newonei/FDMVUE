import { requestClient } from '#/api/request';

export const contactChannels = {
  PHONE: '电话',
  EMAIL: '邮件',
  PLATFORM: '招聘平台',
  IN_PERSON: '当面',
  OTHER: '其他',
} as const;
export type ContactChannel = keyof typeof contactChannels;
export interface FollowUp {
  id: number;
  occurredAt: string;
  channel: ContactChannel;
  outcome: string;
  actorId: number;
  actorName: string;
  recordedAt: string;
}
export interface ContactFile {
  consentKey: string;
  fromDate: string;
  availableWindow: string;
  windowRevision: number;
  latest: FollowUp | null;
  items: FollowUp[];
  total: number;
}
const candidate = (id: number) => `/fdmhrm/recruitment/candidates/${id}`;
export function readFollowUps(id: number, pageNo: number, pageSize: number) {
  return requestClient.get<ContactFile>(`${candidate(id)}/follow-ups`, {
    params: { pageNo, pageSize },
  });
}
export function setContactWindow(
  id: number,
  consentKey: string,
  revision: number,
  availableWindow: string,
) {
  return requestClient.put<boolean>(`${candidate(id)}/contact-window`, {
    consentKey,
    revision,
    availableWindow,
  });
}
export function appendFollowUp(
  id: number,
  body: {
    channel: ContactChannel;
    consentKey: string;
    occurredAt: string;
    outcome: string;
    requestKey: string;
  },
) {
  return requestClient.post<number>(`${candidate(id)}/follow-ups`, body);
}
