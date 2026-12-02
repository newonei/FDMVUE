import type { GradeAction, GradeStatus } from '#/api/fdmhrm/career-grade';
export const gradeStates: Record<GradeStatus, string> = {
  PENDING: '待复核',
  APPROVED: '已核准',
  RETURNED: '已退回',
  WITHDRAWN: '已撤回',
  CANCELLED: '已撤销',
};
export const gradeVerbs: Record<'CANCEL' | GradeAction, string> = {
  INITIAL: '首次定级',
  PROMOTE: '晋级',
  DEMOTE: '降级',
  CANCEL: '撤销未来生效定级',
};
export function gradeKey() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `grade-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}
