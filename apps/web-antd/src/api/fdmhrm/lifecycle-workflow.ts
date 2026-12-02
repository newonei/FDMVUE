import type { PageResult } from '@vben/request';

import type { CaseType } from './lifecycle';

import { requestClient } from '#/api/request';
export interface WorkflowField {
  key: string;
  label: string;
  kind: 'DATE' | 'NUMBER' | 'TEXT' | 'YES_NO';
  required: boolean;
}
export interface WorkflowTemplate {
  id: number;
  revision: number;
  name: string;
  companyId: number;
  deptId: number;
  postId: number;
  caseType: CaseType;
  effectiveDate: string;
  status: 'DRAFT' | 'PUBLISHED' | 'STOPPED';
  createdBy: number;
  editedBy: number;
}
export interface WorkflowPreview extends WorkflowTemplate {
  defaultProbationGoal?: null | string;
  sourceRef: string;
  fields: WorkflowField[];
  extraSteps: string[];
  allSteps: string[];
  events: {
    action: string;
    actorId: number;
    createTime: string;
    revision: number;
    sourceRef: string;
  }[];
}
export interface WorkflowDraft {
  defaultProbationGoal?: string;
  id?: number;
  expectedRevision: number;
  requestId: string;
  companyId: number;
  deptId: number;
  postId?: number;
  caseType: CaseType;
  name: string;
  effectiveDate: string;
  sourceRef: string;
  fields: WorkflowField[];
  steps: string[];
}
export type FrozenForm =
  | { configured: false }
  | {
      configured: true;
      fields: WorkflowField[];
      history: {
        actorId: number;
        createTime: string;
        revision: number;
        sourceRef: string;
        values: Record<string, string>;
      }[];
      name: string;
      sourceRef: string;
      steps: string[];
      templateId: number;
      templateRevision: number;
    };
const base = '/fdmhrm/lifecycle/workflow';
export const workflowPage = (pageNo: number) =>
  requestClient.get<PageResult<WorkflowTemplate>>(`${base}/page`, {
    params: { pageNo, pageSize: 20 },
  });
export const previewWorkflow = (id: number) =>
  requestClient.get<WorkflowPreview>(`${base}/preview`, { params: { id } });
export const draftWorkflow = (data: WorkflowDraft) =>
  requestClient.post<number>(`${base}/draft`, data);
export const decideWorkflow = (data: {
  action: 'PUBLISH' | 'STOP';
  expectedRevision: number;
  id: number;
  requestId: string;
  sourceRef: string;
}) => requestClient.post<number>(`${base}/decide`, data);
export const readFrozenForm = (caseId: number) =>
  requestClient.get<FrozenForm>(`${base}/case`, { params: { caseId } });
export const writeFrozenForm = (data: {
  caseId: number;
  expectedRevision: number;
  requestId: string;
  sourceRef: string;
  values: Record<string, string>;
}) => requestClient.post<number>(`${base}/answers`, data);
