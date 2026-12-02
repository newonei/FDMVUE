import type { ReimbursementGroup } from '#/api/fdmplatform/expense';

export const reimbursementGroupLabels: Record<ReimbursementGroup, string> = {
  CONTRACT: '合同费用报销',
  FINANCE: '财务费用报销',
  HR: '人事费用报销',
  B2C: 'B2C费用报销',
  GENERAL: '通用及历史',
};
