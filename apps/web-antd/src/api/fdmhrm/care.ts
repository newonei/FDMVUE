import { requestClient } from '#/api/request';

const base = '/fdmhrm/care';
export interface CareCase {
  id: number;
  status: 'CLOSED' | 'FOLLOW_UP' | 'OPEN' | 'WITHDRAWN';
  revision: number;
  employeeName: string;
  recipientName: string;
  createTime: string;
  updateTime: string;
  followUp?: string;
  closedAt?: string;
  withdrawnAt?: string;
  agreedAction?: string;
  closedNote?: string;
  intent?: string;
}
export interface Recipient {
  id: number;
  name: string;
}
const section = (self: boolean) => base + (self ? '/self' : '/inbox');
export const recipients = (keyword: string) =>
  requestClient.get<Recipient[]>(`${base}/self/recipients`, {
    params: { keyword },
  });
export const openCare = (
  requestId: string,
  recipientId: number,
  intent: string,
  consent: boolean,
) =>
  requestClient.post<number>(`${base}/self/open`, {
    requestId,
    recipientId,
    intent,
    consent,
  });
export const carePage = (self: boolean, pageNo: number) =>
  requestClient.get<{ list: CareCase[]; total: number }>(
    `${section(self)}/page`,
    { params: { pageNo, pageSize: 15 } },
  );
export const careDetail = (self: boolean, id: number) =>
  requestClient.get<CareCase>(`${section(self)}/detail`, { params: { id } });
export const reviseCare = (id: number, revision: number, intent: string) =>
  requestClient.post<boolean>(`${base}/self/revise`, { id, revision, intent });
export const withdrawCare = (id: number) =>
  requestClient.post<boolean>(`${base}/self/withdraw`, undefined, {
    params: { id },
  });
export const followCare = (
  id: number,
  revision: number,
  action: string,
  followUp: string,
) =>
  requestClient.post<boolean>(`${base}/inbox/follow-up`, {
    id,
    revision,
    action,
    followUp,
  });
export const closeCare = (
  self: boolean,
  id: number,
  revision: number,
  note: string,
) =>
  requestClient.post<boolean>(`${section(self)}/close`, { id, revision, note });
