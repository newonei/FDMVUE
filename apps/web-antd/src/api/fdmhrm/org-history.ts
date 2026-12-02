import { requestClient } from '#/api/request';

export interface OrgNode {
  deptId: number;
  name: string;
  parentId: null | number;
}
export interface OrgVersion {
  id: number;
  effectiveDate: string;
  status: 'APPROVED' | 'PENDING' | 'RETURNED';
  baseId: null | number;
  sourceRef: null | string;
  reason: null | string;
  authorId: null | number;
  reviewerId: null | number;
  reviewNote: null | string;
}
export interface OrgSnapshot {
  version: null | OrgVersion;
  nodes: OrgNode[];
  companyWide: boolean;
}
export interface OrgProposal {
  companyId: number;
  effectiveDate: string;
  baseId: null | number;
  sourceRef: string;
  reason: string;
  nodes: OrgNode[];
  requestKey: string;
}
const path = '/fdmhrm/employee/org-history';

export const getOrgSnapshot = (companyId: number, asOf: string) =>
  requestClient.get<OrgSnapshot>(`${path}/snapshot`, {
    params: { companyId, asOf },
  });
export const getOrgVersions = (
  companyId: number,
  register: boolean,
  before?: number,
) =>
  requestClient.get<OrgVersion[]>(
    `${path}/${register ? 'register' : 'versions'}`,
    { params: { companyId, before } },
  );
export const getOrgVersion = (
  companyId: number,
  id: number,
  register: boolean,
) =>
  requestClient.get<OrgSnapshot>(
    `${path}/${register ? 'review-detail' : 'version'}`,
    { params: { companyId, id } },
  );
export const proposeOrgVersion = (data: OrgProposal) =>
  requestClient.post<number>(`${path}/propose`, data);
export const decideOrgVersion = (data: {
  approve: boolean;
  companyId: number;
  id: number;
  note: string;
}) => requestClient.post<boolean>(`${path}/decide`, data);
