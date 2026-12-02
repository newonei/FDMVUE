import { requestClient } from '#/api/request';

export const archiveFields = {
  ARCHIVE_NO: '受控档号',
  EMPLOYEE: '员工姓名与工号',
  TITLE: '资料名称',
  CUSTODY: '现场存放位置',
  ISSUER: '签发单位',
  ISSUED: '签发日期',
  EXPIRES: '资料到期日',
  CONTRACT_TYPE: '合同类型',
};
export const archiveCategories = {
  PERSONNEL: '人事档案',
  CONTRACT: '合同档案',
  CREDENTIAL: '证照档案',
  EDUCATION: '学历与教育档案',
};
export const archivePurposes = {
  PERSONNEL_SERVICE: '人事办理',
  CONTRACT_REVIEW: '合同复核',
  QUALIFICATION_REVIEW: '资质核验',
  INTERNAL_AUDIT: '内部审计',
};
export const archiveActions: Record<string, string> = {
  REGISTER: '登记',
  WITHDRAW: '撤回',
  READ: '查阅',
  CATALOG: '查询目录',
  EXPORT: '导出',
};
export type ArchiveField = keyof typeof archiveFields;
export type ArchiveCategory = keyof typeof archiveCategories;
export type ArchivePurpose = keyof typeof archivePurposes;
export const categoryFields: Record<ArchiveCategory, ArchiveField[]> = {
  PERSONNEL: ['ARCHIVE_NO', 'EMPLOYEE', 'TITLE', 'CUSTODY', 'ISSUED'],
  CONTRACT: [
    'ARCHIVE_NO',
    'EMPLOYEE',
    'TITLE',
    'CUSTODY',
    'ISSUED',
    'EXPIRES',
    'CONTRACT_TYPE',
  ],
  CREDENTIAL: [
    'ARCHIVE_NO',
    'EMPLOYEE',
    'TITLE',
    'CUSTODY',
    'ISSUED',
    'EXPIRES',
    'ISSUER',
  ],
  EDUCATION: ['ARCHIVE_NO', 'EMPLOYEE', 'TITLE', 'CUSTODY', 'ISSUED', 'ISSUER'],
};
export interface ArchiveScope {
  companyId: number;
  deptId: number;
  userId: number;
  category: ArchiveCategory;
}
export interface PolicyFields {
  startDate: string;
  endDate: string;
  purposes: ArchivePurpose[];
  readFields: ArchiveField[];
  exportFields: ArchiveField[];
}
export interface ArchiveGrant extends ArchiveScope, PolicyFields {
  id: number;
  revision: number;
  revoked: boolean | number;
  canFile: boolean | number;
}
export interface ArchivePolicy extends ArchiveScope, PolicyFields {
  expectedRevision: number;
  revoke: boolean;
  canFile: boolean;
  approvalRef: string;
  requestKey: string;
}
export interface PolicyRevision extends PolicyFields {
  revision: number;
  revoked: boolean | number;
  canFile: boolean | number;
  actorId: number;
  approvalRef: string;
  createTime: string;
}
export interface ArchiveAccess {
  grantId: number;
  purpose: ArchivePurpose;
  reasonRef: string;
  recordId?: number;
  archiveNo?: string;
}
export interface ArchiveRegister extends ArchiveAccess {
  employeeId: number;
  asOf: string;
  retainUntil: string;
  archiveNo: string;
  metadata: Partial<Record<ArchiveField, string>>;
  requestKey: string;
}
export interface ArchiveRecord {
  id: number;
  category: ArchiveCategory;
  asOf: string;
  retainUntil: string;
}
export interface ArchiveRead {
  id: number;
  fields: Partial<Record<ArchiveField, string>>;
}
export interface ArchiveAudit {
  recordId?: number;
  policyRevision: number;
  actorId: number;
  action: string;
  purpose: ArchivePurpose;
  reasonRef: string;
  fieldCodes: string;
  createTime: string;
}
interface Page<T> {
  list: T[];
  total: number;
}
const base = '/fdmhrm/lifecycle/archive/';
export const getArchiveGrants = (admin: boolean, pageNo: number) =>
  requestClient.get<Page<ArchiveGrant>>(base + (admin ? 'policies' : 'mine'), {
    params: { pageNo, pageSize: 20 },
  });
export const writeArchivePolicy = (data: ArchivePolicy) =>
  requestClient.post<number>(`${base}policy`, data);
export const getArchivePolicyHistory = (grantId: number) =>
  requestClient.get<PolicyRevision[]>(`${base}policy-history`, {
    params: { grantId },
  });
export const getArchiveAudit = (
  grantId: number,
  admin: boolean,
  pageNo: number,
) =>
  requestClient.get<Page<ArchiveAudit>>(base + (admin ? 'audit' : 'my-audit'), {
    params: { grantId, pageNo, pageSize: 20 },
  });
export const getArchiveCatalog = (data: ArchiveAccess, pageNo: number) =>
  requestClient.post<Page<ArchiveRecord>>(`${base}catalog`, data, {
    params: { pageNo, pageSize: 20 },
  });
export const registerArchivedRecord = (data: ArchiveRegister) =>
  requestClient.post<number>(`${base}register`, data);
export const readArchivedRecord = (data: ArchiveAccess) =>
  requestClient.post<ArchiveRead>(`${base}read`, data);
export const exportArchivedRecord = (data: ArchiveAccess) =>
  requestClient.post<string>(`${base}export`, data);
export const withdrawArchivedRecord = (data: ArchiveAccess) =>
  requestClient.post<boolean>(`${base}withdraw`, data);
