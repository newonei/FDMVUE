import { requestClient } from '#/api/request';
export type ExitCategory =
  | 'CONTRACT_END'
  | 'INVOLUNTARY'
  | 'UNKNOWN'
  | 'VOLUNTARY';
export interface ExitClassEntry {
  revision: number;
  category: ExitCategory;
  sourceRef: string;
  correctionReason: string;
  actorId: number;
  createdAt: string;
}
const path = '/fdmhrm/lifecycle/exit-classification';
export const getExitClassifications = (caseId: number) =>
  requestClient.get<ExitClassEntry[]>(path, { params: { caseId } });
export const saveExitClassification = (data: {
  caseId: number;
  category: ExitCategory;
  correctionReason: string;
  expectedRevision: number;
  requestId: string;
  sourceRef: string;
}) => requestClient.post<number>(path, data);
