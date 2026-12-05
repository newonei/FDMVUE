import { requestClient } from '#/api/request';

const base = '/fdmhrm/assessment';
export type AssessmentKind = 'LICENSED_MBTI' | 'PREFERENCE' | 'WORK_SAMPLE';
export type QuestionFormat =
  | 'ARCHIVE_REF'
  | 'CASE'
  | 'MULTI'
  | 'SCENARIO'
  | 'SINGLE'
  | 'TEXT';
export interface QuestionProfile {
  grade?: string;
  skill?: string;
  difficulty?: 'ADVANCED' | 'BASIC' | 'INTERMEDIATE';
  language?: string;
}
export interface Question {
  key: string;
  prompt: string;
  format: QuestionFormat;
  choices: string[];
  rubric?: string;
  maxScore?: null | number;
  correctChoices?: string[];
  materialRef?: string;
  profile?: QuestionProfile;
  itemSource?: string;
  itemLicenseRef?: string;
  autoScored?: boolean;
}
export interface Revision {
  purpose: string;
  questions: Question[];
  source: string;
  rights?: string;
  licenseRef?: string;
  licenseUntil?: string;
}
export interface Version extends Partial<Revision> {
  id: number;
  bankId: number;
  versionNo: number;
  title: string;
  kind: AssessmentKind;
  companyId: number;
  deptId: number;
  postId?: number;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
}
export interface Task {
  id: number;
  versionId: number;
  versionNo: number;
  kind: AssessmentKind;
  title: string;
  subjectName: string;
  applicationId?: number;
  employeeId?: number;
  status: 'ISSUED' | 'REVIEWED' | 'SUBMITTED' | 'WITHDRAWN';
  expiresAt: string;
  shareResult: number;
}
export interface Mark {
  score: number;
  evidence: string;
}
export interface Detail extends Task {
  canRemind?: boolean;
  drawn?: boolean;
  sourceBankId?: number;
  questions: Question[];
  purpose: string;
  rights?: string;
  source: string;
  licenseUntil?: string;
  expired: boolean;
  receipt?: string;
  canEvaluate: boolean;
  originalScores?: Record<string, number>;
  objectiveScores?: Record<string, number>;
  questionScores?: Record<string, number>;
  maximumTotal?: number;
  originalTotal?: number;
  scoreTotal?: number;
  canResolveAppeal?: boolean;
  appeal?: {
    decisionNote?: string;
    questionKey: string;
    reason: string;
    revisedScore?: number;
    status: 'AMENDED' | 'PENDING' | 'UPHELD';
  };
  answers?: Record<string, string | string[]>;
  evaluations?: {
    marks: Record<string, Mark>;
    reviewedAt: string;
    reviewerId: number;
  }[];
}
export interface Ticket {
  id: number;
  token?: string;
}
export const resolveAppeal = (
  taskId: number,
  decision: 'AMENDED' | 'UPHELD',
  note: string,
  revisedScore?: number,
) =>
  requestClient.post<boolean>(`${base}/appeal/resolve`, {
    taskId,
    decision,
    note,
    revisedScore,
  });
export const getBanks = (companyId?: number, deptId?: number) =>
  requestClient.get<Version[]>(`${base}/banks`, {
    params: { companyId, deptId },
  });
export const getVersion = (id: number) =>
  requestClient.get<Version>(`${base}/version`, { params: { id } });
export const createBank = (
  companyId: number,
  deptId: number,
  postId: number | undefined,
  kind: AssessmentKind,
  title: string,
  version: Revision,
) =>
  requestClient.post<number>(`${base}/bank`, {
    companyId,
    deptId,
    postId,
    kind,
    title,
    version,
  });
export const reviseBank = (bankId: number, version: Revision) =>
  requestClient.post<number>(`${base}/revision`, { bankId, version });
export const publishBank = (id: number, enabled: boolean) =>
  requestClient.post<boolean>(`${base}/publish`, undefined, {
    params: { id, enabled },
  });
export const getAssessmentTasks = (
  self: boolean,
  pageNo: number,
  applicationId?: number,
) =>
  requestClient.get<{ list: Task[]; total: number }>(
    base + (self ? '/self/tasks' : '/tasks'),
    { params: { pageNo, pageSize: 15, applicationId } },
  );
export const getAssessmentDetail = (id: number, self: boolean) =>
  requestClient.get<Detail>(base + (self ? '/self/detail' : '/detail'), {
    params: { id },
  });
export const selfCatalog = () =>
  requestClient.get<Version[]>(`${base}/self/catalog`);
export const issueAssessment = (
  self: boolean,
  data: {
    applicationId?: number;
    days: number;
    drawCount?: number;
    filter?: QuestionProfile;
    requestId: string;
    reviewerId?: number;
    secondReviewerId?: number;
    versionId: number;
  },
) => requestClient.post<Ticket>(base + (self ? '/self/start' : '/issue'), data);
export const rotateAssessmentLink = (id: number) =>
  requestClient.post<Ticket>(`${base}/link`, undefined, { params: { id } });
export const answerAssessment = (
  taskId: number,
  answers: Record<string, string[]>,
  consent: boolean,
  shareResult: boolean,
  reportRef?: string,
) =>
  requestClient.post<string>(`${base}/self/answer`, {
    taskId,
    response: { answers, consent, shareResult, reportRef },
  });
export const shareAssessment = (id: number, enabled: boolean) =>
  requestClient.post<boolean>(`${base}/self/share`, undefined, {
    params: { id, enabled },
  });
export const withdrawAssessment = (id: number, self: boolean) =>
  requestClient.post<boolean>(
    base + (self ? '/self/withdraw' : '/withdraw'),
    undefined,
    { params: { id } },
  );
export const evaluateAssessment = (
  taskId: number,
  marks: Record<string, Mark>,
) => requestClient.post<boolean>(`${base}/evaluate`, { taskId, marks });
