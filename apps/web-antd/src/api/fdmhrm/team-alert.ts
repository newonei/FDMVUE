import { requestClient } from '#/api/request';
const root = '/fdmhrm/analytics/workload-alert';
export interface TeamAlertRule {
  companyId: number;
  deptId: number;
  revision: number;
  enabled: boolean;
  firstMonth: string;
  overtimeHours: number;
  coveragePct: number;
  consecutiveMonths: number;
  dueDays: number;
  ownerId: number;
  escalatorId: number;
}
export interface TeamAlertEvaluation {
  period: string;
  outcome: string;
  revision: number;
}
export interface TeamAlert {
  id: number;
  companyId: number;
  deptId: number;
  period: string;
  startMonth: string;
  status: string;
  dueOn: string;
  canClose: boolean;
  sourceVerified: boolean;
  threshold: number;
  evidence: { coverage: number; hours: number; month: string }[];
  events: { reason?: string; recordedAt: string; type: string }[];
}
export const getTeamAlertRule = (companyId: number, deptId: number) =>
  requestClient.get<{
    history: TeamAlertEvaluation[];
    rule: null | TeamAlertRule;
  }>(`${root}/rule`, { params: { companyId, deptId } });
export const saveTeamAlertRule = (rule: TeamAlertRule) =>
  requestClient.put<boolean>(`${root}/rule`, rule);
export const evaluateTeamAlert = (
  companyId: number,
  deptId: number,
  period: string,
) => requestClient.post<string>(`${root}/run`, { companyId, deptId, period });
export const getTeamAlertInbox = () =>
  requestClient.get<TeamAlert[]>(`${root}/inbox`);
export const resolveTeamAlert = (id: number, reason: string, close: boolean) =>
  requestClient.post<boolean>(root + (close ? '/close' : '/acknowledge'), {
    id,
    reason,
  });
