import type { Dayjs } from 'dayjs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseApprovalFilterTime } from '#/utils/approval-time';

import { useGridColumns, useGridFormSchema } from './data';

vi.mock('#/locales', () => ({ $t: (key: string) => key }));

afterEach(() => {
  vi.useRealTimers();
});

describe('DingTalk approval center time zone', () => {
  it('uses the Beijing calendar for the default range and date presets', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T16:24:32.000Z'));

    const timeRange = useGridFormSchema().find(
      ({ fieldName }) => fieldName === 'timeRange',
    );
    expect(timeRange?.defaultValue).toEqual([
      '2026-11-02 00:00:00',
      '2026-12-02 00:24:32',
    ]);
    expect(parseApprovalFilterTime(timeRange?.defaultValue[1])).toBe(Date.now());

    const pickerProps = timeRange?.componentProps as
      | undefined
      | { presets: Array<{ value: Dayjs[] }> };
    expect(
      pickerProps?.presets[0]?.value.map((time) =>
        time.format('YYYY-MM-DD HH:mm:ss'),
      ),
    ).toEqual(['2026-12-02 00:00:00', '2026-12-02 23:59:59']);
  });

  it('formats both approval date columns in Beijing time', () => {
    const columns = useGridColumns()?.filter(({ field }) =>
      ['createTime', 'finishTime'].includes(field ?? ''),
    );
    expect(columns).toHaveLength(2);
    for (const { formatter } of columns ?? []) {
      expect(formatter).toBeTypeOf('function');
      if (typeof formatter === 'function') {
        const params = {
          cellValue: Date.UTC(2026, 11, 1, 16, 24, 32),
        } as Parameters<typeof formatter>[0];
        expect(formatter(params)).toBe('2026-12-02 00:24:32');
      }
    }
  });
});
