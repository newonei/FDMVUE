import { requestClient } from '#/api/request';
export interface HrmPriceReport {
  source: {
    currency: string;
    hash: string;
    modelId: number | string;
    providerAccountId: number | string;
    providerModel: string;
    routeId: number | string;
    routeKey: string;
    unitPrice: null | number | string;
  };
  latest: null | {
    actorId: number;
    basisRef: string;
    confirmed: boolean;
    revision: number;
    validUntil: null | string;
  };
  accepted: boolean;
}
const endpoint = '/fdmhrm/model-config/price';
export const readPrice = (companyId: number, scene: string) =>
  requestClient.get<HrmPriceReport>(endpoint, { params: { companyId, scene } });
export const changePrice = (data: {
  basisRef: string;
  companyId: number;
  confirm: boolean;
  expectedRevision: number;
  priceHash: string;
  scene: string;
  validUntil: null | string;
}) => requestClient.post<boolean>(endpoint, data);
