import type { PageParam, PageResult } from '@vben/request';

import type { AxiosProgressEvent } from '#/api/fdmstorage/object';

import { FDM_OBJECT_UPLOAD_TIMEOUT } from '#/api/fdmstorage/object';
import { requestClient } from '#/api/request';

export * from './dashboard';

export function getPerformanceAccess() {
  return requestClient.get<JixiaoApi.Access>(
    '/fdmperformance/assessment/access',
  );
}

export function acknowledgeResultAdjustment(resultId: number) {
  return requestClient.post<boolean>(
    '/fdmperformance/result/acknowledge-adjustment',
    { resultId },
  );
}

export function getManagementRelations() {
  return requestClient.get<JixiaoApi.ManagementRelation[]>(
    '/fdmperformance/assessment/management-relations',
  );
}

export function saveManagementRelations(data: JixiaoApi.ManagementRelation[]) {
  return requestClient.put<boolean>(
    '/fdmperformance/assessment/management-relations',
    data,
  );
}

export function getScoreDraft(instanceId: number, taskId: string) {
  return requestClient.get<JixiaoApi.ScoreDraft | null>(
    '/fdmperformance/assessment/score/draft',
    { params: { instanceId, taskId } },
  );
}

export function saveScoreDraft(data: JixiaoApi.ScoreDraft) {
  return requestClient.put<JixiaoApi.ScoreDraft>(
    '/fdmperformance/assessment/score/draft',
    data,
  );
}

export namespace JixiaoApi {
  export type Role = 'ADMIN' | 'EMPLOYEE' | 'MANAGER' | 'SUPERVISOR';
  export type Scope = 'ALL' | 'INITIATED' | 'MANAGED' | 'SELF' | 'VISIBLE';
  export type AllowedAction =
    | 'CANCEL'
    | 'COMPLETE_ACTION_PLAN'
    | 'DELETE'
    | 'EMPLOYEE_CONFIRM'
    | 'HR_REVIEW'
    | 'INDICATOR_CONFIRM'
    | 'MANAGER_SCORE'
    | 'REMIND'
    | 'RETURN'
    | 'SAVE_SCORE_DRAFT'
    | 'SELF_SCORE'
    | 'SKIP_TASK'
    | 'SUPERVISOR_SCORE'
    | 'TRANSFER';
  export interface Access {
    role: Role;
    canLaunch: boolean;
    canManage: boolean;
    canConfigure: boolean;
    canExport: boolean;
    canManageTemplate: boolean;
    availableScopes: Scope[];
  }
  export interface ManagementRelation {
    supervisorUserId: number;
    managerUserId?: number;
    userIds: number[];
  }
  export interface ScoreDraft {
    instanceId: number;
    taskId: string;
    items: { comment?: string; instanceIndicatorId: number; score?: number }[];
    reason?: string;
    updateTime?: DateTimeValue;
  }
  /** Java LocalDateTime may be serialized as an epoch-millisecond number or ISO text. */
  export type DateTimeValue = number | string;

  export interface Indicator {
    createTime?: DateTimeValue;
    defaultWeight?: number | string;
    deptId?: number;
    dimensionName?: string;
    id?: number;
    name?: string;
    remark?: string;
    scoreMethod?: string;
    standard?: string;
    status?: number;
  }

  export type IndicatorPageParams = PageParam & {
    deptId?: number;
    dimensionName?: string;
    name?: string;
    status?: number;
  };

  export interface IndicatorImportResult {
    created: number;
    skipped: number;
    total: number;
  }

  /** 评分比重（%）。被考核人缺少的上级层级，其比重并入主管评分。 */
  export interface ScoreWeights {
    managerWeights: number[];
    selfWeight: number;
    supervisorWeight: number;
  }

  export interface EmploymentSnapshot {
    asOf: string;
    recommended: boolean;
    positions: Array<{
      assignmentId: number;
      companyId: number;
      companyName: string;
      deptId: number;
      deptName: string;
      kind: 'PRIMARY' | 'SECONDARY';
      postId: number;
      postName: string;
    }>;
  }

