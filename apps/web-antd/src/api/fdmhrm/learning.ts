import { requestClient } from '#/api/request';
const base = '/fdmhrm/learning';
export type View = 'admin' | 'self' | 'teacher';
export type Rule = 'ELECTIVE' | 'REQUIRED';
export interface QuizItem {
  prompt: string;
  choices: string[];
  correctIndex?: number;
}
export interface Course {
  id: number;
  title: string;
  postId: number;
}
export interface Staff {
  id: number;
  name: string;
}
export type DeliveryLinkKind = 'COURSE' | 'LIVE';
export interface DeliveryLinkInput {
  kind: DeliveryLinkKind;
  url: string;
  approvalRef: string;
}
export interface Schedule {
  deliveryLink?: DeliveryLinkInput;
  requestKey: string;
  courseId: number;
  title: string;
  instructorId: number;
  mentorId?: number;
  requirement: Rule;
  startsAt: string;
  endsAt: string;
  examUntil: string;
  venue: string;
  capacity: number;
  passPercent: number;
  certificateDays: number;
  quiz: QuizItem[];
}
export interface Session {
  id: number;
  courseId: number;
  courseTitle: string;
  title: string;
  companyId: number;
  deptId: number;
  postId: number;
  requirement: Rule;
  myRequirement?: Rule;
  instructorName: string;
  mentorName?: string;
  startsAt: string;
  endsAt: string;
  examUntil: string;
  venue: string;
  capacity: number;
  booked?: number;
  myStatus?: string;
  passPercent: number;
  certificateDays: number;
}
export interface Enrollment {
  id: number;
  employeeId: number;
  employeeName: string;
  requirement: Rule;
  planId?: number;
  stepId?: number;
  status: string;
  checkedAt?: string;
  submittedAt?: string;
  score?: number;
  answers?: number[];
  certificateNo?: string;
  issuedOn?: string;
  validUntil?: string;
  certificateStatus?: string;
  rating?: number;
  feedback?: string;
  mentorNote?: string;
}
export interface Detail extends Session {
  deliveryLinkKind?: DeliveryLinkKind;
  quiz: QuizItem[];
  enrollments: Enrollment[];
  plans?: { goal: string; id: number; stepId: number }[];
}
export const classes = (view: View, pageNo: number) =>
  requestClient.get<{ list: Session[]; total: number }>(
    `${base}/${view}/classes`,
    { params: { pageNo, pageSize: 15 } },
  );
export const getLearning = (view: View, id: number) =>
  requestClient.get<Detail>(`${base}/${view}/detail`, { params: { id } });
export const options = (courseId?: number, keyword?: string) =>
  requestClient.get<{ courses: Course[]; staff: Staff[] }>(
    `${base}/admin/options`,
    { params: { courseId, keyword } },
  );
export const openClassLink = (view: View, id: number) =>
  requestClient.get<{ url: string }>(`${base}/${view}/link`, {
    params: { id },
  });
export const revokeClassLink = (classId: number, basis: string) =>
  requestClient.post<boolean>(`${base}/admin/revoke-link`, { classId, basis });
export const schedule = (data: Schedule) =>
  requestClient.post<number>(`${base}/admin/schedule`, data);
export const enroll = (
  classId: number,
  planId?: number,
  scheduleConfirmation?: string,
) =>
  requestClient.post<boolean>(`${base}/self/enroll`, {
    classId,
    planId,
    ...(scheduleConfirmation ? { scheduleConfirmation } : {}),
  });
export const withdraw = (id: number) =>
  requestClient.post<boolean>(`${base}/self/withdraw`, undefined, {
    params: { id },
  });
export const attend = (id: number) =>
  requestClient.post<boolean>(`${base}/self/attend`, undefined, {
    params: { id },
  });
export const exam = (classId: number, choices: number[]) =>
  requestClient.post<number>(`${base}/self/exam`, { classId, choices });
export const feedback = (classId: number, rating: number, remark: string) =>
  requestClient.post<boolean>(`${base}/self/feedback`, {
    classId,
    rating,
    remark,
  });
export const mentorNote = (
  classId: number,
  enrollmentId: number,
  note: string,
) =>
  requestClient.post<boolean>(`${base}/teacher/note`, {
    classId,
    enrollmentId,
    note,
  });
export const stateLabel: Record<string, string> = {
  BOOKED: '已报名',
  WITHDRAWN: '已撤销',
  ATTENDED: '已签到',
  PASSED: '测验通过',
  FAILED: '待重新学习',
};
