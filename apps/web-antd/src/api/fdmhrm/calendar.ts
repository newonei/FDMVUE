import { requestClient } from '#/api/request';
export interface CalendarItem {
  kind: string;
  sourceId: number;
  at: string;
  allDay: boolean;
  acknowledged: boolean;
}
export function getCalendarReminders() {
  return requestClient.get<{ items: CalendarItem[]; leadDays: number }>(
    '/fdmhrm/workbench/calendar/reminders',
  );
}
export function saveCalendarPreference(leadDays: number) {
  return requestClient.post<boolean>('/fdmhrm/workbench/calendar/preference', {
    leadDays,
  });
}
export function getCalendar(period: string) {
  return requestClient.get<CalendarItem[]>('/fdmhrm/workbench/calendar/month', {
    params: { period },
  });
}
export function markCalendar(
  data: Pick<CalendarItem, 'acknowledged' | 'at' | 'kind' | 'sourceId'>,
) {
  return requestClient.post<boolean>('/fdmhrm/workbench/calendar/read', data);
}
