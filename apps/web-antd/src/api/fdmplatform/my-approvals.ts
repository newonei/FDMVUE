import type {
  ApprovalDocType,
  DocumentApprovalTarget,
} from './document-approval';

import type { FdmAiCheckApi } from '#/api/fdmaicheck';

import { requestClient } from '#/api/request';

export type MyApprovalScope = 'COPIED' | 'DONE' | 'INITIATED' | 'TODO';

export interface MyApprovalRow extends DocumentApprovalTarget {
  aiReview?: null | {
    counts: Partial<Record<'FAIL' | 'PASS' | 'UNKNOWN' | 'WARN', number>>;
    state: FdmAiCheckApi.ReviewStatus['state'];
  };
  approvalId: string;
  canAction: boolean;
  createTime: number;
  currentApproverNames: string[];
  detailPath: string;
  docNo?: string;
  finishTime?: number;
  handledAt?: number;
  originatorName: string;
  ruleName?: string;
  status: string;
  title: string;
}

export interface MyApprovalPage {
  list: MyApprovalRow[];
  partial: boolean;
  total: number;
}

export function getMyApprovals(params: {
  docType?: ApprovalDocType;
  keyword?: string;
  pageNo: number;
  pageSize: number;
  scope: MyApprovalScope;
  status?: string;
}) {
  return requestClient.get<MyApprovalPage>(
    '/fdmplatform/v1/my-approvals/page',
    {
      params,
    },
  );
}
