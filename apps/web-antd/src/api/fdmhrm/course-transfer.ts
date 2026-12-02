import { requestClient } from '#/api/request';
export const courseDictionaryVersion = 'COURSE_CATALOG_V1';
export interface CourseScope {
  companyId: number;
  deptId: number;
}
export interface TransferRow {
  courseId: string;
  postCode: string;
  skill: string;
  targetLevel: string;
  title: string;
  practice: string;
  resource: string;
  minutes: string;
  status: string;
}
export interface TransferColumn {
  field: keyof TransferRow;
  label: string;
  description: string;
}
export interface ReferenceRow {
  id: number;
  postCode: string;
  postName: string;
  skill: string;
  targetLevel: number;
  criterion: string;
}
interface Segment {
  dictionaryVersion: string;
  columns: TransferColumn[];
  nextId: null | number;
  throughId: number;
}
export interface ReferencePage extends Segment {
  standards: ReferenceRow[];
}
export interface ExportPage extends Segment {
  rows: TransferRow[];
}
export interface TransferInput extends CourseScope {
  dictionaryVersion: string;
  rows: TransferRow[];
}
export interface PreviewLine {
  lineNo: number;
  action: 'CREATE' | 'ERROR' | 'KEEP';
  standardId?: number;
  criterion?: string;
  postName?: string;
  existingId?: number;
  existingStatus?: string;
  issues: string[];
}
export interface TransferPreview {
  previewHash: string;
  lines: PreviewLine[];
}
export interface ReceiptLine {
  lineNo: number;
  action: 'CREATE' | 'KEEP';
  courseId: number;
  standardId: number;
  postCode: string;
  skill: string;
  targetLevel: number;
  criterion: string;
  title: string;
  practice: string;
  resource: string;
  minutes: number;
  status: string;
}
export interface TransferReceipt {
  id: number;
  dictionaryVersion: string;
  columns: TransferColumn[];
  actorId: number;
  createdAt: string;
  lines: ReceiptLine[];
}
export interface CourseBatch {
  id: number;
  rowCount: number;
  createdCount: number;
  actorId: number;
  createdAt: string;
  dictionaryVersion: string;
}
const base = '/fdmhrm/growth/course-transfer';
export const growthReferences = (
  scope: CourseScope,
  after: number,
  through?: number,
) =>
  requestClient.get<ReferencePage>(`${base}/references`, {
    params: { ...scope, after, through },
  });
export const exportGrowthCourses = (
  scope: CourseScope,
  after: number,
  through?: number,
) =>
  requestClient.get<ExportPage>(`${base}/export`, {
    params: { ...scope, after, through },
  });
export const previewGrowthCourses = (input: TransferInput) =>
  requestClient.post<TransferPreview>(`${base}/preview`, input);
export const confirmGrowthCourses = (
  input: TransferInput,
  previewHash: string,
  requestKey: string,
) =>
  requestClient.post<TransferReceipt>(`${base}/confirm`, {
    input,
    previewHash,
    requestKey,
    verified: true,
  });
export const growthTransferHistory = (scope: CourseScope, before: number) =>
  requestClient.get<CourseBatch[]>(`${base}/history`, {
    params: { ...scope, before },
  });
export const growthTransferReceipt = (scope: CourseScope, id: number) =>
  requestClient.get<TransferReceipt>(`${base}/receipt`, {
    params: { ...scope, id },
  });
