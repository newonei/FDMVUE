import type {
  PayrollAmountField,
  PayrollDelivery,
  PayrollDeliveryStatus,
  PayrollEmployeeMatch,
  PayrollOrganization,
  PayrollStatisticField,
  PayrollValues,
} from '#/api/fdmplatform/payroll';

export const payrollRegions = ['洛阳', '黄石', '武汉'] as const;

export const employeeGrossLabel = '员工应发工资（扣除单位缴费）';

export function payrollPayerLabel(value?: null | string) {
  return value?.trim() || '待确认';
}

export function payrollPayingCompanies(
  organizations: readonly PayrollOrganization[],
  selected?: null | string,
) {
  const values = new Set(
    organizations.flatMap(({ payingCompany }) =>
      typeof payingCompany === 'string' ? [payingCompany.trim()] : [],
    ),
  );
  if (typeof selected === 'string') values.add(selected);
  return [...values].toSorted((left, right) =>
    payrollPayerLabel(left).localeCompare(payrollPayerLabel(right), 'zh-CN'),
  );
}

export function employeeGrossPay(
  gross: number,
  {
    employerFund = 0,
    employerSocial = 0,
  }: { employerFund?: number; employerSocial?: number },
) {
  return gross - employerSocial - employerFund;
}

export const fields = [
  ['seq', '序号'],
  ['region', '所属区域'],
  ['company', '所属公司'],
  ['department', '部门'],
  ['name', '姓名'],
  ['joined', '入职时间'],
  ['left', '中止时间'],
  ['tenure', '工龄（年）'],
  ['base', '基础工资'],
  ['grade', '职级工资'],
  ['tenurePay', '工龄奖'],
  ['performanceBase', '绩效基数'],
  ['performanceFactor', '绩效系数'],
  ['performance', '绩效工资'],
  ['shiftAllowance', '岗位工时补贴'],
  ['otherAllowance', '其他补贴'],
  ['attendanceDays', '应出勤天数'],
  ['sickDays', '病假天数'],
  ['deductionDays', '扣款天数'],
  ['attendanceDeduction', '考勤扣款'],
  ['adjustment', '异动差额'],
  ['beeAward', '蜜蜂奖'],
  ['otherAddition', '其他应加'],
  ['bonus', '奖金'],
  ['commission', '提成'],
  ['priorBonus', '前期奖金'],
  ['employerSocial', '社保-公司部分'],
  ['employerFund', '公积金-公司部分'],
  ['gross', '应发合计'],
  ['priorPaid', '前期已发'],
  ['personalSocial', '社保-个人部分'],
  ['personalFund', '公积金-个人部分'],
  ['tax', '个税'],
  ['otherDeduction', '其他扣款'],
  ['net', '实发数'],
  ['payingCompany', '发薪公司'],
  ['employeeNo', '工号'],
] as const satisfies ReadonlyArray<readonly [keyof PayrollValues, string]>;

const textFields = new Set<keyof PayrollValues>([
  'company',
  'department',
  'employeeNo',
  'joined',
  'left',
  'name',
]);
const statisticFields = new Set<keyof PayrollValues>([
  'seq',
  'tenure',
  'performanceFactor',
  'attendanceDays',
  'sickDays',
  'deductionDays',
] satisfies PayrollStatisticField[]);

export const employeeIncomeGroups = [
  {
    color: '#70435d',
    key: 'fixed',
    keys: ['base', 'grade', 'tenurePay'],
    title: '固定薪酬',
  },
  {
    color: '#28776f',
    key: 'commission',
    keys: ['commission'],
    title: '提成',
  },
  {
    color: '#b38198',
    key: 'bonus',
    keys: ['bonus', 'beeAward', 'priorBonus'],
    title: '奖金',
  },
  {
    color: '#436aa8',
    key: 'performance',
    keys: ['performance'],
    title: '绩效工资',
  },
  {
    color: '#666f8b',
    key: 'allowance',
    keys: ['shiftAllowance', 'otherAllowance', 'adjustment', 'otherAddition'],
    title: '津贴及其他',
  },
  {
    color: '#b48262',
    key: 'attendanceDeduction',
    keys: ['attendanceDeduction'],
    title: '考勤扣款',
  },
] as const satisfies ReadonlyArray<{
  color: string;
  key: string;
  keys: readonly PayrollAmountField[];
  title: string;
}>;

export type EmployeeIncomeGroupKey =
  (typeof employeeIncomeGroups)[number]['key'];

export const incomeGroups = [
  ...employeeIncomeGroups,
  { title: '单位社保', color: '#799b91', keys: ['employerSocial'] },
  { title: '单位公积金', color: '#9aa8bc', keys: ['employerFund'] },
] as const;

export const deductionFields = [
  'priorPaid',
  'personalSocial',
  'personalFund',
  'tax',
  'otherDeduction',
] as const;

export const statusLabels = {
  ACCEPTED: '钉钉已受理',
  DELIVERED: '钉钉已送达',
  EXPIRED: '已到期',
  FAILED: '发送失败',
  PENDING: '待发送',
  QUEUED: '已排队',
  REVOKED: '已失效',
  SENDING: '发送中',
  UNCERTAIN: '待核实',
  VIEWED: '已查看',
} satisfies Record<'PENDING' | PayrollDeliveryStatus, string>;