  export interface TemplatePerson {
    employment?: EmploymentSnapshot;
    confirmationKey?: string;
    deptId?: number;
    id?: number;
    /** 各级上级，按层级排序；第 1 级同 superiorSupervisorUserId。 */
    managerUserIds?: number[];
    managerUserNames?: string[];
    superiorSupervisorUserId?: number;
    superiorSupervisorUserName?: string;
    supervisorUserId?: number;
    supervisorUserName?: string;
    userId?: number;
    userName?: string;
  }

  export interface TemplateIndicator {
    actionPlanEnabled?: boolean;
    dimensionId?: number;
    dimensionName?: string;
    id?: number;
    indicatorId?: number;
    name?: string;
    scoreMethod?: string;
    sort?: number;
    standard?: string;
    status?: number;
    templateId?: number;
    weight?: number;
  }

  export interface TemplateDimension {
    id?: number;
    indicators?: TemplateIndicator[];
    name?: string;
    remark?: string;
    sort?: number;
    templateId?: number;
    weight?: number;
  }

  export interface Template {
    postIds?: number[];
    createTime?: DateTimeValue;
    dimensions?: TemplateDimension[];
    id?: number;
    name?: string;
    periodType?: string;
    persons?: TemplatePerson[];
    processDefinitionKey?: string;
    remark?: string;
    scoreWeights?: ScoreWeights;
    status?: number;
  }

  export type TemplatePageParams = PageParam & {
    deptId?: number;
    name?: string;
    periodType?: string;
    status?: number;
  };

  export interface TemplateSelectItem {
    deptIds: number[];
    deptNames: string[];
    id: number;
    indicatorCount: number;
    name: string;
    periodType: string;
    personCount: number;
    updateTime?: DateTimeValue;
  }

  export type TemplateSelectPageParams = PageParam & {
    asOf?: string;
    candidateUserId?: number;
    deptId?: number;
    keyword?: string;
    periodType?: string;
    postId?: number;
  };

  export interface LaunchReq {
    confirmedRoster?: Record<number, string>;
    userIds?: number[];
    idempotencyKey?: string;
    endDate?: string;
    name: string;
    periodKey: string;
    remark?: string;
    startDate?: string;
    templateId: number;
  }

  export interface LaunchBatchItem {
    confirmedRoster?: Record<number, string>;
    userIds?: number[];
    idempotencyKey?: string;
    name: string;
    periodKey: string;
    templateId: number;
  }

  export interface LaunchBatchReq {
    idempotencyKey?: string;
    endDate?: string;
    items: LaunchBatchItem[];
    remark?: string;
    startDate?: string;
  }

  export interface LaunchPreview {
    dimensions?: TemplateDimension[];
    periodType?: string;
    persons?: TemplatePerson[];
    processDefinitionKey?: string;
    scoreWeights?: ScoreWeights;
    templateId?: number;
    templateName?: string;
  }

  export interface Batch {
    createTime?: DateTimeValue;
    creatorUserId?: number;
    creatorUserName?: string;
    endDate?: string;
    id?: number;
    name?: string;
    periodKey?: string;
    periodType?: string;
    remark?: string;
    startDate?: string;
    status?: number;
    templateId?: number;
    templateName?: string;
    totalCount?: number;
  }

  export type BatchPageParams = PageParam & {
    name?: string;
    periodKey?: string;
    status?: number;
    templateId?: number;
  };

  export interface InstanceIndicator {
    actionPlanCompletedTime?: DateTimeValue;
    actionPlanCompletedUserId?: number;
    actionPlanCompletedUserName?: string;
    actionPlanEnabled?: boolean;
    actionPlanStatus?: number;
    dimensionName?: string;
    id?: number;
    indicatorId?: number;
    instanceId?: number;
    name?: string;
    scoreMethod?: string;
    sort?: number;
    standard?: string;
    templateIndicatorId?: number;
    weight?: number;
  }

