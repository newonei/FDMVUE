import type { CellObject, WorkBook } from 'xlsx';

import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type { RosterImportMode, RosterRow } from '#/api/fdmhrm/roster';

import { columnsForRoster, parseRoster } from './roster-text';

const sheetName = '主岗名单';
const delimiter = /[\r\n\t]/;

export function rosterLine(row: RosterRow) {
  const cells = [
    row.employeeNo,
    row.name,
    row.postCode,
    row.effectiveDate,
    String(row.userId ?? ''),
  ];
  if (cells.some((cell) => delimiter.test(cell)))
    throw new Error('名单字段中含有换行或制表符');
  const line = cells.map((cell) => cell.trim()).join('\t');
  parseRoster(line);
  return line;
}

export function appendRoster(
  current: string,
  rows: RosterRow[],
  mode: RosterImportMode = 'ENTRY',
) {
  const separator = !current.trim() || current.endsWith('\n') ? '' : '\n';
  const next =
    current + separator + rows.map((row) => rosterLine(row)).join('\n');
  parseRoster(next, mode);
  return next;
}

export async function rosterWorkbook(
  posts: HrmDirectory['posts'] = [],
  mode: RosterImportMode = 'ENTRY',
) {
  const x = await import('xlsx');
  const rosterColumns = columnsForRoster(mode);
  const wb = x.utils.book_new();
  const ws = x.utils.aoa_to_sheet([rosterColumns]);
  for (let r = 1; r <= 50; r++) {
    for (let c = 0; c < rosterColumns.length; c++) {
      ws[x.utils.encode_cell({ r, c })] = { t: 's', v: '', z: '@' };
    }
  }
  ws['!ref'] = 'A1:E51';
  ws['!cols'] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 18 },
  ];
  x.utils.book_append_sheet(wb, ws, sheetName);
  const directory = x.utils.aoa_to_sheet([
    ['岗位编码', '岗位名称'],
    ...posts.filter((post) => post.code).map((post) => [post.code, post.name]),
  ]);
  directory['!cols'] = [{ wch: 22 }, { wch: 28 }];
  x.utils.book_append_sheet(wb, directory, '启用岗位');
  return wb;
}

export async function rosterFile(file: File, mode: RosterImportMode = 'ENTRY') {
  const rosterColumns = columnsForRoster(mode);
  if (file.size > 2 * 1024 * 1024)
    throw new Error('每批最多 50 人，请使用 2 MB 以内的名单文件');
  if (/\.tsv$/i.test(file.name)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    if (text.split(/\r?\n/, 1)[0] !== rosterColumns.join('\t'))
      throw new Error(
        'TSV 表头与当前建档类型不符，请使用所选类型的 UTF-8 模板',
      );
    return parseRoster(text, mode);
  }
  if (!/\.xlsx$/i.test(file.name))
    throw new Error('请选择主岗模板 XLSX 或 UTF-8 TSV 文件');
  const x = await import('xlsx');
  const wb: WorkBook = x.read(await file.arrayBuffer(), {
    sheetRows: 52,
    sheetStubs: true,
    cellNF: true,
  });
  const ws = wb.Sheets[sheetName];
  if (!ws?.['!ref']) throw new Error('缺少“主岗名单”工作表');
  const range = x.utils.decode_range(ws['!fullref'] ?? ws['!ref']);
  if (range.s.r !== 0 || range.s.c !== 0 || range.e.r > 50 || range.e.c !== 4)
    throw new Error('请从 A1 开始按模板填写五列，每批最多 50 人');
  const cells = (r: number) =>
    rosterColumns.map((_, c) => {
      const cell: CellObject | undefined = ws[x.utils.encode_cell({ r, c })];
      if (!cell) return '';
      if (cell.f || cell.F || cell.t === 'e')
        throw new Error(
          `表格第 ${r + 1} 行含有公式或错误值，请改为已核验的文本`,
        );
      if (cell.v === null || cell.v === undefined || cell.t === 'z') return '';
      if (
        r &&
        c === 3 &&
        cell.t === 'n' &&
        x.SSF.is_date(String(cell.z ?? ''))
      ) {
        const day = x.SSF.parse_date_code(Number(cell.v), {
          date1904: !!wb.Workbook?.WBProps?.date1904,
        });
        if (!day || !Number.isInteger(cell.v))
          throw new Error(
            `表格第 ${r + 1} 行${rosterColumns[3]}含有时间或无效`,
          );
        return [day.y, day.m, day.d]
          .map((v, index) => String(v).padStart(index ? 2 : 4, '0'))
          .join('-');
      }
      if (cell.t === 'n') {
        const format = String(cell.z ?? '');
        const raw = Number(cell.v);
        if (r && c === 4 && Number.isSafeInteger(raw) && raw > 0 && raw < 1e15)
          return String(raw);
        if (
          r &&
          (c === 0 || c === 2) &&
          /^0{1,64}$/.test(format) &&
          Number.isSafeInteger(raw) &&
          raw >= 0 &&
          raw < 1e15
        )
          return String(raw).padStart(format.length, '0');
        throw new Error(
          `表格第 ${
            r + 1
          } 行数值不适用，请将工号和岗位编码按文本录入并核对账号 ID`,
        );
      }
      if (cell.t !== 's') throw new Error(`表格第 ${r + 1} 行含有非文本字段`);
      const value = String(cell.v);
      if (delimiter.test(value))
        throw new Error(`表格第 ${r + 1} 行含有换行或制表符`);
      return value;
    });
  if (cells(0).join('\t') !== rosterColumns.join('\t'))
    throw new Error('工作表表头与当前建档类型不符，请使用所选类型的模板');
  return parseRoster(
    Array.from({ length: range.e.r }, (_, i) => cells(i + 1).join('\t')).join(
      '\n',
    ),
    mode,
  );
}
