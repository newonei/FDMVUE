import { requestClient } from '#/api/request';
const base = '/fdmhrm/growth/portfolio';
export type Kind = 'CERTIFICATE' | 'PROJECT' | 'WORK';
export type Source = 'PORTFOLIO' | 'REVIEW_PASS';
export interface Item {
  id: number;
  revision: number;
  employeeName?: string;
  kind: Kind;
  title: string;
  archiveRef: string;
  description: string;
  validUntil?: string;
  verificationNote?: string;
  status: 'PENDING' | 'PRIVATE' | 'RETURNED' | 'VERIFIED';
  requestKey: string;
}
export interface Profile {
  revision: number;
  targetPostId?: number;
  interest?: string;
  minutesPerWeek?: number;
}
export interface Self {
  currentJob: { postId?: number; postName?: string };
  profileAccess?: 'ASSIGNED' | 'AWAITING_FIRST_POST' | 'UNAVAILABLE';
  profile: Profile;
  items: Item[];
  posts: { id: number; name: string }[];
  shares: {
    reviewId: number;
    sourceId: number;
    sourceKind: Source;
    sourceRevision: number;
  }[];
}
export interface Evidence {
  sourceKind: Source;
  sourceId: number;
  revision: number;
  title: string;
  description?: string;
  archiveRef?: string;
  validUntil?: string;
  verificationNote?: string;
  verifiedAt?: string;
  originReviewId?: number;
}
export interface Review {
  id: number;
  batchName: string;
  periodKey: string;
  startDate: string;
  endDate: string;
  supervisorUserId: number;
}
export interface Panel {
  owner: boolean;
  recipientName?: string;
  recipientId?: string;
  open?: boolean;
  period?: string;
  shared: Evidence[];
  available: Evidence[];
}
export const labels: Record<Kind, string> = {
  PROJECT: '项目',
  CERTIFICATE: '证书',
  WORK: '作品',
};
export const statuses: Record<Item['status'], string> = {
  PRIVATE: '仅本人可见',
  PENDING: '已授权核验',
  VERIFIED: '已核验',
  RETURNED: '退回补证',
};
export const selfPortfolio = () => requestClient.get<Self>(`${base}/self`);
export const saveProfile = (data: Profile) =>
  requestClient.post<boolean>(`${base}/self/profile`, data);
export const saveItem = (
  data: Pick<
    Item,
    | 'archiveRef'
    | 'description'
    | 'kind'
    | 'requestKey'
    | 'revision'
    | 'title'
    | 'validUntil'
  > & { id?: number },
) => requestClient.post<number>(`${base}/self/item`, data);
export const submitItem = (id: number, revision: number) =>
  requestClient.post<boolean>(`${base}/self/submit`, { id, revision });
export const withdrawItem = (id: number, revision: number) =>
  requestClient.post<boolean>(`${base}/self/withdraw`, { id, revision });
export const reviewQueue = () => requestClient.get<Item[]>(`${base}/queue`);
export const verifyItem = (
  id: number,
  revision: number,
  pass: boolean,
  note: string,
) =>
  requestClient.post<boolean>(`${base}/verify`, { id, revision, pass, note });
export const myReviews = () =>
  requestClient.get<Review[]>(`${base}/self/reviews`);
export const reviewEvidence = (id: number) =>
  requestClient.get<Panel>(`${base}/review`, { params: { id } });
export const shareEvidence = (
  reviewId: number,
  source: Source,
  sourceId: number,
  revision: number,
  enable: boolean,
  recipientUserId?: number,
) =>
  requestClient.post<boolean>(base + (enable ? '/share' : '/self/revoke'), {
    reviewId,
    source,
    sourceId,
    revision,
    enable,
    recipientUserId,
  });
