import { requestClient } from '#/api/request';

export interface HrmScopeGrant {
  id: number;
  userId: number;
  userName: string;
  companyId: number;
  companyName: string;
  deptId: null | number;
  deptName: null | string;
}

export const getHrmGrants = (userId: number) =>
  requestClient.get<HrmScopeGrant[]>('/fdmhrm/scope/list', {
    params: { userId },
  });

export const grantHrmScope = (data: {
  companyId: number;
  deptId?: number;
  userId: number;
}) => requestClient.post<boolean>('/fdmhrm/scope/grant', data);

export const revokeHrmScope = (id: number) =>
  requestClient.delete<boolean>('/fdmhrm/scope/revoke', { params: { id } });
