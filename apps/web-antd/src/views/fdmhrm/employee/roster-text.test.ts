import { expect, it } from 'vitest';

import { parseRoster, rosterColumns } from './roster-text';

it('preserves leading zeros and accepts a blank account in a spreadsheet paste', () => {
  const text = `\uFEFF${rosterColumns.join(
    '\t',
  )}\r\n0007\t经办甲\tHR\t2024-02-29\t42\r\n0008\t经办乙\tOPS\t2026-02-01\t`;
  const [bound, unbound] = parseRoster(text);
  expect(bound).toMatchObject({
    employeeNo: '0007',
    postCode: 'HR',
    userId: 42,
  });
  expect(unbound?.userId).toBeUndefined();
});
it('rejects impossible dates, imprecise account ids and unsupported row counts', () => {
  expect(() => parseRoster('7\t甲\tHR\t2026-02-30')).toThrow(/第 1 行/);
  expect(() => parseRoster('7\t甲\tHR\t2026-02-02\t90071992547409922')).toThrow(
    /账号/,
  );
  expect(() =>
    parseRoster(
      Array.from({ length: 51 }, () => '7\t甲\tHR\t2026-02-01').join('\n'),
    ),
  ).toThrow(/50/);
});
