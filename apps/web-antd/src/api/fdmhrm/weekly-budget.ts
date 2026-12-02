import { requestClient } from '#/api/request';
export interface WeekReport {
  weeklyBudget?: null | number;
  weeks: {
    addedMinutes: number;
    existingMinutes: number;
    fromWeek: string;
    totalMinutes: number;
    toWeek: string;
  }[];
  startsOn?: null | string;
  endsOn?: null | string;
  sourceWeeklyMinutes?: null | number;
  startsAt?: null | string;
  endsAt?: null | string;
  unknownExisting: number;
  candidateUndated: boolean;
  impreciseTime: boolean;
  timeConflict: boolean;
  exceedsBudget: boolean;
  past: boolean;
  confirmationKey?: null | string;
}
export type WeekState = { confirmation?: string; ready: boolean };
export const classWeek = (classId: number) =>
  requestClient.get<WeekReport>('/fdmhrm/learning/self/week', {
    params: { classId },
  });
export const opportunityWeek = (opportunityId: number, existing = false) =>
  requestClient.get<WeekReport>('/fdmhrm/talent/mine/week', {
    params: { opportunityId, existing },
  });
export const acceptWeek = (
  opportunityId: number,
  scheduleConfirmation?: string,
) =>
  requestClient.post<boolean>('/fdmhrm/talent/mine/confirm-week', {
    opportunityId,
    scheduleConfirmation,
  });
