import type { RosterImportMode, RosterRow } from '#/api/fdmhrm/roster';

export const rosterColumns = ['工号', '姓名', '主岗编码', '生效日期', '账号ID'];
export function columnsForRoster(mode: RosterImportMode) {
  return mode === 'EXISTING_STAFF'
    ? ['工号', '姓名', '主岗编码', '在岗确认日', '账号ID']
    : rosterColumns;
}

export function parseRoster(
  text: string,
  mode: RosterImportMode = 'ENTRY',
): RosterRow[] {
  const columns = columnsForRoster(mode);
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
  if (lines[0]?.trim() === columns.join('\t')) lines.shift();
  else if (lines[0]?.startsWith('工号\t姓名\t主岗编码\t'))
    throw new Error('表头与当前建档类型不符，请使用所选类型的模板');
  if (lines.length === 0 || lines.length > 50)
    throw new Error('请提供 1 至 50 行员工资料');
  return lines.map((line, index) => {
    const cells = line.split('\t').map((cell) => cell.trim());
    const [employeeNo, name, postCode, effectiveDate, account] = cells;
    if (
      !employeeNo ||
      !name ||
      !postCode ||
      !effectiveDate ||
      cells.length > 5 ||
      cells.length < 4
    )
      throw new Error(`第 ${index + 1} 行缺列或列数不符，请按模板从表格复制`);
    const date = new Date(`${effectiveDate}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) ||
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== effectiveDate
    )
      throw new Error(`第 ${index + 1} 行${columns[3]}应为有效的 YYYY-MM-DD`);
    if (
      account &&
      (!/^[1-9]\d*$/.test(account) || !Number.isSafeInteger(Number(account)))
    )
      throw new Error(`第 ${index + 1} 行账号 ID 须为正整数，未核验可留空`);
    return {
      employeeNo,
      name,
      postCode,
      effectiveDate,
      userId: account ? Number(account) : undefined,
    };
  });
}
