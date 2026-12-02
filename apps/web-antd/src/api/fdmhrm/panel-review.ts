import { requestClient } from '#/api/request';
export type Recommendation = 'ADVANCE' | 'DO_NOT_ADVANCE' | 'REQUEST_REVIEW';
export interface PanelOpinion {
  authorId: number;
  recommendation: Recommendation;
  rationale: string;
  sourceRef: string;
  createTime: string;
}
export interface PanelReviewState {
  status:
    | 'AGREED'
    | 'BLIND'
    | 'CLOSED'
    | 'CONFLICT'
    | 'FINALIZED'
    | 'HISTORICAL'
    | 'RESTRICTED'
    | 'REVIEWED'
    | 'SINGLE'
    | 'WAITING';
  allVisible: boolean;
  canSubmit: boolean;
  canRaise: boolean;
  canResolve: boolean;
  evidenceLocked: boolean;
  missing: number[];
  opinions: PanelOpinion[];
  dispute: {
    raisedAt?: null | string;
    raisedBy?: null | number;
    raiseNote?: null | string;
    resolution?: null | string;
    resolvedAt?: null | string;
    resolvedBy?: null | number;
    sourceRef?: null | string;
  };
}
const prefix = (interview: number) =>
  `/fdmhrm/recruitment/interviews/${interview}/panel/`;
export const sealPanelOpinion = (
  id: number,
  body: {
    rationale: string;
    recommendation: Recommendation;
    sourceRef: string;
  },
) => requestClient.post<boolean>(`${prefix(id)}opinion`, body);
export const raisePanelDispute = (id: number, reason: string) =>
  requestClient.post<boolean>(`${prefix(id)}dispute`, { reason });
export const resolvePanelDispute = (
  id: number,
  resolution: string,
  sourceRef: string,
) =>
  requestClient.post<boolean>(`${prefix(id)}resolve`, {
    resolution,
    sourceRef,
  });
