import { requestClient } from '#/api/request';

const base = '/fdmplatform/v1/document-approvals';

export type ApprovalDocType =
  | 'CUSTOMER_RECEIPT'
  | 'PAYMENT'
  | 'PURCHASE_ORDER'
  | 'PURCHASE_REQUEST'
  | 'REIMBURSEMENT'
  | 'SALES_CONTRACT';

/** WAITING 未轮到；RUNNING 审批中；AGREE / REFUSE 已办；CANCELED 流程结束没轮到；REDIRECTED 已转交；DONE 已结束。 */
export type ApprovalUserState =
  | 'AGREE'
  | 'CANCELED'
  | 'DONE'
  | 'REDIRECTED'
  | 'REFUSE'
  | 'RUNNING'
  | 'WAITING';

export interface ApprovalNodeUser {
  createTime?: number;
  finishTime?: number;
  name: string;
  remark?: null | string;
  state: ApprovalUserState;
  userId: number;
}

export interface ApprovalProgressNode {
  /** AND 会签，OR 或签，NONE 单人。 */
  actionType: 'AND' | 'NONE' | 'OR';
  additional?: boolean;
  index: number;
  name?: string;
  state: 'AGREE' | 'CANCELED' | 'REFUSE' | 'RUNNING' | 'WAITING';
  users: ApprovalNodeUser[];
}

export interface AdditionalApprovalNode {
  actionType: 'AND' | 'OR';
  /** 在第几个固定审批节点之后插入，同位置按数组顺序执行。 */
  afterIndex: number;
  name: string;
  userIds: number[];
}

export interface ApprovalCustomization {
  additionalNodes: AdditionalApprovalNode[];
  baselineToken: string;
}

export interface DocumentApprovalPreview {
  baselineToken: string;
  maxAdditionalNodes: number;
  nodes: {
    actionType: ApprovalProgressNode['actionType'];
    name: string;
    users: { name: string; userId: number }[];
  }[];
}

export function previewContractDocumentApproval(
  contractId: string,
  data: {
    action: string;
    expectedVersion: number;
    payload: Record<string, unknown>;
  },
) {
  return requestClient.post<DocumentApprovalPreview | null>(
    `/fdmplatform/v1/contracts/${encodeURIComponent(contractId)}/approval-preview`,
    data,
    { silent: true },
  );
}

export interface ApprovalRecord {
  date?: number;
  name?: null | string;
  remark?: null | string;
  result?: null | string;
  type?: null | string;
  userId?: number;
}

export interface DocumentApprovalView {
  canAction: boolean;
  createTime?: number;
  finishTime?: number;
  formFields?: { name: string; value: string }[];
  lastError?: null | string;
  nodes: ApprovalProgressNode[];
  originator: { name: string; userId: number };
  processInstanceId?: null | string;
  progressError?: string;
  records: ApprovalRecord[];
  ruleId?: string;
  ruleName?: string;
  /** 钉钉实例状态：RUNNING、AGREED、REFUSED、TERMINATED；读不到时没有。 */
  state?: 'AGREED' | 'REFUSED' | 'RUNNING' | 'TERMINATED';
  /** FDM 发起记录状态。 */
  status: string;
}

export interface DocumentApprovalTarget {
  approvalId?: string;
  contractId?: string;
  docType: ApprovalDocType;
  id: string;
}

export interface ReceiptApprovalDocument {
  accountRef?: string;
  actualAccountName?: string;
  amount: number | string;
  contractCode?: string;
  contractName?: string;
  currency: string;
  customerName?: string;
  docNo?: string;
  id: string;
  paymentMethod?: string;
  receivedAt?: number | string;
  rmbAmount?: number | string;
  status: string;
}

export interface PurchaseRequestApprovalDocument {
  amount?: number | string;
  contractCode?: string;
  contractId: string;
  contractName?: string;
  currency?: string;
  customerName?: string;
  docNo?: string;
  historicalApproval?: { outcome: string };
  id: string;
  items: {
    id: string;
    model?: string;
    quantity?: number | string;
    remark?: string;
    requiredDate?: number | string;
    skuCode?: string;
    skuName?: string;
    specification?: string;
    unit?: string;
    unitPrice?: number | string;
  }[];
  name?: string;
  remark?: string;
  status: string;
}

function instancePath(approvalId: string) {
  return `${base}/instances/${encodeURIComponent(approvalId)}`;
}

export function getReceiptApprovalDocument(approvalId: string) {
  return requestClient.get<ReceiptApprovalDocument>(
    `${instancePath(approvalId)}/receipt`,
  );
}

export function getReceiptApprovalFiles(approvalId: string) {
  return requestClient.get<{ items: { id: string; name: string }[] }>(
    `${instancePath(approvalId)}/receipt/files`,
  );
}

export function downloadReceiptApprovalFile(approvalId: string, id: string) {
  return requestClient.download<Blob>(
    `${instancePath(approvalId)}/receipt/files/${encodeURIComponent(id)}/download`,
  );
}

export function getPurchaseRequestApprovalDocument(approvalId: string) {
  return requestClient.get<PurchaseRequestApprovalDocument>(
    `${instancePath(approvalId)}/purchase-request`,
  );
}

export function getPurchaseRequestApprovalFiles(approvalId: string) {
  return requestClient.get<{ items: { id: string; name: string }[] }>(
    `${instancePath(approvalId)}/purchase-request/files`,
  );
}

export function downloadPurchaseRequestApprovalFile(
  approvalId: string,
  id: string,
) {
  return requestClient.download<Blob>(
    `${instancePath(approvalId)}/purchase-request/files/${encodeURIComponent(id)}/download`,
  );
}

/** 指定审批轮次时查该实例，否则查询单据最近一次审批。 */
export function getDocumentApproval(target: DocumentApprovalTarget) {
  if (target.approvalId)
    return requestClient.get<DocumentApprovalView>(
      instancePath(target.approvalId),
    );
  return requestClient.get<DocumentApprovalView | null>(base, {
    params: target,
  });
}

export function approveDocument(
  target: DocumentApprovalTarget & { remark?: string },
) {
  if (target.approvalId)
    return requestClient.post<DocumentApprovalView>(
      `${instancePath(target.approvalId)}/approve`,
      { remark: target.remark },
    );
  return requestClient.post<DocumentApprovalView>(`${base}/approve`, target);
}

export function rejectDocument(
  target: DocumentApprovalTarget & { remark: string },
) {
  if (target.approvalId)
    return requestClient.post<DocumentApprovalView>(
      `${instancePath(target.approvalId)}/reject`,
      { remark: target.remark },
    );
  return requestClient.post<DocumentApprovalView>(`${base}/reject`, target);
}
