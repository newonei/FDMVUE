import type {
  CandidateExportFile,
  CandidateImportLine,
} from '#/api/fdmhrm/candidate-exchange';

import { candidateVersion } from '#/api/fdmhrm/candidate-exchange';

const maxBytes = 128 * 1024;
const importFields = ['来源档号', '姓名', '联系方式', '来源渠道'];
export const referencePattern = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u;
export const templateBody = `\uFEFFFDM候选目录\t${
  candidateVersion
}\r\n${importFields.join('\t')}\r\n`;
const controls = /[\p{Cc}\u2028\u2029]/u;
const badOutput = /[\p{Cc}\u2028\u2029]/gu;

function unquote(cell: string) {
  if (!cell.startsWith('"')) return cell;
  if (!/^"(?:[^"]|"")*"$/.test(cell))
    throw new Error('模板含有不完整的引号，请重新核对内容');
  return cell.slice(1, -1).replaceAll('""', '"');
}
export function parseCandidates(text: string): CandidateImportLine[] {
  if (new TextEncoder().encode(text).length > maxBytes)
    throw new Error('文件上限为 128 KiB');
  const lines = text
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .split('\n');
  while (lines.at(-1) === '') lines.pop();
  if (
    lines.shift() !== `FDM候选目录\t${candidateVersion}` ||
    lines.shift() !== importFields.join('\t')
  )
    throw new Error('模板版本或表头不匹配，请使用本页候选目录模板');
  if (lines.length === 0 || lines.length > 50)
    throw new Error('每批请填 1 至 50 行候选资料');
  const refs = new Set<string>();
  return lines.map((line, i) => {
    const cells = line
      .split('\t')
      .map((cell) => unquote(cell))
      .map((v) => v.trim());
    const [sourceRef = '', name = '', rawContact = '', channel = ''] = cells;
    // Excel users can explicitly mark a phone number as text when preparing the TSV.
    const contact = /^'[+\d][\d ()-]+$/.test(rawContact)
      ? rawContact.slice(1)
      : rawContact;
    if (
      cells.length !== 4 ||
      cells.some((c) => !c || controls.test(c)) ||
      !referencePattern.test(sourceRef) ||
      name.length > 100 ||
      contact.length > 120 ||
      channel.length > 80
    )
      throw new Error(
        `第 ${
          i + 3
        } 行需要有效来源档号、姓名、联系方式及来源渠道，字段内不可换行或含制表符`,
      );
    if (refs.has(sourceRef))
      throw new Error(`第 ${i + 3} 行的来源档号在本批重复`);
    refs.add(sourceRef);
    return { sourceRef, name, contact, channel };
  });
}
export async function readCandidateFile(file: File) {
  if (!/\.tsv$/i.test(file.name) || file.size > maxBytes)
    throw new Error('请选择不超过 128 KiB 的 UTF-8 TSV 候选模板');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw new Error('无法读取 UTF-8 文本，请按模板重新导出');
  }
  return parseCandidates(text);
}
function plainCell(value: string, code: string) {
  let text = String(value).replace(badOutput, ' ');
  if (
    code === 'CONTACT' ||
    /^[\s\u200B-\u200F\u2060\uFEFF]*[=+@-]/u.test(text) ||
    /^0\d|^\d{15,}$/.test(text)
  )
    text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function candidateExportTsv(data: CandidateExportFile) {
  const headers = data.fields
    .map((f) => plainCell(f.label, 'HEADER'))
    .join('\t');
  const rows = data.rows.map((row) =>
    data.fields.map((f, i) => plainCell(row[i] ?? '', f.code)).join('\t'),
  );
  return `\uFEFF${[headers, ...rows].join('\r\n')}\r\n`;
}
export async function downloadCandidateWorkbook(data: CandidateExportFile) {
  const x = await import('xlsx');
  const ws = x.utils.aoa_to_sheet(
    [data.fields.map((f) => f.label), ...data.rows].map((r) => r.map(String)),
  );
  for (const address of Object.keys(ws))
    if (!address.startsWith('!')) ws[address].z = '@';
  const wb = x.utils.book_new();
  x.utils.book_append_sheet(wb, ws, '候选目录');
  x.writeFile(wb, '候选目录.xlsx');
}
export function downloadText(name: string, body: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(
    new Blob([body], { type: 'text/tab-separated-values;charset=utf-8' }),
  );
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
