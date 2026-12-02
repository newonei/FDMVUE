import { requestClient } from '#/api/request';
export interface OrgCapacityScope {
  companyId: number;
  deptId: number;
  asOf: string;
}
export type CapacityMeasure =
  | 'confirmed'
  | 'entries'
  | 'exits'
  | 'handover'
  | 'people'
  | 'primary'
  | 'secondary'
  | 'transferIn'
  | 'transferOut';
export type CapacityValues = Record<CapacityMeasure, null | number>;
export interface CapacityPost {
  postId: number;
  postName: null | string;
  directoryStatus: string;
  familyCode: null | string;
  familyName: null | string;
  planId: null | number;
  effectiveDate: null | string;
  positions: null | number;
  vacancies: null | number;
  excess: null | number;
  measures: CapacityValues;
}
export interface CapacityReport {
  asOf: string;
  monthStart: string;
  queriedAt: string;
  rosterObserved: boolean;
  probationObserved: boolean;
  handoverSource: string;
  postsWithPlan: number;
  postsWithoutPlan: number;
  knownPositions: null | number;
  knownVacancies: null | number;
  knownExcess: null | number;
  totals: CapacityValues;
  families: { code: string; name: string }[];
  rows: CapacityPost[];
}
export interface CapacityPerson {
  employeeNo: string;
  employeeName: string;
  primary: boolean;
  secondary: boolean;
}
const base = '/fdmhrm/analytics/org-capacity';
export const getOrgCapacity = (
  params: OrgCapacityScope & { familyCode?: string; unclassified?: boolean },
) => requestClient.get<CapacityReport>(base, { params });
export const getCapacityRoster = (
  params: OrgCapacityScope & {
    pageNo: number;
    pageSize: number;
    postId: number;
  },
) =>
  requestClient.get<{ list: CapacityPerson[]; total: number }>(
    `${base}/roster`,
    { params },
  );
