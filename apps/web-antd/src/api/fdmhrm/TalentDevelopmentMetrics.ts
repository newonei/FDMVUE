import type { TeamPeriod, TeamValue } from './analytics';

import { requestClient } from '#/api/request';
export interface DevelopmentAction {
  id: number;
  nextDate: string;
  revision: number;
}
export interface DevelopmentReport {
  period: string;
  through: string;
  metrics: Partial<
    Record<
      'classCompleted' | 'developing' | 'readyLater' | 'readyNow' | 'skillMet',
      Pick<TeamValue, 'status'> & { percent: null | number }
    >
  >;
  openActions: DevelopmentAction[];
}
const base = '/fdmhrm/analytics/talent-development';
export const getDevelopmentMetrics = (scope: TeamPeriod) =>
  requestClient.get<DevelopmentReport>(base, { params: scope });
export const getDevelopmentAction = (scope: TeamPeriod, id: number) =>
  requestClient.get<DevelopmentAction & { action: string }>(`${base}/action`, {
    params: { ...scope, id },
  });
