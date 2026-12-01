import type { DashboardGrain, DashboardRange } from './dashboard-model';

import type {
  PayrollDepartmentMonth,
  PayrollMonthlyAnalytics,
} from '#/api/fdmplatform/payroll';

import {
  dashboardOrganizations,
  dashboardTotals,
  payrollChange,
} from './dashboard-model';
import { incomeGroups, monthOffset } from './model';

export interface DepartmentChangePeriod extends DashboardRange {
  label: string;
}

const monthsPerPeriod = { month: 1, quarter: 3, year: 12 };

export function departmentComparison(
  period: DepartmentChangePeriod,
  grain: DashboardGrain,
  importedMonths: readonly string[],
) {
  const offset = -monthsPerPeriod[grain];
  const imported = new Set(importedMonths);
  const months: string[] = [];
  for (
    let month = period.startMonth;
    month <= period.endMonth;
    month = monthOffset(month, 1)
  ) {
    months.push(month);
  }
  const prior = months.map((month) => monthOffset(month, offset));
  const currentRecorded = months.filter((month) => imported.has(month));
  const previousRecorded = prior.filter((month) => imported.has(month));
  const comparable =
    currentRecorded.length > 0 &&
    months.every(
      (month) =>
        imported.has(month) === imported.has(monthOffset(month, offset)),
    );
  return {
    comparable,
    current: {
      endMonth: period.endMonth,
      recorded: currentRecorded,
      startMonth: period.startMonth,
    },
    expectedMonths: months.length,
    previous: {
      endMonth: monthOffset(period.endMonth, offset),
      recorded: previousRecorded,
      startMonth: monthOffset(period.startMonth, offset),
    },
  };
}

type Comparison = ReturnType<typeof departmentComparison>;

export function departmentChanges(
  rows: readonly PayrollDepartmentMonth[],
  comparison: Comparison,
) {
  const current = dashboardOrganizations(
    rows.filter(({ month }) => comparison.current.recorded.includes(month)),
    'department',
  );
  const previous = dashboardOrganizations(
    rows.filter(({ month }) => comparison.previous.recorded.includes(month)),
    'department',
  );
  const byCurrent = new Map(current.map((row) => [row.key, row]));
  const byPrevious = new Map(previous.map((row) => [row.key, row]));
  const organizations = new Map(
    [...previous, ...current].map((row) => [row.key, row]),
  );

  return [...organizations.values()].map(
    ({ key, label, detail, organization }) => {
      const currentRow = byCurrent.get(key);
      const previousRow = byPrevious.get(key);
      const currentWages = currentRow?.cashGross ?? null;
      const previousWages = previousRow?.cashGross ?? null;
      const currentAverage = currentRow?.people
        ? Math.round(currentRow.cashGross / currentRow.people)
        : null;
      const previousAverage = previousRow?.people
        ? Math.round(previousRow.cashGross / previousRow.people)
        : null;
      const difference = (now?: number, before?: number) =>
        comparison.comparable ? (now ?? 0) - (before ?? 0) : null;
      const peopleDelta = difference(currentRow?.people, previousRow?.people);
      const wagesDelta = difference(
        currentRow?.cashGross,
        previousRow?.cashGross,
      );
      const peopleEffect =
        peopleDelta !== null && currentRow?.people && previousRow?.people
          ? Math.round(
              (peopleDelta * previousRow.cashGross) / previousRow.people,
            )
          : null;
      let coverage = '两期均有记录';
      if (!comparison.comparable) coverage = '覆盖月份不可比';
      else if (!previousRow) coverage = '仅本期有记录';
      else if (!currentRow) coverage = '仅上期有记录';

      return {
        averageDelta:
          currentAverage !== null && previousAverage !== null
            ? difference(currentAverage, previousAverage)
            : null,
        coverage,
        currentWages,
        detail,
        key,
        label,
        netDelta: difference(currentRow?.net, previousRow?.net),
        organization,
        peopleDelta,
        peopleEffect,
        previousWages,
        rate: comparison.comparable
          ? payrollChange(currentWages ?? 0, previousWages)
          : null,
        rateEffect:
          wagesDelta !== null && peopleEffect !== null
            ? wagesDelta - peopleEffect
            : null,
        wagesDelta,
      };
    },
  );
}

export function departmentIncomeChanges(
  rows: readonly PayrollMonthlyAnalytics[],
  comparison: Comparison,
) {
  const current = dashboardTotals(
    rows.filter(({ month }) => comparison.current.recorded.includes(month)),
  );
  const previous = dashboardTotals(
    rows.filter(({ month }) => comparison.previous.recorded.includes(month)),
  );
  return incomeGroups.map(({ keys, title }) => {
    const currentAmount = keys.reduce(
      (sum, key) => sum + (current.income[key] ?? 0),
      0,
    );
    const previousAmount = keys.reduce(
      (sum, key) => sum + (previous.income[key] ?? 0),
      0,
    );
    return {
      current: current.recordedMonths ? currentAmount : null,
      delta: comparison.comparable ? currentAmount - previousAmount : null,
      key: title,
      label: title,
      previous: previous.recordedMonths ? previousAmount : null,
    };
  });
}
