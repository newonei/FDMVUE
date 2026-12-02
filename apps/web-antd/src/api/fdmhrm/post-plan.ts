import { requestClient } from '#/api/request';

export interface PostKey {
  companyId: number;
  deptId: number;
  postId: number;
}
export interface JobStandard {
  familyCode?: string;
  familyName?: string;
  id: number;
  effectiveDate: string;
  positions: number;
  grade: string;
  duties: string;
  qualifications: string;
}
export interface PostPlan extends JobStandard {
  sourceRef: string;
  authorId: number;
  status: 'APPROVED' | 'PENDING' | 'RETURNED';
  reviewerId?: number;
  reviewNote?: string;
}
export interface PostCapacity {
  plan: JobStandard | null;
  primaryCount: number;
  secondaryCount: number;
  balance: null | number;
}
export const getPostCapacity = (key: PostKey, asOf: string) =>
  requestClient.get<PostCapacity>('/fdmhrm/post-plan/capacity', {
    params: { ...key, asOf },
  });
export const getPostPlans = (params: PostKey) =>
  requestClient.get<PostPlan[]>('/fdmhrm/post-plan/history', { params });
export const proposePostPlan = (
  data: Omit<JobStandard, 'id'> &
    PostKey & { requestKey: string; sourceRef: string },
) => requestClient.post<number>('/fdmhrm/post-plan/propose', data);
export const reviewPostPlan = (id: number, approve: boolean, note: string) =>
  requestClient.post<boolean>('/fdmhrm/post-plan/review', {
    id,
    approve,
    note,
  });