  export interface Score {
    comment?: string;
    id?: number;
    instanceId?: number;
    instanceIndicatorId?: number;
    score?: number;
    /** 上级评分层级，从 1 开始；自评、主管评分为空。 */
    scoreLevel?: number;
    scoreType?: string;
    scorerUserId?: number;
    scorerUserName?: string;
  }

  /** 员工在自评节点上传的佐证材料。Long 标识按字符串传输，避免浏览器精度丢失。 */
  export interface SelfScoreAttachment {
    createTime?: DateTimeValue;
    fileName: string;
    fileSize?: number;
    id: string;
    instanceId: string;
    mimeType?: string;
    sha256?: string;
    uploaderName?: string;
    uploaderUserId?: string;
  }

  export interface Result {
    employeeConfirmed?: boolean;
    finalScore?: number;
    grade?: string;
    id?: number;
    instanceId?: number;
    periodKey?: string;
    publicStatus?: number;
    publicTime?: DateTimeValue;
    supervisorUserId?: number;
    supervisorUserName?: string;
    userId?: number;
    userName?: string;
  }

  export interface Instance {
    employment?: EmploymentSnapshot;
    creatorUserId?: number;
    creatorUserName?: string;
    managerUserId?: number;
    endDate?: string;
    allowedActions?: AllowedAction[];
    visibilityReason?: string;
    draft?: ScoreDraft;
    batchId?: number;
    currentTaskId?: string;
    currentTaskAssigneeUserId?: number;
    currentTaskAssigneeUserName?: string;
    currentTaskKey?: string;
    currentTaskName?: string;
    /** 当前节点为上级评分时，正在等待第几级上级。 */
    currentManagerLevel?: number;
    deptId?: number;
    deptName?: string;
    finalScore?: number;
    finishTime?: DateTimeValue;
    grade?: string;
    id?: number;
    indicators?: InstanceIndicator[];
    managerScoreEnabled?: boolean;
    managerUserIds?: number[];
    managerUserNames?: string[];
    periodKey?: string;
    processDefinitionKey?: string;
    processInstanceId?: string;
    publicTime?: DateTimeValue;
    result?: Result;
    /** 本次考核实际采用的比重，上级比重与 managerUserIds 一一对应。 */
    scoreWeights?: ScoreWeights;
    scores?: Score[];
    status?: number;
    superiorSupervisorUserId?: number;
    superiorSupervisorUserName?: string;
    supervisorUserId?: number;
    supervisorUserName?: string;
    templateId?: number;
    templateName?: string;
    userId?: number;
    userName?: string;
  }

  export type InstancePageParams = PageParam & {
    batchId?: number;
    creatorUserId?: number;
    deptId?: number;
    onlyPending?: boolean;
    periodKey?: string;
    scope?: Scope;
    status?: number;
    supervisorUserId?: number;
    userId?: number;
    userName?: string;
  };

  export interface InstanceRemindReq {
    instanceIds: number[];
    revisions?: Record<number, string>;
  }

  export interface TaskReq {
    instanceId: number;
    reason?: string;
    taskId: string;
  }

  export interface IndicatorActionCompleteReq {
    instanceIndicatorId: number;
  }

  export interface TaskTransferReq {
    assigneeUserId: number;
    instanceId: number;
    reason: string;
    taskId: string;
  }

  export interface TaskReturnNode {
    name: string;
    taskDefinitionKey: string;
  }

  export interface TaskReturnReq {
    instanceId: number;
    reason: string;
    targetTaskDefinitionKey: string;
    taskId?: string;
  }

  export interface ScoreItemReq {
    comment?: string;
    instanceIndicatorId: number;
    score: number;
  }

  export interface ScoreSubmitReq {
    instanceId: number;
    items: ScoreItemReq[];
    reason?: string;
    taskId: string;
  }

  export interface HrReviewReq {
    approved?: boolean;
    instanceId: number;
    reason?: string;
    taskId: string;
  }

