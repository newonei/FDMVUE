import { requestClient } from '#/api/request';

const url = '/fdmhrm/lifecycle/exit-performance';
export interface ExitAssessment {
  instanceId: number;
  batchId: number;
  batchName: string;
  periodKey: string;
  subject: boolean;
  assigned: boolean;
  taskName: null | string;
  taskId: null | string;
  handling: 'PERSONAL' | 'TRANSFER' | 'VIEW';
}
export interface ExitReceipt {
  instanceId: number;
  batchId: number;
  batchName: string;
  periodKey: string;
  transferredAt: string;
}
export interface ExitPerformance {
  caseId: number;
  status: 'CLOSED' | 'NO_PERMISSION' | 'NO_VERIFIED_ACCOUNT' | 'OPEN';
  items: ExitAssessment[];
  receipts: ExitReceipt[];
}
interface TaskRef {
  caseId: number;
  instanceId: number;
  taskId: string;
}
export function getExitPerformance(caseId: number) {
  return requestClient.get<ExitPerformance>(url, { params: { caseId } });
}
export function findExitPerformanceRecipients(
  params: TaskRef & { keyword: string },
) {
  return requestClient.get<{ id: number; name: string }[]>(
    `${url}/recipients`,
    { params },
  );
}
export function transferExitPerformance(
  data: TaskRef & { assigneeUserId: number; reason: string },
) {
  return requestClient.post<boolean>(`${url}/transfer`, data);
}
