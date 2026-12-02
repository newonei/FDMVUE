import { requestClient } from '#/api/request';
const url = '/fdmhrm/lifecycle/exit-bpm';
export const bpmHandoffLabels = {
  ASSIGNED_TO_ME: '本人待办',
  TRANSFER_RECORDED: '原 BPM 有本人转派回执',
  ASSIGNEE_CHANGED: '办理人已变更',
  UNASSIGNED: '原任务现无办理人',
  SUSPENDED: '原任务已挂起',
  ENDED: '原任务已结束',
  UNVERIFIED: '来源暂不可核验',
};
export type SharedState = keyof typeof bpmHandoffLabels;
export interface ExitBpmCase {
  caseId: number;
  effectiveDate: string;
  status: 'CANCELLED' | 'COMPLETED' | 'OPEN';
}
export interface ExitBpmTodo {
  taskId: string;
  processInstanceId: string;
  taskName: string;
}
export interface ExitBpmProof {
  taskId: string;
  revision: number;
  status: SharedState;
  evidenceRef: string;
  sharedAt: string;
}
export interface ExitBpmSource {
  status: SharedState;
  evidenceRef: null | string;
}
export interface ExitBpmMine {
  tasks: ExitBpmTodo[];
  total: number;
  history: ExitBpmProof[];
}
export const myBpmExitCases = () =>
  requestClient.get<ExitBpmCase[]>(`${url}/cases`);
export const myExitBpm = (caseId: number, page: number, size: number) =>
  requestClient.get<ExitBpmMine>(`${url}/mine`, {
    params: { caseId, page, size },
  });
export const shareExitBpm = (caseId: number, taskId: string) =>
  requestClient.post<boolean>(`${url}/share`, { caseId, taskId });
export const previewExitBpm = (caseId: number, taskId: string) =>
  requestClient.get<ExitBpmSource>(`${url}/preview`, {
    params: { caseId, taskId },
  });
export const publishExitBpm = (
  caseId: number,
  taskId: string,
  status: SharedState,
  evidenceRef: string,
) =>
  requestClient.post<boolean>(`${url}/publish`, {
    caseId,
    taskId,
    status,
    evidenceRef,
  });
export const sharedExitBpm = (caseId: number) =>
  requestClient.get<ExitBpmProof[]>(`${url}/published`, { params: { caseId } });
