import type { EmployeeIncomeGroupKey } from './model';

import type {
  PayrollDepartmentMonth,
  PayrollIncome,
  PayrollMonthlyAnalytics,
  PayrollOrganization,
} from '#/api/fdmplatform/payroll';

import {
  employeeGrossPay,
  employeeIncomeGroups,
  incomeGroups,
  monthOffset,
} from './model';

export type DashboardGrain = 'month' | 'quarter' | 'year';
export type DashboardTrendMetric =
  | 'amount'
  | 'averageNet'
  | 'composition'
  | 'employer'
  | 'people';
export type OrganizationDimension = 'company' | 'department' | 'region';

export interface DashboardRange {
  endMonth: string;
  startMonth: string;
}

export interface EmployeeIncomeComposition {
  amounts: Record<EmployeeIncomeGroupKey, null | number>;
  /** Employee gross pay less the sum of recorded income components, in cents. */
  difference: null | number;
  total: null | number;
}

const periodMonths = { month: 1, quarter: 3, year: 12 };

export function payrollQueryWindows(range: DashboardRange): DashboardRange[] {
  const windows: DashboardRange[] = [];
  for (
    let startMonth = range.startMonth;
    startMonth <= range.endMonth;
    startMonth = monthOffset(startMonth, 120)
  ) {
    const limit = monthOffset(startMonth, 119);
    windows.push({
      endMonth: limit < range.endMonth ? limit : range.endMonth,
      startMonth,
    });
  }
  return windows;
}

const earlier = (first: string, second: string) =>
  first < second ? first : second;
const later = (first: string, second: string) =>
  first > second ? first : second;

function calendarPeriod(month: string, grain: DashboardGrain) {
  const span = periodMonths[grain];
  return monthOffset(month, -((Number(month.slice(5)) - 1) % span));
}

function periodLabel(month: string, grain: DashboardGrain) {
  const year = month.slice(0, 4);
  if (grain === 'month') return month;
  if (grain === 'year') return `${year}年`;
  return `${year} Q${Math.ceil(Number(month.slice(5)) / 3)}`;
}

export function payrollChange(value: null | number, prior?: null | number) {
  if (value === null || prior === null || prior === undefined || prior === 0)
    return null;
  return (value - prior) / Math.abs(prior);
}

function employeeIncomeComposition(
  income: PayrollIncome,
  cashGross: null | number,
): EmployeeIncomeComposition {
  const entries = employeeIncomeGroups.map(
    ({ key, keys }) =>
      [
        key,
        cashGross === null
          ? null
          : keys.reduce((sum, field) => sum + (income[field] ?? 0), 0),
      ] as const,
  );
  const amounts = Object.fromEntries(
    entries,
  ) as EmployeeIncomeComposition['amounts'];
  const total = entries.reduce((sum, [, amount]) => sum + (amount ?? 0), 0);
  return {
    amounts,
    difference: cashGross === null ? null : cashGross - total,
    total: cashGross === null ? null : total,
  };
}

export function dashboardTotals(rows: readonly PayrollMonthlyAnalytics[]) {
  let gross = 0;
  let net = 0;
  let people = 0;
  const income: PayrollIncome = {};
  for (const row of rows) {
    gross += row.gross;
    net += row.net;
    people += row.people;
    for (const { keys } of incomeGroups) {
      for (const key of keys) {
        income[key] = (income[key] ?? 0) + (row.income[key] ?? 0);
      }
    }
  }
  const recordedMonths = rows.length;
  const employerSocial = income.employerSocial ?? 0;
  const employerFund = income.employerFund ?? 0;
  const cashGross = recordedMonths ? employeeGrossPay(gross, income) : null;
  return {
    averageNet: people ? Math.round(net / people) : null,
    cashGross,
    composition: employeeIncomeComposition(income, cashGross),
    employerFund: recordedMonths ? employerFund : null,
    employerSocial: recordedMonths ? employerSocial : null,
    gross: recordedMonths ? gross : null,
    income,
    net: recordedMonths ? net : null,
    people: recordedMonths ? people : null,
    recordedMonths,
  };
}

