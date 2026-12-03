import { requestClient } from '#/api/request';

type Decimal = null | number | string;

export interface JinzhiContinuationItem {
  contractItemId: string;
  productName: string;
  unit?: string;
  contractQuantity: Decimal;
  orderedQuantity: Decimal;
  arrivedQuantity: Decimal;
  shippedQuantity: Decimal;
  remainingToPurchase: Decimal;
  remainingToReceive: Decimal;
  remainingToShip: Decimal;
  issues: string[];
}

export interface JinzhiHistoricalRequest {
  sourceRecordId: string;
  sourceNumber?: string;
  sourceStatus?: string;
  sourceSha256: string;
  requestId?: null | string;
  approvalInstanceKey?: null | string;
  approvalStatus?: null | string;
  canSubmit: boolean;
  blockingReason?: null | string;
}

export interface JinzhiPurchaseCoverage {
  canConfirm: boolean;
  blockingReason?: null | string;
  confirmed: boolean;
  lines: {
    contractItemId: string;
    purchaseOrderCode?: string;
    purchaseOrderId: string;
    purchaseOrderLineId: string;
    quantity: Decimal;
    requestCode?: string;
    requestId: string;
    requestItemId: string;
  }[];
}

export interface JinzhiContinuation {
  contractVersion: number;
  sourceContract: null | {
    documentNo?: string;
    recordId: string;
    sourceStatus?: string;
  };
  items: JinzhiContinuationItem[];
  finance: null | {
    confirmedReceipts: Decimal;
    currency?: string;
    effectiveInvoices: Decimal;
    pendingReceipts: Decimal;
    unpaidAmount: Decimal;
  };
  historicalRequests: JinzhiHistoricalRequest[];
  purchaseCoverage?: JinzhiPurchaseCoverage | null;
  issues: string[];
}

interface ConfirmJinzhiHandoff {
  expectedContractVersion: number;
  idempotencyKey: string;
  sourceHandoffConfirmed: true;
}

export interface SubmitJinzhiHistoricalApproval extends ConfirmJinzhiHandoff {
  sourceRecordId: string;
  sourceSha256: string;
}

function continuationPath(contractId: string) {
  return `/fdmplatform/v1/contracts/${encodeURIComponent(contractId)}/jinzhi-continuation`;
}

export function getJinzhiContinuation(contractId: string) {
  return requestClient.get<JinzhiContinuation>(continuationPath(contractId), {
    silent: true,
  });
}

export function submitJinzhiHistoricalApproval(
  contractId: string,
  submission: SubmitJinzhiHistoricalApproval,
) {
  return requestClient.post(
    `${continuationPath(contractId)}/historical-request-approvals`,
    submission,
    { silent: true },
  );
}

export function confirmJinzhiPurchaseCoverage(
  contractId: string,
  submission: ConfirmJinzhiHandoff,
) {
  return requestClient.post(
    `${continuationPath(contractId)}/purchase-coverage`,
    submission,
    { silent: true },
  );
}
