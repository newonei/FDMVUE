import { requestClient } from '#/api/request';
export interface LaborMeasure {
  value: null | number;
  numerator: null | number;
  denominator: null | number;
  status: 'NO_SOURCE' | 'OK' | 'UNKNOWN_HISTORY';
}
export interface LaborReport {
  asOf: string;
  windowEnd: string;
  metrics: Record<string, LaborMeasure>;
}
export function getLaborRelationsMetrics(
  companyId: number,
  deptId: number,
  asOf: string,
) {
  return requestClient.get<LaborReport>('/fdmhrm/analytics/labor-relations', {
    params: { companyId, deptId, asOf },
  });
}
