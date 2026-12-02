import { requestClient } from '#/api/request';

export interface HrmOption {
  id: number;
  name: string;
}
export interface HrmDirectory {
  companies: HrmOption[];
  departments: (HrmOption & { parentId: number })[];
  posts: (HrmOption & { code?: string })[];
  scopes: { companyId: number; deptId: null | number }[];
}

export function getHrmDirectoryOptions() {
  return requestClient.get<HrmDirectory>('/fdmhrm/directory/options');
}

export function getHrmUserOptions(
  companyId: number,
  deptId: number,
  keyword: string,
) {
  return requestClient.get<HrmOption[]>('/fdmhrm/directory/users', {
    params: { companyId, deptId, keyword },
  });
}
