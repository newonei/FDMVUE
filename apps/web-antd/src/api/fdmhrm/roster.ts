import { requestClient } from '#/api/request';

export interface RosterPosition {
  assignmentId: number;
  employeeNo: string;
  name: string;
  company: string;
  department: string;
  post: string;
  kind: string;
  startDate: string;
  endDate: null | string;
}
export interface ExportSelection {
  companyId: number;
  deptId: number;
  postId?: number;
  asOf: string;
  afterId: number;
  purpose: string;
}
export function extractRoster(data: ExportSelection) {
  return requestClient.post<{
    auditId: number;
    nextAfterId: null | number;
    rows: RosterPosition[];
  }>('/fdmhrm/employee/roster-export/extract', data);
}
export function getRosterExports(companyId: number, deptId: number) {
  return requestClient.get<
    {
      actorId: number;
      asOf: string;
      createdAt: string;
      id: number;
      purpose: string;
      rowCount: number;
    }[]
  >('/fdmhrm/employee/roster-export/history', {
    params: { companyId, deptId },
  });
}

export interface RosterRow {
  employeeNo: string;
  name: string;
  postCode: string;
  effectiveDate: string;
  userId?: number;
}
export interface RosterAccountCandidate {
  accountId: number;
  accountName: string;
  accountPosts: { code: string; name: string; postId: number }[];
}
export function getUnboundRosterAccounts(
  companyId: number,
  deptId: number,
  afterId: number,
) {
  return requestClient.get<{
    items: RosterAccountCandidate[];
    nextAfterId: null | number;
  }>('/fdmhrm/employee/roster/unbound-accounts', {
    params: { companyId, deptId, afterId },
  });
}
export type RosterImportMode = 'ENTRY' | 'EXISTING_STAFF';
export interface RosterInput {
  companyId: number;
  deptId: number;
  evidenceRef: string;
  importMode?: RosterImportMode;
  rows: RosterRow[];
}
export interface RosterPreview {
  importMode?: RosterImportMode;
  previewHash?: null | string;
  lines: {
    accountName?: string;
    issues: string[];
    lineNo: number;
    postId?: number;
    postName?: string;
  }[];
}
export interface RosterReceipt {
  id: number;
  createdAt: string;
  actorId: number;
  rowCount: number;
  evidenceRef: string;
}
export interface RosterReceiptLine {
  lineNo: number;
  employeeNo: null | string;
  name: null | string;
  entryPost: null | string;
  entryDate: null | string;
  effectiveDate?: null | string;
  reason?: null | RosterImportMode;
}
export function getRosterReceiptLines(
  companyId: number,
  deptId: number,
  batchId: number,
) {
  return requestClient.get<RosterReceiptLine[]>(
    `/fdmhrm/employee/roster/history/${batchId}/lines`,
    {
      params: { companyId, deptId },
    },
  );
}
export function previewRoster(data: RosterInput) {
  return requestClient.post<RosterPreview>(
    '/fdmhrm/employee/roster/preview',
    data,
  );
}
export function confirmRoster(data: {
  previewHash: string;
  requestKey: string;
  roster: RosterInput;
  verified: boolean;
}) {
  return requestClient.post<number>('/fdmhrm/employee/roster/confirm', data);
}
export function getRosterHistory(companyId: number, deptId: number) {
  return requestClient.get<RosterReceipt[]>('/fdmhrm/employee/roster/history', {
    params: { companyId, deptId },
  });
}
