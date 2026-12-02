import { requestClient } from '#/api/request';
export function getHrmAccessCounts(period: string) {
  return requestClient.get<{ code: number; reads: number; total: number }[]>(
    '/fdmhrm/model-config/access-audit',
    { params: { period } },
  );
}

export interface ModelScene {
  companyId: number;
  enabled: boolean;
  maxCost: number;
  routeKey: string;
  scene: string;
}

export function getModelScenes(companyId: number) {
  return requestClient.get<ModelScene[]>('/fdmhrm/model-config/list', {
    params: { companyId },
  });
}
export function saveModelScene(body: ModelScene) {
  return requestClient.put<boolean>('/fdmhrm/model-config/save', body);
}

export interface QualityPeriod {
  companyId: number;
  month: string;
  scene: string;
}
export interface SampleSignature extends QualityPeriod {
  originalHash: string;
  adoptedHash: null | string;
  documentHash: string;
  checkedCount: number;
  errorCount: number;
}
export interface QualityReport {
  registered: number;
  unmatched: number;
  succeeded: number;
  failed: number;
  canceled: number;
  uncertain: number;
  pending: number;
  retryCalls: number;
  retryAttempts: number;
  latencySamples: number;
  latencyTotalSeconds: number;
  latencyMaxSeconds: null | number;
  missingCost: number;
  costs: {
    currency: string;
    estimatedCost: number;
    estimatedCount: number;
    measuredCost: number;
    measuredCount: number;
  }[];
  checked: number;
  structured: number;
  evidenceEligible: number;
  evidencePassed: number;
  publishable: number;
  reviewed: number;
  factsChecked: number;
  factsWrong: number;
  adopted: number;
  edited: number;
  budgetObservation: 'NO_RECORDED_EVENT' | 'OBSERVED';
  singleCallBlocks: number;
  monthlyLimitBlocks: number;
  blockedAttempts: number;
  restrictedOutputs: number;
  samples: {
    canWithdraw: boolean;
    sampleId: string;
    status: 'APPROVED' | 'PENDING';
  }[];
}
const qualityPath = '/fdmhrm/model-config/quality';
export const getQualityReport = (params: QualityPeriod) =>
  requestClient.get<QualityReport>(qualityPath, { params });
export const nominateQualitySample = (data: SampleSignature) =>
  requestClient.post<string>(`${qualityPath}/sample`, data);
export const confirmQualitySample = (id: string, data: SampleSignature) =>
  requestClient.put<boolean>(`${qualityPath}/sample/${id}`, data);
export const withdrawQualitySample = (id: string, params: QualityPeriod) =>
  requestClient.delete<boolean>(`${qualityPath}/sample/${id}`, { params });
