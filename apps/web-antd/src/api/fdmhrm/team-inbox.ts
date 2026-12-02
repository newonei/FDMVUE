import type { StaffRequest } from './workbench';

import { requestClient } from '#/api/request';

export interface TeamRequest extends StaffRequest {
  deptName: string;
  postName: string;
  reviewKey?: string;
}
export const getTeamRequests = (
  pageNo: number,
  status: string,
  requestId?: number,
) =>
  requestClient.get<{ list: TeamRequest[]; total: number }>(
    '/fdmhrm/workbench/team-inbox',
    {
      params: {
        pageNo,
        pageSize: 15,
        status,
        ...(requestId === undefined ? {} : { requestId }),
      },
    },
  );
export const decideTeamRequest = (
  id: number,
  reviewKey: string,
  approve: boolean,
  resolution: string,
) =>
  requestClient.post<boolean>('/fdmhrm/workbench/team-decision', {
    id,
    reviewKey,
    approve,
    resolution,
  });
