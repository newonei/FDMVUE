import { describe, expect, it } from 'vitest';

import { editableDay } from './format';
import { readRows, sheetValues } from './workbook';
const row = {
  id: 43,
  revision: 2,
  disposition: 'PENDING',
  employee_no: '0023',
  name: '测试员工',
  work_date: '2026-10-04',
  scheduled_start: '2026-10-04 19:00:00',
  scheduled_end: '2026-10-05 08:00:00',
  leave_minutes: 10,
  unpaid_leave_minutes: 0,
  overtime_minutes: 20,
  evidence: '凭证7',
};
describe('考勤导入模板', () => {
  it('跨日与原始凭证往返保留，工号作文本', () => {
    const sheet = sheetValues([row]);
    expect(sheet[1]?.[0]).toBe('0023');
    expect(readRows(sheet)).toEqual([editableDay(row)]);
  });
  it('重复日、错误列和小数分钟会在提交前被拦截', () => {
    expect(() => readRows(sheetValues([row, row]))).toThrow('重复');
    expect(() => readRows([['工号']])).toThrow('列名');
    const sheet = sheetValues([row]);
    sheet[1]![11] = '0.5';
    expect(() => readRows(sheet)).toThrow('整数');
  });
});
