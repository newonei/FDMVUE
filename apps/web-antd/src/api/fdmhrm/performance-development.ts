import { requestClient } from '#/api/request';
export type PerformancePeriodType =
  | 'HALF_YEAR'
  | 'MONTH'
  | 'PROBATION'
  | 'QUARTER'
  | 'YEAR';
export interface PerformancePeriod {
  periodType: PerformancePeriodType;
  periodKey: string;
}
export interface DevelopmentMeasure {
  status: string;
  numerator: null | number;
  denominator: null | number;
  percent: null | number;
}
export interface PerformanceDevelopmentReport extends PerformancePeriod {
  completion: DevelopmentMeasure;
  grades: {
    counts: Record<string, number>;
    status: string;
    total: null | number;
  };
  reviews: DevelopmentMeasure;
  conversion: DevelopmentMeasure;
  practice: DevelopmentMeasure;
}
export function getPerformanceDevelopment(
  params: PerformancePeriod & { companyId: number; deptId: number },
) {
  return requestClient.get<PerformanceDevelopmentReport>(
    '/fdmhrm/analytics/performance-development',
    { params },
  );
}
export function performancePeriods(
  month: string,
): Array<PerformancePeriod & { label: string }> {
  const [year, m] = month.split('-');
  return [
    { periodType: 'MONTH', periodKey: month, label: '月度' },
    {
      periodType: 'QUARTER',
      periodKey: `${year}-Q${Math.ceil(Number(m) / 3)}`,
      label: '季度',
    },
    {
      periodType: 'HALF_YEAR',
      periodKey: `${year}-H${Math.ceil(Number(m) / 6)}`,
      label: '半年度',
    },
    { periodType: 'YEAR', periodKey: String(year), label: '年度' },
    {
      periodType: 'PROBATION',
      periodKey: `${month}-PROBATION`,
      label: '试用期',
    },
  ];
}
