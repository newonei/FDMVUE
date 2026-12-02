import type { AttendanceDay, AttendanceRow } from '#/api/fdmhrm/attendance';
export function clockText(value: AttendanceRow[string], dateOnly = false) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    const result = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(dateOnly
        ? {}
        : { hour: '2-digit', minute: '2-digit', hour12: false }),
      timeZone: 'Asia/Shanghai',
    }).format(value);
    return result.replace(' ', 'T');
  }
  return value.replace(' ', 'T').slice(0, dateOnly ? 10 : 16);
}
export const dayFields = [
  'id',
  'revision',
  'scheduledStart',
  'scheduledEnd',
  'breakStart',
  'breakEnd',
  'clockIn',
  'clockOut',
  'leaveMinutes',
  'unpaidMinutes',
  'overtimeMinutes',
  'disposition',
  'evidence',
  'reviewNote',
] as const;
export function editableDay(row: AttendanceRow): AttendanceDay {
  const t = (key: string) => clockText(row[key]) || null;
  return {
    id: row.id,
    revision: Number(row.revision),
    scheduledStart: t('scheduled_start'),
    scheduledEnd: t('scheduled_end'),
    breakStart: t('break_start'),
    breakEnd: t('break_end'),
    clockIn: t('clock_in'),
    clockOut: t('clock_out'),
    leaveMinutes: Number(row.leave_minutes),
    unpaidMinutes: Number(row.unpaid_leave_minutes),
    overtimeMinutes: Number(row.overtime_minutes),
    disposition: String(row.disposition),
    evidence: String(row.evidence ?? ''),
    reviewNote: String(row.review_note ?? ''),
  };
}
export const statusNames: Record<string, string> = {
  OPEN: '可维护',
  LOCKED: '已锁月',
  READY: '已核对',
  EXCEPTION: '待核对',
  DRAFT: '待复核',
  SUPERSEDED: '已替代',
  CONFIRMED: '已复核',
  BASE: '原工资期试算',
  ADJUSTMENT: '后期追补',
};
export const payItems: Record<string, string> = {
  base: '基础工资',
  grade: '职级工资',
  tenurePay: '工龄奖',
  performance: '绩效工资',
  shiftAllowance: '岗位工时补贴',
  otherAllowance: '其他补贴',
  attendanceDeduction: '考勤扣款',
  adjustment: '异动差额',
  beeAward: '蜜蜂奖',
  otherAddition: '其他应加',
  bonus: '奖金',
  commission: '提成',
  priorBonus: '前期奖金',
  employerSocial: '单位社保',
  employerFund: '单位公积金',
  priorPaid: '前期已发',
  personalSocial: '个人社保',
  personalFund: '个人公积金',
  tax: '个税',
  otherDeduction: '其他应扣',
};
export const money = (cents: null | number | string | undefined) =>
  cents === null || cents === undefined
    ? '—'
    : (Number(cents) / 100).toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
