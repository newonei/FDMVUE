import type { AttendanceDay, AttendanceRow } from '#/api/fdmhrm/attendance';

import { clockText, dayFields, editableDay } from './format';
const labels = [
  '记录编号',
  '版本',
  '排班开始',
  '排班结束',
  '休息开始',
  '休息结束',
  '上班打卡',
  '下班打卡',
  '已批请假分钟',
  '其中扣薪假分钟',
  '已批加班分钟',
  '缺勤处理',
  '审批或打卡依据',
  '核准原因',
];
export const headings = ['工号', '姓名', '日期', ...labels];
export function sheetValues(rows: AttendanceRow[]) {
  return [
    headings,
    ...rows.map((row) => {
      const d = editableDay(row);
      return [
        row.employee_no,
        row.name,
        clockText(row.work_date, true),
        ...dayFields.map((k) => d[k]),
      ];
    }),
  ];
}
export function readRows(matrix: unknown[][]): AttendanceDay[] {
  if (headings.some((h, i) => matrix[0]?.[i] !== h))
    throw new Error('列名或顺序已变化，请使用日记录工作表。');
  const data = matrix
    .slice(1)
    .filter((row) =>
      row.some((v) => v !== null && v !== undefined && v !== ''),
    );
  if (data.length === 0 || data.length > 1000)
    throw new Error('每批支持 1 至 1000 条日记录。');
  const ids = new Set<number>();
  return data.map((row, index) => {
    const cell = (i: number) => String(row[i + 3] ?? '').trim();
    function fail(details: string): never {
      throw new Error(`第 ${index + 2} 行${details}`);
    }
    const number = (i: number, min: number) => {
      const v = cell(i);
      if (
        !/^\d+$/.test(v) ||
        !Number.isSafeInteger(Number(v)) ||
        Number(v) < min
      )
        fail(`的${labels[i]}需要填写整数`);
      return Number(v);
    };
    const time = (i: number) => {
      const v = cell(i).replace(' ', 'T');
      if (v && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))
        fail(`的${labels[i]}请按 YYYY-MM-DD HH:mm 文本填写`);
      return v || null;
    };
    const id = number(0, 1);
    if (ids.has(id)) fail('重复出现相同记录编号');
    ids.add(id);
    const disposition = cell(11);
    if (!['ABSENT', 'EXCUSED', 'PENDING'].includes(disposition))
      fail('的缺勤处理须填 PENDING、ABSENT 或 EXCUSED');
    return {
      id,
      revision: number(1, 1),
      scheduledStart: time(2),
      scheduledEnd: time(3),
      breakStart: time(4),
      breakEnd: time(5),
      clockIn: time(6),
      clockOut: time(7),
      leaveMinutes: number(8, 0),
      unpaidMinutes: number(9, 0),
      overtimeMinutes: number(10, 0),
      disposition,
      evidence: cell(12),
      reviewNote: cell(13),
    };
  });
}
