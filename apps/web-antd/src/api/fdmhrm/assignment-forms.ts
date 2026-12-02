import { requestClient } from '#/api/request';
export interface AssignmentField {
  code: string;
  label: string;
  kind: 'CHOICE' | 'DATE' | 'NUMBER' | 'TEXT' | 'YES_NO';
  required: boolean;
  choices: string[];
}
export interface FormVersion {
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'REPLACED' | 'RETIRED' | 'TRIED';
  fields: AssignmentField[];
  createdBy: number;
  createdAt: string;
  triedBy?: null | number;
  triedAt?: null | string;
  publishedBy?: null | number;
  publishedAt?: null | string;
  closedBy?: null | number;
  closedAt?: null | string;
}
export interface FormTarget {
  companyId: number;
  postKey: number;
  version: number;
}
export interface AssignmentAnswer {
  revision: number;
  version: number;
  fields: AssignmentField[];
  values: Record<string, string>;
  savedBy: number;
  savedAt: string;
}
export interface AssignmentFormSheet {
  editable: boolean;
  panels: {
    history: AssignmentAnswer[];
    postKey: number;
    published: FormVersion | null;
  }[];
}
const base = '/fdmhrm/employee/assignment-forms';
export function formVersions(companyId: number, postKey: number) {
  return requestClient.get<FormVersion[]>(`${base}/versions`, {
    params: { companyId, postKey },
  });
}
export function draftAssignmentForm(data: {
  companyId: number;
  expectedVersion: number;
  fields: AssignmentField[];
  postKey: number;
}) {
  return requestClient.post<number>(`${base}/draft`, data);
}
export function trialAssignmentForm(
  form: FormTarget,
  sample: Record<string, string>,
) {
  return requestClient.post<Record<string, string>>(`${base}/trial`, {
    form,
    sample,
  });
}
export function publishAssignmentForm(data: FormTarget) {
  return requestClient.post<boolean>(`${base}/publish`, data);
}
export function retireAssignmentForm(data: FormTarget) {
  return requestClient.post<boolean>(`${base}/retire`, data);
}
export function getAssignmentFormSheet(id: number) {
  return requestClient.get<AssignmentFormSheet>(`${base}/assignment/${id}`);
}
export function saveAssignmentForm(data: {
  assignmentId: number;
  expectedRevision: number;
  postKey: number;
  values: Record<string, string>;
  version: number;
}) {
  return requestClient.post<number>(`${base}/answer`, data);
}