  export type HrReviewPendingPageParams = PageParam;

  export interface HrReviewPendingItem {
    batchId?: number;
    batchName?: string;
    finalScore?: number;
    instanceId?: number;
    periodKey?: string;
    supervisorUserId?: number;
    supervisorUserName?: string;
    taskAssigneeUserId?: number;
    taskAssigneeUserName?: string;
    taskId?: string;
    templateName?: string;
    userId?: number;
    userName?: string;
  }

  export interface HrReviewBatchReq {
    instanceIds: number[];
  }

  export type ResultPageParams = PageParam & {
    batchId?: number;
    creatorUserId?: number;
    grade?: string;
    periodKey?: string;
    publicStatus?: number;
    scope?: Scope;
    userId?: number;
    userName?: string;
  };

  export interface GradeAdjustReq {
    grade: string;
    reason: string;
    resultId: number;
  }

  export interface ResultPublishReq {
    resultId: number;
  }

  export interface ResultBatchPublishReq {
    resultIds: number[];
  }

  export interface GradeLog {
    createTime?: DateTimeValue;
    id?: number;
    instanceId?: number;
    newGrade?: string;
    oldGrade?: string;
    operatorUserId?: number;
    operatorUserName?: string;
    reason?: string;
    resultId?: number;
    userId?: number;
    userName?: string;
  }

  export type GradeLogPageParams = PageParam & {
    instanceId?: number;
    resultId?: number;
  };

  export interface Review {
    allowedActions?: ('CONFIRM' | 'DELETE' | 'REMIND' | 'SUBMIT')[];
    bossUserId?: number;
    bossUserName?: string;
    createTime?: DateTimeValue;
    generalManagerUserId?: number;
    generalManagerUserName?: string;
    id?: number;
    closedTime?: DateTimeValue;
    employeeConfirmedTime?: DateTimeValue;
    employeeConfirmedUserId?: number;
    employeeConfirmedUserName?: string;
    improvementPlan?: string;
    instanceId?: number;
    missedIndicators?: string;
    reasonAnalysis?: string;
    resultId?: number;
    status?: number;
    submittedTime?: DateTimeValue;
    supervisorSubmittedUserId?: number;
    supervisorSubmittedUserName?: string;
    superiorSupervisorUserId?: number;
    superiorSupervisorUserName?: string;
    supervisorUserId?: number;
    supervisorUserName?: string;
    supportNeeded?: string;
    triggerGrade?: string;
    userId?: number;
    userName?: string;
    workCompletion?: string;
  }

  export type ReviewPageParams = PageParam & {
    creatorUserId?: number;
    periodKey?: string;
    scope?: Scope;
    status?: number;
    userId?: number;
  };

  export interface ReviewSubmitReq {
    improvementPlan: string;
    missedIndicators: string;
    reasonAnalysis: string;
    reviewId: number;
    supportNeeded: string;
    workCompletion: string;
  }

  export interface ReviewConfirmReq {
    reviewId: number;
  }

  export interface ReviewRemindReq {
    reviewId: number;
  }

  export interface Setting {
    bossUserId?: number;
    bossUserName?: string;
    detailUrlPrefix?: string;
    dingtalkTaskReminderEnabled?: boolean;
    dingtalkTodoEnabled?: boolean;
    generalManagerUserId?: number;
    generalManagerUserName?: string;
    hrUserIds?: number[];
    hrUserNames?: Record<number, string>;
  }
}

export function getIndicatorPage(params: JixiaoApi.IndicatorPageParams) {
  return requestClient.get<PageResult<JixiaoApi.Indicator>>(
    '/fdmperformance/indicator/page',
    { params },
  );
}

export function getIndicator(id: number) {
  return requestClient.get<JixiaoApi.Indicator>(
    '/fdmperformance/indicator/get',
    {
      params: { id },
    },
  );
}

export function getEnabledIndicators() {
  return requestClient.get<JixiaoApi.Indicator[]>(
    '/fdmperformance/indicator/simple-list',
  );
}

