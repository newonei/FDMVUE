import type {
  PayrollDepartmentMonth,
  PayrollIncome,
  PayrollMonthlyAnalytics,
  PayrollOrganization,
} from '#/api/fdmplatform/payroll';

import { incomeGroups, monthOffset } from './model';

export type DashboardGrain = 'month' | 'quarter' | 'year';
export type OrganizationDimension = 'company' | 'department' | 'region';

export interface DashboardRange {
  endMonth: string;
  startMonth: string;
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

export function dashboardTotals(rows: PayrollMonthlyAnalytics[]) {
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
  const employer = (income.employerSocial ?? 0) + (income.employerFund ?? 0);
  return {
    averageNet: people ? Math.round(net / people) : null,
    cashGross: recordedMonths ? gross - employer : null,
    employer: recordedMonths ? employer : null,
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
        label: periodLabel(monthOffset(key, offset), grain),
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

export function dashboardOrganizations(
  rows: PayrollDepartmentMonth[],
  dimension: OrganizationDimension,
) {
  const results = new Map<
    string,
    {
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
      detail,
      gross: 0,
      key,
      label,
      net: 0,
      organization,
      people: 0,
    };
    item.gross += gross;
    item.net += net;
    item.people += people;
    results.set(key, item);
  }
  return [...results.values()].toSorted(
    (a, b) => b.gross - a.gross || a.label.localeCompare(b.label, 'zh-CN'),
  );
}
