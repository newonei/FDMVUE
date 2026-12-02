import { requestClient } from '#/api/request';

export interface PhoneDraft {
  draftKey: string;
  revision: number;
  status: 'DISCARDED' | 'DRAFT' | 'ERASED' | 'SCHEDULED';
  contactNote: null | string;
  possibleTimes: null | string;
  retainUntil: string;
  interviewId: null | number;
}

const path = (application: number) =>
  `/fdmhrm/recruitment/applications/${application}/interview-drafts`;

export const listPhoneDrafts = (application: number) =>
  requestClient.get<PhoneDraft[]>(path(application));
export const savePhoneDraft = (
  application: number,
  key: string,
  data: {
    contactNote: string;
    possibleTimes: string;
    retainUntil: string;
    revision: number;
  },
) => requestClient.put<number>(`${path(application)}/${key}`, data);
export const discardPhoneDraft = (application: number, draft: PhoneDraft) =>
  requestClient.post(`${path(application)}/${draft.draftKey}/discard`, {
    revision: draft.revision,
  });
export const schedulePhoneDraft = (
  application: number,
  draft: PhoneDraft,
  meeting: object,
) =>
  requestClient.post<number>(
    `${path(application)}/${draft.draftKey}/schedule`,
    {
      revision: draft.revision,
      meeting,
    },
  );
