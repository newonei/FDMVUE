import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);
dayjs.extend(timezone);

export const APPROVAL_TIME_ZONE = 'Asia/Shanghai';
const APPROVAL_TIME_FORMAT = 'YYYY-MM-DD HH:mm:ss';

/** 审批接口返回毫秒时间戳，审批页面统一展示北京时间。 */
export function formatApprovalTime(value?: null | number | string) {
  if (value === undefined || value === null || value === '') return '';
  const time = dayjs(
    typeof value === 'string' && /^-?\d{13}$/.test(value)
      ? Number(value)
      : value,
  );
  return time.isValid()
    ? time.tz(APPROVAL_TIME_ZONE).format(APPROVAL_TIME_FORMAT)
    : '';
}

/** 审批中心的日期选择器返回不带偏移量的北京时间。 */
export function parseApprovalFilterTime(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    return undefined;
  }
  const timestamp = Date.parse(`${value.replace(' ', 'T')}+08:00`);
  return formatApprovalTime(timestamp) === value ? timestamp : undefined;
}
