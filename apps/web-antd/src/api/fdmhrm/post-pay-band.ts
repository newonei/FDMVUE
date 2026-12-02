import type { PageResult } from '@vben/request';

import { requestClient } from '#/api/request';

export const bandItems: Record<string, string> = {
  base: '基本工资',
  grade: '职级工资',
  performanceBase: '绩效基数',
};
export interface BandOption {
  id: number;
  post_id: number;
  post_plan_id: number;
  grade: string;
  career_grade_code?: string;
  career_grade_label?: string;
  band_code: string;
  label: string;
  min_cents: number;
  max_cents: number;
  approval_ref: string;
  coefficient_rule_id?: number;
}
export interface BandRecord extends BandOption {
  coefficient_rule_name?: string;
  band_coefficients?: Record<string, number>;
  item_code: string;
  status: string;
  effective_date: string;
  end_date?: string;
  review_note?: string;
  post_name?: string;
}
export interface PlanOption {
  id: number;
  post_id: number;
  post_name: string;
  grade: string;
  effective_date: string;
}
const base = '/fdmhrm/attendance/pay/post-bands';
export interface CoefficientRule {
  id: number;
  label: string;
  start_period: string;
  coefficients: Record<string, number>;
}
export type BandScope =
  | { companyId: number; deptId: number; periodId?: never }
  | { companyId?: never; deptId?: never; periodId: number };
export const coefficientRules = (scope: BandScope, date: string) =>
  requestClient.get<CoefficientRule[]>(`${base}/coefficient-rules`, {
    params: { ...scope, date },
  });
export interface BandCareerGrade {
  versionId: number;
  code: string;
  label: string;
  rankOrder: number;
}
export const bandCareerGrades = (
  scope: BandScope,
  postPlanId: number,
  date: string,
) =>
  requestClient.get<BandCareerGrade[]>(`${base}/career-grades`, {
    params: { ...scope, postPlanId, date },
  });
export const bandHistory = (
  scope: BandScope,
  pageNo: number,
  postId?: number,
) =>
  requestClient.get<PageResult<BandRecord>>(base, {
    params: { ...scope, ...(postId ? { postId } : {}), pageNo, pageSize: 10 },
  });
export const bandPosts = (scope: BandScope, date: string, postId?: number) =>
  requestClient.get<PlanOption[]>(`${base}/posts`, {
    params: { ...scope, ...(postId ? { postId } : {}), date },
  });
export const proposeBand = (data: object) =>
  requestClient.post<number>(base, data);
export const reviewBand = (id: number, approve: boolean, note: string) =>
  requestClient.post(`${base}/${id}/review`, { approve, note });
export const employeeBandOptions = (
  periodId: number,
  employeeId: number,
  date: string,
  item: string,
) =>
  requestClient.get<BandOption[]>(`${base}/employee-options`, {
    params: { periodId, employeeId, date, item },
  });
