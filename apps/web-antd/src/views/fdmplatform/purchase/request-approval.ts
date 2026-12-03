import type { BusinessRecord } from '#/api/fdmplatform';

export function requestInApproval(record: BusinessRecord) {
  return record.status === 'SUBMITTED' || record.approvalStage === 'DINGTALK';
}

export function isHistoricalRequest(record: BusinessRecord) {
  return !!record.historicalApproval;
}

const historicalStates: Record<string, string> = {
  AGREED: '已通过',
  APPROVED: '已通过',
  ARCHIVED: '已归档',
  CANCEL_REQUESTED: '正在撤回',
  CANCELLED: '已撤回',
  FAILED: '发起失败',
  PENDING: '审批中',
  REFUSED: '已拒绝',
  REJECTED: '已拒绝',
  RUNNING: '审批中',
  STALE: '已失效',
  STARTING: '正在发起',
  SUBMITTED: '审批中',
  TERMINATED: '已撤销',
  WITHDRAWN: '已撤回',
};

export function historicalApprovalLabel(status: unknown) {
  return typeof status === 'string'
    ? (historicalStates[status] ?? status)
    : undefined;
}

export function requestHistoricalLabel(historical: unknown) {
  if (!historical) return undefined;
  const outcome =
    typeof historical === 'object' && 'outcome' in historical
      ? historical.outcome
      : undefined;
  const label = historicalApprovalLabel(outcome);
  return label ? `历史补审 · ${label}` : '历史补审';
}

export function requestCanExecute(record: BusinessRecord) {
  return (
    !isHistoricalRequest(record) &&
    (record.status === undefined || record.status === 'ACTIVE') &&
    !requestInApproval(record)
  );
}

export function requestApprovalLabel(status: unknown, stage?: unknown) {
  if (stage === 'DINGTALK') return '审批中';
  if (status === 'SUBMITTED') return '待审核';
  if (status === 'DRAFT') return '草稿';
  return undefined;
}
