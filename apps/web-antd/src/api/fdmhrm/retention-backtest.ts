import type { TeamPeriod } from './analytics';

import { requestClient } from '#/api/request';

export interface BacktestCoverage {
  start: string;
  end: string;
  eligible: number;
  total: number;
  percent: number;
}
export interface RetentionBacktest {
  status: 'INSUFFICIENT' | 'OK';
  training: BacktestCoverage;
  validation: BacktestCoverage;
  baselineRate: null | number;
  baselineMae: null | number;
  estimateMae: null | number;
  reasons: string[];
}
export function getRetentionBacktest(params: TeamPeriod) {
  return requestClient.get<RetentionBacktest>(
    '/fdmhrm/analytics/retention-backtest',
    { params },
  );
}
