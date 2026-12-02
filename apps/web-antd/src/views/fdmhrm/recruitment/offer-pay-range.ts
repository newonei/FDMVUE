import type { RecruitingRow } from '#/api/fdmhrm/recruitment';

export const offerPayPeriods = {
  MONTH: '月',
  YEAR: '年',
  DAY: '日',
  HOUR: '小时',
} as const;
type PayPeriod = keyof typeof offerPayPeriods;

export function offerPayText(row: RecruitingRow): string {
  const fields = [
    row.pay_currency,
    row.pay_period,
    row.pay_minimum,
    row.pay_maximum,
  ];
  if (fields.every((v) => v === null || v === undefined || v === '')) {
    if (row.pay_range_status === 'UNSPECIFIED') return '本版明确未约定定薪区间';
    if (row.pay_range_status === null || row.pay_range_status === undefined)
      return '历史版本未登记定薪区间';
  }
  const period = offerPayPeriods[row.pay_period as PayPeriod];
  if (
    (row.pay_range_status !== null &&
      row.pay_range_status !== undefined &&
      row.pay_range_status !== 'AGREED') ||
    !period ||
    fields.some((v) => v === null || v === undefined || v === '')
  )
    return '本版定薪资料不完整，请核对录用依据';
  return `${row.pay_currency} ${row.pay_minimum} 至 ${row.pay_maximum} / ${period}`;
}

export interface PayRangeForm {
  choice: '' | 'AGREED' | 'UNSPECIFIED';
  currency: string;
  period: '' | PayPeriod;
  minimum: string;
  maximum: string;
}

export function newPayRangeForm(): PayRangeForm {
  return { choice: '', currency: '', period: '', minimum: '', maximum: '' };
}

export function offerPayRange(form: PayRangeForm) {
  if (!form.choice) throw new Error('请选择登记定薪区间，或确认本版没有约定。');
  if (form.choice === 'UNSPECIFIED') return undefined;
  const currency = form.currency.trim().toUpperCase();
  if (
    !/^[A-Z]{3}$/.test(currency) ||
    !form.period ||
    !Object.hasOwn(offerPayPeriods, form.period)
  )
    throw new Error('请填写三位币种代码并选择计薪周期。');
  const minimum = form.minimum.trim();
  const maximum = form.maximum.trim();
  const amount = /^\d{1,14}(?:\.\d{1,4})?$/;
  if (!amount.test(minimum) || !amount.test(maximum))
    throw new Error(
      '请填写非负金额上下限，最多14位整数和4位小数，不含千分号。',
    );
  // Both amounts have at most four decimal places. Compare without a floating-point conversion.
  function units(value: string) {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(4, '0'));
  }
  if (units(minimum) > units(maximum))
    throw new Error('定薪下限不能超过上限。');
  return { currency, period: form.period, minimum, maximum };
}