export function createIndicator(data: JixiaoApi.Indicator) {
  return requestClient.post<number>('/fdmperformance/indicator/create', data);
}

export function updateIndicator(data: JixiaoApi.Indicator) {
  return requestClient.put<boolean>('/fdmperformance/indicator/update', data);
}

export function deleteIndicator(id: number) {
  return requestClient.delete<boolean>(
    `/fdmperformance/indicator/delete?id=${id}`,
  );
}

export function deleteIndicatorList(ids: number[]) {
  return requestClient.delete<boolean>(
    `/fdmperformance/indicator/delete-list?ids=${ids.join(',')}`,
  );
}

export function downloadIndicatorImportTemplate() {
  return requestClient.download('/fdmperformance/indicator/import-template');
}

export function importIndicators(
  file: File,
  dimensionName: string,
  deptId?: number,
) {
  const data: {
    deptId?: number;
    dimensionName: string;
    file: File;
  } = {
    dimensionName,
    file,
  };
  if (deptId !== undefined) {
    data.deptId = deptId;
  }
  return requestClient.upload<JixiaoApi.IndicatorImportResult>(
    '/fdmperformance/indicator/import',
    data,
  );
}

export function getTemplatePage(params: JixiaoApi.TemplatePageParams) {
  return requestClient.get<PageResult<JixiaoApi.Template>>(
    '/fdmperformance/template/page',
    { params },
  );
}

/** null means unrestricted (performance HR). */
export function getTemplateManageableUserIds() {
  return requestClient.get<null | number[]>(
    '/fdmperformance/template/manageable-user-ids',
  );
}

export function getTemplate(id: number) {
  return requestClient.get<JixiaoApi.Template>('/fdmperformance/template/get', {
    params: { id },
  });
}

export function getEnabledTemplates() {
  return requestClient.get<JixiaoApi.Template[]>(
    '/fdmperformance/template/simple-list',
  );
}

export function getTemplateCandidates(keyword = '') {
  return requestClient.get<Array<{ id: number; login: string; name: string }>>(
    '/fdmperformance/template/candidate-options',
    { params: { keyword } },
  );
}

export function getTemplateSelectPage(
  params: JixiaoApi.TemplateSelectPageParams,
) {
  return requestClient.get<PageResult<JixiaoApi.TemplateSelectItem>>(
    '/fdmperformance/template/select-page',
    { params },
  );
}

export function saveTemplate(data: JixiaoApi.Template) {
  return requestClient.post<number>('/fdmperformance/template/save', data);
}

export function deleteTemplate(id: number) {
  return requestClient.delete<boolean>(
    `/fdmperformance/template/delete?id=${id}`,
  );
}

export function enableTemplate(id: number) {
  return requestClient.put<boolean>(`/fdmperformance/template/enable?id=${id}`);
}

export function disableTemplate(id: number) {
  return requestClient.put<boolean>(
    `/fdmperformance/template/disable?id=${id}`,
  );
}

export function validateTemplateProcess(id: number) {
  return requestClient.get<boolean>(
    '/fdmperformance/template/validate-process',
    {
      params: { id },
    },
  );
}

export function getLaunchPreview(templateId: number, periodKey?: string) {
  return requestClient.get<JixiaoApi.LaunchPreview>(
    '/fdmperformance/assessment/launch-preview',
    { params: periodKey ? { templateId, periodKey } : { templateId } },
  );
}

export function launchAssessment(data: JixiaoApi.LaunchReq) {
  return requestClient.post<number>('/fdmperformance/assessment/launch', data);
}

export function batchLaunchAssessments(data: JixiaoApi.LaunchBatchReq) {
  return requestClient.post<number[]>(
    '/fdmperformance/assessment/launch-batch',
    data,
  );
}

export function getBatchPage(params: JixiaoApi.BatchPageParams) {
  return requestClient.get<PageResult<JixiaoApi.Batch>>(
    '/fdmperformance/assessment/batch/page',
    { params },
  );
}