const moneyFormat = new Intl.NumberFormat('zh-CN', {
  currency: 'CNY',
  currencyDisplay: 'narrowSymbol',
  style: 'currency',
});

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Shanghai',
});

export const currency = (cents: number) => moneyFormat.format(cents / 100);
export const shortMonth = (month: string) => `${Number(month.slice(5))}月`;
export const monthLabel = (month: string) =>
  `${month.slice(0, 4)}年${shortMonth(month)}`;
export const validMonth = (month: string) =>
  /^20\d{2}-(0[1-9]|1[0-2])$/.test(month);

export function payrollEmployeeOptionKey({
  employeeKey,
  region,
}: Pick<PayrollEmployeeMatch, 'employeeKey' | 'region'>) {
  return JSON.stringify([employeeKey, region ?? '']);
}

export function payrollEmployeeOption(row: PayrollEmployeeMatch) {
  const employeeNo = row.employeeNo?.trim();
  const candidateNo = row.candidateEmployeeNo?.trim();
  const recordedNo = row.recordedEmployeeNo?.trim();
  const payers = (row.payingCompanies ?? []).map((value) =>
    payrollPayerLabel(value),
  );
  const organization = [row.region, row.company, row.department]
    .filter(Boolean)
    .join(' / ');
  const period =
    row.firstMonth === row.lastMonth
      ? row.firstMonth
      : `${row.firstMonth} 至 ${row.lastMonth}`;
  return {
    label: employeeNo ? `${row.name} · 工号 ${employeeNo}` : row.name,
    metadata: [
      ...(employeeNo || !candidateNo ? [] : [`工号 ${candidateNo} 待核实`]),
      ...(employeeNo || !recordedNo
        ? []
        : [`原表工号 ${recordedNo}（未核实）`]),
      `发薪公司 ${payers.join('、') || payrollPayerLabel()}`,
      `工资记录 ${period}`,
      ...(organization ? [`归属 ${organization}`] : []),
    ],
    value: payrollEmployeeOptionKey(row),
  };
}

export function currentMonth() {
  const date = new Date();
  const parts = new Intl.DateTimeFormat('en', {
    month: '2-digit',
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
  }).formatToParts(date);
  return `${parts.find(({ type }) => type === 'year')!.value}-${
    parts.find(({ type }) => type === 'month')!.value
  }`;
}

export function monthOffset(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  return date.toISOString().slice(0, 7);
}

export function dateTime(timestamp?: number | string) {
  if (timestamp === undefined || timestamp === null || timestamp === '')
    return '—';
  const value =
    typeof timestamp === 'string' && !/^\d+$/.test(timestamp)
      ? Date.parse(timestamp)
      : Number(timestamp);
  return Number.isFinite(value) ? timeFormat.format(value) : '—';
}

export function total(
  rows: readonly PayrollValues[],
  keys: readonly PayrollAmountField[],
) {
  return rows.reduce(
    (sum, row) =>
      sum + keys.reduce((amount, key) => amount + Number(row[key] ?? 0), 0),
    0,
  );
}

export function fieldValue(row: PayrollValues, key: keyof PayrollValues) {
  if (key === 'payingCompany') return payrollPayerLabel(row.payingCompany);
  const value = row[key];
  if (value === '' || value === null || value === undefined) return '—';
  if (key === 'performanceFactor')
    return `${(Number(row[key]) * 100).toLocaleString('zh-CN', {
      maximumFractionDigits: 2,
    })}%`;
  if (key === 'region' || textFields.has(key) || statisticFields.has(key))
    return String(value);
  return currency(Number(value));
}

export function latestDeliveries(deliveries: PayrollDelivery[]) {
  const entries = new Map<string, PayrollDelivery>();
  for (const item of deliveries) {
    if (!entries.has(item.rowId)) entries.set(item.rowId, item);
  }
  return entries;
}

export async function downloadBlankTemplate(month: string) {
  const { utils, writeFile } = await import('xlsx');
  const workbook = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    [`${monthLabel(month)}工资核算表`],
    [],
    fields.map(([, label]) => label),
  ]);
  sheet['!merges'] = [{ s: { c: 0, r: 0 }, e: { c: fields.length - 1, r: 1 } }];
  sheet['!cols'] = fields.map(([, label]) => ({
    wch: Math.max(13, label.length * 2 + 2),
  }));
  utils.book_append_sheet(workbook, sheet, '工资核算表');
  const instructions = utils.aoa_to_sheet([
    ['字段', '填写说明'],
    ['所属区域', `填写子公司所属区域，如 ${payrollRegions.join('、')}。`],
    ['所属公司', '填写员工工资归属的公司。'],
    ['部门', '填写员工在钉钉组织架构中的部门名称。'],
    ['姓名', '填写钉钉组织架构中的员工姓名，系统按姓名和部门核对。'],
    [
      '发薪公司',
      '可选。填写实际付款的公司。留空时采用导入页面提供的批次默认值。',
    ],
    ['工号', '可选。填写钉钉工号，使用文本格式保留前导零。'],
  ]);
  instructions['!cols'] = [{ wch: 14 }, { wch: 56 }];
  utils.book_append_sheet(workbook, instructions, '填写说明');
  writeFile(workbook, '工资表空白模板.xlsx');
}
