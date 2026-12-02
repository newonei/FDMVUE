import { requestClient } from '#/api/request';

export interface ProbationCourse {
  courseId: number;
  title: string;
}
export interface ProbationClass {
  classId: number;
  courseId: number;
  courseTitle: string;
  title: string;
  startsAt: string;
  endsAt: string;
  requirement: 'ELECTIVE' | 'REQUIRED' | 'UNKNOWN';
  enrollmentRequirement: 'ELECTIVE' | 'REQUIRED' | null;
  enrollmentStatus:
    | 'ATTENDED'
    | 'BOOKED'
    | 'FAILED'
    | 'NO_RECORD'
    | 'PASSED'
    | 'UNVERIFIED'
    | 'WITHDRAWN';
}
export interface ProbationAssessment {
  instanceId: number;
  batchId: number;
  periodKey: string;
  batchName: string;
  status: 'COMPLETED' | 'RUNNING';
}
export interface ProbationPostHandoff {
  caseId: number;
  postId: number;
  startDate: string;
  dueDate: string;
  canOpenMyLearning: boolean;
  learningStatus: 'AVAILABLE' | 'NO_PERMISSION' | 'NO_SOURCE';
  performanceStatus:
    | 'AVAILABLE'
    | 'NO_PERMISSION'
    | 'NO_VERIFIED_ACCOUNT'
    | 'NO_VERIFIED_MATCH';
  courses: ProbationCourse[];
  classes: ProbationClass[];
  assessments: ProbationAssessment[];
}
export function getProbationPostHandoff(caseId: number) {
  return requestClient.get<ProbationPostHandoff>(
    '/fdmhrm/lifecycle/probation-handoff',
    { params: { caseId } },
  );
}