export function getBatch(id: number) {
  return requestClient.get<JixiaoApi.Batch>(
    '/fdmperformance/assessment/batch/get',
    {
      params: { id },
    },
  );
}

export function deleteBatch(id: number) {
  return requestClient.delete<boolean>(
    `/fdmperformance/assessment/batch/delete?id=${id}`,
  );
}

export function getInstancePage(params: JixiaoApi.InstancePageParams) {
  return requestClient.get<PageResult<JixiaoApi.Instance>>(
    '/fdmperformance/assessment/instance/page',
    { params },
  );
}

export function exportInstanceExcel(params: JixiaoApi.InstancePageParams) {
  return requestClient.download(
    '/fdmperformance/assessment/instance/export-excel',
    { params },
  );
}

export function getMyInstancePage(params: JixiaoApi.InstancePageParams) {
  return requestClient.get<PageResult<JixiaoApi.Instance>>(
    '/fdmperformance/assessment/instance/my-page',
    { params },
  );
}

export function deleteInstance(id: number, reason: string) {
  return requestClient.delete<boolean>(
    '/fdmperformance/assessment/instance/delete',
    { params: { id, reason } },
  );
}

export function cancelInstance(data: { instanceId: number; reason: string }) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/instance/cancel',
    data,
  );
}

export function remindInstances(data: JixiaoApi.InstanceRemindReq) {
  return requestClient.post<{
    failedCount: number;
    failures: { instanceId: number; reason: string }[];
    partialCount: number;
    sentCount: number;
    unknownCount: number;
  }>('/fdmperformance/assessment/instance/remind/batch', data);
}

export function getInstance(id: number) {
  return requestClient.get<JixiaoApi.Instance>(
    '/fdmperformance/assessment/instance/get',
    { params: { id } },
  );
}

export function getSelfScoreAttachmentList(instanceId: number | string) {
  return requestClient.get<JixiaoApi.SelfScoreAttachment[]>(
    '/fdmperformance/assessment/self-score-attachment/list',
    { params: { instanceId } },
  );
}

export function uploadSelfScoreAttachment(
  file: File,
  instanceId: number | string,
  taskId: string,
  onUploadProgress?: AxiosProgressEvent,
) {
  return requestClient.upload<JixiaoApi.SelfScoreAttachment>(
    '/fdmperformance/assessment/self-score-attachment/upload',
    { file, instanceId, taskId },
    {
      onUploadProgress,
      timeout: FDM_OBJECT_UPLOAD_TIMEOUT,
    },
  );
}

export function deleteSelfScoreAttachment(
  id: string,
  instanceId: number | string,
  taskId: string,
) {
  return requestClient.delete<boolean>(
    '/fdmperformance/assessment/self-score-attachment/delete',
    { params: { id, instanceId, taskId } },
  );
}

export function getSelfScoreAttachmentDownloadUrl(id: string) {
  return requestClient.get<string>(
    '/fdmperformance/assessment/self-score-attachment/download-url',
    { params: { id } },
  );
}

export function downloadSelfScoreAttachment(id: string) {
  return requestClient.download(
    '/fdmperformance/assessment/self-score-attachment/content',
    { params: { id } },
  );
}

export function confirmIndicatorTask(data: JixiaoApi.TaskReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/indicator-confirm',
    data,
  );
}

export function skipTask(data: JixiaoApi.TaskReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/skip',
    data,
  );
}

export function completeIndicatorAction(
  data: JixiaoApi.IndicatorActionCompleteReq,
) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/indicator-action/complete',
    data,
  );
}

export function submitSelfScore(data: JixiaoApi.ScoreSubmitReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/self-score',
    data,
  );
}

export function submitSupervisorScore(data: JixiaoApi.ScoreSubmitReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/supervisor-score',
    data,
  );
}

export function submitManagerScore(data: JixiaoApi.ScoreSubmitReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/manager-score',
    data,
  );
}

