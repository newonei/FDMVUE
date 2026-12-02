import type { CaseStatus, CaseType } from '#/api/fdmhrm/lifecycle';
export const caseTypes: Record<CaseType, string> = {
  ONBOARDING: '入职办理',
  PROBATION: '试用转正',
  TRANSFER: '调岗交接',
  EXIT: '离职交接',
};
export const caseStatuses: Record<CaseStatus, string> = {
  OPEN: '办理中',
  COMPLETED: '已办结',
  CANCELLED: '已取消',
};
