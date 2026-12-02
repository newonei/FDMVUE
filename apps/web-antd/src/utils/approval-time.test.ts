import { describe, expect, it } from 'vitest';

import { formatApprovalTime, parseApprovalFilterTime } from './approval-time';

describe('approval time in Beijing', () => {
  it('formats approval timestamps and rolls over to the Beijing date', () => {
    expect(formatApprovalTime(1_796_180_272_859)).toBe('2026-12-02 10:57:52');
    expect(formatApprovalTime(String(Date.UTC(2026, 11, 1, 16)))).toBe(
      '2026-12-02 00:00:00',
    );
    expect(formatApprovalTime(undefined)).toBe('');
  });

  it('interprets the approval date filter as Beijing wall-clock time', () => {
    expect(parseApprovalFilterTime('2026-12-02 00:00:00')).toBe(
      Date.UTC(2026, 11, 1, 16),
    );
    expect(parseApprovalFilterTime('2026-02-30 00:00:00')).toBeUndefined();
  });
});
