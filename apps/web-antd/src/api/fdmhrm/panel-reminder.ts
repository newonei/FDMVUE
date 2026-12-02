import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export interface MissingReviewer {
  id: number;
  name: string;
  alreadyReminded: boolean;
}
export interface PanelTodo {
  id: number;
  interviewId: number;
  companyId: number;
  deptId: number;
  roundNo: number;
  startAt: string;
  requestedAt: string;
  completedAt?: string;
  interviewStatus: string;
}
const base = '/fdmhrm/recruitment/panel-reminders';
export const missingReviewers = (id: number) =>
  requestClient.get<MissingReviewer[]>(`${base}/${id}/recipients`);
export const remindReviewer = (id: number, account: number) =>
  requestClient.post<boolean>(`${base}/${id}/recipients/${account}`);
export const myPanelReminders = (completed: boolean, pageNo: number) =>
  requestClient.get<PageResult<PanelTodo>>(`${base}/mine`, {
    params: { completed, pageNo, pageSize: 20 },
  });
export const openPanelReminder = (id: number) =>
  requestClient.get<PanelTodo>(`${base}/mine/${id}`);
