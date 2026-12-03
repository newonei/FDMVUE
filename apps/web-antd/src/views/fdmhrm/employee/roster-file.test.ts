import { expect, it } from 'vitest';
import * as x from 'xlsx';

import { appendRoster, rosterFile, rosterWorkbook } from './roster-file';
import { rosterColumns } from './roster-text';

function file(name: string, bytes: ArrayBuffer | Uint8Array): File {
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () =>
      bytes instanceof Uint8Array ? Uint8Array.from(bytes).buffer : bytes,
  } as File;
}
async function sample(cells: Partial<x.WorkSheet>) {
  const wb = await rosterWorkbook();
  Object.assign(wb.Sheets['主岗名单']!, cells);
  return rosterFile(
    file('名单.xlsx', x.write(wb, { bookType: 'xlsx', type: 'array' })),
  );
}
const fields = {
  A2: { t: 's', v: '00051' },
  B2: { t: 's', v: '李红' },
  C2: { t: 's', v: 'OPS' },
  D2: { t: 'n', v: 46_023, z: 'yyyy-mm-dd' },
};
it('reads rows using the generated five-column template with preserved employee numbers and Excel dates', async () => {
  const template = await rosterWorkbook([
    { id: 5, name: '项目经理', code: 'se' },
  ]);
  expect(
    x.utils.sheet_to_json(template.Sheets['启用岗位']!, { header: 1 }),
  ).toEqual([
    ['岗位编码', '岗位名称'],
    ['se', '项目经理'],
  ]);
  const rows = await sample({ ...fields, E2: { t: 'n', v: 41 } });
  expect(rows).toEqual([
    {
      employeeNo: '00051',
      name: '李红',
      postCode: 'OPS',
      effectiveDate: '2026-01-01',
      userId: 41,
    },
  ]);
  const [formattedEmployee] = await sample({
    ...fields,
    A2: { t: 'n', v: 51, z: '00000' },
  });
  expect(formattedEmployee?.employeeNo).toBe('00051');
});
it('rejects formulas, numeric identifiers without an explicit format and oversized sheets', async () => {
  await expect(sample({ ...fields, A2: { t: 'n', v: 51 } })).rejects.toThrow(
    /文本/,
  );
  await expect(
    sample({ ...fields, C2: { t: 'n', v: 1.9, z: '000' } }),
  ).rejects.toThrow(/文本/);
  const [formattedUser] = await sample({
    ...fields,
    E2: { t: 'n', v: 123, z: '"5"' },
  });
  expect(formattedUser?.userId).toBe(123);
  await expect(
    sample({ ...fields, E2: { t: 'n', v: 45.9, z: '0' } }),
  ).rejects.toThrow(/账号/);
  await expect(
    sample({ ...fields, B2: { t: 's', v: '李红', f: 'A1' } }),
  ).rejects.toThrow(/公式/);
  await expect(
    sample({ ...fields, '!ref': 'A1:E52', A52: { t: 's', v: '第51人' } }),
  ).rejects.toThrow(/50/);
});
it('存量模板标明在岗确认日，两种模式不能误用另一种文件', async () => {
  const mode = 'EXISTING_STAFF';
  const wb = await rosterWorkbook([], mode);
  const sheet = wb.Sheets['主岗名单']!;
  expect(sheet.D1?.v).toBe('在岗确认日');
  Object.assign(sheet, fields);
  const workbook = file(
    '存量.xlsx',
    x.write(wb, { bookType: 'xlsx', type: 'array' }),
  );
  const rows = await rosterFile(workbook, mode);
  const row = rows[0]!;
  expect(row.effectiveDate).toBe('2026-01-01');
  await expect(rosterFile(workbook)).rejects.toThrow(/建档类型/);
  const old = new TextEncoder().encode(
    `${rosterColumns.join('\t')}\n0001\t甲\tOPS\t2026-01-01`,
  );
  await expect(rosterFile(file('入职.tsv', old), mode)).rejects.toThrow(
    /建档类型/,
  );
  const header = '工号\t姓名\t主岗编码\t在岗确认日\t账号ID';
  expect(appendRoster(header, [row], mode)).toContain('00051\t李红');
  expect(() => appendRoster(header, [row])).toThrow(/建档类型/);
});
it('reads the exact TSV header and appends without replacing existing data', async () => {
  const bytes = new TextEncoder().encode(
    `\uFEFF${rosterColumns.join('\t')}\r\n0009\t甲\tHR\t2024-02-29\t`,
  );
  const rows = await rosterFile(file('名册.tsv', bytes));
  expect(appendRoster('0001\t乙\tOPS\t2025-01-01', rows)).toBe(
    '0001\t乙\tOPS\t2025-01-01\n0009\t甲\tHR\t2024-02-29\t',
  );
  expect(() => appendRoster('', [{ ...rows[0]!, name: '冒\t列' }])).toThrow(
    /制表符/,
  );
  await expect(
    rosterFile(file('错误.tsv', new TextEncoder().encode('姓名\t工号'))),
  ).rejects.toThrow(/表头/);
});
