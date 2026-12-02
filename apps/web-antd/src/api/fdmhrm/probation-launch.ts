import { requestClient } from '#/api/request';

export interface ProbationLaunchTemplate {
  templateId: number;
  name: string;
  supervisorUserId: null | number;
  supervisorName: null | string;
  managerUserIds: number[];
  managerNames: string[];
  confirmationKey: string;
}
export interface ProbationLaunchOptions {
  caseId: number;
  postId: number;
  employeeUserId: null | number;
  employeeName: string;
  status:
    | 'AVAILABLE'
    | 'CASE_CLOSED'
    | 'NO_MATCHING_TEMPLATE'
    | 'NO_VERIFIED_ACCOUNT'
    | 'NO_VERIFIED_PERIOD';
  periods: string[];
  periodKey: null | string;
  templates: ProbationLaunchTemplate[];
}
export interface ProbationLaunchResult {
  batchId: number;
  instanceId: number;
}
export const getProbationLaunchOptions = (caseId: number, periodKey?: string) =>
  requestClient.get<ProbationLaunchOptions>(
    '/fdmhrm/lifecycle/probation-launch/options',
    {
      params: { caseId, periodKey },
    },
  );
export const launchProbationAssessment = (data: {
  caseId: number;
  confirmationKey: string;
  periodKey: string;
  templateId: number;
}) =>
  requestClient.post<ProbationLaunchResult>(
    '/fdmhrm/lifecycle/probation-launch/confirm',
    data,
  );
