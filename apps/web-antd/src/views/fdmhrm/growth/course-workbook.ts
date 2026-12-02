import type { CellObject, WorkBook } from 'xlsx';

import type {
  ReferenceRow,
  TransferColumn,
  TransferRow,
} from '#/api/fdmhrm/course-transfer';

import { courseDictionaryVersion } from '#/api/fdmhrm/course-transfer';
export const courseColumns: TransferColumn['field'][] = [
  'courseId',
  'postCode',
  'skill',
  'targetLevel',
  'title',
  'practice',
  'resource',
  'minutes',
  'status',
];
const names = [
  '已有课程编号',
  '岗位编码',
  '能力名称',
  '目标等级',
  '课程名称',
  '实践要求',
  '材料或入口',
  '预计分钟',
  '当前状态',
];
const dictionary = '字段字典';
const dataName = '岗位课程';
function headers(columns: TransferColumn[]) {
  if (
    columns.length !== 9 ||
    courseColumns.some(
      (k, i) => columns[i]?.field !== k || columns[i]?.label !== names[i],
    )
  )
    throw new Error('服务器字段版本已变化，请刷新页面。');
}
export async function buildCourseWorkbook(
  columns: TransferColumn[],
  version: string,
  rows: TransferRow[],
  standards: ReferenceRow[],
) {
  if (version !== courseDictionaryVersion)
    throw new Error('不支持该课程字段版本。');
  headers(columns);
  const x = await import('xlsx');
  const wb = x.utils.book_new();
  const append = (name: string, matrix: (number | string)[][]) => {
    const ws = x.utils.aoa_to_sheet(matrix);
    for (const cell of Object.keys(ws)) {
      if (cell.startsWith('!')) continue;
      const v = ws[cell] as CellObject;
      if (v.t === 's') {
        v.z = '@';
        delete v.f;
        delete v.l;
      }
    }
    ws['!cols'] = Array.from({ length: matrix[0]?.length ?? 0 }, (_, i) => ({
      wch: i === 5 || i === 6 ? 48 : 22,
    }));
    x.utils.book_append_sheet(wb, ws, name);
  };
  const chunks = Math.max(1, Math.ceil(rows.length / 100));
  for (let i = 0; i < chunks; i++)
    append(chunks === 1 ? dataName : `${dataName}-${i + 1}`, [
      names,
      ...rows
        .slice(i * 100, (i + 1) * 100)
        .map((row) => courseColumns.map((k) => row[k])),
    ]);
  append(dictionary, [
    ['字段版本', version],
    ['字段', '标题', '录入规则'],
    ...columns.map((c) => [c.field, c.label, c.description]),
  ]);
  if (standards.length > 0)
    append('本组织启用岗位能力', [
      ['岗位编码', '岗位名称', '能力名称', '等级', '达标依据'],
      ...standards.map((s) => [
        s.postCode,
        s.postName,
        s.skill,
        s.targetLevel,
        s.criterion,
      ]),
    ]);
  return wb;
}
// Inspect the ZIP directory before decompressing workbooks selected by a user.
function checkPackage(buffer: ArrayBuffer) {
  const data = new DataView(buffer);
  let end = -1;
  for (
    let i = buffer.byteLength - 22;
    i >= Math.max(0, buffer.byteLength - 65_557);
    i--
  )
    if (data.getUint32(i, true) === 0x06_05_4b_50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error('无法识别 XLSX 文件。');
  const count = data.getUint16(end + 10, true);
  let expanded = 0;
  let offset = data.getUint32(end + 16, true);
  if (count > 256) throw new Error('工作表包过大，请按批次拆分。');
  for (let n = 0; n < count; n++) {
    if (offset + 46 > end || data.getUint32(offset, true) !== 0x02_01_4b_50)
      throw new Error('工作簿目录无效。');
    const comment = data.getUint16(offset + 32, true);
    const extra = data.getUint16(offset + 30, true);
    const nl = data.getUint16(offset + 28, true);
    const size = data.getUint32(offset + 24, true);
    expanded += size;
    const next = offset + 46 + nl + extra + comment;
    if (next > end || expanded > 16 * 1024 * 1024)
      throw new Error('工作簿解压内容过大，请按批次拆分。');
    const name = new TextDecoder().decode(
      new Uint8Array(buffer, offset + 46, nl),
    );
    if (/(^|\/)(vbaProject\.bin|connections\.xml|externalLinks\/)/i.test(name))
      throw new Error('不支持宏、外部工作簿链接或数据连接。');
    offset = next;
  }
}
export async function readCourseWorkbook(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 3 * 1024 * 1024)
    throw new Error('请选择不超过3 MB的 XLSX 课程工作簿。');
  const bytes = await file.arrayBuffer();
  const x = await import('xlsx');
  checkPackage(bytes);
  const wb = x.read(bytes, {
    type: 'array',
    sheetRows: 103,
    cellFormula: true,
    cellNF: true,
  });
  if (wb.Sheets[dictionary]?.B1?.v !== courseDictionaryVersion)
    throw new Error('字段字典版本缺失或不符，请下载当前模板。');
  const sheets = wb.SheetNames.filter((n) =>
    /^岗位课程(?:-[1-9][0-9]*)?$/.test(n),
  );
  if (sheets.length === 0 || sheets.length > 10)
    throw new Error('工作簿须包含1至10张岗位课程表，每张最多100门。');
  return { wb, sheets };
}
export async function readCourseRows(
  wb: WorkBook,
  sheet: string,
): Promise<TransferRow[]> {
  const ws = wb.Sheets[sheet];
  const x = await import('xlsx');
  if (!ws?.['!ref']) throw new Error('课程表为空。');
  const a = x.utils.decode_range(String(ws['!fullref'] ?? ws['!ref']));
  if (a.s.r !== 0 || a.s.c !== 0 || a.e.c !== 8 || a.e.r > 100)
    throw new Error('请按模板从A1填写9列，每张表最多100门课。');
  function value(r: number, c: number) {
    const v: CellObject | undefined = ws?.[x.utils.encode_cell({ r, c })];
    if (!v) return '';
    if (v.f || v.F || v.l || v.t === 'e')
      throw new Error(
        `第${r + 1}行含公式、超链接单元格或错误值，请粘贴为普通文本。`,
      );
    if (v.v === null || v.v === undefined || v.t === 'z') return '';
    if (
      v.t === 'n' &&
      r > 0 &&
      [0, 3, 7].includes(c) &&
      Number.isSafeInteger(v.v)
    )
      return String(v.v);
    if (v.t !== 's')
      throw new Error(
        `第${r + 1}行“${names[c]}”需要文本，岗位编码请保留前导零。`,
      );
    return String(v.v).trim();
  }
  if (names.some((n, c) => n !== value(0, c)))
    throw new Error('表头与当前字典不一致。');
  const rows: TransferRow[] = [];
  for (let r = 1; r <= a.e.r; r++) {
    const vals = courseColumns.map((_, c) => value(r, c));
    if (vals.every((v) => !v)) {
      if (r !== a.e.r)
        throw new Error('请删除课程表中的空白行，以便逐行核对。');
      continue;
    }
    rows.push(
      Object.fromEntries(
        courseColumns.map((k, c) => [k, vals[c] ?? '']),
      ) as unknown as TransferRow,
    );
  }
  if (rows.length === 0) throw new Error('请先填写至少一门课程。');
  return rows;
}
