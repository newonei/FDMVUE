import { requestClient } from '#/api/request';

const base = '/fdmhrm/growth';
export interface Standard {
  id: number;
  companyId: number;
  deptId: number;
  postId: number;
  skill: string;
  targetLevel: number;
  criterion: string;
}
export interface Course extends Standard {
  postName?: string;
  standardId: number;
  title: string;
  minutes: number;
  practice: string;
  resource?: string;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
}
export interface Step {
  id: number;
  seqNo: number;
  courseId: null | number;
  standardId: number;
  title: string;
  skill: string;
  targetLevel: number;
  criterion: string;
  practice: string;
  resource?: string;
  minutes: number;
}
export interface Plan {
  id: number;
  employeeName: string;
  goal: string;
  interest?: string;
  targetPostId: number;
  reviewId?: number;
  reviewSnapshot?: string;
  dueDate: string;
  status: 'ACTIVE' | 'COMPLETED' | 'SUBMITTED';
}
export interface Detail extends Plan {
  practiceStart?: import('./growth-practice').PracticeReceipt;
  designatedReviewer?: boolean;
  steps: Step[];
  evidence: { createTime: string; id: number; kind: string; remark: string }[];
}
export interface GrowthContext {
  name: string;
  postId: number;
  developmentIntent?: DevelopmentIntent | null;
  courses: Course[];
  reviews: {
    employeeConfirmedTime: string;
    id: number;
    improvementPlan: string;
  }[];
}
export interface DevelopmentIntent {
  hasTarget: boolean;
  targetPostId: null | number;
  interest: null | string;
  minutesPerWeek: null | number;
}
export interface GrowthDraft {
  status: string;
  observations: string[];
  actions: string[];
  courseIds: number[];
}
export const getGrowthCatalog = (companyId: number, deptId: number) =>
  requestClient.get<{ courses: Course[]; standards: Standard[] }>(
    `${base}/catalog`,
    {
      params: { companyId, deptId },
    },
  );
export const addStandard = (data: Omit<Standard, 'id'>) =>
  requestClient.post<number>(`${base}/standard`, data);
export const addCourse = (
  data: Pick<
    Course,
    'minutes' | 'practice' | 'resource' | 'standardId' | 'title'
  >,
) => requestClient.post<number>(`${base}/course`, data);
export const setPublication = (courseId: number, publish: boolean) =>
  requestClient.post<boolean>(`${base}/publication`, { courseId, publish });
export const getGrowthContext = () =>
  requestClient.get<GrowthContext>(`${base}/self/context`);
export const getPlans = (
  self: boolean,
  pageNo: number,
  keyword?: string,
  status?: string,
) =>
  requestClient.get<{ list: Plan[]; total: number }>(
    base + (self ? '/self/page' : '/page'),
    {
      params: { pageNo, pageSize: 15, keyword, status },
    },
  );
export const getPlan = (id: number, self: boolean) =>
  requestClient.get<Detail>(base + (self ? '/self/get' : '/get'), {
    params: { id },
  });
export const startPlan = (
  data: {
    courseIds: number[];
    dueDate: string;
    goal: string;
    interest?: string;
    requestId: string;
    reviewId?: number;
    targetPostId: number;
  },
  reviewSourceKey?: string,
) =>
  reviewSourceKey
    ? requestClient.post<number>(`${base}/self/start`, data, {
        params: { reviewSourceKey },
      })
    : requestClient.post<number>(`${base}/self/start`, data);
export const swapCourse = (planId: number, stepId: number, courseId: number) =>
  requestClient.post<boolean>(`${base}/self/swap`, {
    planId,
    stepId,
    courseId,
  });
export const submitWork = (planId: number, evidence: string) =>
  requestClient.post<boolean>(`${base}/self/submit`, { planId, evidence });
export const signReview = (planId: number, pass: boolean, feedback: string) =>
  requestClient.post<boolean>(`${base}/review`, { planId, pass, feedback });
export const suggestCourses = (
  targetPostId: number,
  interest: string,
  reviewId: number | undefined,
  requestId: string,
) =>
  requestClient.post<number>(`${base}/self/suggest`, {
    targetPostId,
    interest,
    reviewId,
    requestId,
  });
export const getSuggestion = (id: number) =>
  requestClient.get<GrowthDraft>(`${base}/self/suggestion`, { params: { id } });
