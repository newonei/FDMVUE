import { requestClient } from '#/api/request';

const base = '/fdmhrm/recruitment/invite-templates';
export interface InviteTemplate {
  id: number;
  seriesId: number;
  version: number;
  revision: number;
  status: 'DRAFT' | 'PUBLISHED' | 'STOPPED';
  companyId: number;
  deptId: number;
  postId: null | number;
  name: string;
}
export interface InviteTemplateDetail extends InviteTemplate {
  body: string;
  sourceRef: string;
  decisionRef?: null | string;
}
export interface InviteDraft {
  versionId?: number;
  expectedRevision?: number;
  fromVersionId?: number;
  companyId: number;
  deptId: number;
  postId?: number;
  name: string;
  body: string;
  sourceRef: string;
  requestId: string;
}
export interface InviteSessionText {
  templateVersionId: number;
  templateVersion: number;
  templateName: string;
  templateText: string;
}
export interface InvitePreviewInput {
  applicationId: number;
  previousId?: number;
  startAt: string;
  endAt: string;
  venue: string;
  templateVersionId: number;
}
export function listInviteTemplates(params: {
  companyId: number;
  deptId: number;
  pageNo: number;
  pageSize: number;
}) {
  return requestClient.get<{ list: InviteTemplate[]; total: number }>(
    `${base}/page`,
    { params },
  );
}
export function getInviteTemplate(id: number) {
  return requestClient.get<InviteTemplateDetail>(`${base}/get`, {
    params: { id },
  });
}
export function saveInviteDraft(input: InviteDraft) {
  return requestClient.post<number>(`${base}/draft`, input);
}
export function decideInviteTemplate(input: {
  action: 'PUBLISH' | 'STOP';
  expectedRevision: number;
  requestId: string;
  sourceRef: string;
  versionId: number;
}) {
  return requestClient.post<boolean>(`${base}/decision`, input);
}
export function inviteOptions(applicationId: number) {
  return requestClient.get<InviteTemplate[]>(`${base}/options`, {
    params: { applicationId },
  });
}
export function previewInvite(input: InvitePreviewInput) {
  return requestClient.post<InviteSessionText>(`${base}/preview`, input);
}
export function readInviteSnapshot(interviewId: number) {
  return requestClient.get<InviteSessionText | null>(`${base}/snapshot`, {
    params: { interviewId },
  });
}
