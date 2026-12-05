import { requestClient } from '#/api/request';

export type ApprovalReminderSource =
  | 'BPM'
  | 'DINGTALK'
  | 'DOCUMENT'
  | 'FACTORY_REPORT_CORRECTION'
  | 'HR_ASSESSMENT'
  | 'HR_STAFF_REQUEST'
  | 'LEGACY_REIMBURSEMENT'
  | 'PERFORMANCE_ASSESSMENT'
  | 'PERFORMANCE_REVIEW'
  | 'REQUIREMENT';

export interface ApprovalReminderTarget {
  id: string;
  source: ApprovalReminderSource;
}

export interface ApprovalReminderPreview {
  canSend: boolean;
  nextAllowedAt?: number;
  reason?: string;
  recipients: { available: boolean; name: string; reason?: string }[];
  revision: string;
}

export interface ApprovalReminderResult {
  failed: { name: string; reason: string }[];
  nextAllowedAt?: number;
  sentCount: number;
  status: 'FAILED' | 'PARTIAL' | 'SENT' | 'UNKNOWN';
}

const base = '/fdmdingtalk/approval-reminders';

export function previewApprovalReminder(params: ApprovalReminderTarget) {
  return requestClient.get<ApprovalReminderPreview>(`${base}/preview`, {
    params,
    silent: true,
  });
}

export function sendApprovalReminder(
  data: ApprovalReminderTarget & { requestId: string; revision: string },
) {
  return requestClient.post<ApprovalReminderResult>(`${base}/send`, data, {
    silent: true,
  });
}
