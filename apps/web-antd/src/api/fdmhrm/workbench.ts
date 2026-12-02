import { requestClient } from '#/api/request';

export type WorkbenchRoleKey = 'EMPLOYEE' | 'FINANCE' | 'HR' | 'MANAGER';
export type WorkbenchMetricKey =
  | 'HANDLED_REQUESTS'
  | 'PAYROLL_ROWS'
  | 'PENDING_REQUESTS'
  | 'UNMATCHED_PAYROLL_ROWS';
export interface WorkbenchScope {
  asOf: string;
  companyId?: number;
  deptId?: number;
}
export interface WorkbenchOrganization {
  companyId: number;
  companyName: string;
  deptId: null | number;
  deptName: null | string;
}
export interface WorkbenchRoleSummary {
  role: WorkbenchRoleKey;
  asOf: string;
  availableRoles: WorkbenchRoleKey[];
  organizations: WorkbenchOrganization[];
  metrics: { count: number; key: WorkbenchMetricKey }[];
  recent: { category: string; requestId: number; status: string }[];
}
export const getWorkbenchRoleSummary = (
  role: WorkbenchRoleKey,
  scope: WorkbenchScope,
) =>
  requestClient.get<WorkbenchRoleSummary>('/fdmhrm/workbench/role-summary', {
    params: { role, ...scope },
  });

export interface StaffRequest {
  id: number;
  employeeName: string;
  category: string;
  dateFrom: string;
  dateTo: string;
  detail: string;
  minutes?: number;
  resolution?: string;
  status: string;
}
export interface StaffWorkspace {
  assignments: {
    companyName: string;
    deptName: string;
    employeeName: string;
    employeeNo: string;
    id: number;
    kind: string;
    postName: string;
  }[];
  deadlines: { category: string; dueDate: string }[];
  jobBriefs: {
    assignmentId: number;
    duties: string;
    effectiveDate: string;
    grade: string;
    qualifications: string;
  }[];
}
export const getStaffWorkspace = () =>
  requestClient.get<StaffWorkspace>('/fdmhrm/workbench/mine');
export interface StaffProfile {
  currentGrade?: {
    asOf: string;
    decision?: null | {
      code: string;
      effectiveDate: string;
      eventId: number;
      label: string;
    };
    postName?: null | string;
    status:
      | 'GRADED'
      | 'NEEDS_VERIFICATION'
      | 'NO_CURRENT_PRIMARY'
      | 'NOT_GRADED'
      | 'UNBOUND';
  };
  workingTime: {
    companyName: string;
    deptName: string;
    leaveMinutes: number;
    overtimeMinutes: number;
    period: string;
    periodId: number;
    scheduledMinutes: number;
    version: number;
    workedMinutes: number;
  }[];
  performance: {
    grade: string;
    periodKey: string;
    publicTime: string;
    resultId: number;
  }[];
  learning: {
    dueDate: string;
    planId: number;
    reviewedAt?: string;
    skill: string;
    status: string;
    stepId: number;
    targetLevel: number;
    title: string;
  }[];
}
export type StaffSkillEvidenceStatus = 'RETRY' | 'UNOBSERVED' | 'VERIFIED';
export interface StaffStandardItem {
  standardId: number;
  skill: string;
  targetLevel: number;
  criterion: string;
  evidenceStatus: StaffSkillEvidenceStatus;
  evidenceId: null | number;
  reviewedAt: null | string;
}
export interface StaffStandardPage {
  status:
    | 'NEEDS_VERIFICATION'
    | 'NO_CURRENT_PRIMARY'
    | 'POST_DISABLED'
    | 'READY'
    | 'UNBOUND';
  postName: null | string;
  asOf: string;
  total: number;
  items: StaffStandardItem[];
}
export interface StaffPracticeSource {
  standardId: number;
  planId: number;
  submissionId: number;
  submittedAt: string;
  submission: string;
  evidenceId: number;
  reviewedAt: string;
  conclusion: string;
  evidenceStatus: StaffSkillEvidenceStatus;
}
export const getStaffStandards = (pageNo: number, pageSize = 10) =>
  requestClient.get<StaffStandardPage>('/fdmhrm/workbench/profile/standards', {
    params: { pageNo, pageSize },
  });
export const getStaffPracticeSource = (
  standardId: number,
  evidenceId: number,
) =>
  requestClient.get<StaffPracticeSource>(
    '/fdmhrm/workbench/profile/standard-evidence',
    { params: { standardId, evidenceId } },
  );
export const getStaffProfile = () =>
  requestClient.get<StaffProfile>('/fdmhrm/workbench/profile');
export const getStaffRequests = (
  inbox: boolean,
  pageNo: number,
  status?: string,
  requestId?: number,
) =>
  requestClient.get<{ list: StaffRequest[]; total: number }>(
    `/fdmhrm/workbench/${inbox ? 'inbox' : 'requests'}`,
    { params: { pageNo, pageSize: 15, status, requestId } },
  );
export const submitStaffRequest = (body: {
  category: string;
  dateFrom: string;
  dateTo: string;
  detail: string;
  minutes?: number;
  requestKey: string;
}) => requestClient.post<number>('/fdmhrm/workbench/submit', body);
export const withdrawStaffRequest = (id: number) =>
  requestClient.post('/fdmhrm/workbench/withdraw', undefined, {
    params: { id },
  });
export const decideStaffRequest = (
  id: number,
  approve: boolean,
  resolution: string,
) =>
  requestClient.post('/fdmhrm/workbench/decide', { id, approve, resolution });
