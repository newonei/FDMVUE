import { requestClient } from '#/api/request';
export interface FactoryOrgOption {
  id: number;
  name: string;
}
export interface FactoryPostOptions {
  companyId: number;
  departments: FactoryOrgOption[];
  posts: FactoryOrgOption[];
  processes: { code: string; name: string }[];
}
export interface ProcessRule {
  id: number;
  processCode: string;
  processName: string;
  revision: number;
  effectiveDate: string;
  validUntil: null | string;
  postId: null | number;
  postName: null | string;
  basisRef: string;
  createdBy: number;
}
export interface FactoryPostLine {
  workRecordId: number;
  workDate: string;
  processCode: string;
  processName: string;
  assignmentId: number;
  actualPostId: number;
  actualPostName: null | string;
  assignmentBasis: 'FROZEN_SEGMENT' | 'LOCKED_DAY';
  mapping: null | ProcessRule;
  result:
    | 'DISABLED'
    | 'EXPIRED'
    | 'MATCH'
    | 'MISMATCH'
    | 'NO_MAPPING'
    | 'NO_PROCESS';
}
export interface FactoryPostResult {
  status:
    | 'AVAILABLE'
    | 'MONTH_UNLOCKED'
    | 'NO_FROZEN_ASSIGNMENT'
    | 'NO_PROCESS_RECORDS';
  settlementId: null | number;
  settledAt: null | string;
  lines: FactoryPostLine[];
}
export interface FactoryPreview {
  result: FactoryPostResult;
  fingerprint: null | string;
}
export interface FactoryPostSnapshot {
  id: number;
  createdAt: string;
  result: FactoryPostResult;
}
const base = (trialId: number, factoryId: number) =>
  `/fdmhrm/attendance/pay/trials/${trialId}/factory-process-post/${factoryId}`;
export const getFactoryPostOptions = (id: number, factory: number) =>
  requestClient.get<FactoryPostOptions>(`${base(id, factory)}/options`);
export const getProcessRules = (id: number, factory: number, deptId: number) =>
  requestClient.get<ProcessRule[]>(`${base(id, factory)}/rules`, {
    params: { deptId },
  });
export const saveProcessRule = (
  id: number,
  factory: number,
  data: {
    action: 'DISABLE' | 'MAP';
    basisRef: string;
    deptId: number;
    effectiveDate: string;
    expectedRevision: number;
    postId: null | number;
    processCode: string;
    validUntil: null | string;
  },
) => requestClient.post<number>(`${base(id, factory)}/rule`, data);
export const previewFactoryPosts = (
  id: number,
  factory: number,
  deptId: number,
) =>
  requestClient.get<FactoryPreview>(`${base(id, factory)}/preview`, {
    params: { deptId },
  });
export const captureFactoryPosts = (
  id: number,
  factory: number,
  deptId: number,
  expectedFingerprint: string,
) =>
  requestClient.post<number>(`${base(id, factory)}/capture`, {
    deptId,
    expectedFingerprint,
  });
export const getFactoryPostHistory = (
  id: number,
  factory: number,
  deptId: number,
) =>
  requestClient.get<FactoryPostSnapshot[]>(`${base(id, factory)}/history`, {
    params: { deptId },
  });
