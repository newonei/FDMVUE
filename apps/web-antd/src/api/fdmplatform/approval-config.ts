import { requestClient } from '#/api/request';

const base = '/fdmplatform/v1/approval-configs';

export type ApprovalNodeType = 'DEPT_LEADER' | 'ROLE' | 'USERS';

export interface ApprovalNode {
  actionType: 'AND' | 'OR';
  kind?: 'CC' | 'REVIEW';
  /** 人民币低于此金额跳过这个节点，留空总是经过。 */
  minAmount?: null | number | string;
  name: string;
  roleId?: null | number;
  type: ApprovalNodeType;
  userIds: number[];
}

export interface ApprovalCondition {
  field: string;
  operator: string;
  values: string[];
}

export interface ApprovalRule {
  allowChange?: boolean;
  allowCrossGroupParticipants?: boolean;
  conditions: ApprovalCondition[];
  dedupMode?: string;
  departmentIds: number[];
  enabled: boolean;
  id: string;
  importIssues?: string[];
  initiatorIds: number[];
  name: string;
  nodes: ApprovalNode[];
  priority: number;
  priorityReviewRequired?: boolean;
  removeCreator?: boolean;
  sourceEnabled?: boolean;
  sourceId?: string;
  sourceSettings?: unknown;
}

export interface ApprovalConfig {
  docType: string;
  enabled: boolean;
  minAmount?: null | number | string;
  name: string;
  nodes: ApprovalNode[];
  /** 钉钉模板编码，保存启用时由系统创建。 */
  processCode?: null | string;
  rules?: ApprovalRule[];
  supportsRuntime?: boolean;
}

export interface ApprovalImportRequest {
  departmentMappings?: Record<string, number>;
  source: Record<string, unknown>;
  userMappings?: Record<string, number>;
}

export interface ApprovalImportIssue {
  blocking?: boolean;
  code: string;
  docType: string;
  label?: string;
  message: string;
  sourceId: string;
  sourceKey?: string;
}

export interface ApprovalImportResult {
  configs: ApprovalConfig[];
  issues: ApprovalImportIssue[];
  readyCount: number;
  workflowCount: number;
}

export function getApprovalConfigs() {
  return requestClient.get<ApprovalConfig[]>(base);
}

export function saveApprovalConfigs(data: ApprovalConfig[]) {
  return requestClient.put<ApprovalConfig[]>(base, data);
}

export function preparePurchaseRequestTemplate() {
  return requestClient.post<ApprovalConfig[]>(
    `${base}/purchase-request-template`,
    undefined,
    { silent: true },
  );
}

export function previewApprovalImport(data: ApprovalImportRequest) {
  return requestClient.post<ApprovalImportResult>(
    `${base}/import/preview`,
    data,
  );
}

export function importApprovalConfigs(data: ApprovalImportRequest) {
  return requestClient.post<ApprovalImportResult>(`${base}/import`, data);
}