export function submitHrReview(data: JixiaoApi.HrReviewReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/hr-review',
    data,
  );
}

export function getHrReviewPendingPage(
  params: JixiaoApi.HrReviewPendingPageParams,
) {
  return requestClient.get<PageResult<JixiaoApi.HrReviewPendingItem>>(
    '/fdmperformance/assessment/hr-review/pending-page',
    { params },
  );
}

export function batchHrReview(data: JixiaoApi.HrReviewBatchReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/hr-review/batch',
    data,
  );
}

export function confirmEmployeeResult(data: JixiaoApi.TaskReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/employee-confirm',
    data,
  );
}

export function transferTask(data: JixiaoApi.TaskTransferReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/transfer',
    data,
  );
}

export function getReturnableTaskNodes(instanceId: number) {
  return requestClient.get<JixiaoApi.TaskReturnNode[]>(
    '/fdmperformance/assessment/task/returnable-nodes',
    { params: { instanceId } },
  );
}

export function returnTask(data: JixiaoApi.TaskReturnReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/assessment/task/return',
    data,
  );
}

export function getResultPage(params: JixiaoApi.ResultPageParams) {
  return requestClient.get<PageResult<JixiaoApi.Result>>(
    '/fdmperformance/result/page',
    { params },
  );
}

export function getMyResults() {
  return requestClient.get<JixiaoApi.Result[]>(
    '/fdmperformance/result/my-list',
  );
}

export function getMyResultPage(params: JixiaoApi.ResultPageParams) {
  return requestClient.get<PageResult<JixiaoApi.Result>>(
    '/fdmperformance/result/my-page',
    { params },
  );
}

export function adjustGrade(data: JixiaoApi.GradeAdjustReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/result/grade-adjust',
    data,
  );
}

export function publishResult(data: JixiaoApi.ResultPublishReq) {
  return requestClient.post<boolean>('/fdmperformance/result/publish', data);
}

export function batchPublishResults(data: JixiaoApi.ResultBatchPublishReq) {
  return requestClient.post<boolean>(
    '/fdmperformance/result/batch-publish',
    data,
  );
}

export function getGradeLogPage(params: JixiaoApi.GradeLogPageParams) {
  return requestClient.get<PageResult<JixiaoApi.GradeLog>>(
    '/fdmperformance/result/grade-log/page',
    { params },
  );
}

export function getReviewPage(params: JixiaoApi.ReviewPageParams) {
  return requestClient.get<PageResult<JixiaoApi.Review>>(
    '/fdmperformance/review/page',
    { params },
  );
}

export function getReview(id: number | string) {
  return requestClient.get<JixiaoApi.Review>('/fdmperformance/review/get', {
    params: { id },
  });
}

export function getMyPendingReviews() {
  return requestClient.get<JixiaoApi.Review[]>(
    '/fdmperformance/review/my-pending-confirm',
  );
}

export function getMyPendingSupervisorReviews() {
  return requestClient.get<JixiaoApi.Review[]>(
    '/fdmperformance/review/my-pending-supervisor',
  );
}

export function submitReview(data: JixiaoApi.ReviewSubmitReq) {
  return requestClient.post<boolean>('/fdmperformance/review/submit', data);
}

export function confirmReview(data: JixiaoApi.ReviewConfirmReq) {
  return requestClient.post<boolean>('/fdmperformance/review/confirm', data);
}

export function remindReview(data: JixiaoApi.ReviewRemindReq) {
  return requestClient.post<number>('/fdmperformance/review/remind', data);
}

export function deleteReview(id: number) {
  return requestClient.delete<boolean>(
    `/fdmperformance/review/delete?id=${id}`,
  );
}

export function getSetting() {
  return requestClient.get<JixiaoApi.Setting>('/fdmperformance/setting/get');
}

export function saveSetting(data: JixiaoApi.Setting) {
  return requestClient.post<boolean>('/fdmperformance/setting/save', data);
}
