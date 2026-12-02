import { requestClient } from '#/api/request';
const base = '/fdmhrm/preference/';
export const labels = {
  DEMONSTRATION: '观看演示',
  READING: '阅读说明',
  PRACTICE: '独立练习',
  DISCUSSION: '与同伴讨论',
} as const;
export type Method = keyof typeof labels;
export const options = Object.entries(labels).map(([value, label]) => ({
  value,
  label,
}));
export interface Version {
  revision: number;
  methods: Method[];
  explanation: string;
  confirmedAt: string;
}
interface Mentor {
  enrollmentId: number;
  classId: number;
  title: string;
  mentorUser: number;
  mentorName: string;
}
export interface PreferenceView {
  state: {
    consentRevision: number;
    courseEnabled: number;
    enrollmentId?: number;
    mentorUser?: number;
    revision: number;
  };
  versions: Version[];
  mentors: Mentor[];
  growthAllowed: boolean;
}
export interface Match {
  courseId: number;
  title: string;
  skill: string;
  minutes: number;
  methods: Method[];
  sourceId: number;
  revision: number;
  courseVersion: number;
}
export interface Shared {
  classId: number;
  classTitle: string;
  employeeName: string;
  methods: Method[];
  explanation: string;
  confirmedAt: string;
}
export const getPreference = (taskId: number) =>
  requestClient.get<PreferenceView>(`${base}self`, { params: { taskId } });
export const confirmPreference = (
  taskId: number,
  expectedRevision: number,
  methods: Method[],
  explanation: string,
) =>
  requestClient.post<number>(`${base}confirm`, {
    taskId,
    expectedRevision,
    methods,
    explanation,
    confirmed: true,
  });
export const setPreferenceUse = (
  taskId: number,
  version: number,
  expectedConsent: number,
  purpose: 'COURSE' | 'MENTOR',
  enable: boolean,
  enrollmentId?: number,
  mentorUserId?: number,
) =>
  requestClient.post<number>(`${base}use`, {
    taskId,
    version,
    expectedConsent,
    purpose,
    enable,
    enrollmentId,
    mentorUserId,
  });
export const getPreferenceCourses = (postId: number) =>
  requestClient.get<Match[]>(`${base}courses`, { params: { postId } });
export const getMentorShares = () =>
  requestClient.get<Shared[]>(`${base}mentor`);
export const getTeaching = (courseId: number) =>
  requestClient.get<{ methods: Method[]; revision: number }>(
    `${base}teaching`,
    {
      params: { courseId },
    },
  );
export const setTeaching = (
  courseId: number,
  expectedRevision: number,
  methods: Method[],
) =>
  requestClient.post<number>(`${base}teaching`, {
    courseId,
    expectedRevision,
    methods,
  });
