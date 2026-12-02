import type { WageTaxMode } from '#/api/fdmhrm/wage-tax';
export const modes: Record<WageTaxMode, string> = {
  RESIDENT_CUMULATIVE: '居民一般工资薪金 · 累计预扣',
  NONRESIDENT_MONTHLY: '非居民一般工资薪金 · 月度扣缴',
};
export const taxStates: Record<string, string> = {
  APPROVED: '已核准',
  PENDING: '待独立复核',
  REJECTED: '已退回',
  VERIFIED: '已按核准申报复算',
  SOURCE_CHANGED: '工资或缴费等来源已更新，请按新试算重新登记',
  RULE_CHANGED: '适用规则已换版，请按新规则重新登记',
  PLAN_CONFLICT: '个人定薪与核验税额有差异，请登记核准处理依据',
};
export function taxCents(raw: string, label: string) {
  const value = raw.trim();
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value))
    throw new Error(`请明确填写${label}（元，最多两位小数，无金额请填 0）`);
  const [yuan, decimal = ''] = value.split('.');
  return Number(yuan) * 100 + Number(decimal.padEnd(2, '0'));
}
export function taxRequestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}
export function monthBefore(paidOn: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return '';
  const [year, month] = paidOn.split('-').map(Number);
  return month && month > 1
    ? `${String(year)}-${String(month - 1).padStart(2, '0')}`
    : '';
}