export function dashboardPeriods(
  range: DashboardRange,
  grain: DashboardGrain,
  source: PayrollMonthlyAnalytics[],
) {
  const byMonth = new Map(source.map((row) => [row.month, row]));
  const span = periodMonths[grain];

  function rowsAt(months: string[]) {
    return months.flatMap((month) => {
      const row = byMonth.get(month);
      return row ? [row] : [];
    });
  }

  const keys: string[] = [];
  for (
    let key = calendarPeriod(range.startMonth, grain);
    key <= range.endMonth;
    key = monthOffset(key, span)
  ) {
    keys.push(key);
  }
  return keys.map((key) => {
    const calendarEnd = monthOffset(key, span - 1);
    const startMonth = later(key, range.startMonth);
    const endMonth = earlier(calendarEnd, range.endMonth);
    const months = Array.from({ length: span }, (_, index) =>
      monthOffset(key, index),
    ).filter((month) => month >= startMonth && month <= endMonth);
    const totals = dashboardTotals(rowsAt(months));

    // Tie comparisons to the same month offsets, including missing records.
    function comparison(offset: number) {
      const shifted = months.map((month) => monthOffset(month, offset));
      if (
        !totals.recordedMonths ||
        months.some(
          (month, i) => byMonth.has(month) !== byMonth.has(shifted[i]!),
        )
      )
        return undefined;
      return {
        ...dashboardTotals(rowsAt(shifted)),
        endMonth: monthOffset(endMonth, offset),
        label: periodLabel(monthOffset(key, offset), grain),
        startMonth: monthOffset(startMonth, offset),
      };
    }

    return {
      ...totals,
      endMonth,
      expectedMonths: months.length,
      key,
      label: periodLabel(key, grain),
      previous: comparison(-12),
      priorPeriod: comparison(-span),
      startMonth,
    };
  });
}

export function dashboardLatestMonth(
  range: DashboardRange | undefined,
  rows: PayrollMonthlyAnalytics[],
) {
  let latest: PayrollMonthlyAnalytics | undefined;
  for (const row of rows) {
    if (
      range &&
      row.month >= range.startMonth &&
      row.month <= range.endMonth &&
      (!latest || row.month > latest.month)
    ) {
      latest = row;
    }
  }
  const previousMonth = latest ? monthOffset(latest.month, -1) : undefined;
  const previous =
    previousMonth && rows.find((row) => row.month === previousMonth);
  return {
    current: dashboardTotals(latest ? [latest] : []),
    month: latest?.month,
    previous: dashboardTotals(previous ? [previous] : []),
  };
}

export function dashboardOrganizations(
  rows: PayrollDepartmentMonth[],
  dimension: OrganizationDimension,
) {
  const results = new Map<
    string,
    {
      cashGross: number;
      detail: string;
      gross: number;
      key: string;
      label: string;
      net: number;
      organization: Partial<PayrollOrganization>;
      people: number;
    }
  >();
  for (const row of rows) {
    const { company, department, gross, net, people } = row;
    const region = row.region ?? '';
    const regionLabel = region || '区域未填写';
    const dimensions = {
      company: { label: company, organization: { company } },
      department: {
        label: department,
        organization: { company, department, region },
      },
      region: { label: regionLabel, organization: { region } },
    };
    const { label, organization } = dimensions[dimension];
    const detail =
      dimension === 'department' ? `${regionLabel} / ${company}` : '';
    const key = JSON.stringify(organization);
    const item = results.get(key) ?? {
      cashGross: 0,
      detail,
      gross: 0,
      key,
      label,
      net: 0,
      organization,
      people: 0,
    };
    item.gross += gross;
    item.cashGross += employeeGrossPay(gross, row);
    item.net += net;
    item.people += people;
    results.set(key, item);
  }
  return [...results.values()].toSorted(
    (a, b) =>
      b.cashGross - a.cashGross || a.label.localeCompare(b.label, 'zh-CN'),
  );
}
