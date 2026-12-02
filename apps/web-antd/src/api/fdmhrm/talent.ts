import { requestClient } from '#/api/request';
export interface TalentOpportunity {
  id: number;
  postName: string;
  deptName: string;
  title: string;
  description: string;
  type: string;
  deadline: string;
  status: string;
}
export interface TalentApplication {
  id: number;
  opportunityId: number;
  title: string;
  employeeName: string;
  intent: string;
  status: string;
  decision?: string;
  type: 'MENTOR' | 'ROTATION' | 'VACANCY';
  startedOn?: string;
  assignmentId?: number;
  mentorName?: string;
  sourceRef?: string;
}
export interface KeyPost {
  postId: number;
  postName: string;
  enabled: boolean | number;
}
export interface Succession {
  id: number;
  postName: string;
  employeeName: string;
  performanceBand: number;
  potentialBand: number;
  readiness: string;
  evidence: string;
  status: string;
  reviewNote?: string;
}
const base = '/fdmhrm/talent';
export const placementAssignments = (applicationId: number) =>
  requestClient.get<
    { endDate?: string; id: number; kind: string; startDate: string }[]
  >(`${base}/placement/assignments`, { params: { applicationId } });
export const placementMentors = (
  applicationId: number,
  startedOn: string,
  term: string,
) =>
  requestClient.get<{ employeeNo: string; id: number; name: string }[]>(
    `${base}/placement/mentors`,
    { params: { applicationId, startedOn, term } },
  );
export const recordPlacement = (data: {
  applicationId: number;
  assignmentId?: number;
  mentorEmployeeId?: number;
  sourceRef: string;
  startedOn: string;
}) => requestClient.post<boolean>(`${base}/placement`, data);
export const opportunities = (mine: boolean, page: number) =>
  requestClient.get<TalentOpportunity[]>(
    `${base}/${mine ? 'mine/' : ''}opportunities`,
    { params: { page } },
  );
export const applications = (mine: boolean, page: number) =>
  requestClient.get<TalentApplication[]>(
    `${base}/${mine ? 'mine/' : ''}applications`,
    { params: { page } },
  );
export const succession = (companyId: number, deptId: number, cycle: string) =>
  requestClient.get<{ posts: KeyPost[]; reviews: Succession[] }>(
    `${base}/succession`,
    { params: { companyId, deptId, cycle } },
  );
export const talentEmployees = (
  companyId: number,
  deptId: number,
  term: string,
) =>
  requestClient.get<{ employeeNo: string; id: number; name: string }[]>(
    `${base}/employee-options`,
    { params: { companyId, deptId, term } },
  );
export const changeTalent = (
  action:
    | 'apply'
    | 'calibrate'
    | 'key-post'
    | 'nominate'
    | 'publish'
    | 'shortlist',
  body: Record<string, unknown>,
) => requestClient.post<boolean>(`${base}/${action}`, body);
export const withdrawTalent = (id: number) =>
  requestClient.post<boolean>(`${base}/withdraw`, undefined, {
    params: { id },
  });
